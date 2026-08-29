/**
 * Fill the minutes today's tape missed, from the venue's own candles.
 *
 * WHY THIS EXISTS. The recorder writes what it hears. When it is not listening - the machine
 * slept, the process was restarted, the socket dropped and took a while to notice - those minutes
 * are simply absent, and the day's high and low become the high and low of whatever survived. On
 * 2026-08-23 an hour went missing and the day's high came out $41 under the venue's, which is the
 * kind of error that looks like a rounding difference and is not.
 *
 * The daily trade archive repairs it properly, cells and all, but it is published roughly a day
 * after the day closes. Until then the venue's kline endpoint has those same minutes, and a
 * candle is enough for the four levels that matter most: a period's open, high, low and close are
 * extremes and endpoints, not distributions.
 *
 * WHAT IT DELIBERATELY DOES NOT DO. A candle says a minute traded between two prices; it does not
 * say where within that range the volume sat. Spreading it across the range would produce a POC
 * and a value area computed partly from a guess, reported with the same confidence as the rest.
 * So a filled bar carries NO CELLS: the extremes become exact, and the profile is built from the
 * minutes that have real trades behind them. A number this tool cannot know is a number it does
 * not print.
 *
 * The fill is also DELIBERATELY TEMPORARY. importTrades merges the tape over whatever is held, and
 * the tape has nothing here, so these survive the next journal import; the archive backfill
 * overwrites the whole day the moment it is published. Provisional now, authoritative tomorrow,
 * and nothing to undo in between.
 */
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { FootprintBar } from '../types.js';
import { datasetKeysFor, readDayFile } from '../ingest/importTape.js';
import { writeDayBars, loadManifest, type DatasetKey } from '../store/warehouse.js';
import { symbolFromPath } from '../util/symbolPath.js';

const MINUTE = 60_000;

/** Where a venue's one-minute candles come from, and how many it will hand over at once.
 *
 * The repair was written for the only venue with a live feed and hard-coded to it, which meant a
 * second feed would inherit the recorder's holes and none of its healing. `interval` and the row
 * shape differ per venue; the columns happen to line up (time, o, h, l, c, v) on both. */
const KLINES: Record<string, { limit: number; url: (symbol: string, from: number, to: number, limit: number) => string }> = {
  bybit: {
    limit: 1000,
    url: (symbol, from, to, limit) =>
      `https://api.bybit.com/v5/market/kline?category=${symbol.endsWith('USDT') ? 'linear' : 'inverse'}`
      + `&symbol=${symbol}&interval=1&start=${from}&end=${to - 1}&limit=${limit}`,
  },
  'binance-um': {
    limit: 1500,
    url: (symbol, from, to, limit) =>
      `https://fapi.binance.com/fapi/v1/klines?symbol=${symbol}&interval=1m`
      + `&startTime=${from}&endTime=${to - 1}&limit=${limit}`,
  },
  'binance-spot': {
    limit: 1000,
    url: (symbol, from, to, limit) =>
      `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=1m`
      + `&startTime=${from}&endTime=${to - 1}&limit=${limit}`,
  },
  'bybit-spot': {
    limit: 1000,
    url: (symbol, from, to, limit) =>
      `https://api.bybit.com/v5/market/kline?category=spot&symbol=${symbol}`
      + `&interval=1&start=${from}&end=${to - 1}&limit=${limit}`,
  },
  /* Coinbase counts BACKWARDS from `end` and caps a response at 300 candles, so the window is
     walked in 300-minute steps like everyone else's; `granularity` is in seconds, not minutes. */
  coinbase: {
    limit: 300,
    url: (symbol, from, to) =>
      `https://api.exchange.coinbase.com/products/${symbol}/candles?granularity=60`
      + `&start=${new Date(from).toISOString()}&end=${new Date(to - 1).toISOString()}`,
  },
};

