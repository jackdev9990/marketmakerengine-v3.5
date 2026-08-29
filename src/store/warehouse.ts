import { mkdirSync, writeFileSync, renameSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fsSymbol } from '../util/symbolPath.js';
import type { FootprintBar } from '../types.js';

/**
 * On-disk layout. One file per (venue, symbol, tick, timeframe, UTC day):
 *
 *   data/bars/<venue>/<symbol>/t<tick>_<tf>/<YYYY-MM-DD>.ndjson
 *
 * A day is the unit of work, the unit of idempotence and the unit of resume. Rewriting a day
 * replaces exactly that file, so a re-run after a crash or a rate-limit stall cannot double count.
 * Loading into DuckDB/Parquet is a separate compaction step over these files, which keeps the
 * backfill free of database write contention.
 */

export interface DatasetKey {
  venue: string;
  symbol: string;
  tickSize: number;
  tfMs: number;
}

export interface DayRecord {
  /** 'done' = written; 'absent' = venue does not publish that day */
  status: 'done' | 'absent';
  trades: number;
  bars: number;
  /** running CVD at the end of this day, so a resumed run continues the series correctly */
  cvdClose: number;
  writtenAt: string;
}

export interface Manifest {
  key: DatasetKey;
  days: Record<string, DayRecord>;
}

const tfLabel = (ms: number): string =>
  ms % 3_600_000 === 0 ? `${ms / 3_600_000}h` : `${ms / 60_000}m`;

export const datasetDir = (k: DatasetKey, root = 'data'): string =>
  join(root, 'bars', k.venue, fsSymbol(k.symbol), `t${k.tickSize}_${tfLabel(k.tfMs)}`);

const manifestPath = (k: DatasetKey, root = 'data'): string =>
  join(datasetDir(k, root), '_manifest.json');

export function loadManifest(k: DatasetKey, root = 'data'): Manifest {
  const p = manifestPath(k, root);
  if (existsSync(p)) {
    try {
      return JSON.parse(readFileSync(p, 'utf8')) as Manifest;
    } catch {
      // a truncated manifest from a hard kill must not wipe the work; rebuild it empty and let
      // the caller re-verify days against what is actually on disk
    }
  }
  return { key: k, days: {} };
}

export function saveManifest(m: Manifest, root = 'data'): void {
  const dir = datasetDir(m.key, root);
  mkdirSync(dir, { recursive: true });
  writeAtomic(manifestPath(m.key, root), JSON.stringify(m, null, 1));
}

/** Write one day's bars. Atomic: a killed process leaves either the old file or the new one. */
export function writeDayBars(k: DatasetKey, date: string, bars: FootprintBar[], root = 'data'): void {
  const dir = datasetDir(k, root);
  mkdirSync(dir, { recursive: true });
  const body = bars.map((b) => JSON.stringify(b)).join('\n');
  writeAtomic(join(dir, `${date}.ndjson`), body ? body + '\n' : '');
}

/* A FIXED `.tmp` NAME IS NOT ATOMIC WHEN THERE ARE TWO WRITERS.
 *
 * A backfill CLI and the server's journal fold write the same manifests, and on 2026-08-23 they
 * met: both wrote `_manifest.json.tmp`, the first renamed it away, and the second's rename threw
 * ENOENT and killed a 186-day run on its final save. The write itself was fine - the file was
 * complete and correct - which is the worst shape for this failure to take, because it looks like
 * data loss and is not.
 *
 * The temporary name now carries the process and a counter, so two writers cannot name the same
 * file. The rename stays the atomic step; only the staging area is private. */
let tmpSeq = 0;
function writeAtomic(path: string, contents: string): void {
  const tmp = `${path}.${process.pid}.${tmpSeq++}.tmp`;
  writeFileSync(tmp, contents);
  try {
    renameSync(tmp, path);
  } catch (e) {
    /* Windows refuses a rename onto a file another process has open for reading. The retry is
       one tick later, and a failure after that leaves the previous good file in place rather
       than a half-written one. */
    try { renameSync(tmp, path); } catch { throw e; }
  }
}

/** The last day already completed, so a resume knows where to pick up the CVD series. */
export function lastCompleted(m: Manifest): { date: string; cvdClose: number } | null {
  const done = Object.entries(m.days)
    .filter(([, r]) => r.status === 'done')
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const last = done[done.length - 1];
  return last ? { date: last[0], cvdClose: last[1].cvdClose } : null;
}
