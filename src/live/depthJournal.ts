/* The depth journal: the order book binned and written to disk every few seconds, so the
 * heatmap has a PAST.
 *
 * The live ring in depthHeat.ts holds twenty minutes. Twenty minutes on a 15m chart is a bar and
 * a half - a smear against the right edge, which is not the picture anyone means by "order book
 * heatmap". The reference tools draw days of resting liquidity: a wall that sat at 76,000 for six
 * hours is a line six hours long, and it ENDS at the moment it was filled or pulled. That line
 * cannot be drawn from memory that dies with the process, so the book goes to disk.
 *
 * EVERY ROW IS SELF-CONTAINED, and that is the whole design.
 *
 * The obvious format is keyframes plus deltas - a book is a stream of edits, and writing only what
 * changed is four times smaller. It is also unreadable at any zoom but the finest: to know the
 * state at 14:00 you must replay every edit since the last keyframe, so a chart showing three days
 * cannot skip a single row, and answering it means parsing millions. Independent rows invert that.
 * A wide view parses only the rows it draws - eight hundred columns out of twenty-five thousand -
 * and reading is O(what you asked for) instead of O(the file).
 *
 * The price of that is size, and the answer to size is resolution: a row is sparse (only bins that
 * hold something), quantised to 6% (invisible in a colour ramp), and bounded to a window around
 * the mid. About 2.5KB a row, one row every ten seconds, so roughly 20MB per symbol-day. The live
 * ring still carries two-second detail for the last twenty minutes, which is where two-second
 * detail is worth carrying.
 *
 * Bybit only, for now: it is the only venue here that publishes a ladder deep enough to be worth
 * recording (five hundred levels), and it is the chart's home venue.
 */
import { appendFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { subscribeBybitBook, type BookSnapshot } from './bybitBook.js';

const ROOT = join('data', 'depth');
const VERSION = 1;

/* Ten seconds. The book churns far faster and the live ring covers that; what a journal is FOR is
 * what persisted, and a wall that only existed for four seconds was never a wall. */
const SNAP_MS = Number(process.env.DEPTH_SNAP_MS ?? 10_000);
/* Two per cent either side of the mid. Bybit's inverse book does not reach much further than that
 * anyway, and the far tail is where the bytes are and the information is not. */
const RANGE_PCT = Number(process.env.DEPTH_RANGE_PCT ?? 0.02);
/* Fourteen days. Longer than the picture anyone reads and short enough to bound the disk. */
const RETENTION_DAYS = Number(process.env.DEPTH_RETENTION_DAYS ?? 14);
const FLUSH_MS = 2000;
const LEVELS = 500;
/* Bins in one row, whatever the book does. Past this a row is wider than any pane can resolve. */
const MAX_BINS_PER_ROW = 800;

/* Sizes are quantised logarithmically: q = round(ln(size)/ln(1.06)) + OFF. Six per cent is finer
 * than any colour ramp resolves and turns a nine-digit number into three base-36 characters. The
 * offset carries sizes below 1.0 - a coin-denominated book quotes 0.05 - into positive integers,
 * because base 36 of a negative number is not a token anyone wants to parse. */
const QBASE = 1.06;
const QOFF = 512;
const LN_QBASE = Math.log(QBASE);

export const encodeSize = (size: number): number => {
  if (!(size > 0)) return 0;
  const q = Math.round(Math.log(size) / LN_QBASE) + QOFF;
  return Math.max(1, Math.min(46_655, q));
};
export const decodeSize = (q: number): number => (q > 0 ? Math.pow(QBASE, q - QOFF) : 0);

/* A price step that gives a few hundred bins across the recorded window, rounded to something a
 * person would have picked. Chosen once per file and stamped in its header, so a day already on
 * disk keeps the step it was written at however far price travels afterwards. */
export function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 2.5, 5]) if (raw <= m * mag) return m * mag;
  return 10 * mag;
}

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const dirFor = (venue: string, symbol: string): string => join(ROOT, venue, symbol);
const fileFor = (venue: string, symbol: string, day: string): string =>
  join(dirFor(venue, symbol), `${day}.csv`);

export const headerLine = (step: number): string =>
  `#v${VERSION} step=${step} base=${QBASE} off=${QOFF} cadence=${SNAP_MS} range=${RANGE_PCT}\n`;

