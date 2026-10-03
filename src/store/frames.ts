/* The replay archive: one-second frames over the raw tape, and the tape itself, compressed.
 *
 * THE LAYERING (audited 2026-10-03, built same day):
 *
 *   data/journal/<venue>/<sym>/<day>.csv        the live write path, unchanged - append-only CSV
 *   data/tape/<venue>/<sym>/<day>.csv.zst       the same day, zstd, once closed - SOURCE OF TRUTH
 *   data/frames/<venue>/<sym>/<day>.ndjson.zst  one row per second that traded - the REPLAY INDEX
 *   data/frames/<venue>/<sym>/_gaps.ndjson      explicit gap markers - never silently skipped
 *
 * The frames are a DERIVATION and the tape is the record: a frame bug costs a rebuild (about a
 * second of CPU per quiet symbol-day, ten for binance-um BTCUSDT - measured), while losing the
 * tape costs the ability to re-derive at all. Nothing here rewrites the journal; the journal's
 * own retention sweep stays the only thing that deletes it, and the tape archive is built before
 * any day can age out of it (the sweep runs on JOURNAL_RETENTION_DAYS, archives on every closed
 * day within minutes of close, and a late REST seed that re-grows a closed file re-triggers the
 * build through the mtime comparison).
 *
 * THE FRAME ROW - one line, one UTC second that traded, nothing for seconds that did not:
 *
 *   {"t":<epoch-second>,"o":..,"h":..,"l":..,"c":..,"v":..,"bv":..,"sv":..,"d":..,"n":..,
 *    "cvd":<running, day-anchored>,"oi":[<value>,<tsMs when it actually updated>]|null,
 *    "f":{"<price level>":[buyVol,sellVol,tradeCount],...}}
 *
 *   bv/sv are AGGRESSOR volumes (bv = buy-side aggression), d = bv - sv, so a positive delta is
 *   buying - the same polarity the chart's accumulator uses (askVol = buy-aggressor).
 *   The footprint levels sit on the instrument's real tick (instrumentTick, falling back to the
 *   symbol's finest stored grid, falling back to raw prints) and are sparse: only levels that
 *   traded. `oi` carries the last KNOWN reading as of the end of that second, with the venue's
 *   own update timestamp - OI moves when it moves (~9-12s on Bybit's socket, 60s on HL's poll,
 *   5m on Binance's history) and the frame says when that was, rather than pretending a cadence.
 *
 * THE FIRST LINE of every file is a meta line `{"meta":{...}}` - tick, cvd anchor, gap count,
 * whether the day is partial - so a reader learns the file's contract from the file itself.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fsSymbol } from '../util/symbolPath.js';
import { instrumentTick } from '../venues/instrumentTick.js';
import { csvLines } from '../ingest/importTape.js';
import { cvdSeedBefore } from './cvdIndex.js';
import { writesAllowed } from '../live/diskGuard.js';

export const FRAMES_ROOT = process.env.FRAMES_ROOT ?? join('data', 'frames');
export const TAPE_ROOT = process.env.TAPE_ROOT ?? join('data', 'tape');
const JOURNAL_ROOT = join('data', 'journal');
const BARS_ROOT = join('data', 'bars');
const OI_ROOT = join('data', 'oi');
const ZSTD = process.env.ZSTD_BIN ?? '/usr/bin/zstd';
export const FRAMES_RETENTION_DAYS = Number(process.env.FRAMES_RETENTION_DAYS ?? 90);
export const TAPE_RETENTION_DAYS = Number(process.env.TAPE_RETENTION_DAYS ?? 90);
/* Measured on this box's own tapes, 2026-10-02: zstd-3 of the CSV trades already sits at 2.2x
   (Bybit - its exec ids are UUIDs, near-random) to 7.1x (Binance - numeric ids), and -19 buys
   only ~20% more at many times the CPU. -3 is the right rung for a nightly artifact. */
const ZSTD_LEVEL = Number(process.env.TAPE_ZSTD_LEVEL ?? 3);

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const journalDayPath = (venue: string, symbol: string, day: string) =>
  join(JOURNAL_ROOT, venue, fsSymbol(symbol), `${day}.csv`);
export const tapeDayPath = (venue: string, symbol: string, day: string) =>
  join(TAPE_ROOT, venue, fsSymbol(symbol), `${day}.csv.zst`);
