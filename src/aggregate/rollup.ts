import type { FootprintBar, FootprintCell } from '../types.js';

/**
 * Roll a fine base grid up to a coarser (timeframe, tick) on demand.
 *
 * This is exact, not approximate: footprint cells are sums, high/low are max/min, and open/close
 * come from the first and last sub-bar. It is what lets the warehouse keep ONE $1/1m grid per
 * symbol and still answer any tick size the user types - which a fixed menu of materialised grids
 * could never do, and which Exocharts requires since its tick input is free-form.
 *
 * Constraint: both targets must be integer multiples of the base. Tick, volume, range, Renko and
 * imbalance bars are NOT derivable this way and would need their own pass over raw trades.
 */
export interface RollupSpec {
  baseTfMs: number;
  baseTick: number;
  targetTfMs: number;
  targetTick: number;
  /* Shifts the bucket grid. Epoch-aligned weeks start on a Thursday (1 Jan 1970); a weekly bar
     that does not open on Monday 00:00 UTC contradicts every charting tool and the exchange
     week itself, so the weekly caller passes four days here. */
  alignOffsetMs?: number;
  /* A bucket that is NOT a fixed duration.
   *
   * A month is between 28 and 31 days, so no `targetTfMs` describes it - dividing by a fixed
   * bucket produced bars that drift a day further from the first of the month every quarter.
   * When this is present it decides the grouping outright and the fixed arithmetic is skipped;
   * the bar's end then comes from its last sub-bar rather than from start + duration. */
  keyOf?: (timeStart: number) => number;
}

export function canRollup({ baseTfMs, baseTick, targetTfMs, targetTick, keyOf }: RollupSpec): boolean {
  if (targetTick < baseTick) return false;
  /* A calendar bucket is not a multiple of anything - only the TICK has to divide. */
  if (keyOf) {
    const r0 = targetTick / baseTick;
    return Math.abs(r0 - Math.round(r0)) < 1e-9;
  }
  if (targetTfMs < baseTfMs) return false;
  const tfOk = Math.abs(targetTfMs % baseTfMs) < 1e-9;
  // tick sizes can be fractional, so compare on a scaled integer to dodge float error
  const ratio = targetTick / baseTick;
  const tickOk = Math.abs(ratio - Math.round(ratio)) < 1e-9;
  return tfOk && tickOk;
}

