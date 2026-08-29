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

export type BarType =
  | 'time' | 'range' | 'volume' | 'tick' | 'delta' | 'renko'
  | 'rangey' | 'trendreverse' | 'pf' | 'tickimbalance' | 'entropy';

export const NON_TIME_TYPES: BarType[] = [
  'range', 'volume', 'tick', 'delta', 'renko',
  'rangey', 'trendreverse', 'pf', 'tickimbalance', 'entropy',
];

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

/* ------------------------------------------------------- the exotic measures
 *
 * Four of the types below cannot be expressed as "add up one column", so each gets a small
 * function of its own. All of them inherit the file's honest limitation: they see BASE BARS, not
 * individual trades, so a threshold trips at the first base bar whose inclusion crosses it.
 */

/** Signed TRADE COUNT for one bar, estimated.
 *
 * A true tick-imbalance bar sums +1 per buy print and -1 per sell print. The warehouse stores one
 * trade COUNT per bar and volume split by side, not counts split by side - so the count is
 * apportioned by the side split of the volume. On a bar where buyers did 70% of the volume, 70%
 * of its prints are counted as buys. That is an estimate and it is stated: the alternative is
 * either no such bar type at all, or silently reusing signed VOLUME, which is the Delta type
 * wearing a different name. */
function signedTrades(b: FootprintBar): number {
  const vol = b.totalBid + b.totalAsk;
  if (!(vol > 0) || !b.trades) return 0;
  const buyShare = b.totalAsk / vol;
  return b.trades * (2 * buyShare - 1);
}

/** Shannon entropy, in bits, of the up/down sequence a run of bars traced.
 *
 * The information content of a price path: a run that goes up, up, up, up is one bit-cheap story,
 * and a run that alternates is an expensive one. Bars close on accumulated bits, so a trending
 * market prints long bars and a chopping market prints short ones - which is the point of the
 * type. Entropy per step is computed from the proportion of up steps in the run. */
function pathEntropyBits(run: readonly FootprintBar[]): number {
  let ups = 0;
  let n = 0;
  for (const b of run) {
    if (b.close === b.open) continue;
    n++;
    if (b.close > b.open) ups++;
  }
  if (n < 2) return 0;
  const p = ups / n;
  if (p <= 0 || p >= 1) return 0;         // a pure run carries no surprise
  const h = -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p));
  return h * n;
}

/** How far the run has RETRACED from its own extreme, in price.
 *
 * The trend-reverse measure: a bar runs while price keeps making progress and closes the moment
 * it gives back the threshold from the best level reached in the direction it started in. */
function retraceFromExtreme(run: readonly FootprintBar[]): number {
  if (run.length < 2) return 0;
  const first = run[0]!;
  const last = run[run.length - 1]!;
  let hi = -Infinity;
  let lo = Infinity;
  for (const b of run) {
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
  }
  // direction is set by where the run has travelled from its open, not by the first bar alone
  const up = last.close >= first.open ? hi - first.open >= first.open - lo : false;
  return up ? hi - last.close : last.close - lo;
}

/** Point & figure: how many boxes has this run travelled, and has it reversed?
 *
 * A P&F column runs while price keeps adding boxes in one direction and ends when it gives back
 * REVERSAL boxes. Columns are what become bars here, which is what makes the type readable: time
 * disappears and only committed movement is drawn. */
const PF_REVERSAL = 3;
function pfReversed(run: readonly FootprintBar[], box: number): boolean {
  if (run.length < 2 || !(box > 0)) return false;
  const first = run[0]!;
  const last = run[run.length - 1]!;
  let hi = -Infinity;
  let lo = Infinity;
  for (const b of run) {
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
  }
  const up = hi - first.open >= first.open - lo;
  const given = up ? hi - last.close : last.close - lo;
  const travelled = up ? hi - first.open : first.open - lo;
  // a column has to exist before it can reverse
  return travelled >= box && given >= PF_REVERSAL * box;
}

/** Has this run tripped the threshold for `type`? */
function tripped(run: readonly FootprintBar[], spec: BuildSpec): boolean {
  const { type, param } = spec;
  if (!(param > 0)) return true; // a zero threshold would loop forever; one base bar per bar

  let vol = 0;
  let trades = 0;
  let delta = 0;
  let sTrades = 0;
  let high = -Infinity;
  let low = Infinity;
  for (const b of run) {
    vol += b.volume;
    trades += b.trades;
    delta += b.delta;
    sTrades += signedTrades(b);
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
  }

  switch (type) {
    case 'range':
    case 'renko':
      return high - low >= param;
    case 'rangey':
      /* RangeY ignores the wicks: the bar closes on how far the BODY travelled from the run's
         open, so a spike that comes straight back does not end the bar. Same threshold, a
         different definition of "moved". */
      return Math.abs(run[run.length - 1]!.close - run[0]!.open) >= param;
    case 'volume':
      return vol >= param;
    case 'tick':
      return trades >= param;
    case 'delta':
      // magnitude: a bar closes on conviction in EITHER direction
      return Math.abs(delta) >= param;
    case 'tickimbalance':
      return Math.abs(sTrades) >= param;
    case 'entropy':
      return pathEntropyBits(run) >= param;
    case 'trendreverse':
      return retraceFromExtreme(run) >= param;
    case 'pf':
      return pfReversed(run, param);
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
      case 'rangey': return Math.abs(r[r.length - 1]!.close - r[0]!.open);
      case 'volume': return r.reduce((a, b) => a + b.volume, 0);
      case 'tick': return r.reduce((a, b) => a + b.trades, 0);
      case 'delta': return Math.abs(r.reduce((a, b) => a + b.delta, 0));
      case 'tickimbalance': return Math.abs(r.reduce((a, b) => a + signedTrades(b), 0));
      case 'entropy': return pathEntropyBits(r);
      case 'trendreverse': return retraceFromExtreme(r);
      /* A P&F column has no "amount past the threshold" - it ends on a reversal, which either
         happened or did not - so it reports no overshoot rather than a meaningless number. */
      case 'pf': return 0;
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
    /* Body travel and retracement are both smaller than the high-low range for the same number
       of minutes, so they get their own, gentler multiples of the median bar. */
    case 'rangey':
      return Math.max(1, Math.round(med(base.map((b) => Math.abs(b.close - b.open))) * Math.sqrt(TARGET)));
    case 'trendreverse':
      return Math.max(1, Math.round(med(base.map((b) => b.high - b.low)) * 2));
    case 'pf':
      // the BOX, not the column: a column is three boxes of reversal wide by construction
      return Math.max(1, Math.round(med(base.map((b) => b.high - b.low))));
    case 'volume':
      return Math.max(1, Math.round(mean(base.map((b) => b.volume)) * TARGET));
    case 'tick':
      return Math.max(1, Math.round(mean(base.map((b) => b.trades)) * TARGET));
    case 'delta':
      return Math.max(1, Math.round(mean(base.map((b) => Math.abs(b.delta))) * TARGET));
    case 'tickimbalance':
      return Math.max(1, Math.round(mean(base.map((b) => Math.abs(signedTrades(b)))) * TARGET));
    /* Entropy is in BITS and does not scale with the instrument at all - a dozen mixed minutes
       is about eight bits on anything. A fixed default is the honest one here. */
    case 'entropy':
      return 8;
    default:
      return 0;
  }
}
