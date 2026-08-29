/* A per-day delta index, computed from the day files themselves.
 *
 * The manifests carry a per-day `cvdClose`, and it turned out to be a patchwork: three grids of
 * the same symbol claimed -36.06B, -17.0M and -633M through the same day, because each running
 * sum was stitched across whatever order its backfill runs happened in. An anchor that three
 * copies of the same tape cannot agree on is not an anchor.
 *
 * So this derives the truth the slow, boring way: sum each day file's bar deltas. A day's delta
 * is grid-invariant - cells are sums, so every tick/timeframe of the same tape adds to the same
 * number - which also makes the index self-checking: any grid may serve any day. The index is
 * persisted and incremental; a day is recomputed only when its file size changes (files are
 * immutable once the archive writes them - only today's partial import grows).
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface DayEntry {
  delta: number;
  size: number;   // file size when computed, the cheap staleness check
}

interface IndexFile {
  v?: number;
  days: Record<string, DayEntry>;
}

/* Bumped when the day-delta computation changes, so a poisoned index is discarded rather than
 * trusted. v1 summed the first "delta" on each line with a regex - which is the first CELL's
 * delta, not the bar's, since cells serialize before the bar fields. Plausible garbage. */
const VERSION = 2;

const indexes = new Map<string, IndexFile>();   // symbolDir -> loaded index

const indexPath = (symbolDir: string) => join(symbolDir, '_cvd-index.json');

function loadIndex(symbolDir: string): IndexFile {
  let idx = indexes.get(symbolDir);
  if (idx) return idx;
  try {
    idx = JSON.parse(readFileSync(indexPath(symbolDir), 'utf8')) as IndexFile;
    if (idx.v !== VERSION) idx = { v: VERSION, days: {} };
  } catch {
    idx = { v: VERSION, days: {} };
  }
  indexes.set(symbolDir, idx);
  return idx;
}

/** Sum one day file's bar deltas. Parsed properly: every CELL also carries a "delta" field and
 *  cells serialize before the bar's own fields, so any first-match shortcut sums the wrong
 *  number - which is exactly how v1 of this index produced +26B of plausible garbage. */
function dayDelta(file: string): number {
  let sum = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      const bar = JSON.parse(line) as { delta?: number };
      if (typeof bar.delta === 'number' && Number.isFinite(bar.delta)) sum += bar.delta;
    } catch {
      /* a torn line contributes nothing rather than failing the day */
    }
  }
  return sum;
}

/** The smallest on-disk grid covering each day - same sum, fewest bytes to read. */
function dayFilesOf(symbolDir: string): Map<string, string> {
  const out = new Map<string, { file: string; size: number }>();
  for (const grid of readdirSync(symbolDir)) {
    const dir = join(symbolDir, grid);
    let st;
    try {
      st = statSync(dir);
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.ndjson')) continue;
      const day = f.slice(0, -7);
      const size = statSync(join(dir, f)).size;
      const cur = out.get(day);
      if (!cur || size < cur.size) out.set(day, { file: join(dir, f), size });
    }
  }
  return new Map([...out.entries()].map(([d, v]) => [d, v.file]));
}

/**
 * Cumulative delta through the end of the day BEFORE `beforeDay` - the seed for a window starting
 * there. Returns null while any prior day is still uncomputed, because a partial anchor is worse
 * than an honest window-relative one: it would look absolute and drift as the index fills in.
 */
export function cvdSeedBefore(symbolDir: string, beforeDay: string): number | null {
  if (!existsSync(symbolDir)) return null;
  const idx = loadIndex(symbolDir);
  const files = dayFilesOf(symbolDir);
  let sum = 0;
  let dirty = false;
  let budget = 40;   // recompute at most this many days per request; the rest land next call

  for (const [day, file] of [...files.entries()].sort()) {
    if (day >= beforeDay) break;
    const size = statSync(file).size;
    const have = idx.days[day];
    if (have && have.size === size) {
      sum += have.delta;
      continue;
    }
    if (budget-- <= 0) return dirty ? flushAndNull(symbolDir, idx) : null;
    idx.days[day] = { delta: dayDelta(file), size };
    dirty = true;
    sum += idx.days[day]!.delta;
  }
  if (dirty) flush(symbolDir, idx);
  return sum;
}

function flush(symbolDir: string, idx: IndexFile): void {
  try {
    writeFileSync(indexPath(symbolDir), JSON.stringify(idx));
  } catch {
    /* an unwritable index just means recomputing next boot */
  }
}

function flushAndNull(symbolDir: string, idx: IndexFile): null {
  flush(symbolDir, idx);
  return null;
}

/** Fill a symbol's whole index in the background so the first seed is ready soon after boot. */
export function warmCvdIndex(symbolDir: string): void {
  const step = () => {
    const before = '9999-99-99';
    const r = cvdSeedBefore(symbolDir, before);
    if (r === null) setTimeout(step, 250);   // budget exhausted: keep chewing
  };
  setTimeout(step, 3_000);                    // let the server come up first
}
