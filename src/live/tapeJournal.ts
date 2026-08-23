/* The tape journal: every live trade, appended to disk as it arrives.
 *
 * This is the recorder the APEP box used to be. Exchange archives lag about a day, so "today"
 * exists nowhere durable until tomorrow - the live rooms aggregate in memory and die with the
 * process, and persistClosed only tops up grids somebody currently has open in a browser. The
 * recording has to be independent of viewers and independent of restarts, which means raw trades
 * on disk, one file per UTC day, append-only.
 *
 * Format is exactly the CSV the importer already reads (epoch_ms,side,quantity,price), so the
 * journal needs no importer of its own - it is fed through the same path the APEP export was.
 *
 * DEDUPE AT THE DOOR. The REST seed overlaps the WebSocket by design, and a reconnect can replay
 * prints. Rooms tolerate that (the forming bar is a stand-in); a journal must not, because the
 * importer rebuilds whole days from it and a duplicated trade becomes doubled volume that looks
 * exactly like real volume. Bybit stamps every print with an execId on both transports, so the
 * journal keeps a bounded set of recent ids and drops what it has seen. A print WITHOUT an id is
 * accepted - refusing it would drop real trades to guard against a duplicate that may not exist,
 * and the official archive overwrites the whole day within about 24 hours either way.
 */
import { appendFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import type { Trade } from '../types.js';

const JOURNAL_ROOT = join('data', 'journal');
/* Thirty days, up from four: the journal stopped being only a healing buffer for the 1m
 * warehouse the day seconds timeframes started folding from it - it is now the seconds archive,
 * and its depth is exactly how far back a seconds chart can go. ~10-25MB per symbol-day. */
const RETENTION_DAYS = 30;
const FLUSH_MS = 2000;
const SEEN_MAX = 60_000;

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/* One buffer per symbol-day file, flushed on a timer. appendFile calls are chained per file so
 * two flushes can never interleave halfway through a line. */
const buffers = new Map<string, { dir: string; file: string; lines: string[]; writing: Promise<void> }>();
const seenIds = new Map<string, Set<string>>();
const madeDirs = new Set<string>();
let flushTimer: NodeJS.Timeout | null = null;

function dedupe(symbol: string, id: string | undefined): boolean {
  if (!id) return false;
  let ids = seenIds.get(symbol);
  if (!ids) {
    ids = new Set();
    seenIds.set(symbol, ids);
  }
  if (ids.has(id)) return true;
  ids.add(id);
  /* Bounded: drop the oldest half once the set grows past the cap. Insertion order is enough -
     duplicates arrive within seconds of the original, never hours. */
  if (ids.size > SEEN_MAX) {
    let n = 0;
    for (const k of ids) {
      ids.delete(k);
      if (++n >= SEEN_MAX / 2) break;
    }
  }
  return false;
}

async function flushOne(b: { dir: string; file: string; lines: string[]; writing: Promise<void> }): Promise<void> {
  if (!b.lines.length) return;
  const chunk = b.lines.join('');
  b.lines = [];
  b.writing = b.writing.then(async () => {
    if (!madeDirs.has(b.dir)) {
      await mkdir(b.dir, { recursive: true });
      madeDirs.add(b.dir);
    }
    await appendFile(b.file, chunk, 'utf8');
  }).catch((e) => {
    // a disk problem must not take the feed down; the archive remains the source of record
    console.warn(`[journal] append failed: ${(e as Error).message}`);
  });
  await b.writing;
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    for (const b of buffers.values()) void flushOne(b);
  }, FLUSH_MS);
  /* Do not hold the process open for the journal alone (tests, CLIs that import the live layer). */
  flushTimer.unref?.();
}

