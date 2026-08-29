/**
 * Hyperliquid history, as far back as the venue will go.
 *
 *   npx tsx src/cli/backfill-hl-candles.ts              every recorded hyperliquid symbol
 *   npx tsx src/cli/backfill-hl-candles.ts BTC xyz:TSLA just these
 *   npx tsx src/cli/backfill-hl-candles.ts --dry        say what it would write
 *
 * WHY THIS EXISTS, AND WHAT IT HONESTLY IS.
 *
 * Hyperliquid publishes no trade archive, so the footprint starts the day the recorder starts:
 * open Apple and there is today and nothing behind it, which reads as a broken instrument rather
 * than as a new one. What the venue DOES publish is `candleSnapshot` - OHLCV, capped at 5,000
 * bars a request. At one hour that is about seven months, on the HIP-3 equities as well as on the
 * core perps.
 *
 * A CANDLE IS NOT A FOOTPRINT AND THIS DOES NOT PRETEND OTHERWISE. There is no side split in the
 * data, so every bar it writes has NO CELLS, a delta of zero and no bid/ask totals. Open, high,
 * low, close, volume and trade count are real; everything a footprint adds is absent. Drawing an
 * even split would have been the alternative, and an invented ladder that looks measured is worse
 * than an empty one.
 *
 * SO IT GOES IN ITS OWN GRIDS - `t<tick>_1h`, `_15m`, `_5m` - beside the recorded `t<tick>_1m`,
 * rather than into it. Two reasons, and the second is the load-bearing one:
 *
 *   1. It fits. The warehouse's base grid for these symbols is one minute, and an hourly bar cannot
 *      be stored in a one-minute grid without lying about what a bar is. The reader already picks
 *      the best dataset per day and rolls up from it, so the candle grids answer the months behind
 *      us while the minute grid answers everything for the days actually recorded.
 *   2. It cannot contaminate the footprint. A cell-less bar written into the minute grid would sit
 *      in the same file as measured ones and be indistinguishable from a minute in which nothing
 *      traded. In its own grid it is separable, deletable, and re-derivable.
 *
 * Days the recorder has already folded are NEVER overwritten - the tape is the better record of
 * any day it covers.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { writeDayBars, loadManifest, saveManifest, type DatasetKey } from '../store/warehouse.js';
import { fsSymbol, symbolFromPath } from '../util/symbolPath.js';
import { fetchHlCandles } from '../venues/hyperliquid.js';
import type { FootprintBar } from '../types.js';

const DRY = process.argv.includes('--dry');
const ONLY = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const HOUR_MS = 3_600_000;

/* THREE GRIDS, BECAUSE THE CAP IS BARS AND NOT TIME.
 *
 * `candleSnapshot` answers with at most 5,000 bars whatever interval is asked for, so the reach of
 * a request is the interval times five thousand: about seven months at an hour, seven weeks at
 * fifteen minutes, seventeen days at five. Asking only for hours would have given the longest
 * history and left the timeframes people actually trade on - five and fifteen minutes - with
 * nothing behind the recording start, because a coarse grid cannot be rolled DOWN.
 *
 * Each interval is its own dataset, which is what the reader already expects: it picks the finest
 * grid that can serve the requested timeframe, per day, and stitches the window together. So a
 * 5m chart gets seventeen days, a 15m chart seven weeks, and a 1h chart seven months - each from
 * the grid that can actually answer it.
 *
 * One minute is deliberately NOT here. It reaches three and a half days, which is inside the
 * recorded window already, and writing cell-less bars into the minute grid is the one thing this
 * must not do - see the memo at the top. */
const INTERVALS: Array<{ interval: string; tfMs: number }> = [
  { interval: '1h', tfMs: HOUR_MS },
  { interval: '15m', tfMs: 15 * 60_000 },
  { interval: '5m', tfMs: 5 * 60_000 },
];

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Every hyperliquid symbol this install records, with the tick its minute grid was built on. */
function recorded(): Array<{ symbol: string; tick: number }> {
  const root = join('data', 'bars', 'hyperliquid');
  if (!existsSync(root)) return [];
  const out: Array<{ symbol: string; tick: number }> = [];
  for (const dir of readdirSync(root)) {
    const symbol = symbolFromPath(dir);
    if (ONLY.length && !ONLY.includes(symbol)) continue;
    const grids = readdirSync(join(root, dir));
    const minute = grids.find((g) => /^t[\d.]+_1m$/.test(g));
    if (!minute) continue;
    const tick = Number(/^t([\d.]+)_1m$/.exec(minute)![1]);
    if (tick > 0) out.push({ symbol, tick });
  }
  return out;
}

