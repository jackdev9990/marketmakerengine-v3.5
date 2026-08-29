import type { AppConfig } from './types.js';

/**
 * Footprint parameters read 1:1 from Gustav's live Exocharts install on 2026-08-19
 * (C:\Exocharts\dao\exo_one.mv.db, read from a copy while the app was closed).
 *
 * These are no longer placeholders. Where his 23 chart tabs disagree, the majority value is used
 * and the spread is noted. Full detail in reference/EXO-SETTINGS-ACTUAL.md.
 */
export const config: AppConfig = {
  venue: 'bybit',
  symbol: 'BTCUSD',          // Bybit inverse (coin-margined) perpetual

  // Tick size is per-tab in Exo (`clusterMultiplier`): he runs 1, 8, 10, 20, 50 and 250 across
  // tabs. 10 matches the BTCUSD Bybit tab in the captured screenshot. The warehouse stores a
  // $1/1m base grid and rolls up, so this is a display default rather than a storage decision.
  tickSize: 10,
  timeframeMs: 15 * 60_000,

  // CONFIRMED: imbalancePerc = 250 on 22 of 23 tabs (one stray at 244 from a drag-adjust).
  // Exo stores this as a percentage where 250 = 250% = 2.5x, NOT the 3.0 previously assumed.
  imbalanceRatio: 2.5,

  // CONFIRMED from stackedImbalancesSettings.minStack. Exocharts' public manual leaves this
  // article's body empty, so this value is not documented anywhere outside the app.
  stackedImbalance: 3,

  // CONFIRMED: VAPerc = 68 on 20 of 23 tabs (three at 60). Note Exo's TPO module uses a
  // SEPARATE value area, TPO_VAPerc = 70 on 15 of 23 - the two must not be conflated.
  valueAreaPct: 0.68,

  publicBase: 'https://public.bybit.com/trading',
};

/** Settings confirmed from his install that the current AppConfig shape has no slot for yet. */
export const exoObserved = {
  clusterType: 'Delta Ladder Profile', // 9 tabs; 9 more on 'Delta Cluster', 4 'Void', 1 'Volume Cluster'
  textType: 'Bid-Ask',                 // 19 of 23 tabs; 4 on 'None'
  imbalanceBox: true,                  // draw the box around imbalanced cells
  imbalanceIgnoreZeros: false,
  stackedImbalanceMinVol: 1,
  stackedImbalanceEnabled: false,      // he has the overlay switched off today
  rawPoc: false,
  pocBorder: true,
  pocBorderWidth: 1,
  pocBorderFullSpan: true,
  tpoValueAreaPct: 0.70,
  tpoMode: 'Split by Session',         // 16 of 23; 4 'Split by UTC+00'
} as const;