export function parseHeader(line: string): { step: number; base: number; off: number; cadence: number } | null {
  if (!line || line[0] !== '#') return null;
  const out = { step: 0, base: QBASE, off: QOFF, cadence: SNAP_MS };
  for (const tok of line.slice(1).split(/\s+/)) {
    const eq = tok.indexOf('=');
    if (eq < 0) continue;
    const v = Number(tok.slice(eq + 1));
    if (!Number.isFinite(v)) continue;
    const k = tok.slice(0, eq);
    if (k === 'step') out.step = v;
    else if (k === 'base') out.base = v;
    else if (k === 'off') out.off = v;
    else if (k === 'cadence') out.cadence = v;
  }
  return out.step > 0 ? out : null;
}

/**
 * One recorded row: `<ts36>,<mid>,<idx36>:<q36>,...`
 *
 * The bin index is absolute - round(price/step) - not relative to anything in the row, so a row
 * means the same thing read alone as read in sequence. That is what makes skipping safe.
 */
export function encodeRow(ts: number, mid: number, bins: Map<number, number>): string {
  const parts: string[] = [ts.toString(36), String(mid)];
  const idx = [...bins.keys()].sort((a, b) => a - b);
  for (const i of idx) {
    const q = bins.get(i)!;
    if (q > 0) parts.push(`${i.toString(36)}:${q.toString(36)}`);
  }
  return parts.join(',') + '\n';
}

export interface DepthRow {
  ts: number;
  mid: number;
  /** [binIndex, quantised size] - decode with decodeSize, price with binIndex * step. */
  cells: [number, number][];
}

/** Parse one row. Returns null for a header, a blank, or anything malformed. */
export function decodeRow(line: string): DepthRow | null {
  if (!line || line[0] === '#') return null;
  const parts = line.split(',');
  if (parts.length < 2) return null;
  const ts = parseInt(parts[0]!, 36);
  const mid = Number(parts[1]);
  if (!Number.isFinite(ts) || !Number.isFinite(mid)) return null;
  const cells: [number, number][] = [];
  for (let i = 2; i < parts.length; i++) {
    const p = parts[i]!;
    const c = p.indexOf(':');
    if (c < 0) continue;
    const bi = parseInt(p.slice(0, c), 36);
    const q = parseInt(p.slice(c + 1), 36);
    if (Number.isFinite(bi) && Number.isFinite(q) && q > 0) cells.push([bi, q]);
  }
  return { ts, mid, cells };
}

/** Just the timestamp, without building anything. A skipped row costs this and nothing more. */
function rowTs(line: string): number {
  if (!line || line[0] === '#') return NaN;
  const c = line.indexOf(',');
  if (c < 0) return NaN;
  return parseInt(line.slice(0, c), 36);
}

/* ---------------------------------------------------------------- writing */

interface Writer {
  venue: string;
  symbol: string;
  day: string;
  file: string;
  step: number;
  lines: string[];
  bytes: number;
  rows: number;
  writing: Promise<void>;
  last: BookSnapshot | null;
  off: (() => void) | null;
  timer: NodeJS.Timeout | null;
}

const writers = new Map<string, Writer>();
const madeDirs = new Set<string>();
/* One process on a machine writes. The tape journal learned this the hard way and publishes the
 * same switch; a dev server sharing the directory must read the journal, never add to it. */
let recording = false;

export function setDepthRecording(on: boolean): void {
  recording = on;
}
export const depthRecording = (): boolean => recording;

/** Sum the book into fixed bins around the mid, bounded to the recorded window. */
export function binBook(book: BookSnapshot, step: number): { mid: number; bins: Map<number, number> } | null {
  if (!book?.b?.length || !book.a?.length || !(step > 0)) return null;
  const mid = (book.b[0]![0] + book.a[0]![0]) / 2;
  if (!Number.isFinite(mid) || mid <= 0) return null;
  const lo = mid * (1 - RANGE_PCT);
  const hi = mid * (1 + RANGE_PCT);

  /* ONE NUMBER PER BIN, not one per side.
   *
   * Bids sit below the ask and asks above the bid, so which book a bin belongs to is written in
   * where it is relative to the mid the row already carries. Only the bin straddling the spread
   * can hold both, and its two halves are a rounding of each other. Storing the side separately
   * would double the file to re-state what position already says. The ladder panel is where
   * exact bid-versus-ask at a price is read; this is a picture of where size rests. */
  /* FLOOR, not round: a bin is the half-open band [i*step, (i+1)*step), which is what the reader
     paints and what the live stream in depthHeat.ts already used. Rounding centres the band on
     the multiple instead, and the two halves of the same map then sat half a bin apart - two and
     a half dollars of disagreement between the journal and the live tail at a five dollar step. */
  const sizes = new Map<number, number>();
  const add = (price: number, size: number) => {
    if (!(size > 0) || price < lo || price > hi) return;
    const i = Math.floor(price / step);
    sizes.set(i, (sizes.get(i) ?? 0) + size);
  };
  for (const [p, s] of book.b) add(p, s);
  for (const [p, s] of book.a) add(p, s);
  if (!sizes.size) return null;

  /* A ceiling from the FAR side in, for the day a venue widens what it serves. The rows nearest
     the mid are the ones anyone reads, and dropping the far tail is honest about which end was
     lost; letting a row grow without bound is how a journal quietly becomes a gigabyte. */
  let keys = [...sizes.keys()];
  if (keys.length > MAX_BINS_PER_ROW) {
    const centre = mid / step;
    keys.sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre));
    keys = keys.slice(0, MAX_BINS_PER_ROW);
  }
  const bins = new Map<number, number>();
  for (const i of keys) bins.set(i, encodeSize(sizes.get(i)!));
  return { mid, bins };
}