/**
 * What the file ALREADY HOLDS, as a multiset of prints.
 *
 * The in-memory dedupe set dies with the process, so across a restart nothing in memory knows
 * what the previous process wrote. The guard used to be a single floor timestamp - the last line
 * of the file - and it was wrong in both directions at once:
 *
 *  - LEAKY, because the journal is not time-ordered. A seed appends the downtime window AFTER
 *    the newer tape the socket has already written, so "the last line" is not the newest print,
 *    and the next seed floors against a stale value and re-writes tape the file already held.
 *    Measured on 2026-08-23: our journal carried 17.6% identical prints against the venue's own
 *    1.70% baseline of genuinely-separate fills, concentrated on the days with the most restarts.
 *    A duplicated print is doubled volume in a cluster cell that looks exactly like real volume.
 *  - OVER-STRICT, because it also drops every print at or before the floor - including the ones
 *    the recorder genuinely missed while it was down, which is the tape a seed exists to recover.
 *
 * A multiset of the lines already on disk answers both exactly. A print is skipped only when the
 * file already holds that many copies of it, so the venue's own repeated fills - one taker
 * sweeping several makers at one price, same millisecond, same size, same price, different exec
 * ids - are preserved rather than collapsed, and anything genuinely absent is written.
 *
 * Reads a bounded TAIL. A seed carries a thousand prints, a few tens of kilobytes; four megabytes
 * covers that many times over on any instrument, and this runs only when a socket connects.
 */
const TAIL_BYTES = 4 << 20;

export function journalCounts(venue: string, symbol: string, day: string): Map<string, number> {
  const counts = new Map<string, number>();
  try {
    const fd = openSync(join(journalDir(venue, symbol), `${day}.csv`), 'r');
    try {
      const size = fstatSync(fd).size;
      if (!size) return counts;
      const len = Math.min(TAIL_BYTES, size);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      const text = buf.toString('utf8');
      /* The first line of a mid-file read is a fragment; dropping it can only make the guard
         more permissive, which costs at most one re-written print. */
      const lines = text.split('\n');
      for (let i = size > len ? 1 : 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        const key = printKey(line);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    } finally {
      closeSync(fd);
    }
  } catch {
    /* no file yet - the seed writes everything, which is correct for a fresh day */
  }
  return counts;
}

/**
 * The line the journal writes for a trade. One definition, so the dedupe and the writer agree.
 *
 * The fifth field is the venue's EXEC ID, and it is what makes a duplicate provable. Four fields
 * describe a print; they do not identify it, because a taker sweeping several makers at one price
 * produces prints that are identical in all four - 1.70% of Bybit's own BTCUSD tape. Without an
 * id a repair has to guess which repeats are real, and guessing about volume is how a chart
 * starts lying quietly. With one, "the same trade twice" is a fact rather than a suspicion.
 *
 * Old files have four fields and stay readable: every reader takes the first four positionally
 * and treats the id as optional.
 */
export function journalLine(t: Trade, execId?: string): string {
  const base = `${t.ts},${t.side === 'buy' ? 'b' : 's'},${t.size},${t.price}`;
  const id = execId ?? t.id;
  return id ? `${base},${id}` : base;
}

/** A line reduced to the four fields that describe the print, so files written before the exec id
 *  column existed compare equal to files written after it. */
export function printKey(line: string): string {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    if (line.charCodeAt(i) !== 44 /* , */) continue;
    if (++n === 4) return line.slice(0, i);
  }
  return line;
}

/**
 * Is this print ALREADY on disk, according to the multiset journalCounts() built?
 *
 * Consuming: each hit decrements, so three identical prints in the feed against two on disk
 * writes exactly one. That is what keeps the venue's own repeated fills - one taker sweeping
 * several makers at one price, same millisecond, same size, different exec ids - from being
 * collapsed into a single print by a guard meant to catch duplicates.
 *
 * Lives here rather than in the seed so the writer and the guard cannot drift apart on what a
 * line is, and so it can be tested without a socket.
 */
export function heldAlready(already: Map<string, number> | undefined, t: Trade): boolean {
  if (!already) return false;
  const key = printKey(journalLine(t));
  const n = already.get(key) ?? 0;
  if (n <= 0) return false;
  already.set(key, n - 1);
  return true;
}