export interface GapFillResult {
  symbol: string;
  date: string;
  /** minutes that had no bar and now do */
  filled: number;
  /** minutes still missing - the venue had no candle either, so nothing traded */
  empty: number;
}

interface Candle {
  t: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** One-minute candles over [from, to), oldest first. */
async function klines(venue: string, symbol: string, from: number, to: number): Promise<Candle[]> {
  const src = KLINES[venue];
  if (!src) return [];
  const out: Candle[] = [];
  let cursor = from;
  while (cursor < to) {
    const end = Math.min(to, cursor + src.limit * MINUTE);
    const res = await fetch(src.url(symbol, cursor, end, src.limit), { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`kline ${res.status}`);
    const body: unknown = await res.json();
    /* Bybit wraps its rows, Binance answers the array itself. */
    const list = (Array.isArray(body)
      ? (body as unknown[][])
      : ((body as { result?: { list?: string[][] } }).result?.list ?? [])) as Array<Array<string | number>>;
    if (!list.length) break;
    for (const r of list) {
      /* Coinbase is the odd one out twice over: its stamp is in SECONDS, and its columns are
         [time, low, high, open, close, volume] rather than everyone else's
         [time, open, high, low, close, volume]. Reading it positionally like the others swaps
         every open with every low, which produces candles that are plausible and wrong. */
      const cb = venue === 'coinbase';
      const t = cb ? Number(r[0]) * 1000 : Number(r[0]);
      if (!Number.isFinite(t) || t < from || t >= to) continue;
      if (cb) {
        out.push({
          t,
          open: Number(r[3]),
          high: Number(r[2]),
          low: Number(r[1]),
          close: Number(r[4]),
          volume: Number(r[5]),
        });
        continue;
      }
      out.push({
        t,
        open: Number(r[1]),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[5]),
      });
    }
    cursor = end;
  }
  out.sort((a, b) => a.t - b.t);
  return out.filter((c) => Number.isFinite(c.open) && Number.isFinite(c.high));
}

/** Roll a run of one-minute candles into one bar of the grid's own timeframe. */
function toBar(group: Candle[], tfMs: number): FootprintBar {
  const start = Math.floor(group[0]!.t / tfMs) * tfMs;
  let high = -Infinity;
  let low = Infinity;
  let volume = 0;
  for (const c of group) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
    volume += c.volume;
  }
  return {
    timeStart: start,
    timeEnd: start + tfMs,
    open: group[0]!.open,
    high,
    low,
    close: group[group.length - 1]!.close,
    /* EMPTY, and that is the point - see the header. A candle carries no distribution, so this
       bar contributes its extremes to a period's high and low and nothing at all to its profile. */
    cells: [],
    /* No side split exists in a candle, so neither is claimed: an even split would put a delta of
       zero on every filled bar and read as measured rather than absent. */
    totalBid: 0,
    totalAsk: 0,
    delta: 0,
    volume: Number.isFinite(volume) ? volume : 0,
    trades: 0,
    poc: group[group.length - 1]!.close,
    cvdClose: 0,
    /* Says what it is, so nothing downstream asks it for a number it cannot support. */
    src: 'candle',
  };
}

/**
 * Repair one day of one symbol.
 *
 * Only INTERIOR gaps are filled - between the first and last minute the recorder actually has.
 * A day that began recording at 10:00 is not missing the morning, it simply does not reach it,
 * and inventing bars before the record starts would claim coverage nobody has. The tail is left
 * alone for the same reason: the minute now in progress is not a gap.
 */