async function flush(w: Writer): Promise<void> {
  if (!w.lines.length) return;
  const chunk = w.lines.join('');
  w.lines = [];
  w.writing = w.writing.then(async () => {
    const dir = dirFor(w.venue, w.symbol);
    if (!madeDirs.has(dir)) {
      await mkdir(dir, { recursive: true });
      madeDirs.add(dir);
    }
    await appendFile(w.file, chunk, 'utf8');
  }).catch((e) => {
    /* A disk problem must not take the book feed down. The heatmap loses history; the chart, the
       ladder and the tape carry on. */
    console.warn(`[depth] append failed: ${(e as Error).message}`);
  });
  w.bytes += Buffer.byteLength(chunk);
  await w.writing;
}

/* The step a day is recorded at, once. An existing file's header wins over anything computed
 * now, because half a day at $10 bins and half at $20 is a file no reader can bin correctly.
 *
 * MEASURED OFF THE BOOK, not off the price. The window this asks for is two per cent either way;
 * what Bybit's five hundred inverse levels actually cover is about one, so a step sized against
 * the request came out twice as coarse as it needed to be - eighty-one bins in a row that had
 * room for three hundred, and six-pixel bands where the reference draws lines. Sized against the
 * reach the venue really serves, BTC lands on five dollars: about a bin and a half per device
 * pixel at a normal zoom, and four and a half megabytes a symbol-day. */
async function stepForDay(
  venue: string, symbol: string, day: string, mid: number, reach: number,
): Promise<number> {
  const existing = await readHeader(fileFor(venue, symbol, day));
  if (existing?.step) return existing.step;
  const span = Math.min(mid * RANGE_PCT * 2, reach > 0 ? reach : Infinity);
  return niceStep(span / 350);
}

async function readHeader(file: string): Promise<{ step: number; base: number; off: number; cadence: number } | null> {
  /* Asked BEFORE the stream, not handled after it. A createReadStream on a file that does not
     exist emits its ENOENT on the readline interface as well, and an Interface with no error
     listener rethrows it as an unhandled event - so the first recording of a new day took the
     process down instead of writing a header. */
  try { await stat(file); } catch { return null; }
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: ReturnType<typeof parseHeader>) => { if (!done) { done = true; resolve(v); } };
    const rs = createReadStream(file, { encoding: 'utf8', start: 0, end: 4096 });
    rs.on('error', () => finish(null));
    const rl = createInterface({ input: rs, crlfDelay: Infinity });
    rl.on('error', () => finish(null));
    rl.on('line', (line) => { finish(parseHeader(line)); rl.close(); rs.destroy(); });
    rl.on('close', () => finish(null));
  });
}

/** Take one row, rolling the file over at UTC midnight. */
async function take(w: Writer): Promise<void> {
  if (!recording || !w.last) return;
  const now = Date.now();
  const day = utcDay(now);
  const binned = w.step > 0 ? binBook(w.last, w.step) : null;
  if (day !== w.day || !w.step) {
    const mid = w.last.b?.[0]?.[0] ?? 0;
    if (!(mid > 0)) return;
    const lo = w.last.lo ?? 0;
    const hi = w.last.hi ?? 0;
    const step = await stepForDay(w.venue, w.symbol, day, mid, hi > lo ? hi - lo : 0);
    w.day = day;
    w.step = step;
    w.file = fileFor(w.venue, w.symbol, day);
    /* The header goes down only for a file that does not have one. Appending a second header to
       a day resumed after a restart would be a row every reader has to know to ignore. */
    const have = await readHeader(w.file);
    if (!have) w.lines.push(headerLine(step));
    await take(w); // re-bin at the day's own step
    return;
  }
  if (!binned) return;
  w.lines.push(encodeRow(now, Math.round(binned.mid * 100) / 100, binned.bins));
  w.rows++;
}