/**
 * THE RECENT TAPE, back to `sinceMs`, read straight off the journal.
 *
 * A live room's accumulator starts EMPTY, and it can only be filled by trades that arrive after
 * it exists - so a room created twenty minutes into a thirty-minute bar reported a twentieth of
 * that bar's volume. Every client then refused it, correctly, because a partial live bar must
 * never overwrite the archive's fuller copy of the same bar; the visible result was a chart whose
 * newest candle simply stopped moving until the next period began.
 *
 * The data was never missing. The journal has had it all along - it is the recorder, running
 * independently of who is watching - so a new room reads its own history back rather than waiting
 * for the market to say it again.
 *
 * Read as a bounded TAIL, doubling until the window is covered or the cap is reached: a day is ten
 * to twenty-five megabytes, a thirty-minute window is well under one, and reading either from the
 * end costs a seek rather than a scan. Under-seeding is the failure mode when the cap is hit,
 * which is the safe direction - a partial bar is refused by the same guard that refused an empty
 * one, and nothing is ever counted twice.
 *
 * Callers must read SYNCHRONOUSLY and before the room joins the fan-out. Node runs one thing at a
 * time, so a sync read cannot interleave with a socket message, and the room therefore cannot
 * receive a print through both paths.
 */
const SEED_TAIL_START = 1 << 20;
const SEED_TAIL_MAX = 32 << 20;

export function journalTail(venue: string, symbol: string, sinceMs: number): Trade[] {
  const out: Trade[] = [];
  const days = new Set<string>([
    new Date(sinceMs).toISOString().slice(0, 10),
    new Date().toISOString().slice(0, 10),
  ]);
  const seen = new Set<string>();
  for (const day of [...days].sort()) {
    for (const t of tailOfDay(venue, symbol, day, sinceMs, seen)) out.push(t);
  }
  out.sort((a, b) => a.ts - b.ts);
  return out;
}

