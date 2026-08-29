/* Fold raw-trade recordings into the warehouse as PARTIAL day files.
 *
 * One import path for every recording source - the tape journal the server writes itself, and any
 * CSV handed to the CLI. The rules that keep it honest, shared by both:
 *
 *  - An imported day is written as a FILE but never recorded in the MANIFEST. The server serves
 *    whatever files exist; the catch-up job re-fetches any day the manifest lacks, so the official
 *    archive overwrites the recording the moment the venue publishes it.
 *  - A day the manifest already marks done is never touched. The archive is complete by
 *    construction; a recording is complete only while nothing crashed.
 *  - MERGE, never blind overwrite. The recording on disk and the bars being built can each hold
 *    windows the other missed (a journal survives restarts; persistClosed wrote whatever a live
 *    room held). Per bar, the fuller one wins - measured by trade count, because volume only grows
 *    for a fixed window, so more trades is strictly more complete.
 *
 * CSV shape (also the journal's): epoch_ms,side,quantity,price - side 'b…' = buy aggressor.
 */
import { readFileSync, readdirSync, existsSync, openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { join } from 'node:path';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { fsSymbol } from '../util/symbolPath.js';
import { loadManifest, writeDayBars, datasetDir, type DatasetKey } from '../store/warehouse.js';
import type { FootprintBar, Trade } from '../types.js';

const tfMsOf = (label: string): number =>
  label.endsWith('h') ? Number(label.slice(0, -1)) * 3_600_000 : Number(label.slice(0, -1)) * 60_000;

/** Every grid a symbol has on disk, so a 15m chart and a 1m chart agree about today. */
export function datasetKeysFor(venue: string, symbol: string): DatasetKey[] {
  const symbolDir = join('data', 'bars', venue, fsSymbol(symbol));
  if (!existsSync(symbolDir)) return [];
  return readdirSync(symbolDir)
    .map((d) => /^t([\d.]+)_(\d+[mh])$/.exec(d))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ venue, symbol, tickSize: Number(m[1]), tfMs: tfMsOf(m[2]!) }));
}

/**
 * Parse one recording file into trades grouped by UTC day.
 *
 * DEDUPES ON THE EXEC ID, where the file carries one. The journal is append-only and written by a
 * live socket, so a reconnect, a re-seed or - the case that actually happened - a second server
 * process on another port can put the same print in it twice. Downstream that is not a duplicate
 * line, it is doubled volume in a cluster cell, and it looks exactly like real volume.
 *
 * The id is the only honest test. Four fields describe a print and do not identify it: one taker
 * sweeping several makers at one price emits prints identical in timestamp, side, size and price -
 * 1.70% of Bybit's own BTCUSD tape - so collapsing by line content would delete real fills. An
 * exec id seen twice in one day is the same execution twice, full stop.
 *
 * Lines without an id (files written before the column existed) pass through untouched: a guess
 * about which of them are real is worth less than the duplicate it might catch.
 */
export function parseTapeCsv(
  path: string,
  venue: string,
  symbol: string,
  fromOffset = 0,
): Map<string, Trade[]> {
  const byDay = new Map<string, Trade[]>();
  const seenIds = new Set<string>();
  for (const line of csvLines(path, fromOffset)) takeLine(line, venue, symbol, byDay, seenIds);
  return byDay;
}

/* HOW OFTEN THE CHUNKED PARSE COMES UP FOR AIR, in lines.
 *
 * Measured, not picked round. Against the largest journal on the box - binance-um ETHUSDT, 109MB,
 * 2.8 million lines - parsed whole and timed at the moment each slice asks to breathe:
 *
 *     20,000 lines   worst hold 654ms
 *     10,000         417ms
 *      5,000         190-253ms
 *      2,000         223ms
 *      1,000         278ms
 *
 * It stops paying below five thousand, and that is not noise: the file is read through a 1MB
 * buffer, and refilling and decoding one is a synchronous unit that slicing BY LINE cannot
 * subdivide. Around 200ms is the floor a line-based yield can reach here, so five thousand buys
 * all of the available improvement and the smaller slices below it buy only more event-loop turns.
 *
 * Worth knowing if this is ever pushed further: the next win is not a smaller line count, it is a
 * smaller read buffer, and that trades against the syscall count.
 *
 * The first attempt at this measured the gap BETWEEN slices from inside the setImmediate callback,
 * which includes every other callback the yield just let run, and duly reported the hold getting
 * WORSE as the slices got smaller. See the note in verify-tapeparse. */
