/**
 * Resumable, rate-limited backfill over a date range.
 *
 *   npm run backfill:range -- BTCUSD 2019-10-01 2026-08-17 [tick] [tfMinutes]
 *
 * Safe to kill and restart: completed days are skipped, and the CVD series resumes from the last
 * completed day's close. Days the venue does not publish are recorded as `absent` so they are not
 * retried forever - but a throttled 403 is never mistaken for absence (see util/http.ts).
 */
import { bybit } from '../venues/bybit.js';
import { bybitSpot } from '../venues/bybitSpot.js';
import { coinbaseHistory } from '../venues/coinbaseHistory.js';
import { binanceSpot, binanceUm, binanceCm } from '../venues/binance.js';
import { dateRange, type Venue } from '../venues/types.js';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { HttpGaveUp } from '../util/http.js';
import {
  loadManifest,
  saveManifest,
  writeDayBars,
  lastCompleted,
  datasetDir,
  type DatasetKey,
} from '../store/warehouse.js';

/** `npm run backfill:range -- [venue:]SYMBOL from to [tick] [tfMinutes]` */
const VENUES: Record<string, Venue> = {
  bybit,
  'bybit-spot': bybitSpot,
  coinbase: coinbaseHistory,
  'binance-spot': binanceSpot,
  'binance-um': binanceUm,
  'binance-cm': binanceCm,
};

const args = process.argv.slice(2);
const target = args[0] ?? 'BTCUSD';
const [venueKey, symbolPart] = target.includes(':') ? target.split(':') : ['bybit', target];
function requireVenue(key: string): Venue {
  const found = VENUES[key];
  if (!found) {
    console.error(`unknown venue "${key}". known: ${Object.keys(VENUES).join(', ')}`);
    process.exit(1);
  }
  return found;
}

const venue = requireVenue(venueKey!);
const SYMBOL = symbolPart!;
const START = args[1] ?? venue.archiveStart ?? '2019-10-01';
const END = args[2] ?? yesterday();
const TICK = Number(args[3] ?? 10);
const TF_MS = Number(args[4] ?? 15) * 60_000;

function yesterday(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const fmtInt = (n: number) => Math.round(n).toLocaleString();

async function main(): Promise<void> {
  const key: DatasetKey = { venue: venue.id, symbol: SYMBOL, tickSize: TICK, tfMs: TF_MS };
  const manifest = loadManifest(key);
  const all = dateRange(START, END);

  const resume = lastCompleted(manifest);
  let cvd = resume?.cvdClose ?? 0;

  const todo = all.filter((d) => !manifest.days[d]);
  console.log(`[backfill] ${venue.id}:${SYMBOL} tick=$${TICK} tf=${TF_MS / 60_000}m`);
  console.log(`[backfill] range ${START} -> ${END}: ${all.length} days, ${todo.length} to do`);
  if (resume) console.log(`[backfill] resuming after ${resume.date}, CVD ${fmtInt(cvd)}`);
  console.log(`[backfill] output ${datasetDir(key)}`);
  if (todo.length === 0) {
    console.log('[backfill] nothing to do');
    return;
  }

  // Days must be processed in order: CVD is cumulative, so a day cannot be aggregated before the
  // one before it has closed. The rate limiter provides the throughput control, not concurrency.
  let doneCount = 0;
  let absentCount = 0;
  let totalTrades = 0;
  const t0 = Date.now();

  for (const date of todo) {
    const acc = new FootprintAccumulator(TICK, TF_MS);
    const dayStart = Date.now();
    let trades: number | null;

    try {
      trades = await venue.streamDay!(SYMBOL, date, (t) => acc.add(t));
    } catch (e) {
      if (e instanceof HttpGaveUp) {
        // Do NOT record this as absent - that would permanently skip real data.
        console.error(`\n[backfill] STOPPING at ${date}: ${e.message}`);
        console.error('[backfill] progress is saved; re-run later to continue.');
        break;
      }
      throw e;
    }

    if (trades === null) {
      manifest.days[date] = {
        status: 'absent',
        trades: 0,
        bars: 0,
        cvdClose: cvd,
        writtenAt: new Date().toISOString(),
      };
      absentCount++;
      saveManifest(manifest);
      console.log(`  ${date}  not published`);
      continue;
    }

    const { bars, cvdClose } = acc.finish(cvd);
    cvd = cvdClose;
    writeDayBars(key, date, bars);
    manifest.days[date] = {
      status: 'done',
      trades,
      bars: bars.length,
      cvdClose,
      writtenAt: new Date().toISOString(),
    };
    saveManifest(manifest);

    doneCount++;
    totalTrades += trades;
    const secs = (Date.now() - dayStart) / 1000;
    console.log(
      `  ${date}  ${fmtInt(trades).padStart(12)} trades -> ${String(bars.length).padStart(3)} bars` +
        `  CVD ${fmtInt(cvd).padStart(14)}  ${secs.toFixed(1)}s`,
    );
  }

  const mins = (Date.now() - t0) / 60_000;
  console.log(
    `\n[backfill] ${doneCount} days written, ${absentCount} absent, ` +
      `${fmtInt(totalTrades)} trades, ${mins.toFixed(1)} min`,
  );
  const remaining = all.filter((d) => !manifest.days[d]).length;
  if (remaining) console.log(`[backfill] ${remaining} days still outstanding - re-run to continue`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