/**
 * Record one symbol's book, for as long as the process lives. Independent of viewers: history
 * that only accrues while somebody is watching is history that is never there when they arrive.
 */
export function recordDepth(venue: string, symbol: string): void {
  const key = `${venue}|${symbol}`;
  if (writers.has(key)) return;
  if (venue !== 'bybit') return; // the only book deep enough here to be worth the disk
  const w: Writer = {
    venue, symbol, day: '', file: '', step: 0, lines: [], bytes: 0, rows: 0,
    writing: Promise.resolve(), last: null, off: null, timer: null,
  };
  writers.set(key, w);
  /* Whole ladders only. The book publishes the touch ten times a second and the full five hundred
     levels once - binning whatever arrived last would record the near book nine rows in ten, and
     a heatmap of the near book is a heatmap of nothing. */
  w.off = subscribeBybitBook(symbol, (b) => { if (b.full !== false) w.last = b; }, LEVELS);
  w.timer = setInterval(() => { void take(w); }, SNAP_MS);
  w.timer.unref?.();
  const fl = setInterval(() => { void flush(w); }, FLUSH_MS);
  fl.unref?.();
}

export const depthJournalStatus = () => [...writers.values()].map((w) => ({
  venue: w.venue, symbol: w.symbol, day: w.day, step: w.step,
  rows: w.rows, bytes: w.bytes, recording,
}));