const YIELD_EVERY_LINES = 5_000;

/** parseTapeCsv, in slices, for the scheduled fold - see the note above runJournalImport.
 *
 *  Same parse, same result, and it hands the event loop back every YIELD_EVERY_LINES lines.
 *
 *  Pausing mid-file is safe because the journal is append-only and written a whole line at a time:
 *  bytes already read cannot change under it, and the only difference a pause makes is that it
 *  reads a little further into a file the recorder is still growing. That folds marginally fresher
 *  tape, which is the direction you would want to be wrong in, and the synchronous parse has the
 *  same exposure at its own EOF. */
export async function parseTapeCsvChunked(
  path: string,
  venue: string,
  symbol: string,
  fromOffset = 0,
  breathe: () => Promise<void> = () => new Promise((r) => { setImmediate(r); }),
): Promise<Map<string, Trade[]>> {
  const byDay = new Map<string, Trade[]>();
  const seenIds = new Set<string>();
  let n = 0;
  for (const line of csvLines(path, fromOffset)) {
    if (++n % YIELD_EVERY_LINES === 0) await breathe();
    takeLine(line, venue, symbol, byDay, seenIds);
  }
  return byDay;
}

/** One journal line into the day it belongs to, or dropped. Shared so the chunked parse above and
 *  the synchronous one cannot drift apart - the two guards here are the whole reason this is not
 *  inlined twice. */
function takeLine(
  line: string,
  venue: string,
  symbol: string,
  byDay: Map<string, Trade[]>,
  seenIds: Set<string>,
): void {
  if (!line) return;
  const [tsS, side, qtyS, priceS, idS] = line.split(',');
  const ts = Number(tsS);
  const size = parseFloat(qtyS ?? '');
  const price = parseFloat(priceS ?? '');
  /* A trade has a POSITIVE price and a positive size. "Is it a number" is not the same test,
     and the difference is not theoretical: Binance's futures trade stream carries placeholder
     prints at price 0 and size 0, and one of those in a minute takes that minute's low to zero
     and the price axis with it. The journal is replayed on every fold, so a bad line would keep
     coming back until the archive lands - the guard belongs here as well as at the socket. */
  if (!Number.isFinite(ts) || !(size > 0) || !(price > 0)) return;
  const id = idS ? idS.trim() : '';
  if (id) {
    if (seenIds.has(id)) return;
    seenIds.add(id);
  }
  const t: Trade = {
    ts, price, size,
    side: (side ?? '').startsWith('b') ? 'buy' : 'sell',
    venue, symbol,
    ...(id ? { id } : {}),
  };
  const day = utcDayOf(ts);
  const list = byDay.get(day);
  if (list) list.push(t);
  else byDay.set(day, [t]);
}

/* WHICH UTC DAY, without building a Date and an ISO string per trade.
 *
 * These files hold one day each and a million and a half lines, so that was a million and a half
 * Date objects and a million and a half nineteen-character strings, thrown away immediately. The
 * day only changes at a midnight boundary, so it is computed once and then compared against.
 * Same answer, and the answer is the same STRING, so the Map keys are shared rather than copied. */
let dayFrom = 0;
let dayTo = -1;
let dayStr = '';
function utcDayOf(ts: number): string {
  if (ts < dayFrom || ts >= dayTo) {
    dayFrom = Math.floor(ts / 86_400_000) * 86_400_000;
    dayTo = dayFrom + 86_400_000;
    dayStr = new Date(dayFrom).toISOString().slice(0, 10);
  }
  return dayStr;
}

