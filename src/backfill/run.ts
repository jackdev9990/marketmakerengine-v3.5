/**
 * Reusable backfill, shared by the CLI and the on-demand fetch endpoint.
 *
 * Days are processed in order because CVD is cumulative, and each day is written atomically with a
 * manifest entry, so a killed run resumes rather than restarting.
 */
import { bybit } from '../venues/bybit.js';
import { bybitSpot } from '../venues/bybitSpot.js';
import { coinbaseHistory } from '../venues/coinbaseHistory.js';
import { binanceSpot, binanceUm, binanceCm } from '../venues/binance.js';
import { dateRange, type Venue } from '../venues/types.js';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { HttpGaveUp } from '../util/http.js';
import { loadManifest, saveManifest, writeDayBars, lastCompleted, type DatasetKey } from '../store/warehouse.js';

export const VENUES: Record<string, Venue> = {
  bybit,
  'bybit-spot': bybitSpot,
  coinbase: coinbaseHistory,
  'binance-spot': binanceSpot,
  'binance-um': binanceUm,
  'binance-cm': binanceCm,
};

export interface BackfillOptions {
  venueId: string;
  symbol: string;
  from: string;
  to: string;
  tickSize: number;
  tfMs: number;
  /** Called after every day, for progress reporting. */
  onDay?: (info: { date: string; trades: number | null; bars: number; done: number; total: number }) => void;
  signal?: AbortSignal;
}

export interface BackfillResult {
  written: number;
  absent: number;
  trades: number;
  stoppedEarly: boolean;
  reason?: string;
}

export async function backfillRange(opts: BackfillOptions): Promise<BackfillResult> {
  const venue = VENUES[opts.venueId];
  if (!venue) throw new Error(`unknown venue "${opts.venueId}"`);
  if (!venue.streamDay) throw new Error(`venue "${opts.venueId}" has no bulk archive`);

  const key: DatasetKey = {
    venue: venue.id,
    symbol: opts.symbol,
    tickSize: opts.tickSize,
    tfMs: opts.tfMs,
  };
  const manifest = loadManifest(key);
  const all = dateRange(opts.from, opts.to);
  const todo = all.filter((d) => !manifest.days[d]);
  let cvd = lastCompleted(manifest)?.cvdClose ?? 0;

  const out: BackfillResult = { written: 0, absent: 0, trades: 0, stoppedEarly: false };
  let done = 0;

  for (const date of todo) {
    if (opts.signal?.aborted) {
      out.stoppedEarly = true;
      out.reason = 'aborted';
      break;
    }
    const acc = new FootprintAccumulator(opts.tickSize, opts.tfMs);
    let trades: number | null;
    try {
      trades = await venue.streamDay(opts.symbol, date, (t) => acc.add(t));
    } catch (e) {
      if (e instanceof HttpGaveUp) {
        // never record this as absent: that would permanently skip real data
        out.stoppedEarly = true;
        out.reason = e.message;
        break;
      }
      throw e;
    }

    if (trades === null) {
      manifest.days[date] = { status: 'absent', trades: 0, bars: 0, cvdClose: cvd, writtenAt: new Date().toISOString() };
      out.absent++;
      saveManifest(manifest);
      opts.onDay?.({ date, trades: null, bars: 0, done: ++done, total: todo.length });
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
    out.written++;
    out.trades += trades;
    opts.onDay?.({ date, trades, bars: bars.length, done: ++done, total: todo.length });
  }

  return out;
}