export const framesDayPath = (venue: string, symbol: string, day: string) =>
  join(FRAMES_ROOT, venue, fsSymbol(symbol), `${day}.ndjson.zst`);
export const gapsPath = (venue: string, symbol: string) =>
  join(FRAMES_ROOT, venue, fsSymbol(symbol), '_gaps.ndjson');

/* THE INSTRUMENT'S REAL TICK, with the fallbacks in the order they should be asked. The venue
   tables (instrumentTick) are authoritative where the venue has one; Hyperliquid has none, so its
   declared grids under data/bars carry the step the dataset was created with; a symbol nobody
   names falls back to the raw print price (levels exactly where trades happened). */
export function frameTick(venue: string, symbol: string): number {
  const fromVenue = instrumentTick(venue, symbol);
  if (fromVenue && fromVenue > 0) return fromVenue;
  try {
    let finest = 0;
    for (const grid of readdirSync(join(BARS_ROOT, venue, fsSymbol(symbol)))) {
      const m = /^t([0-9.e-]+)_/.exec(grid);
      if (!m) continue;
      const t = Number(m[1]);
      if (t > 0 && (finest === 0 || t < finest)) finest = t;
    }
    if (finest > 0) return finest;
  } catch { /* no grids on disk - fall through */ }
  return 0;
}

