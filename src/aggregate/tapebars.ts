/* Exact non-time bars, built from the RAW TAPE.
 *
 * bartypes.ts states the honest limitation of the merge builder: the finest base grid stored is
 * one minute, so a merged bar closes "at least N" — and for RANGE bars in a fast market that is
 * not close at all. Measured on BTCUSD 2026-10-01, a "Range 40" request merged from minutes came
 * back with a 13.03 overshoot: the tallest bar ran 1,300% past its own threshold. The owner's
 * Range 40 is 40 ticks — four dollars on bybit BTCUSD — and no minute-quantised merge can draw
 * that, because half the minutes of an ordinary afternoon travel further than four dollars on
 * their own.
 *
 * The recorder's journal is the raw tape (epoch_ms, side, quantity, price), appended in arrival
 * order — the same deduped stream the forming bars are built from. A day of BTCUSD is a few
 * megabytes and forty thousand prints, so an exact pass costs milliseconds, not the seconds a
 * venue archive would. Days the recorder holds are built HERE, print by print; days it does not
 * hold keep the merge builder and its reported overshoot, which is the honest answer for history
 * nobody recorded.
 *
 * THE THRESHOLD COUNTS TICKS for the price-distance types (range / rangey / renko), exactly as
 * the period picker's own note says — "the threshold in ticks". The server used to compare the
 * raw number against DOLLARS, so the picker's 40 meant four hundred ticks and a $400 bar: the
 * right number wearing the wrong unit, one harness apart.
 */
import type { FootprintBar, FootprintCell, Trade } from '../types.js';
import type { BarType } from './bartypes.js';

export interface TapeSpec {
  type: BarType;
  /** PRICE distance for range/rangey/renko (ticks × tick size); volume / count / size otherwise. */
  threshold: number;
  /** The price grid the footprint cells are accumulated on — the answering grid's own step. */
  tick: number;
}

export interface TapeBuildResult {
  bars: FootprintBar[];
  worstOvershoot: number;
}

const TAPE_TYPES = new Set(['range', 'rangey', 'renko', 'volume', 'tick', 'delta']);
export const tapeCapable = (type: BarType): boolean => TAPE_TYPES.has(type);

/** Has this run tripped the threshold? Same predicates as bartypes.tripped, fed incrementally. */
function tripped(state: {
  type: BarType; threshold: number;
  hi: number; lo: number; open: number; close: number;
  vol: number; count: number; delta: number;
}): boolean {
  const { type, threshold } = state;
  if (!(threshold > 0)) return true;
  switch (type) {
    case 'range':
    case 'renko': return state.hi - state.lo >= threshold;
    case 'rangey': return Math.abs(state.close - state.open) >= threshold;
    case 'volume': return state.vol >= threshold;
    case 'tick': return state.count >= threshold;
    case 'delta': return Math.abs(state.delta) >= threshold;
    default: return true;
  }
}

const measureOf = (state: { type: BarType; threshold: number; hi: number; lo: number; open: number; close: number; vol: number; count: number; delta: number }): number => {
  switch (state.type) {
    case 'range':
    case 'renko': return state.hi - state.lo;
    case 'rangey': return Math.abs(state.close - state.open);
    case 'volume': return state.vol;
    case 'tick': return state.count;
    case 'delta': return Math.abs(state.delta);
    default: return 0;
  }
};

/**
 * Build bars from prints in arrival order. A bar closes at the first PRINT that trips the
 * threshold — the exact definition every tape-driven bar type on every platform uses — and the
 * trailing partial run is kept, because it is the bar forming now.
 */
export function buildFromPrints(prints: Iterable<Trade>, spec: TapeSpec): TapeBuildResult {
  const out: FootprintBar[] = [];
  if (spec.type === 'time' || !spec.tick) return { bars: out, worstOvershoot: 0 };

  const grid = (p: number): number => Math.round(p / spec.tick) * spec.tick;
  let cells = new Map<number, FootprintCell>();
  interface Run { t0: number; t1: number; open: number; close: number; hi: number; lo: number;
    bid: number; ask: number; count: number; vol: number }
  let run: Run | null = null;
  let worst = 0;

  const state = { type: spec.type, threshold: spec.threshold, hi: 0, lo: 0, open: 0, close: 0, vol: 0, count: 0, delta: 0 };

  const emit = (r: Run, cs: Map<number, FootprintCell>) => {
    let poc = r.open;
    let best = -1;
    let totalBid = 0;
    let totalAsk = 0;
    let trades = 0;
    const sorted = [...cs.values()].sort((a, b) => b.price - a.price);
    for (const c of sorted) {
      const v = c.bidVol + c.askVol;
      totalBid += c.bidVol;
      totalAsk += c.askVol;
      trades += c.trades;
      if (v > best) { best = v; poc = c.price; }
    }
    out.push({
      timeStart: r.t0, timeEnd: r.t1,
      open: r.open, high: r.hi, low: r.lo, close: r.close,
      cells: sorted, totalBid, totalAsk, delta: totalAsk - totalBid,
      volume: totalBid + totalAsk, trades, poc, cvdClose: 0,
    });
    const over = spec.threshold > 0 ? measureOf(state) / spec.threshold - 1 : 0;
    if (over > worst) worst = over;
  };

  for (const t of prints) {
    if (!(t.size > 0) || !Number.isFinite(t.price) || !Number.isFinite(t.ts)) continue;
    if (!run) {
      run = { t0: t.ts, t1: t.ts, open: t.price, close: t.price, hi: t.price, lo: t.price, bid: 0, ask: 0, count: 0, vol: 0 };
      cells = new Map();
      state.hi = t.price; state.lo = t.price; state.open = t.price; state.close = t.price;
      state.vol = 0; state.count = 0; state.delta = 0;
    }
    const price = grid(t.price);
    const cell = cells.get(price);
    if (t.side === 'buy') {
      if (cell) cell.askVol += t.size; else cells.set(price, { price, bidVol: 0, askVol: t.size, delta: t.size, trades: 1 });
    } else if (cell) cell.bidVol += t.size; else cells.set(price, { price, bidVol: t.size, askVol: 0, delta: -t.size, trades: 1 });

    run.t1 = t.ts;
    run.close = t.price;
    if (t.price > run.hi) run.hi = t.price;
    if (t.price < run.lo) run.lo = t.price;
    state.close = t.price;
    if (t.price > state.hi) state.hi = t.price;
    if (t.price < state.lo) state.lo = t.price;

    const vol = t.size;
    run.vol = (run.vol ?? 0) + vol;
    state.vol += vol;
    state.count += 1;
    if (t.side === 'buy') { run.ask += vol; state.delta += vol; } else { run.bid += vol; state.delta -= vol; }
    run.count++;

    if (tripped(state, spec)) {
      emit(run, cells);
      run = null;
      cells = new Map();
    }
  }
  // the forming bar: kept, so the newest price is always on screen
  if (run) emit(run, cells);

  let cvd = 0;
  for (const b of out) { cvd += b.delta; b.cvdClose = cvd; }
  return { bars: out, worstOvershoot: worst };
}
