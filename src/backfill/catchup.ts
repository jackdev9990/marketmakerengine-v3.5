/**
 * Keep the archive current without anyone remembering to run a command.
 *
 * Venues publish a day's file roughly a day after it closes, so a chart that was correct yesterday
 * silently develops a hole overnight - which is exactly the "my numbers do not match Exocharts"
 * failure, and it is invisible because the chart still renders.
 *
 * This walks every dataset already on disk, works out which days are now published but missing,
 * and fills them. It reuses each dataset's own tick and timeframe, so it maintains whatever grids
 * exist rather than inventing new ones.
 */
import { readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { backfillRange, VENUES } from './run.js';
import { loadManifest, saveManifest } from '../store/warehouse.js';
import { symbolFromPath } from '../util/symbolPath.js';

const BARS_ROOT = join('data', 'bars');

interface Grid {
  venueId: string;
  symbol: string;
  tick: number;
  tfMs: number;
  /** newest day file on disk, whoever wrote it */
  newest: string;
  /** newest day the ARCHIVE has actually delivered - the only one that means "complete" */
  newestArchived: string;
}

const tfLabelToMs = (n: number, unit: string) => (unit === 'h' ? n * 3_600_000 : n * 60_000);

export function listGrids(): Grid[] {
  const out: Grid[] = [];
  if (!existsSync(BARS_ROOT)) return out;
  for (const venueId of readdirSync(BARS_ROOT)) {
    if (!VENUES[venueId]) continue; // only grids we know how to fetch
    const vDir = join(BARS_ROOT, venueId);
    if (!statSync(vDir).isDirectory()) continue;
    for (const dirName of readdirSync(vDir)) {
      const symbol = symbolFromPath(dirName);
      const sDir = join(vDir, dirName);
      if (!statSync(sDir).isDirectory()) continue;
      for (const gridName of readdirSync(sDir)) {
        const m = /^t([0-9.]+)_(\d+)([mh])$/.exec(gridName);
        if (!m) continue;
        const dir = join(sDir, gridName);
        const days = readdirSync(dir).filter((f) => f.endsWith('.ndjson')).sort();
        if (!days.length) continue;
        const tick = Number(m[1]);
        const tfMs = tfLabelToMs(Number(m[2]), m[3]!);
        /* A DAY FILE IS NOT A BACKFILLED DAY.
         *
         * The live recorder writes into these same directories, so the moment the tape has run
         * for a minute past midnight there is a file for today - and reading "newest" off the
         * file listing told this job the archive was already current. It then had nothing to do,
         * for days on end, while every one of those days held only what the recorder happened to
         * be awake for. Five days of a chart were live-capture only, one of them missing its
         * first nine hours, and the levels computed off them were wrong by a thousand dollars
         * against the venue's own numbers.
         *
         * The manifest is the archive's own record and nothing else writes it. That is what
         * "up to date" has to be measured against. */
        const manifest = loadManifest({ venue: venueId, symbol, tickSize: tick, tfMs });
        const archived = Object.keys(manifest.days).sort();
        out.push({
          venueId,
          symbol,
          tick,
          tfMs,
          newest: days[days.length - 1]!.slice(0, -7),
          newestArchived: archived.length ? archived[archived.length - 1]! : '',
        });
      }
    }
  }
  return out;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/* How long a day may stay marked "not published" before it is asked about again.
 *
 * A venue publishes a day roughly a day after it closes, so catching up at the wrong hour gets a
 * 404 - and that was written into the manifest as `absent`, which means "this day does not exist"
 * and is never retried. One badly timed run permanently blanked a day that the archive published
 * an hour later. Recent absences are treated as "not yet"; old ones are believed, because a day
 * the venue really never published stays unpublished. */
const ABSENT_RETRY_DAYS = 8;

/**
 * Forget recent "not published" marks so they are asked about again.
 *
 * @returns how many days were released back for retry
 */
function retryRecentAbsences(g: Grid, todayIso: string): number {
  const key = { venue: g.venueId, symbol: g.symbol, tickSize: g.tick, tfMs: g.tfMs };
  const manifest = loadManifest(key);
  const floor = new Date(`${todayIso}T00:00:00Z`);
  floor.setUTCDate(floor.getUTCDate() - ABSENT_RETRY_DAYS);
  const floorIso = iso(floor);
  let released = 0;
  for (const [date, rec] of Object.entries(manifest.days)) {
    if (rec.status === 'absent' && date >= floorIso) {
      delete manifest.days[date];
      released++;
    }
  }
  if (released) saveManifest(manifest);
  return released;
}

/** Fill every grid forward to yesterday. Returns how many days were written. */
export async function catchUp(log: (m: string) => void = console.log): Promise<number> {
  const today = iso(new Date());
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const to = iso(yesterday);

  let written = 0;
  for (const g of listGrids()) {
    const released = retryRecentAbsences(g, today);
    if (released) log(`[catchup] ${g.venueId}:${g.symbol} $${g.tick}/${g.tfMs / 60_000}m  ${released} day(s) re-queued after a "not published" mark`);

    /* Measured against the ARCHIVE, not against the newest file - see listGrids. A grid whose
       manifest has never been written starts from its oldest day file, since that is the first
       day anyone cared about for this instrument. */
    const base = g.newestArchived || (() => {
      const d = new Date(`${g.newest}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 1);
      return iso(d);
    })();
    if (base >= to) continue;
    const from = new Date(`${base}T00:00:00Z`);
    from.setUTCDate(from.getUTCDate() + 1);
    const fromIso = iso(from);
    if (fromIso > to) continue;

    try {
      const r = await backfillRange({
        venueId: g.venueId,
        symbol: g.symbol,
        from: fromIso,
        to,
        tickSize: g.tick,
        tfMs: g.tfMs,
      });
      if (r.written || r.absent) {
        log(
          `[catchup] ${g.venueId}:${g.symbol} $${g.tick}/${g.tfMs / 60_000}m  ` +
            `${fromIso}..${to}  +${r.written} days` +
            (r.absent ? `, ${r.absent} not published` : '') +
            (r.stoppedEarly ? `  (stopped: ${r.reason})` : ''),
        );
      }
      written += r.written;
    } catch (e) {
      log(`[catchup] ${g.venueId}:${g.symbol} failed: ${(e as Error).message}`);
    }
  }
  return written;
}

/** Run once at boot, then on an interval. Venues publish once a day; hourly is plenty. */
export function scheduleCatchUp(intervalMs = 3_600_000): void {
  const run = () => {
    catchUp().catch((e) => console.error('[catchup]', e));
  };
  setTimeout(run, 15_000); // let the server finish starting first
  setInterval(run, intervalMs);
}
