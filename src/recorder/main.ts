/* The archive recorder: a service of its own, keeping the replay archive current.
 *
 * WHY A SEPARATE PROCESS. The live tape writes from inside the web server (behind the recorder
 * lock, viewer-independent - that part was never the problem). What this service owns is the
 * DERIVED layer: compressing each closed day into the tape archive, building the one-second
 * frames, refreshing today's partial frames, scanning trade-id continuity, sweeping retention,
 * and publishing the status snapshot. Those jobs are CPU-and-disk, not sockets: running them
 * here means a site deploy (which restarts the web server) never interrupts the archive, and an
 * archive build never holds the web server's event loop.
 *
 * It deliberately does NOT take the recorder lock and does not open a single venue socket. It
 * only reads the journal/tape files the tape layer appends to and writes its own artifacts, so
 * there is exactly one writer per file no matter what else is running. A journal day is only
 * read after it is closed, and a late seed that re-grows a closed file is picked up by the
 * mtime comparison on the next cycle - the same idempotence rule the warehouse fold uses.
 *
 * EVERY CYCLE (default five minutes, FRAME_BUILD_MS):
 *   1. compact any closed journal day that is not yet in the tape archive (zstd, verified)
 *   2. build that day's 1-second frames (idempotent; rebuilds when the source moves)
 *   3. refresh TODAY's partial frames up to now
 *   4. sweep frames/tape retention
 *   5. hourly: trade-id continuity scan on yesterday's Binance days (the countable ids)
 *   6. write data/frames/_status.json - the one file /api/record/status serves from
 */
import { existsSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fsSymbol, symbolFromPath } from '../util/symbolPath.js';
import {
  buildFramesDay, compactTapeDay, sweepFrames, sweepTape, scanIdGaps,
  framesDays, tapeDays, readGaps, journalDayPath, FRAMES_ROOT,
} from '../store/frames.js';
import { diskState } from '../live/diskGuard.js';

const BUILD_MS = Number(process.env.FRAME_BUILD_MS ?? 5 * 60_000);
const STATUS_FILE = join(FRAMES_ROOT, '_status.json');
const ID_SCAN_EVERY = 12; // cycles (~hourly at the default cadence)

const breathe = (): Promise<void> => new Promise((r) => { setImmediate(r); });
const today = () => new Date().toISOString().slice(0, 10);

/** Every (venue, symbol) the journal has ever recorded. */
function recordedPairs(): Array<{ venue: string; symbol: string }> {
  const out: Array<{ venue: string; symbol: string }> = [];
  try {
    for (const venue of readdirSync(join('data', 'journal'))) {
      let symbols: string[] = [];
      try { symbols = readdirSync(join('data', 'journal', venue)); } catch { continue; }
      for (const s of symbols) out.push({ venue, symbol: symbolFromPath(s) });
    }
  } catch { /* nothing recorded yet */ }
  return out;
}

interface SymStat {
  venue: string;
  symbol: string;
  framesDays: number;
  framesBytes: number;
  tapeDays: number;
  tapeBytes: number;
  newestFrame: string | null;
  gaps: number;
  idMissing: number | null;
}