/* THE FILE IS READ IN PIECES, and this is the reason the process stopped dying.
 *
 * Measured on the box against one 56MB journal - binance-um ETHUSDT, 1,445,777 lines: readFileSync
 * cost 654ms and 56MB of string, split('\n') cost 538ms and another 55MB of substrings, and only
 * then did the objects start. Peak for that ONE file was 401MB of heap over eight seconds of
 * blocked event loop, and fifteen datasets are folded in a row - at boot AND every fifteen minutes.
 * The heap ceiling is 520MB. It reached it and the service died with a V8 OOM three times in a row
 * at 05:47, with the site answering 502.
 *
 * Reading through a fixed buffer holds one chunk and one partial line instead of the whole file
 * twice. It does not fix the objects, which are the larger half - what fixes those is not reading
 * most of the file at all, which is what tailWindow and journalOffsetFor below are for.
 *
 * Sync on purpose: every caller is synchronous, and the point here is the peak, not the blocking.
 */
/** Lines of a journal, streamed.
 *
 *  `toOffset` bounds the read at the far end, for a caller that wants a slice out of the middle
 *  rather than everything from an offset to EOF - one hour of a day file, say. It must be a LINE
 *  START, which is what journalOffsetFor returns: the byte before it is then a newline, so the
 *  clamp lands on a boundary and the last line comes back whole. Pass anything else and the final
 *  line is truncated, which for a numeric field is worse than useless because "1.55" cut short is
 *  still a number. */
export function* csvLines(path: string, fromOffset = 0, toOffset = Infinity): Generator<string> {
  let fd: number;
  try {
    fd = openSync(path, 'r');
  } catch {
    return; // a file that vanished between listing and reading is simply not there
  }
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    const decoder = new TextDecoder('utf8');
    let carry = '';
    /* Explicit positions throughout, so starting part way in is the same code as starting at the
       beginning. The offset is expected to BE a line start - that is what journalOffsetFor
       returns - so nothing is dropped here. An offset from anywhere else lands mid-line and that
       fragment simply fails the "is this a trade" test below, which is the honest outcome. */
    let at = fromOffset;
    for (;;) {
      const want = Math.min(buf.length, toOffset - at);
      if (want <= 0) break;
      const n = readSync(fd, buf, 0, want, at);
      if (n <= 0) break;
      at += n;
      /* stream: true so a multi-byte character split across two reads is not mangled. */
      const text = carry + decoder.decode(buf.subarray(0, n), { stream: true });
      let from = 0;
      for (;;) {
        const nl = text.indexOf('\n', from);
        if (nl < 0) break;
        yield text.slice(from, nl);
        from = nl + 1;
      }
      carry = text.slice(from);
    }
    if (carry) yield carry;
  } finally {
    closeSync(fd);
  }
}

/** Where the running CVD stood immediately before `from`, according to the bars already written.
 *
 *  Falls back to the prior day's close when there is nothing before the window, which is the same
 *  answer a full fold would give - so a tail fold of a day with no bars yet is simply a full fold. */
function cvdBefore(held: Map<number, FootprintBar>, from: number, priorClose: number): number {
  let bestAt = -Infinity;
  let bestCvd = priorClose;
  for (const b of held.values()) {
    if (b.timeStart >= from) continue;
    if (b.timeStart > bestAt && Number.isFinite(b.cvdClose)) {
      bestAt = b.timeStart;
      bestCvd = b.cvdClose;
    }
  }
  return bestCvd;
}

/**
 * The byte offset of the first line at or after `tsFrom`, WITHOUT reading the file.
 *
 * A journal is append-only and written by a live socket, so it is in time order - which makes it
 * binary-searchable. That is the whole trick behind folding only the tail: twenty reads of a few
 * kilobytes each find the place, instead of parsing two hundred megabytes to reach the last hour.
 *
 * Returns 0 when the whole file is at or after the mark (fold everything), and the file's length
 * when none of it is (fold nothing).
 *
 * "In time order" is an assumption, so it is a CHECKED one: a journal that goes backwards - two
 * writers, a clock step - would make the search return a place that is too late and silently drop
 * trades. The caller gets an offset it can trust or it gets 0, which is the old behaviour.
 */
