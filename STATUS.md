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

**Live tape.** The server holds one Bybit WebSocket per symbol, aggregates the forming bar and
fans it out to every browser over server-sent events, conflated to 250ms. A LIVE badge shows in the
toolbar, and **Now** jumps back to the live edge. It seeds from Bybit's REST tape on connect, which
is also the restart gap-fill path.

**Symbol picker over the whole market.** Discovery found **8,441 symbols** across Bybit, Binance
and Coinbase — 3,065 logical pairs. The picker lists all of them sorted by relevance, marks which
are already on disk, and **fetches the rest on demand**: click a pair with no local data and it
streams a 30-day 1-minute backfill straight from the venue archive, then opens it.

**Works on a phone.** Pinch to zoom, the price axis narrows below 520px, and indicator panes scale
down so the price pane always keeps at least half the height.

## The data

| | coverage |
|---|---|
| **Bybit BTCUSD inverse, $1/1m base** | **COMPLETE: 2,513 days, 2019-10-01 → yesterday, 4.20B trades, zero gaps** |
| Bybit BTCUSD inverse, $10/15m + $5/5m | complete / recent 180d |
| Binance spot, 1m base, 181d each | BTC, ETH, SOL, XRP, DOGE, BNB |
| Binance USDT-perp, 1m base, 181d each | BTC, ETH, SOL, XRP, DOGE, BNB |
| **Open interest, 5-min, ~1,700-1,900 days each** | BTC (cm+um), ETH (cm+um), SOL, XRP, DOGE |
| Symbol catalogue | 8,441 symbols, 3,065 pairs; anything else fetches on demand from the picker |

Total ~15 GB. Open interest comes from Binance's free bulk metrics archive - the same files carry
long/short ratios, which is what Net Longs / Net Shorts uses. The OI pane resolves the series for
the chart's own symbol and names it; Bybit publishes no OI archive, so it is Binance's OI and
labelled as such.

## Known gaps, honestly

- **TPO** works but is off by default — turn it on in TPO settings.
- **Coinbase** has no bulk archive anywhere, so it is forward-only. The venue module is written.
- **DOM and tape** need a live feed, which is not wired yet.
- **Trading execution** is not in scope.
- Bybit's own OI and liquidation history cannot be backfilled at all — those must be recorded
  forward from the day the VPS starts.

## No dead controls, enforced

`npm run audit:settings` fails the build if any settings field is never read by any code path. It
found 34 of 110 dead on its first run. It is zero now. The four trade filters cannot act on
precomputed bars — they change how bars are aggregated — so they are shown **disabled with that
explanation** rather than left silently inert.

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
