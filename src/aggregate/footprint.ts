import type { Trade, FootprintBar, FootprintCell } from '../types.js';

interface InternalBar {
  timeStart: number;
  open: number;
  high: number;
  low: number;
  close: number;
  cells: Map<number, FootprintCell>; // price level -> aggregates (the core footprint structure)
  totalBid: number;
  totalAsk: number;
  trades: number;
}

export interface AggregateResult {
  bars: FootprintBar[];
  cvdClose: number; // running CVD after these trades, to carry into the next day
}

function newBar(timeStart: number): InternalBar {
  return {
    timeStart,
    open: NaN,
    high: Number.NEGATIVE_INFINITY,
    low: Number.POSITIVE_INFINITY,
    close: NaN,
    cells: new Map(),
    totalBid: 0,
    totalAsk: 0,
    trades: 0,
  };
}

/**
 * Aggregate a chronological list of trades into footprint bars.
 * This is the heart of the engine: bucket by (bar time, price level), and per level
 * split volume into bid (sell-aggressor) vs ask (buy-aggressor). Exocharts' TurboMap
 * classes are just a fast version of this same price-level -> [bidVol, askVol, ...] map.
 */
export function aggregate(
  trades: Trade[],
  tickSize: number,
  tfMs: number,
  cvdStart = 0,
): AggregateResult {
  const barsMap = new Map<number, InternalBar>();

  for (const t of trades) {
    const barTime = Math.floor(t.ts / tfMs) * tfMs;
    let bar = barsMap.get(barTime);
    if (!bar) {
      bar = newBar(barTime);
      barsMap.set(barTime, bar);
    }

    /* FLOOR WITH AN EPSILON. The quotient is binary floating point: a print one venue tick above
       a row boundary can divide to 2.9999999999999996, and a naked floor drops it into the row
       BELOW - a 0.3 print landing in the 0.2 row on a 0.1 tick. Prices are exact multiples of
       the venue tick and the tick is a whole multiple of that, so a real quotient is never
       within 1e-6 of an integer from below; anything that close is rounding, and rounds up. */
    const level = Math.floor(t.price / tickSize + 1e-6) * tickSize;
    let cell = bar.cells.get(level);
    if (!cell) {
      cell = { price: level, bidVol: 0, askVol: 0, delta: 0, trades: 0 };
      bar.cells.set(level, cell);
    }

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

    if (Number.isNaN(bar.open)) bar.open = t.price;
    if (t.price > bar.high) bar.high = t.price;
    if (t.price < bar.low) bar.low = t.price;
    bar.close = t.price;
  }

  const ordered = [...barsMap.values()].sort((a, b) => a.timeStart - b.timeStart);
  let cvd = cvdStart;

  const bars: FootprintBar[] = ordered.map((b) => {
    const delta = b.totalAsk - b.totalBid;
    cvd += delta;

    const cells = [...b.cells.values()].sort((a, c) => c.price - a.price); // high -> low ladder
    let poc = b.close;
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
      timeEnd: b.timeStart + tfMs,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      cells,
      totalBid: b.totalBid,
      totalAsk: b.totalAsk,
      delta,
      volume: b.totalBid + b.totalAsk,
      trades: b.trades,
      poc,
      cvdClose: cvd,
    };
  });

  return { bars, cvdClose: cvd };
}