async function oneGrid(
  symbol: string, tick: number, interval: string, tfMs: number,
): Promise<{ days: number; bars: number }> {
  const key: DatasetKey = { venue: 'hyperliquid', symbol, tickSize: tick, tfMs };
  const manifest = loadManifest(key);

  /* NOTHING TO ADD MEANS NOTHING TO ASK FOR.
   *
   * This used to fetch first and check the manifest after, so a second run - the one that picks up
   * whatever the venue rate-limited on the first - spent nine hundred and sixty requests to write
   * almost nothing, and took as long as the run that did the work. Today is never written, so the
   * newest day this can own is yesterday: if yesterday is already stored there is no window left
   * to fill, and the whole symbol-interval is skipped without a request. That is what makes a
   * re-run cheap enough to be worth scheduling. */
  const yesterday = utcDay(Date.now() - 86_400_000);
  if (manifest.days[yesterday]?.status === 'done') return { days: 0, bars: 0 };

  /* startTime 0 asks for everything; the venue answers with its 5,000-bar cap, newest-anchored. */
  const rows = await fetchHlCandles(symbol, interval, 0, Date.now());
  if (!rows.length) return { days: 0, bars: 0 };

  const byDay = new Map<string, FootprintBar[]>();
  for (const r of rows) {
    const timeStart = Number(r.t);
    const close = Number(r.c);
    if (!Number.isFinite(timeStart) || !Number.isFinite(close)) continue;
    const volume = Number(r.v);
    byDay.set(utcDay(timeStart), byDay.get(utcDay(timeStart)) ?? []);
    byDay.get(utcDay(timeStart))!.push({
      timeStart,
      timeEnd: Number(r.T) || timeStart + tfMs,
      open: Number(r.o),
      high: Number(r.h),
      low: Number(r.l),
      close,
      /* No cells, no split, no invented middle. See the memo at the top of this file. */
      cells: [],
      totalBid: 0,
      totalAsk: 0,
      delta: 0,
      volume: Number.isFinite(volume) ? volume : 0,
      trades: Number(r.n) || 0,
      poc: close,
      cvdClose: 0,
    });
  }

  /* TODAY IS LEFT ALONE, always: it is still being recorded, and a candle day file for it would
     be a half-day snapshot that never updates. Yesterday and back is settled history. */
  const today = utcDay(Date.now());
  let days = 0;
  let bars = 0;
  for (const [date, dayBars] of [...byDay.entries()].sort()) {
    if (date >= today) continue;
    if (manifest.days[date]?.status === 'done') continue;
    /* And never over a day the TAPE covers - measured prints beat inferred candles every time. */
    if (existsSync(join('data', 'bars', 'hyperliquid', fsSymbol(symbol), `t${tick}_1m`, `${date}.ndjson`))) continue;
    dayBars.sort((a, b) => a.timeStart - b.timeStart);
    days++;
    bars += dayBars.length;
    if (DRY) continue;
    writeDayBars(key, date, dayBars);
    manifest.days[date] = {
      status: 'done',
      trades: dayBars.reduce((n, b) => n + b.trades, 0),
      bars: dayBars.length,
      cvdClose: 0,
      writtenAt: new Date().toISOString(),
    };
  }
  if (!DRY && days) saveManifest(manifest);
  return { days, bars };
}

async function one(symbol: string, tick: number): Promise<{ days: number; bars: number }> {
  let days = 0;
  let bars = 0;
  for (const { interval, tfMs } of INTERVALS) {
    const r = await oneGrid(symbol, tick, interval, tfMs);
    days += r.days;
    bars += r.bars;
  }
  return { days, bars };
}

async function main(): Promise<void> {
  const list = recorded();
  if (!list.length) {
    console.log('[hl-candles] no recorded hyperliquid symbols - nothing to backfill');
    return;
  }
  console.log(`[hl-candles] ${list.length} symbol(s)${DRY ? ' (dry run)' : ''}`);
  let totalDays = 0;
  let totalBars = 0;
  let failed = 0;
  for (const { symbol, tick } of list) {
    try {
      const r = await one(symbol, tick);
      totalDays += r.days;
      totalBars += r.bars;
      if (r.days) console.log(`  ${symbol.padEnd(16)} ${String(r.days).padStart(4)} days  ${String(r.bars).padStart(6)} bars`);
    } catch (e) {
      failed++;
      console.warn(`  ${symbol.padEnd(16)} FAILED: ${(e as Error).message}`);
    }
  }
  console.log(`[hl-candles] ${totalDays.toLocaleString()} days, ${totalBars.toLocaleString()} bars`
    + `${failed ? `, ${failed} symbol(s) failed` : ''}`);
}

await main();