/** Delete recorded days past the retention window. */
export async function sweepDepthJournal(): Promise<void> {
  const cutoff = utcDay(Date.now() - RETENTION_DAYS * 86_400_000);
  let venues: string[] = [];
  try { venues = await readdir(ROOT); } catch { return; }
  for (const venue of venues) {
    let symbols: string[] = [];
    try { symbols = await readdir(join(ROOT, venue)); } catch { continue; }
    for (const symbol of symbols) {
      let files: string[] = [];
      try { files = await readdir(dirFor(venue, symbol)); } catch { continue; }
      for (const f of files) {
        const day = f.replace(/\.csv$/, '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= cutoff) continue;
        try { await rm(join(dirFor(venue, symbol), f)); } catch { /* gone already */ }
      }
    }
  }
}

/* ---------------------------------------------------------------- reading */

export interface GridRequest {
  venue: string;
  symbol: string;
  from: number;
  to: number;
  priceLo: number;
  priceHi: number;
  rows: number;
  cols: number;
}

export interface GridResult {
  from: number;
  to: number;
  colMs: number;
  cols: number;
  rows: number;
  priceLo: number;
  priceHi: number;
  /** Price height of one grid row. */
  rowStep: number;
  /** The step the day was recorded at, which is the finest this can honestly answer. */
  fileStep: number;
  cadenceMs: number;
  base: number;
  off: number;
  /** Column-major: grid[col * rows + row], row 0 at priceLo. Quantised with encodeSize. */
  grid: Uint16Array;
  ts: number[];
  mids: number[];
  /** Largest decoded size anywhere in the grid - the scale everything else is read against. */
  max: number;
  /** Columns that carry a recorded book, as opposed to a hole. */
  filled: number;
}

/* A ceiling on the picture, so a bad request cannot ask for a hundred megabytes of grid. Twelve
 * hundred by eight hundred is finer than any pane this runs in. */
const MAX_COLS = 2000;
const MAX_ROWS = 1200;

/**
 * Build the heatmap field for one window: cols columns of time by rows of price.
 *
 * Streams each day's file and parses only the rows that land in a column nobody has filled yet.
 * A three-day view at eight hundred columns therefore decodes eight hundred rows out of the
 * twenty-five thousand on disk; the rest cost a timestamp parse each.
 */
export async function readDepthGrid(req: GridRequest): Promise<GridResult | null> {
  const cols = Math.max(1, Math.min(MAX_COLS, Math.floor(req.cols)));
  const rows = Math.max(1, Math.min(MAX_ROWS, Math.floor(req.rows)));
  const from = Math.floor(req.from);
  const to = Math.floor(req.to);
  if (!(to > from) || !(req.priceHi > req.priceLo)) return null;
  if (cols * rows > 1_600_000) return null;

  const colMs = (to - from) / cols;
  const rowStep = (req.priceHi - req.priceLo) / rows;
  const grid = new Uint16Array(cols * rows);
  const ts = new Array<number>(cols).fill(0);
  const mids = new Array<number>(cols).fill(0);
  const acc = new Float64Array(rows);
  let max = 0;
  let filled = 0;
  let fileStep = 0;
  let cadence = SNAP_MS;

  /* Every UTC day the window touches, in order. A window that crosses midnight reads two files;
     one that reaches back further reads more, and a day with no file is simply a hole. */
  const days: string[] = [];
  for (let t = from - 86_400_000; t <= to + 86_400_000; t += 86_400_000) {
    const d = utcDay(Math.max(0, t));
    if (!days.includes(d)) days.push(d);
  }

  for (const day of days) {
    const file = fileFor(req.venue, req.symbol, day);
    let size = 0;
    try { size = (await stat(file)).size; } catch { continue; }
    if (!size) continue;

    await new Promise<void>((resolve) => {
      const rs = createReadStream(file, { encoding: 'utf8' });
      rs.on('error', () => resolve());
      const rl = createInterface({ input: rs, crlfDelay: Infinity });
      rl.on('error', () => resolve());
      let step = 0;
      rl.on('line', (line) => {
        if (line.charCodeAt(0) === 35 /* # */) {
          const h = parseHeader(line);
          if (h) { step = h.step; fileStep = fileStep || h.step; cadence = h.cadence || cadence; }
          return;
        }
        const t = rowTs(line);
        if (!Number.isFinite(t) || t < from || t >= to) return;
        const col = Math.floor((t - from) / colMs);
        if (col < 0 || col >= cols || ts[col]) return;
        if (!step) return; // a file whose header we never saw cannot be binned
        const row = decodeRow(line);
        if (!row) return;

        acc.fill(0);
        /* A RECORDED BIN IS A BAND, NOT A LINE.
         *
         * Zoomed in far enough, one grid row is a fraction of the step the day was recorded at, so
         * mapping a bin to a single row leaves the rows between them empty - thin lines with black
         * gaps, which reads as a rendering fault and is really an honest claim drawn dishonestly.
         * The bin says "this much size rests between here and ten dollars up". So it is painted
         * across every row it covers. */
        for (const [bi, q] of row.cells) {
          const price = bi * step;
          const size = decodeSize(q);
          const r0 = Math.floor((price - req.priceLo) / rowStep);
          const r1 = Math.floor((price + step - 1e-9 - req.priceLo) / rowStep);
          for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) {
            acc[r] = (acc[r] ?? 0) + size;
          }
        }
        const off = col * rows;
        for (let r = 0; r < rows; r++) {
          const v = acc[r]!;
          if (v <= 0) continue;
          if (v > max) max = v;
          grid[off + r] = encodeSize(v);
        }
        ts[col] = t;
        mids[col] = row.mid;
        filled++;
      });
      rl.on('close', () => resolve());
    });
  }

  /* A COLUMN WITHOUT A ROW IS NOT ALWAYS A HOLE.
   *
   * Zoom in past the recording cadence and most columns fall between snapshots. A resting order
   * did not stop existing in those seconds - the book is a step function between the moments it
   * was written down - so an empty column carries the last one forward. ONE missed snapshot, and
   * no more: past that it is a recorder that was not running, and inventing a book for downtime
   * is the one thing a journal must never do. */
  const bridge = Math.max(cadence * 1.5, colMs * 1.5);
  let prev = -1;
  for (let c = 0; c < cols; c++) {
    if (ts[c]) { prev = c; continue; }
    if (prev < 0) continue;
    const colTs = from + c * colMs;
    if (colTs - ts[prev]! > bridge) continue;
    grid.copyWithin(c * rows, prev * rows, prev * rows + rows);
    ts[c] = ts[prev]!;
    mids[c] = mids[prev]!;
  }

  return {
    from, to, colMs, cols, rows,
    priceLo: req.priceLo, priceHi: req.priceHi, rowStep,
    fileStep, cadenceMs: cadence, base: QBASE, off: QOFF,
    grid, ts, mids, max, filled,
  };
}

/** What days exist on disk for a symbol - the honest answer to "how far back does this go". */
export async function depthDays(venue: string, symbol: string): Promise<string[]> {
  try {
    const files = await readdir(dirFor(venue, symbol));
    return files.filter((f) => /^\d{4}-\d{2}-\d{2}\.csv$/.test(f)).map((f) => f.slice(0, 10)).sort();
  } catch {
    return [];
  }
}