export function journalOffsetFor(path: string, tsFrom: number): number {
  let fd: number;
  let size = 0;
  try {
    fd = openSync(path, 'r');
    size = fstatSync(fd).size;
  } catch {
    return 0;
  }
  try {
    if (!size) return 0;
    const PROBE = 1 << 13;
    const buf = Buffer.allocUnsafe(PROBE);

    /* The timestamp of the first COMPLETE line at or after `at`, with the offset it starts at. */
    const lineAt = (at: number): { ts: number; start: number } | null => {
      const n = readSync(fd, buf, 0, PROBE, at);
      if (n <= 0) return null;
      const text = buf.subarray(0, n).toString('utf8');
      /* At the very start of the file the first line is whole; anywhere else it is a fragment. */
      const begin = at === 0 ? 0 : text.indexOf('\n') + 1;
      if (begin <= 0 && at !== 0) return null;
      const end = text.indexOf('\n', begin);
      if (end < 0) return null;
      const ts = Number(text.slice(begin, end).split(',')[0]);
      return Number.isFinite(ts) ? { ts, start: at + Buffer.byteLength(text.slice(0, begin), 'utf8') } : null;
    };

    const first = lineAt(0);
    if (!first || first.ts >= tsFrom) return 0;

    let lo = 0;
    let hi = size;
    let found = size;
    /* Bounded rather than while(lo<hi): a file being appended to while this runs must not be able
       to spin here, and twenty-odd halvings cover any file this box will ever hold. */
    for (let i = 0; i < 64 && lo < hi; i++) {
      const mid = Math.floor((lo + hi) / 2);
      const line = lineAt(mid);
      if (!line) { hi = mid; continue; }
      if (line.ts >= tsFrom) {
        found = Math.min(found, line.start);
        hi = mid;
      } else {
        lo = line.start + 1;
      }
    }
    if (found >= size) return size;

    /* THE ORDER ASSUMPTION, CHECKED. If the line just before the answer is not older than the
       mark, the file is not sorted the way this search needs and the answer cannot be trusted.
       Falling back to 0 folds the whole file: slower, never wrong. */
    const back = Math.max(0, found - PROBE);
    const before = lineAt(back);
    if (before && before.ts >= tsFrom && found > 0) return 0;
    return found;
  } finally {
    closeSync(fd);
  }
}

/* WHERE THE TAIL OF A JOURNAL BEGINS - the fix the guard below exists to make unnecessary.
 *
 * Re-parsing a whole day journal every fifteen minutes is what grew all day until it did not fit:
 * 586MB across fifteen datasets by half past six, and a V8 OOM at 05:47. Almost none of that work
 * is needed. Everything before the last hour was folded an hour ago and has not changed since -
 * the journal is append-only - so only the tail has anything new in it.
 *
 * Three things make a partial fold safe, and all three are checked by verify:tailfold against a
 * full fold of the same day, bar for bar:
 *
 *  1. IT CUTS ON A BAR BOUNDARY. The tape replaces every bar it produced, so a tail beginning
 *     mid-bar replaces a whole bar with a partial one - wrong open, wrong volume, a delta that
 *     never happened. Floored to the LARGEST timeframe the symbol has a grid for, so every grid's
 *     bars land whole.
 *  2. IT CARRIES THE RUNNING TOTAL. CVD chains from the last completed day, so a tail left to
 *     itself restarts today's delta from yesterday's close. importTrades takes the window and
 *     seeds from the bar before it - see the note there.
 *  3. IT REWINDS. A print can arrive after its bar closed (a reconnect re-seeds recent trades),
 *     and the exec-id dedupe only sees what is in the tail. Rewinding an hour means a late print
 *     and its original are folded together, which is what the dedupe needs to catch it.
 *
 * With an hour of rewind on a one-minute grid this reads a few megabytes instead of a few hundred,
 * and it stops growing with the day. */
const TAIL_REWIND_MS = 60 * 60_000;

export function tailWindow(venue: string, symbol: string, day: string): number | undefined {
  const keys = datasetKeysFor(venue, symbol);
  if (!keys.length) return undefined;
  const dayStart = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(dayStart)) return undefined;
  /* The newest bar every grid agrees it already has. A grid that is behind pulls the window back,
     because folding past it would leave that grid with a hole. */
  let newest = Infinity;
  for (const key of keys) {
    let last = -Infinity;
    for (const b of readDayFile(key, day).values()) if (b.timeStart > last) last = b.timeStart;
    if (last === -Infinity) return undefined;         // a grid with nothing yet: fold the day
    newest = Math.min(newest, last);
  }
  if (!Number.isFinite(newest)) return undefined;
  const coarsest = Math.max(...keys.map((k) => k.tfMs));
  const from = Math.floor((newest - TAIL_REWIND_MS) / coarsest) * coarsest;
  return from > dayStart ? from : undefined;          // less than a rewind in: just fold it all
}