function tailOfDay(
  venue: string, symbol: string, day: string, sinceMs: number, seen: Set<string>,
): Trade[] {
  let fd: number;
  try {
    fd = openSync(join(journalDir(venue, symbol), `${day}.csv`), 'r');
  } catch {
    return [];               // no journal for that day: nothing to seed from, and that is fine
  }
  try {
    const size = fstatSync(fd).size;
    if (!size) return [];
    let want = SEED_TAIL_START;
    let text = '';
    let covered = false;
    while (!covered) {
      const len = Math.min(want, size);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      text = buf.toString('utf8');
      /* A tail starts mid-line unless it starts at the file's own beginning. */
      if (len < size) text = text.slice(text.indexOf('\n') + 1);
      const firstComma = text.indexOf(',');
      const firstTs = firstComma > 0 ? Number(text.slice(0, firstComma)) : NaN;
      covered = len >= size || (Number.isFinite(firstTs) && firstTs <= sinceMs);
      if (covered) break;
      if (want >= SEED_TAIL_MAX) break;    // under-seed rather than read the world
      want *= 4;
    }
    const out: Trade[] = [];
    for (const line of text.split('\n')) {
      if (!line) continue;
      const [tsS, side, qtyS, priceS, idS] = line.split(',');
      const ts = Number(tsS);
      if (!Number.isFinite(ts) || ts < sinceMs) continue;
      const sizeN = parseFloat(qtyS ?? '');
      const price = parseFloat(priceS ?? '');
      /* The same guard the importer keeps: a placeholder print at price 0 takes a bar's low to
         zero and the price axis with it. */
      if (!(sizeN > 0) || !(price > 0)) continue;
      const id = idS ? idS.trim() : '';
      if (id) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      out.push({
        ts,
        price,
        size: sizeN,
        side: (side ?? '').startsWith('b') ? 'buy' : 'sell',
        venue,
        symbol,
        ...(id ? { id } : {}),
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    closeSync(fd);
  }
}

/**
 * The newest timestamp already ON DISK for a symbol-day. Kept for callers that only need a cheap
 * high-water mark; the seed path uses journalCounts() instead, for the reasons above.
 */
export function journalFloorMs(venue: string, symbol: string, day: string): number {
  try {
    const fd = openSync(join(journalDir(venue, symbol), `${day}.csv`), 'r');
    try {
      const size = fstatSync(fd).size;
      if (!size) return 0;
      const len = Math.min(65_536, size);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      const lines = buf.toString('utf8').split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (!line) continue;
        const ts = Number(line.slice(0, line.indexOf(',')));
        if (Number.isFinite(ts) && ts > 0) return ts;
      }
    } finally {
      closeSync(fd);
    }
  } catch {
    /* no file yet - nothing to floor against */
  }
  return 0;
}

/* THE WRITE GATE. Off means this process is not the recorder.
 *
 * The gate belongs here rather than in the recorder because the recorder is not the only writer:
 * every socket a VIEWER opens runs through onTrade too, so gating only the always-on recorder
 * would leave a second instance journalling whatever someone happened to have on screen. One
 * switch, at the single point where a line becomes a byte on disk. See recorderLock.ts.
 *
 * Default ON: the CLIs and the tests that drive this module directly are single processes doing
 * exactly what they were asked to. The server turns it off when it does not hold the lock. */
let recording = true;

export function setJournalRecording(on: boolean): void {
  recording = on;
}

export const journalRecording = (): boolean => recording;

/** Record one live print. Called for every trade the live layer sees, viewer or no viewer. */
export function journalTrade(t: Trade, execId?: string): void {
  if (!recording) return;
  if (dedupe(t.symbol, execId)) return;
  const day = utcDay(t.ts);
  const key = `${t.venue}|${t.symbol}|${day}`;
  let b = buffers.get(key);
  if (!b) {
    const dir = join(JOURNAL_ROOT, t.venue, t.symbol);
    b = { dir, file: join(dir, `${day}.csv`), lines: [], writing: Promise.resolve() };
    buffers.set(key, b);
    /* A new day's buffer means yesterday's is done growing; keep the map from accumulating one
       entry per day forever. The file itself stays for the importer and the retention sweep. */
    for (const [k, old] of buffers) {
      if (k !== key && k.startsWith(`${t.venue}|${t.symbol}|`)) {
        void flushOne(old);
        buffers.delete(k);
      }
    }
  }
  b.lines.push(journalLine(t, execId) + '\n');
  scheduleFlush();
}

/** Flush everything now - the import path calls this so it reads a complete file. */
export async function flushJournal(): Promise<void> {
  await Promise.all([...buffers.values()].map((b) => flushOne(b)));
}

/** Journal files for one venue+symbol, newest last. */
export function journalDir(venue: string, symbol: string): string {
  return join(JOURNAL_ROOT, venue, symbol);
}

/** Delete journal days older than the retention window. The archive owns them by then. */
export async function sweepJournal(): Promise<void> {
  const cutoff = utcDay(Date.now() - RETENTION_DAYS * 86_400_000);
  let venues: string[] = [];
  try {
    venues = await readdir(JOURNAL_ROOT);
  } catch {
    return; // no journal yet
  }
  for (const venue of venues) {
    let symbols: string[] = [];
    try {
      symbols = await readdir(join(JOURNAL_ROOT, venue));
    } catch {
      continue;
    }
    for (const symbol of symbols) {
      let files: string[] = [];
      try {
        files = await readdir(join(JOURNAL_ROOT, venue, symbol));
      } catch {
        continue;
      }
      for (const f of files) {
        const day = f.replace(/\.csv$/, '');
        if (day < cutoff) {
          try {
            await unlink(join(JOURNAL_ROOT, venue, symbol, f));
          } catch {
            /* a locked or vanished file is tomorrow's sweep's problem */
          }
        }
      }
    }
  }
}
