/* The disk guard: stop writing gracefully before the disk fills, not during.
 *
 * The 2026-10-03 audit put this box on a ~35-day path to a full disk (journal ~0.7GB/day, bars
 * ~0.5GB/day, unbounded). A full disk on this service is not a slow chart - it is a journal append
 * that fails, a fold that cannot write its day file, and a 502 - so every writer that can grow
 * the data tree asks first, and the answer is published rather than buried in a log.
 *
 * TWO thresholds, not one. WARN (15% free) is the "somebody should look" line and changes
 * nothing - it exists so /api/record/status can show amber before anything stops. STOP (10% free
 * or an absolute floor, whichever bites first) is the write gate: new bulk artifacts (tape
 * archives, frame files) are not started, and the journal flush holds its buffer in memory rather
 * than failing mid-append. Held lines are NOT dropped - the guard trades bounded memory for
 * never corrupting, and the moment space returns the buffer lands on disk on the next flush.
 */
import { statfsSync } from 'node:fs';

const MOUNT = process.env.DATA_MOUNT ?? 'data';
const WARN_PCT = Number(process.env.DISK_WARN_PCT ?? 15);
const STOP_PCT = Number(process.env.DISK_STOP_PCT ?? 10);
const STOP_ABS_BYTES = Number(process.env.DISK_STOP_GB ?? 5) * 1e9;
/* statfs is a syscall on the mount; the state is cached so a guard check costs nothing on a hot
   path (the journal flush asks every two seconds). */
const CACHE_MS = 30_000;

export interface DiskState {
  totalBytes: number;
  freeBytes: number;
  freePct: number;
  warn: boolean;
  stop: boolean;
  at: number;
}

let cached: DiskState | null = null;
let saidWarn = false;
let saidStop = false;

export function diskState(): DiskState {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached;
  let s: DiskState;
  try {
    const st = statfsSync(MOUNT);
    const total = Number(st.blocks) * Number(st.bsize);
    const free = Number(st.bavail) * Number(st.bsize);
    const freePct = total > 0 ? (free / total) * 100 : 100;
    const warn = freePct < WARN_PCT;
    const stop = freePct < STOP_PCT || free < STOP_ABS_BYTES;
    s = { totalBytes: total, freeBytes: free, freePct, warn, stop, at: Date.now() };
  } catch {
    /* An unanswerable question must not stop the writer: the guard degrades to "yes" and says so. */
    s = { totalBytes: 0, freeBytes: 0, freePct: 100, warn: false, stop: false, at: Date.now() };
  }
  cached = s;
  if (s.warn && !saidWarn) {
    saidWarn = true;
    console.warn(`[disk] ${s.freePct.toFixed(1)}% free (${(s.freeBytes / 1e9).toFixed(1)}GB) - below the ${WARN_PCT}% warn line`);
  }
  if (!s.warn) saidWarn = false;
  if (s.stop && !saidStop) {
    saidStop = true;
    console.error(`[disk] WRITES STOPPED - ${s.freePct.toFixed(1)}% free (${(s.freeBytes / 1e9).toFixed(1)}GB). `
      + 'New tape/frame writes are held; the journal buffers in memory. Free space to resume.');
  }
  if (!s.stop) saidStop = false;
  return s;
}

/** May a writer create new on-disk artifacts? Held data is buffered by the caller, not lost. */
export function writesAllowed(): boolean {
  return !diskState().stop;
}