/* ---------------------------------------------------------------- the tape archive */

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr?.on('data', (d: Buffer) => { err += d.toString(); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exit ${code}: ${err.slice(0, 200)}`))));
  });
}

let tmpSeq = 0;
function atomicTmp(path: string): string {
  return `${path}.${process.pid}.${tmpSeq++}.tmp`;
}

/** Compress one closed journal day into the tape archive. Idempotent; skips when current. */
export async function compactTapeDay(venue: string, symbol: string, day: string): Promise<{ bytes: number } | null> {
  const src = journalDayPath(venue, symbol, day);
  if (!existsSync(src)) return null;
  const dest = tapeDayPath(venue, symbol, day);
  const srcMtime = statSync(src).mtimeMs;
  try {
    if (statSync(dest).mtimeMs >= srcMtime) return null; // already archived from this exact file
  } catch { /* not there yet */ }
  if (!writesAllowed()) throw new Error('disk guard: tape compaction held');
  mkdirSync(join(TAPE_ROOT, venue, fsSymbol(symbol)), { recursive: true });
  const tmp = atomicTmp(dest);
  await run(ZSTD, ['-q', `-${ZSTD_LEVEL}`, '-f', '-o', tmp, src]);
  /* Verify before the rename: a truncated archive is worse than no archive, because the journal
     is still there to retry from and a half-file looks exactly like a whole one. */
  await run(ZSTD, ['-q', '-t', tmp]);
  renameSync(tmp, dest);
  return { bytes: statSync(dest).size };
}

/** Line-by-line over a day's prints, from the journal while it lives, from the tape afterwards. */
async function* dayLines(venue: string, symbol: string, day: string): AsyncGenerator<string> {
  const src = journalDayPath(venue, symbol, day);
  if (existsSync(src)) {
    for (const line of csvLines(src)) yield line;
    return;
  }
  const zst = tapeDayPath(venue, symbol, day);
  if (!existsSync(zst)) return;
  const child = spawn(ZSTD, ['-q', '-dc', zst], { stdio: ['ignore', 'pipe', 'ignore'] });
  const rl = createInterface({ input: child.stdout });
  try {
    for await (const line of rl) yield line;
  } finally {
    rl.close();
    child.kill();
  }
}

/* ---------------------------------------------------------------- OI overlay */

interface OiSample { ts: number; oi: number }

function oiDayFile(venue: string, symbol: string, day: string): string | null {
  const cands: string[] = [];
  if (venue === 'bybit') {
    const cat = symbol.endsWith('USDT') ? 'linear' : 'inverse';
    cands.push(join(OI_ROOT, 'bybit', cat, symbol, `${day}.ndjson`));
  } else if (venue === 'hyperliquid') {
    /* HL coins are recorded under their raw name - `xyz:CL` keeps its colon on ext4. */
    cands.push(join(OI_ROOT, 'hyperliquid', 'linear', symbol, `${day}.ndjson`));
  } else if (venue === 'binance-um') {
    cands.push(join(OI_ROOT, 'binance', 'um', symbol, `${day}.ndjson`));
  }
  for (const p of cands) if (existsSync(p)) return p;
  return null;
}

export function readOiDay(venue: string, symbol: string, day: string): OiSample[] {
  const file = oiDayFile(venue, symbol, day);
  if (!file) return [];
  const out: OiSample[] = [];
  try {
    for (const line of csvLines(file)) {
      if (!line) continue;
      try {
        const r = JSON.parse(line) as { ts?: number; openInterest?: number };
        const ts = r.ts;
        const oiV = r.openInterest;
        if (ts != null && oiV != null && Number.isFinite(ts) && Number.isFinite(oiV)) out.push({ ts, oi: oiV });
      } catch { /* a torn line contributes nothing */ }
    }
  } catch { return out; }
  out.sort((a, b) => a.ts - b.ts);
  return out;
}

/* ---------------------------------------------------------------- frame building */

interface SecState {
  o: number; h: number; l: number; c: number;
  oTs: number; cTs: number;
  bv: number; sv: number; n: number;
  f: Map<number, [number, number, number]>; // price level -> [buyVol, sellVol, trades]
}

export interface FramesDayResult {
  day: string;
  seconds: number;
  trades: number;
  bytes: number;
  tick: number;
  cvdAnchor: 'archive' | 'window';
  partialThrough: number | null;
}

/**
 * Build one symbol-day of one-second frames from the journal (or the tape archive, once the
 * journal has aged out). Memory is O(seconds-with-trades), never O(trades): the heaviest day on
 * this box (binance-um BTCUSDT, 4.6M prints, 97% of seconds active) builds in a few hundred MB.
 */
export async function buildFramesDay(
  venue: string,
  symbol: string,
  day: string,
  opts: { partialThroughMs?: number } = {},
): Promise<FramesDayResult | null> {
  const src = journalDayPath(venue, symbol, day);
  const zst = tapeDayPath(venue, symbol, day);
  if (!existsSync(src) && !existsSync(zst)) return null;
  const dest = framesDayPath(venue, symbol, day);
  /* A finished day rebuilds only when its source moved (a late REST seed); a partial day (today)
     rebuilds every cycle by design. */
  const partial = opts.partialThroughMs != null;
  if (!partial) {
    const srcMtime = existsSync(src) ? statSync(src).mtimeMs : statSync(zst).mtimeMs;
    try {
      if (statSync(dest).mtimeMs >= srcMtime) return null;
    } catch { /* not built yet */ }
  }
  if (!writesAllowed()) throw new Error('disk guard: frame build held');

  const tick = frameTick(venue, symbol);
  const secs = new Map<number, SecState>();
  let trades = 0;

  for await (const line of dayLines(venue, symbol, day)) {
    const c1 = line.indexOf(',');
    if (c1 < 0) continue;
    const ts = Number(line.slice(0, c1));
    if (!Number.isFinite(ts)) continue;
    if (opts.partialThroughMs != null && ts > opts.partialThroughMs) continue;
    const c2 = line.indexOf(',', c1 + 1);
    if (c2 < 0) continue;
    const c3 = line.indexOf(',', c2 + 1);
    if (c3 < 0) continue;
    const c4 = line.indexOf(',', c3 + 1);
    const priceEnd = c4 >= 0 ? c4 : line.length;
    const size = Number(line.slice(c2 + 1, c3));
    const price = Number(line.slice(c3 + 1, priceEnd));
    if (!(size > 0) || !(price > 0)) continue;
    const buy = line.charCodeAt(c1 + 1) === 98; /* b */

    const sec = Math.floor(ts / 1000);
    let s = secs.get(sec);
    if (!s) {
      s = { o: price, h: price, l: price, c: price, oTs: ts, cTs: ts, bv: 0, sv: 0, n: 0, f: new Map() };
      secs.set(sec, s);
    }
    if (price > s.h) s.h = price;
    if (price < s.l) s.l = price;
    if (ts < s.oTs) { s.oTs = ts; s.o = price; }
    if (ts >= s.cTs) { s.cTs = ts; s.c = price; }
    if (buy) s.bv += size; else s.sv += size;
    s.n++;
    /* Quantise to the tick with the epsilon floor the accumulator uses, then trim the float
       artefact (`847784 * 0.1` is 84778.40000000001 in binary) - the level is a KEY as well as a
       number, and `84778.40000000001` as a key is a different ladder row from `84778.4`. */
    const steps = tick > 0 ? Math.floor(price / tick + 1e-6) : 0;
    const level = tick > 0 ? Number((steps * tick).toPrecision(12)) : price;
    const cell = s.f.get(level);
    if (cell) {
      if (buy) cell[0] += size; else cell[1] += size;
      cell[2]++;
    } else {
      s.f.set(level, buy ? [size, 0, 1] : [0, size, 1]);
    }
    trades++;
  }

  /* The CVD anchor is the day-delta index's seed (sum of every complete prior day) - the same
     deterministic number /api/bars serves, so a replayed CVD meets the live one exactly. A null
     seed (index still warming, or no prior history) is reported, not hidden. */
  const seed = cvdSeedBefore(join(BARS_ROOT, venue, fsSymbol(symbol)), day);
  const cvdAnchor: 'archive' | 'window' = seed === null ? 'window' : 'archive';
  let cvd = seed ?? 0;

  const oi = readOiDay(venue, symbol, day);
  let oiAt = 0;
  const gaps = readGaps(venue, symbol).filter((g) => dayOf(g.from) <= day && dayOf(g.to) >= day);

  mkdirSync(join(FRAMES_ROOT, venue, fsSymbol(symbol)), { recursive: true });
  const tmp = atomicTmp(dest);
  const out = createWriteStream(tmp, { encoding: 'utf8' });
  const through = opts.partialThroughMs != null
    ? (secs.size ? Math.max(...secs.keys()) : Math.floor((opts.partialThroughMs) / 1000))
    : null;
  out.write(JSON.stringify({
    meta: {
      venue, symbol, day, tick, cvdAnchor, gaps: gaps.length,
      ...(partial ? { partial: true, through } : {}),
    },
  }) + '\n');
  const keys = [...secs.keys()].sort((a, b) => a - b);
  for (const sec of keys) {
    const s = secs.get(sec)!;
    cvd += s.bv - s.sv;
    while (oiAt < oi.length && oi[oiAt]!.ts < (sec + 1) * 1000) oiAt++;
    const oiRow = oiAt > 0 ? oi[oiAt - 1]! : null;
    const f: Record<string, [number, number, number]> = {};
    for (const [level, cell] of s.f) f[String(level)] = cell;
    out.write(JSON.stringify({
      t: sec, o: s.o, h: s.h, l: s.l, c: s.c,
      v: s.bv + s.sv, bv: s.bv, sv: s.sv, d: s.bv - s.sv, n: s.n, cvd,
      oi: oiRow ? [oiRow.oi, oiRow.ts] : null,
      f,
    }) + '\n');
  }
  await new Promise<void>((resolve, reject) => {
    out.end(() => resolve());
    out.on('error', reject);
  });
  await run(ZSTD, ['-q', '-3', '-f', '-o', `${tmp}.z`, tmp]);
  await run(ZSTD, ['-q', '-t', `${tmp}.z`]);
  renameSync(`${tmp}.z`, dest);
  try { unlinkSync(tmp); } catch { /* already gone */ }
  return {
    day, seconds: keys.length, trades, bytes: statSync(dest).size, tick, cvdAnchor,
    partialThrough: through,
  };
}

/* ---------------------------------------------------------------- gaps */

export interface GapMarker {
  venue: string;
  symbol: string;
  from: number; // epoch ms, start of the known-blind window
  to: number;   // epoch ms, reconnect
  source: string; // 'ws-reconnect' | 'id-sequence' | ...
  refilled?: number; // prints a REST seed landed for it, when known
  at: number;
}

/** The tape layer calls this the moment it knows it was blind - marker first, repair after. */
export function markGap(venue: string, symbol: string, from: number, to: number, source: string, refilled?: number): void {
  try {
    mkdirSync(join(FRAMES_ROOT, venue, fsSymbol(symbol)), { recursive: true });
    const row: GapMarker = { venue, symbol, from, to, source, ...(refilled != null ? { refilled } : {}), at: Date.now() };
    appendFileSync(gapsPath(venue, symbol), JSON.stringify(row) + '\n');
  } catch {
    /* a marker that cannot be written must not take the feed down; the integrity check still
       catches the underlying hole by volume */
  }
}

export function readGaps(venue: string, symbol: string): GapMarker[] {
  const file = gapsPath(venue, symbol);
  if (!existsSync(file)) return [];
  const out: GapMarker[] = [];
  try {
    for (const line of csvLines(file)) {
      if (!line) continue;
      try { out.push(JSON.parse(line) as GapMarker); } catch { /* skip a torn line */ }
    }
  } catch { return out; }
  return out;
}

/**
 * Trade-ID continuity, where the venue gives ids that can be counted. Binance's are sequential
 * per symbol; Bybit's are UUIDs (uncountable - the volume tripwire covers it); Hyperliquid's are
 * increasing but sparse. Returns the honest number for the venues that support it.
 */
export async function scanIdGaps(venue: string, symbol: string, day: string)
  : Promise<{ venue: string; symbol: string; day: string; min: number; max: number; present: number; missing: number } | null> {
  if (venue !== 'binance-um' && venue !== 'binance-spot') return null;
  const ids = new Set<number>();
  let min = Infinity;
  let max = -Infinity;
  for await (const line of dayLines(venue, symbol, day)) {
    const c4 = line.indexOf(',', line.indexOf(',', line.indexOf(',', line.indexOf(',') + 1) + 1) + 1);
    if (c4 < 0) continue;
    const id = Number(line.slice(c4 + 1));
    if (!Number.isFinite(id) || id <= 0) continue;
    ids.add(id);
    if (id < min) min = id;
    if (id > max) max = id;
  }
  if (!ids.size) return null;
  const present = ids.size;
  const missing = Math.max(0, max - min + 1 - present);
  return { venue, symbol, day, min, max, present, missing };
}

/* ---------------------------------------------------------------- retention */

function sweepTree(root: string, keepDays: number, label: string): number {
  const cutoff = dayOf(Date.now() - keepDays * 86_400_000);
  let dropped = 0;
  let venues: string[] = [];
  try { venues = readdirSync(root); } catch { return 0; }
  for (const venue of venues) {
    let symbols: string[] = [];
    try { symbols = readdirSync(join(root, venue)); } catch { continue; }
    for (const sym of symbols) {
      let files: string[] = [];
      try { files = readdirSync(join(root, venue, sym)); } catch { continue; }
      for (const f of files) {
        const m = /^(\d{4}-\d{2}-\d{2})\./.exec(f);
        if (!m || m[1]! >= cutoff) continue;
        try { unlinkSync(join(root, venue, sym, f)); dropped++; } catch { /* next sweep's */ }
      }
    }
  }
  if (dropped) console.log(`[frames] ${label}: dropped ${dropped} day files older than ${keepDays}d`);
  return dropped;
}

export function sweepFrames(): number {
  if (!FRAMES_RETENTION_DAYS) return 0;
  return sweepTree(FRAMES_ROOT, FRAMES_RETENTION_DAYS, 'frames');
}
export function sweepTape(): number {
  if (!TAPE_RETENTION_DAYS) return 0;
  return sweepTree(TAPE_ROOT, TAPE_RETENTION_DAYS, 'tape');
}

/* ---------------------------------------------------------------- reading + status */

/** Stream a day's frame rows (decompressed) - `onRow` per line, meta included. */
export async function streamFramesDay(
  venue: string, symbol: string, day: string,
  onRow: (line: string) => void,
): Promise<void> {
  const file = framesDayPath(venue, symbol, day);
  if (!existsSync(file)) return;
  const child = spawn(ZSTD, ['-q', '-dc', file], { stdio: ['ignore', 'pipe', 'ignore'] });
  const rl = createInterface({ input: child.stdout });
  try {
    for await (const line of rl) onRow(line);
  } finally {
    rl.close();
    child.kill();
  }
}

export interface DayStat { day: string; bytes: number }

export function framesDays(venue: string, symbol: string): DayStat[] {
  return dayStats(FRAMES_ROOT, venue, symbol);
}
export function tapeDays(venue: string, symbol: string): DayStat[] {
  return dayStats(TAPE_ROOT, venue, symbol);
}

function dayStats(root: string, venue: string, symbol: string): DayStat[] {
  const out: DayStat[] = [];
  try {
    for (const f of readdirSync(join(root, venue, fsSymbol(symbol)))) {
      const m = /^(\d{4}-\d{2}-\d{2})\./.exec(f);
      if (!m) continue;
      try { out.push({ day: m[1]!, bytes: statSync(join(root, venue, fsSymbol(symbol), f)).size }); } catch { /* vanished */ }
    }
  } catch { /* nothing recorded */ }
  return out.sort((a, b) => (a.day < b.day ? -1 : 1));
}
