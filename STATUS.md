# Where this is, 2026-08-19

## Run it

```
npm run serve      →  http://localhost:8080
```

The server is already running. If it isn't, that one command starts it.

## What works right now

**The chart.** Real footprint over real data: bid × ask per price level, diagonal imbalance at
**2.5x** with boxes, POC, value area dimming, stacked-imbalance marks, right-hand volume profile in
its own gutter, VWAP with optional 1/2/3 StDev bands, and day/week level markers (dOpen, dHigh,
dPOC, dVAH, pwHigh …).

**Every Exocharts mode is implemented, not stubbed:**
- 8 cluster types — Void, Volume Profile, Delta Profile, Bid-Ask Profile, Volume Cluster,
  Delta Cluster, Delta Ladder, Delta Ladder Profile
- 12 candle types — None, Color Candle, Color Box, Bordered Candle, Flat, Mono Candle, Mono Box,
  OHCL, OC, HL, Embed, Exo Candle
- 5 cluster text modes — None, Volume, Delta, Bid-Ask, Imbalance
- 11 timeframes, 1m to 1d, and **any tick size**, because everything rolls up from a $1/1m base
  grid rather than a fixed menu

**Panes:** CVD / delta bars, open interest, net long-short, and the footprint bar statistics strip
with all seven documented row types.

**Interaction:** drag to pan, wheel to zoom (anchored on the cursor), drag the price axis to
scale, double-click the axis to restore auto-scale, crosshair with price and time tags, last-price
tag, Z / X / C / V / arrows / Home / End shortcuts.

**Right-click menu** reproduces Exocharts' documented structure group for group — Show, Edit, the
settings dialogs, Data, Reload chart.

**Settings** are generated from one tree, so no control can exist without a value behind it.
Your real values from your install are in there and annotated: imbalance 250, VA 68, minStack 3,
POC border width 1. `#settings/va` deep-links straight to a panel.

**Tabs** — each carries its own symbol, venue, timeframe, tick and date, like yours do.

## The data

| | coverage |
|---|---|
| Bybit BTCUSD inverse, $1/1m base | 2019-10-01 → , ~2,100 days, 5.4 GB |
| Bybit BTCUSD inverse, $10/15m | 2019-10-01 → , ~2,100 days |
| Bybit BTCUSD inverse, $5/5m | recent 180 days, filling |
| Binance BTCUSDT spot, $1/1m | filling |
| **Open interest, Binance COIN-M** | **2021-07-08 → 2026-08-17, 1,760 days** |
| **Open interest, Binance USD-M** | **2021-06-01 → 2026-08-17, 1,904 days** |

Open interest is the find of the night. **Binance publishes it free in bulk** — 5-minute
resolution, and the same files carry long/short ratios, which is what Net Longs / Net Shorts needs.
Over a million data points, downloaded in 20 minutes. Coinglass sells 12 days of 1-minute data for
$699/mo.

It is **Binance's** open interest, not Bybit's — Bybit publishes no OI archive and its REST
retention is short. The pane is labelled accordingly rather than pretending otherwise.

Backfills still running when you read this: Bybit 2019→now on two grids, recent Bybit 5m, and a
Binance spot/perp symbol set. All are resumable — killing them loses nothing.

## Known gaps, honestly

- **TPO** has settings and the maths, but no renderer yet.
- **Coinbase** has no bulk archive anywhere, so it is forward-only. The venue module is written.
- **DOM and tape** need a live feed, which is not wired yet.
- **Trading execution** is not in scope.
- Bybit's own OI and liquidation history cannot be backfilled at all — those must be recorded
  forward from the day the VPS starts.

## Decisions worth remembering

- **One $1/1m base grid, rolled up at query time.** Measured: the heaviest day in the whole archive
  (17.4M trades) produces *fewer* footprint cells than a quieter but more volatile day, because
  cell count tracks price range and tick size, never trade count. ~5 GB buys seven years.
- **CVD is computed at query time**, not stored. Exocharts offers Session / Visible range / Full
  data, which only works if the running sum starts where you asked.
- **403 from Bybit means throttled, never missing.** A 404 means missing. Getting that backwards
  silently skips real data.
- **Coinbase's `side` is the maker side** and inverts. Binance's spot timestamps switched from
  milliseconds to microseconds on 2025-01-01. Both are encoded and commented in the venue modules.

## Reference material in the repo

- `reference/EXO-MANUAL.md` — the complete Exocharts manual, 168 articles, mirrored from their
  public Zendesk API
- `reference/EXO-PARITY-CHECKLIST.md` — all 168 entries as a checklist
- `reference/EXO-SETTINGS-ACTUAL.md` — your real settings, read from your install
- `reference/EXO-LAYOUT-OBSERVED.md` — your live layout, from screenshots
- `PLAN.md` — architecture, measurements, competitive positioning
