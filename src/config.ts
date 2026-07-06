import type { AppConfig } from './types.js';

// PLACEHOLDER settings. These get overwritten 1:1 from the user's live Exocharts
// config once we can read C:\Exocharts\dao\exo_one.mv.db (locked while Exo runs).
// tickSize / timeframe / imbalance are the values that make the chart feel identical.
export const config: AppConfig = {
  venue: 'bybit',
  symbol: 'BTCUSD',          // Bybit inverse (coin-margined) perpetual
  tickSize: 10,              // price bucket, USD   [PLACEHOLDER -> Exo footprint tick]
  timeframeMs: 15 * 60_000,  // 15-minute bars (matches his active Exo tab; 1h/5m are future TF controls)
  imbalanceRatio: 3.0,       // 300% diagonal       [PLACEHOLDER]
  stackedImbalance: 3,       // consecutive levels  [PLACEHOLDER]
  valueAreaPct: 0.70,        // 70% value area      [PLACEHOLDER]
  publicBase: 'https://public.bybit.com/trading',
};