async function buildAll(cycle: number): Promise<SymStat[]> {
  const stats: SymStat[] = [];
  const t0 = today();
  const idScanDue = cycle % ID_SCAN_EVERY === 1;
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

  for (const { venue, symbol } of recordedPairs()) {
    await breathe();
    const dir = join('data', 'journal', venue, fsSymbol(symbol));
    let days: string[] = [];
    try { days = readdirSync(dir).map((f) => f.replace(/\.csv.*$/, '')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)); } catch { continue; }
    /* Closed days first, then today's partial refresh. */
    days.sort();
    let built = 0;
    let failed: string | null = null;
    for (const day of days) {
      if (day >= t0) continue;
      try {
        if (existsSync(journalDayPath(venue, symbol, day))) await compactTapeDay(venue, symbol, day);
        const r = await buildFramesDay(venue, symbol, day);
        if (r) built++;
      } catch (e) {
        failed = `${day}: ${(e as Error).message}`;
        break; // one bad day must not starve the rest of the roster
      }
    }
    try {
      await buildFramesDay(venue, symbol, t0, { partialThroughMs: Date.now() - 2_000 });
    } catch { /* today refreshes again next cycle */ }

    let idMissing: number | null = null;
    if (idScanDue && (venue === 'binance-um' || venue === 'binance-spot')
      && existsSync(journalDayPath(venue, symbol, yesterday))) {
      const r = await scanIdGaps(venue, symbol, yesterday).catch(() => null);
      idMissing = r ? r.missing : null;
    }

    const fd = framesDays(venue, symbol);
    const td = tapeDays(venue, symbol);
    stats.push({
      venue, symbol,
      framesDays: fd.length,
      framesBytes: fd.reduce((n, d) => n + d.bytes, 0),
      tapeDays: td.length,
      tapeBytes: td.reduce((n, d) => n + d.bytes, 0),
      newestFrame: fd.length ? fd[fd.length - 1]!.day : null,
      gaps: readGaps(venue, symbol).length,
      idMissing,
    });
    const note = built ? ` +${built} day(s)` : '';
    const warn = failed ? ` FAILED ${failed}` : (idMissing ? ` id-missing:${idMissing}` : '');
    if (note || warn) console.log(`[archive] ${venue}:${symbol}${note}${warn}`);
  }
  return stats;
}

function writeStatus(stats: SymStat[]): void {
  const disk = diskState();
  const body = {
    at: Date.now(),
    retention: { framesDays: Number(process.env.FRAMES_RETENTION_DAYS ?? 90), tapeDays: Number(process.env.TAPE_RETENTION_DAYS ?? 90) },
    disk: { totalBytes: disk.totalBytes, freeBytes: disk.freeBytes, freePct: Math.round(disk.freePct * 10) / 10, stop: disk.stop },
    totals: {
      symbols: stats.length,
      framesDays: stats.reduce((n, s) => n + s.framesDays, 0),
      framesBytes: stats.reduce((n, s) => n + s.framesBytes, 0),
      tapeDays: stats.reduce((n, s) => n + s.tapeDays, 0),
      tapeBytes: stats.reduce((n, s) => n + s.tapeBytes, 0),
      gaps: stats.reduce((n, s) => n + s.gaps, 0),
    },
    symbols: stats,
  };
  try {
    const tmp = `${STATUS_FILE}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(body));
    renameSync(tmp, STATUS_FILE);
  } catch (e) {
    console.warn(`[archive] status write failed: ${(e as Error).message}`);
  }
}

async function cycle(n: number): Promise<void> {
  const t0 = Date.now();
  const stats = await buildAll(n);
  sweepFrames();
  sweepTape();
  writeStatus(stats);
  const secs = Math.round((Date.now() - t0) / 1000);
  if (n % 12 === 0 || secs > 30) {
    console.log(`[archive] cycle ${n}: ${stats.length} datasets, ${secs}s, disk ${diskState().freePct.toFixed(1)}% free`);
  }
}

let running = false;
async function main(): Promise<void> {
  console.log(`[archive] recorder service up - building frames + tape every ${Math.round(BUILD_MS / 1000)}s`);
  let n = 0;
  const run = async () => {
    if (running) return; // a slow cycle must not stack on the timer
    running = true;
    try { await cycle(++n); } catch (e) { console.warn(`[archive] cycle failed: ${(e as Error).message}`); }
    running = false;
  };
  void run();
  const timer = setInterval(() => { void run(); }, BUILD_MS);
  timer.unref?.();
  process.once('SIGTERM', () => { clearInterval(timer); process.exit(0); });
  process.once('SIGINT', () => { clearInterval(timer); process.exit(0); });
}

void main();
