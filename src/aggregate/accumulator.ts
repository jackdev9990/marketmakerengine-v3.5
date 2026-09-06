import type { Trade, FootprintBar, FootprintCell } from '../types.js';

/**
 * Streaming footprint accumulator.
 *
 * The array-based `aggregate()` cannot be used for backfill: a single Bybit day in 2025 is a
 * 416 MB gzip holding tens of millions of trades, which fits neither in a JS string nor in an
 * array of trade objects. This consumes trades one at a time so the whole pipeline stays O(bars)
 * in memory rather than O(trades).
 *
 * It is also ORDER INDEPENDENT. Bybit's daily dumps are not consistently chronological, and a
 * streaming reader cannot sort 40M trades first. So open/close are resolved by tracking the
 * earliest and latest timestamp seen in each bar rather than by first/last arrival. Footprint
 * cells, volume and delta are order-independent by construction (they are sums).
 */

interface BarState {
  timeStart: number;
  cells: Map<number, FootprintCell>;
  totalBid: number;
  totalAsk: number;
  trades: number;
  high: number;
  low: number;
  openTs: number;
  openPrice: number;
  closeTs: number;
  closePrice: number;
  pathRun: number;
  pathMax: number;
  pathMin: number;
  pathOrdered: boolean;
  pathLastTs: number;
}

export class FootprintAccumulator {
  private bars = new Map<number, BarState>();

  constructor(
    readonly tickSize: number,
    readonly tfMs: number,
  ) {
    if (!(tickSize > 0)) throw new Error(`tickSize must be > 0, got ${tickSize}`);
    if (!(tfMs > 0)) throw new Error(`tfMs must be > 0, got ${tfMs}`);
  }

  get barCount(): number {
    return this.bars.size;
  }

  add(t: Trade): void {
    const barTime = Math.floor(t.ts / this.tfMs) * this.tfMs;
    let bar = this.bars.get(barTime);
    if (!bar) {
      bar = {
        timeStart: barTime,
        cells: new Map(),
        totalBid: 0,
        totalAsk: 0,
        trades: 0,
        high: t.price,
        low: t.price,
        openTs: t.ts,
        openPrice: t.price,
        closeTs: t.ts,
        closePrice: t.price,
        // the cumulative-delta path: valid only while trades arrive in time order
        pathRun: 0,
        pathMax: 0,
        pathMin: 0,
        pathOrdered: true,
        pathLastTs: -Infinity,
      };
      this.bars.set(barTime, bar);
    }

    /* FLOOR WITH AN EPSILON - see footprint.ts: a naked floor drops a print that divides to
       2.9999999999999996 into the row below. Rounding artefact, not a placement. */
    const level = Math.floor(t.price / this.tickSize + 1e-6) * this.tickSize;
    let cell = bar.cells.get(level);
    if (!cell) {
      cell = { price: level, bidVol: 0, askVol: 0, delta: 0, trades: 0 };
      bar.cells.set(level, cell);
    }

    // Bybit's `side` is the aggressor: a buy aggressor lifts the ask, a sell aggressor hits the bid.
    if (t.side === 'buy') {
      cell.askVol += t.size;
      bar.totalAsk += t.size;
    } else {
      cell.bidVol += t.size;
      bar.totalBid += t.size;
    }
    cell.delta = cell.askVol - cell.bidVol;
    cell.trades++;
    bar.trades++;

    /* The delta path needs SEQUENCE, and this accumulator is deliberately order-independent
       because the Bybit dumps are not reliably chronological. So the path is tracked while the
       stream stays in order and abandoned for the bar the moment it is not - an absent number is
       honest, a path computed over shuffled trades is a lie with decimals. */
    if (bar.pathOrdered) {
      if (t.ts >= bar.pathLastTs) {
        bar.pathLastTs = t.ts;
        bar.pathRun += t.side === 'buy' ? t.size : -t.size;
        if (bar.pathRun > bar.pathMax) bar.pathMax = bar.pathRun;
        if (bar.pathRun < bar.pathMin) bar.pathMin = bar.pathRun;
      } else {
        bar.pathOrdered = false;
      }
    }

    if (t.price > bar.high) bar.high = t.price;
    if (t.price < bar.low) bar.low = t.price;
    // order-independent OHLC: earliest timestamp wins the open, latest wins the close
    if (t.ts < bar.openTs) {
      bar.openTs = t.ts;
      bar.openPrice = t.price;
    }
    if (t.ts >= bar.closeTs) {
      bar.closeTs = t.ts;
      bar.closePrice = t.price;
    }
  }

  /**
   * Emit completed bars in chronological order, carrying CVD forward from the previous chunk.
   * `cvdStart` must be the `cvdClose` of the last bar previously emitted, or 0 at the start.
   */
  finish(cvdStart = 0): { bars: FootprintBar[]; cvdClose: number } {
    const ordered = [...this.bars.values()].sort((a, b) => a.timeStart - b.timeStart);
    let cvd = cvdStart;

    const bars = ordered.map((b) => {
      const delta = b.totalAsk - b.totalBid;
      cvd += delta;

      const cells = [...b.cells.values()].sort((x, y) => y.price - x.price); // high -> low ladder
      let poc = b.closePrice;
      let pocVol = -1;
      for (const c of cells) {
        const v = c.bidVol + c.askVol;
        if (v > pocVol) {
          pocVol = v;
          poc = c.price;
        }
      }

      return {
        timeStart: b.timeStart,
        timeEnd: b.timeStart + this.tfMs,
        open: b.openPrice,
        high: b.high,
        low: b.low,
        close: b.closePrice,
        cells,
        totalBid: b.totalBid,
        totalAsk: b.totalAsk,
        delta,
        volume: b.totalBid + b.totalAsk,
        trades: b.trades,
        ...(b.pathOrdered ? { deltaMax: b.pathMax, deltaMin: b.pathMin } : {}),
        poc,
        cvdClose: cvd,
      } satisfies FootprintBar;
    });

    return { bars, cvdClose: cvd };
  }

  /** Drop accumulated state so one instance can be reused across days. */
  reset(): void {
    this.bars.clear();
  }

  /** Drop bars starting before `ts`, so a long-lived live accumulator stays bounded. */
  pruneBefore(ts: number): void {
    for (const key of this.bars.keys()) {
      if (key < ts) this.bars.delete(key);
    }
  }
}