export async function fillGaps(venue: string, symbol: string, date: string): Promise<GapFillResult> {
  const out: GapFillResult = { symbol, date, filled: 0, empty: 0 };
  if (!KLINES[venue]) return out;
  const keys = datasetKeysFor(venue, symbol);
  if (!keys.length) return out;

  /* The finest grid on disk decides WHERE the holes are; the coarser ones are repaired from the
     same candles, so every grid tells the same story about the same minutes. */
  const finest = keys.reduce((a, b) => (b.tfMs < a.tfMs ? b : a));
  if (loadManifest(finest).days[date]?.status === 'done') return out;   // the archive already has it

  const held = readDayFile(finest, date);
  if (held.size < 2) return out;
  const times = [...held.keys()].sort((a, b) => a - b);
  const first = times[0]!;
  const last = times[times.length - 1]!;
  if (finest.tfMs > MINUTE * 5) return out;                            // too coarse to locate an hour

  const missing: number[] = [];
  for (let t = first; t < last; t += finest.tfMs) if (!held.has(t)) missing.push(t);
  if (!missing.length) return out;

  const candles = await klines(venue, symbol, missing[0]!, missing[missing.length - 1]! + finest.tfMs);
  if (!candles.length) return out;

  const wanted = new Set(missing);
  const usable = candles.filter((c) => wanted.has(Math.floor(c.t / finest.tfMs) * finest.tfMs));
  if (!usable.length) return out;

  for (const key of keys) {
    const byBucket = new Map<number, Candle[]>();
    for (const c of usable) {
      const bucket = Math.floor(c.t / key.tfMs) * key.tfMs;
      const g = byBucket.get(bucket);
      if (g) g.push(c);
      else byBucket.set(bucket, [c]);
    }
    const dayHeld = readDayFile(key, date);
    let wrote = 0;
    for (const [bucket, group] of byBucket) {
      /* A bucket the recorder already has stays. A coarse grid's bucket can be half-recorded and
         half-missing, and a candle-built replacement would throw away real cells to fix a hole in
         part of it - strictly worse than the partial bar already there. */
      if (dayHeld.has(bucket)) continue;
      dayHeld.set(bucket, toBar(group.sort((a, b) => a.t - b.t), key.tfMs));
      wrote++;
    }
    if (!wrote) continue;
    writeDayBars(key, date, [...dayHeld.values()].sort((a, b) => a.timeStart - b.timeStart));
    if (key === finest) out.filled = wrote;
  }
  out.empty = missing.length - usable.length;
  return out;
}

/** Every symbol with a dataset on disk, for the scheduled sweep. */
function recorded(venue: string): string[] {
  const root = join('data', 'bars', venue);
  if (!existsSync(root)) return [];
  return readdirSync(root).map(symbolFromPath);
}

/**
 * Sweep today and yesterday for every recorded symbol.
 *
 * Yesterday as well as today, because a gap in the last minutes before midnight is only visible
 * once the day has a later bar to be interior to - and yesterday's archive has usually not landed
 * yet either, so this is still the best available answer for it.
 */
export async function fillRecentGaps(
  venue = 'bybit',
  log: (m: string) => void = console.log,
): Promise<number> {
  const days = [new Date(Date.now() - 86_400_000), new Date()].map((d) => d.toISOString().slice(0, 10));
  let total = 0;
  for (const symbol of recorded(venue)) {
    for (const date of days) {
      try {
        const r = await fillGaps(venue, symbol, date);
        if (r.filled) {
          log(`[gapfill] ${venue}:${symbol} ${date}  +${r.filled} minute(s) from the venue's candles`
            + (r.empty ? `, ${r.empty} the venue had none for either` : ''));
          total += r.filled;
        }
      } catch (e) {
        log(`[gapfill] ${venue}:${symbol} ${date} failed: ${(e as Error).message}`);
      }
    }
  }
  return total;
}

/** Run shortly after boot, then hourly, alongside the archive catch-up. */
export function scheduleGapFill(intervalMs = 3_600_000): void {
  const run = () => {
    for (const venue of Object.keys(KLINES)) {
      fillRecentGaps(venue).catch((e) => console.error('[gapfill]', e));
    }
  };
  setTimeout(run, 45_000);
  setInterval(run, intervalMs);
}

export type { DatasetKey };
