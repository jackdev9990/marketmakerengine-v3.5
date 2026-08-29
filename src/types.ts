// Core domain types for the order-flow pipeline.
// One normalized Trade shape regardless of venue, so multi-venue aggregation is trivial later.

export type AggressorSide = 'buy' | 'sell';

/** A single normalized taker trade. `side` is the aggressor. */
export interface Trade {
  ts: number;      // epoch milliseconds
  price: number;   // trade price
  size: number;    // volume in the venue's unit. Bybit inverse BTCUSD: USD contracts (1 = $1)
  side: AggressorSide;
  venue: string;   // e.g. 'bybit'
  symbol: string;  // e.g. 'BTCUSD'
  /** The venue's own execution id, where the transport carries one. Four fields describe a print
   *  but do not identify it - one taker sweeping several makers produces prints identical in all
   *  four - so this is the only thing that can prove a duplicate is a duplicate. */
  id?: string;
}

/** One price level within a footprint bar: bid (sell-aggressor) vs ask (buy-aggressor) volume. */
export interface FootprintCell {
  price: number;   // bucketed price level (floored to tickSize)
  bidVol: number;  // volume from sell-side aggressors (hit the bid)
  askVol: number;  // volume from buy-side aggressors (lifted the ask)
  delta: number;   // askVol - bidVol
  trades: number;
}

/** A time bar with its full footprint ladder + summary stats. */
export interface FootprintBar {
  timeStart: number;
  timeEnd: number;
  open: number;
  high: number;
  low: number;
  close: number;
  cells: FootprintCell[]; // sorted high -> low, like the on-screen ladder
  totalBid: number;
  totalAsk: number;
  delta: number;          // bar delta = totalAsk - totalBid
  volume: number;         // totalBid + totalAsk
  trades: number;
  poc: number;            // price level with the most volume (Point of Control)
  cvdClose: number;       // running cumulative volume delta at this bar's close
  /** Extremes of the bar's cumulative-delta PATH - how far buyers and sellers got inside the bar,
   *  not just where it ended. Present only where trades arrived in time order (the live tape, the
   *  APEP import); a shuffled archive dump cannot yield an honest path, so these stay absent
   *  rather than plausible-and-wrong. */
  deltaMax?: number;
  deltaMin?: number;
  /** Built from the venue's own CANDLE rather than from trades, because the tape missed those
   *  minutes and the daily archive that repairs them properly is not published yet. Its open,
   *  high, low, close and volume are the venue's; it carries no cells and claims no side split,
   *  because a candle says a minute traded between two prices and not where within that range
   *  the volume sat. Marked so the numbers it cannot support are never asked of it - see
   *  live/gapFill.ts and tools/verify-data.mjs. */
  src?: 'candle';
  /** How much of this bar's own span had REAL TRADES behind it, in milliseconds.
   *
   * A rolled-up bar is one object built from many, and some of those may be candle fills - so a
   * day bar can span a whole day, carry a correct high and low, and still have a profile built
   * from half the session. Nothing downstream could see that: the bar covered its period, so
   * every coverage check it was put through said "whole", and a point of control measured on the
   * surviving half was reported with the same confidence as one measured on all of it.
   *
   * Absent means the series predates this field, which is read as "no reason to doubt it" rather
   * than as zero - an unknown must not raise an alarm it has no evidence for. */
  tapeMs?: number;
}

/** App configuration. Footprint params are PLACEHOLDERS until read 1:1 from Exocharts. */
export interface AppConfig {
  venue: string;
  symbol: string;
  tickSize: number;       // price bucket size (USD)
  timeframeMs: number;    // bar duration
  imbalanceRatio: number; // diagonal bid/ask imbalance threshold (e.g. 3.0 = 300%)
  stackedImbalance: number;
  valueAreaPct: number;   // e.g. 0.70
  publicBase: string;     // Bybit public data root
}