/** `bars` must be in chronological order and share one (baseTfMs, baseTick). */
export function rollup(bars: readonly FootprintBar[], spec: RollupSpec): FootprintBar[] {
  if (!canRollup(spec)) {
    throw new Error(
      `cannot roll ${spec.baseTick}/${spec.baseTfMs}ms up to ${spec.targetTick}/${spec.targetTfMs}ms: ` +
        'both must be integer multiples of the base',
    );
  }
  if (!spec.keyOf && spec.targetTfMs === spec.baseTfMs && spec.targetTick === spec.baseTick) {
    return bars as FootprintBar[];
  }

  const off = spec.alignOffsetMs ?? 0;
  const groups = new Map<number, FootprintBar[]>();
  for (const b of bars) {
    const k = spec.keyOf
      ? spec.keyOf(b.timeStart)
      : Math.floor((b.timeStart - off) / spec.targetTfMs) * spec.targetTfMs + off;
    const g = groups.get(k);
    if (g) g.push(b);
    else groups.set(k, [b]);
  }

  const out: FootprintBar[] = [];
  for (const [timeStart, group] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    group.sort((a, b) => a.timeStart - b.timeStart);

    const cells = new Map<number, FootprintCell>();
    let totalBid = 0;
    let totalAsk = 0;
    let trades = 0;
    let high = Number.NEGATIVE_INFINITY;
    let low = Number.POSITIVE_INFINITY;

    /* The merged bar's delta-path extremes are exact, not approximated: sub-bars are in time
       order, so the path through the coarse bar is each sub-bar's own path lifted by the
       cumulative delta of everything before it. One sub-bar without a path (shuffled archive
       order) and the merged bar honestly has none either. */
    let pathRun = 0;
    let pathMax = 0;
    let pathMin = 0;
    let pathOk = true;
    /* See FootprintBar.tapeMs. A candle fill contributes none of its span; a bar that already
       carries a figure - this is the second rollup of the same series, days into weeks - is
       believed over its own length. */
    let tapeMs = 0;
    let tapeKnown = false;

    for (const b of group) {
      if (b.tapeMs !== undefined) {
        tapeMs += b.tapeMs;
        tapeKnown = true;
      } else if (b.src === 'candle') {
        tapeKnown = true;
      } else {
        tapeMs += Math.max(0, (b.timeEnd || b.timeStart + spec.baseTfMs) - b.timeStart);
      }
      totalBid += b.totalBid;
      totalAsk += b.totalAsk;
      trades += b.trades;
      if (pathOk && b.deltaMax !== undefined && b.deltaMin !== undefined) {
        if (pathRun + b.deltaMax > pathMax) pathMax = pathRun + b.deltaMax;
        if (pathRun + b.deltaMin < pathMin) pathMin = pathRun + b.deltaMin;
        pathRun += b.delta;
      } else {
        pathOk = false;
      }
      if (b.high > high) high = b.high;
      if (b.low < low) low = b.low;
      for (const c of b.cells) {
        // re-bucket the fine price level into the coarse one
        /* FLOOR WITH AN EPSILON - see footprint.ts. Binary floating point puts a quotient that is
           genuinely an integer a hair below it, and a naked floor re-bins that print a row low. */
        const level = Math.floor(c.price / spec.targetTick + 1e-6) * spec.targetTick;
        let cell = cells.get(level);
        if (!cell) {
          cell = { price: level, bidVol: 0, askVol: 0, delta: 0, trades: 0 };
          cells.set(level, cell);
        }
        cell.bidVol += c.bidVol;
        cell.askVol += c.askVol;
        cell.trades += c.trades;
      }
    }

    const ordered = [...cells.values()].sort((a, b) => b.price - a.price); // high -> low ladder
    let poc = group[group.length - 1]!.close;
    let pocVol = -1;
    for (const c of ordered) {
      c.delta = c.askVol - c.bidVol;
      const v = c.bidVol + c.askVol;
      if (v > pocVol) {
        pocVol = v;
        poc = c.price;
      }
    }

    out.push({
      ...(tapeKnown ? { tapeMs } : {}),
      ...(pathOk ? { deltaMax: pathMax, deltaMin: pathMin } : {}),
      timeStart,
      // a calendar bucket ends where its last sub-bar ended; a fixed one ends by arithmetic
      timeEnd: spec.keyOf ? group[group.length - 1]!.timeEnd : timeStart + spec.targetTfMs,
      open: group[0]!.open,
      high,
      low,
      close: group[group.length - 1]!.close,
      cells: ordered,
      totalBid,
      totalAsk,
      delta: totalAsk - totalBid,
      volume: totalBid + totalAsk,
      trades,
      poc,
      cvdClose: 0, // filled by the caller: CVD depends on the chosen origin, not on storage
    });
  }
  return out;
}

/**
 * Cumulative volume delta, computed at QUERY time from an explicit origin.
 *
 * CVD is deliberately not baked into storage. Exocharts exposes Session / Visible range / Full
 * data as CVD modes, which only works if the running sum starts where the user asked. Storing a
 * single frozen CVD would also make the backfill order-dependent for no benefit - bar delta is
 * order-independent, and CVD is just its running sum.
 */
export function applyCvd(bars: FootprintBar[], start = 0): FootprintBar[] {
  let cvd = start;
  for (const b of bars) {
    cvd += b.delta;
    b.cvdClose = cvd;
  }
  return bars;
}

/** Value area: expand out from the POC until `pct` of the bar's volume is covered. */
export function valueArea(bar: FootprintBar, pct: number): { high: number; low: number } {
  const cells = bar.cells;
  if (!cells.length) return { high: bar.close, low: bar.close };
  const target = bar.volume * pct;
  const pocIdx = Math.max(0, cells.findIndex((c) => c.price === bar.poc));
  let lo = pocIdx;
  let hi = pocIdx;
  let acc = cells[pocIdx]!.bidVol + cells[pocIdx]!.askVol;

  while (acc < target && (lo > 0 || hi < cells.length - 1)) {
    const up = lo > 0 ? cells[lo - 1]!.bidVol + cells[lo - 1]!.askVol : -1;
    const down = hi < cells.length - 1 ? cells[hi + 1]!.bidVol + cells[hi + 1]!.askVol : -1;
    if (up < 0 && down < 0) break;
    if (up >= down) {
      lo--;
      acc += up;
    } else {
      hi++;
      acc += down;
    }
  }
  return { high: cells[lo]!.price, low: cells[hi]!.price };
}
