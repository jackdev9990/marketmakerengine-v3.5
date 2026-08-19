/* Non-time bars: range, volume, tick, delta and renko.
 *
 * These are all the same idea - accumulate until a condition trips, then close the bar - so they
 * share one builder and differ only in the predicate.
 *
 * THE HONEST LIMITATION, stated once here because everything downstream inherits it:
 *
 *   These are built by merging BASE BARS, not by replaying the trade tape. The finest base grid
 *   stored is 1 minute, so a bar closes at the first base bar whose inclusion trips the threshold.
 *   That makes every bar "at least N" rather than "exactly N", and a single 1m bar that on its own
 *   exceeds the threshold becomes one bar rather than several.
 *
 *   For volume, tick and delta bars on liquid instruments this is close enough to be useful: the
 *   overshoot is bounded by one minute of activity. For RANGE bars in a fast market it is not -
 *   a minute that travels 200 dollars cannot be split into four 50-dollar bars after the fact.
 *
 *   Exact non-time bars need the raw tape at query time. That is a different pipeline, and
 *   pretending otherwise by smoothing the overshoot would produce bars that look right and are
 *   not. The API reports the overshoot so the client can say so rather than imply precision it
 *   does not have.
 *
 * Merging footprint cells is exact regardless, because cells are sums.
 */

import type { FootprintBar, FootprintCell } from '../types.js';

export type BarType = 'time' | 'range' | 'volume' | 'tick' | 'delta' | 'renko';

export const NON_TIME_TYPES: BarType[] = ['range', 'volume', 'tick', 'delta', 'renko'];

export interface BuildSpec {
  type: BarType;
  /** Threshold: price distance for range/renko, volume for volume, count for tick, size for delta. */
  param: number;
}

/** Merge a run of consecutive bars into one. Cells are summed by price level. */
function merge(run: readonly FootprintBar[]): FootprintBar {
  const first = run[0]!;
  const last = run[run.length - 1]!;

  const byPrice = new Map<number, FootprintCell>();
  let totalBid = 0;
  let totalAsk = 0;
  let trades = 0;
  let high = -Infinity;
  let low = Infinity;

  for (const b of run) {
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
    totalBid += b.totalBid;
    totalAsk += b.totalAsk;
    trades += b.trades;
    for (const c of b.cells) {
      const at = byPrice.get(c.price);
      if (at) {
        at.bidVol += c.bidVol;
        at.askVol += c.askVol;
        at.delta = at.askVol - at.bidVol;
        at.trades += c.trades;
      } else {
        byPrice.set(c.price, { ...c });
      }
    }
  }

  const cells = [...byPrice.values()].sort((a, b) => b.price - a.price);
  let poc = first.close;
  let best = -1;
  for (const c of cells) {
    const v = c.bidVol + c.askVol;
    if (v > best) {
      best = v;
      poc = c.price;
    }
  }

  return {
    timeStart: first.timeStart,
    timeEnd: last.timeEnd,
    open: first.open,
    high,
    low,
    close: last.close,
    cells,
    totalBid,
    totalAsk,
    delta: totalAsk - totalBid,
    volume: totalBid + totalAsk,
    trades,
    poc,
    cvdClose: last.cvdClose,
  };
}

/** Has this run tripped the threshold for `type`? */
function tripped(run: readonly FootprintBar[], spec: BuildSpec): boolean {
  const { type, param } = spec;
  if (!(param > 0)) return true; // a zero threshold would loop forever; one base bar per bar

  let vol = 0;
  let trades = 0;
  let delta = 0;
  let high = -Infinity;
  let low = Infinity;
  for (const b of run) {
    vol += b.volume;
    trades += b.trades;
    delta += b.delta;
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
  }

  switch (type) {
    case 'range':
    case 'renko':
      return high - low >= param;
    case 'volume':
      return vol >= param;
    case 'tick':
      return trades >= param;
    case 'delta':
      // magnitude: a bar closes on conviction in EITHER direction
      return Math.abs(delta) >= param;
    default:
      return true;
  }
}

export interface BuildResult {
  bars: FootprintBar[];
  /** Largest overshoot past the threshold, as a fraction. 0.4 means one bar ran 40% over. */
  worstOvershoot: number;
}

/**
 * Build non-time bars by merging consecutive base bars.
 *
 * Bars are emitted in order and the trailing partial run is KEPT rather than dropped: it is the
 * bar currently forming, and discarding it would make the newest price invisible until the
 * threshold happened to trip.
 */
export function buildBars(base: readonly FootprintBar[], spec: BuildSpec): BuildResult {
  if (spec.type === 'time' || !base.length) return { bars: [...base], worstOvershoot: 0 };

  const out: FootprintBar[] = [];
  let run: FootprintBar[] = [];
  let worst = 0;

  const measure = (r: readonly FootprintBar[]): number => {
    switch (spec.type) {
      case 'range':
      case 'renko': {
        let hi = -Infinity;
        let lo = Infinity;
        for (const b of r) {
          if (b.high > hi) hi = b.high;
          if (b.low < lo) lo = b.low;
        }
        return hi - lo;
      }
      case 'volume': return r.reduce((a, b) => a + b.volume, 0);
      case 'tick': return r.reduce((a, b) => a + b.trades, 0);
      case 'delta': return Math.abs(r.reduce((a, b) => a + b.delta, 0));
      default: return 0;
    }
  };

  for (const b of base) {
    run.push(b);
    if (tripped(run, spec)) {
      const over = spec.param > 0 ? measure(run) / spec.param - 1 : 0;
      if (over > worst) worst = over;
      out.push(merge(run));
      run = [];
    }
  }
  // the forming bar: kept, so the newest price is always on screen
  if (run.length) out.push(merge(run));

  /* CVD is a running total, so it has to be recomputed over the NEW bar boundaries rather than
     inherited from the base bars - the last base bar's running value is only correct if the merge
     happened to end where it ended. */
  let cvd = 0;
  for (const b of out) {
    cvd += b.delta;
    b.cvdClose = cvd;
  }

  return { bars: out, worstOvershoot: worst };
}

/**
 * A sensible default threshold for an instrument, so switching to a bar type produces a readable
 * chart rather than one bar or ten thousand.
 *
 * Derived from the data actually loaded rather than hardcoded per symbol: the median base bar is
 * a decent unit of "one minute of this instrument", and aiming at roughly 12 base bars per built
 * bar lands in the range people actually trade.
 */
export function suggestParam(base: readonly FootprintBar[], type: BarType): number {
  if (!base.length || type === 'time') return 0;
  const TARGET = 12;

  const med = (xs: number[]): number => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)]!;
  };

  /* Volume, trades and delta are heavy-tailed on crypto: the median minute is a fraction of the
     mean because a handful of minutes carry an enormous share. Sizing off the median therefore
     produces a threshold that a single active minute blows through many times over. The mean is
     the honest centre for an ADDITIVE quantity, so it is used for those three; range is not
     additive and the median is right for it. */
  const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

  switch (type) {
    case 'range':
    case 'renko': {
      const r = med(base.map((b) => b.high - b.low));
      // range does not add linearly - price wanders - so root-scale rather than multiply
      return Math.max(1, Math.round(r * Math.sqrt(TARGET)));
    }
    case 'volume':
      return Math.max(1, Math.round(mean(base.map((b) => b.volume)) * TARGET));
    case 'tick':
      return Math.max(1, Math.round(mean(base.map((b) => b.trades)) * TARGET));
    case 'delta':
      return Math.max(1, Math.round(mean(base.map((b) => Math.abs(b.delta))) * TARGET));
    default:
      return 0;
  }
}
