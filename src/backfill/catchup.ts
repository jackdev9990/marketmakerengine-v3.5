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

const BARS_ROOT = join('data', 'bars');

interface Grid {
  venueId: string;
  symbol: string;
  tick: number;
  tfMs: number;
  newest: string;
}

const tfLabelToMs = (n: number, unit: string) => (unit === 'h' ? n * 3_600_000 : n * 60_000);

export function listGrids(): Grid[] {
  const out: Grid[] = [];
  if (!existsSync(BARS_ROOT)) return out;
  for (const venueId of readdirSync(BARS_ROOT)) {
    if (!VENUES[venueId]) continue; // only grids we know how to fetch
    const vDir = join(BARS_ROOT, venueId);
    if (!statSync(vDir).isDirectory()) continue;
    for (const symbol of readdirSync(vDir)) {
      const sDir = join(vDir, symbol);
      if (!statSync(sDir).isDirectory()) continue;
      for (const gridName of readdirSync(sDir)) {
        const m = /^t([0-9.]+)_(\d+)([mh])$/.exec(gridName);
        if (!m) continue;
        const dir = join(sDir, gridName);
        const days = readdirSync(dir).filter((f) => f.endsWith('.ndjson')).sort();
        if (!days.length) continue;
        out.push({
          venueId,
          symbol,
          tick: Number(m[1]),
          tfMs: tfLabelToMs(Number(m[2]), m[3]!),
          newest: days[days.length - 1]!.slice(0, -7),
        });
      }
    }
  }
  return out;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Fill every grid forward to yesterday. Returns how many days were written. */
export async function catchUp(log: (m: string) => void = console.log): Promise<number> {
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const to = iso(yesterday);

  let written = 0;
  for (const g of listGrids()) {
    if (g.newest >= to) continue;
    const from = new Date(`${g.newest}T00:00:00Z`);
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