/** What a grid already holds for a day, keyed by bar start. Exported for the gap fill, which
 *  merges into the same file under the same rule: the tape wins where it has anything. */
export function readDayFile(key: DatasetKey, date: string): Map<number, FootprintBar> {
  const out = new Map<number, FootprintBar>();
  const path = join(datasetDir(key), `${date}.ndjson`);
  if (!existsSync(path)) return out;
  try {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line) continue;
      const b = JSON.parse(line) as FootprintBar;
      if (Number.isFinite(b.timeStart)) out.set(b.timeStart, b);
    }
  } catch {
    /* a corrupt file is treated as absent; the rebuild below replaces it */
  }
  return out;
}

export interface ImportResult {
  key: DatasetKey;
  date: string;
  bars: number;
  volume: number;
  skipped?: 'archive present';
}

/**
 * Rebuild the given days on every grid the symbol holds, merging with what is already on disk.
 */
export function importTrades(
  venue: string,
  symbol: string,
  byDay: Map<string, Trade[]>,
  /* Set when only the TAIL of a journal was parsed - the instant the tail begins. Everything
     before it is already on disk and is left alone; see the CVD note below, which is the whole
     reason this parameter exists rather than the caller just passing fewer trades. */
  windowFrom?: number,
): ImportResult[] {
  const results: ImportResult[] = [];
  for (const key of datasetKeysFor(venue, symbol)) {
    const manifest = loadManifest(key);
    for (const [date, trades] of [...byDay.entries()].sort()) {
      if (manifest.days[date]?.status === 'done') {
        results.push({ key, date, bars: 0, volume: 0, skipped: 'archive present' });
        continue;
      }
      // continue the CVD from the newest completed day before this one, so Full-data views join up
      const prior = Object.entries(manifest.days)
        .filter(([d, r]) => d < date && r.status === 'done')
        .sort(([a], [b]) => (a < b ? 1 : -1))[0];
      const acc = new FootprintAccumulator(key.tickSize, key.tfMs);
      for (const t of trades) acc.add(t);
      /* CVD IS A RUNNING TOTAL, AND THAT IS WHAT MAKES A PARTIAL FOLD DANGEROUS.
       *
       * A full fold starts the day from the last COMPLETED day's close and adds every trade, so
       * every bar's cvdClose is right by construction. Hand the same code only the last hour and
       * it starts that hour from yesterday's close - so today's delta line drops by however much
       * the day had accumulated, at the exact moment the tail begins, and stays wrong all day.
       *
       * The day's own bars already carry the answer: the bar immediately before the window closed
       * at some running total, and that is where the tail continues from. Read it back rather than
       * recompute it, which is the one thing a partial fold can do that is both cheap and exact. */
      const held = readDayFile(key, date);
      const seed = windowFrom === undefined
        ? (prior ? prior[1].cvdClose : 0)
        : cvdBefore(held, windowFrom, prior ? prior[1].cvdClose : 0);
      const { bars } = acc.finish(seed);

      /* The merge: the tape is AUTHORITATIVE for every bar it produced; what is already held
         survives only where the tape has nothing (bars from before the recording began, kept
         alive by room persistence). It used to keep whichever version saw more trades, which
         sounded safe and meant a corrupted day could never heal: room-persisted bars carrying
         seed-overlap duplicates were "fuller" than the deduped journal rebuild, so the fat
         version won every import. Fuller is not truer - the journal is the deduped record,
         and a bar built from it beats any accumulation that merely saw more prints. */
      for (const b of bars) held.set(b.timeStart, b);
      const ordered = [...held.values()].sort((a, b) => a.timeStart - b.timeStart);
      writeDayBars(key, date, ordered);
      results.push({
        key, date,
        bars: ordered.length,
        volume: ordered.reduce((s, b) => s + b.volume, 0),
      });
    }
  }
  return results;
}
