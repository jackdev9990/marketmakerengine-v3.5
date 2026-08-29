# Exocharts 3.7.0 layout, observed from Gustav's live install (2026-08-18)

Captured with `tools/capture-exo.ps1`. This is the information architecture we mirror -
same things in the same places. Visual style (colours, type, icons) is ours, not theirs.

## His actual setup

- **Version:** Exocharts 3.7.0
- **Connected venues:** Bybit, Binance Spot, Coinbase (shown as status dots, top right)
- **Tabs open:** `15m Coinbase Spot` · `15m Binance Spot` · `1h` · `15m` · `5m` · `1m`
  Six tabs spanning three venues - so multi-venue and multi-timeframe side by side is how he
  actually works. The mobile equivalent is a tab strip, not tiles.
- **Active tab:** BTCUSD Bybit, 5m, **Tick 10**, **TPO 1**
- **Cluster mode:** Delta Ladder Profile · **Text mode:** Bid-Ask
- **Indicators enabled:** FPBS, TSize, DBars, OI, NL, NS, VWAP, IM
- **VWAP anchor:** UTC+00
- **Fast mode:** ON (shown in the header - their perf/detail tradeoff)

## Vertical stack, top to bottom

1. **Menu bar** - File · Settings · Data · Help · Workspaces. Title centre. Venue status dots and
   window controls top right.
2. **Tab bar** - one tab per chart, each with a close x, plus `+`. Tabs carry their own venue and
   timeframe, e.g. "15 m Coinbase Spot".
3. **Chart toolbar** - symbol + venue selector · timeframe · `Tick *` with stepper · settings gear ·
   cluster/candle/text mode icons · `TPO` toggle · `TPO *` with stepper · `fx` · then the indicator
   toggles as text buttons: `FPBS TSize DBars Oi NL NS VWap IM`.
4. **Info row** - `O H L C` then `Sells` / `Buys` totals, then `CL:` cluster mode and `TXT:` text
   mode, then `Fast mode` when active. Below it, active overlay labels (e.g. `VWAP UTC+00`) each
   with their own gear icon for direct access to that overlay's settings.
5. **Price pane** - candles, REKT liquidation bubbles (size = notional), level lines with left-edge
   labels: `pwOpen`, `dVAH`, `dPOC`, `dOpen` (dOpen drawn as a shaded zone, not just a line).
   Right edge: horizontal profile bars aligned to the price axis.
6. **Volume histogram** - at the base of the price pane, not a separate pane.
7. **CVD pane** - yellow line, own right-hand axis, own gear + collapse/expand/close controls at
   the pane's top-right (`down-arrow / up-arrow / x`).
8. **OI / NL-NS pane** - filled area, red/blue, same pane controls.
9. **Footprint bar statistics strip** - labelled, with a `T` toggle. Rows down the right edge:
   `Vol`, `Delta`, `Delta Ma`, `Delta Min` (his config; the manual documents Volume, Delta, CVD,
   POC, High-Low, Time, Trades as available row types). Each cell colour-graded within its row.
   `+ CVD Split` button bottom-left of the strip.
10. **Time axis** - with a highlighted current-time box.
11. **Tab group bar** - `Group 1`, `+`, overflow menu.
12. **Status bar** - `Positions | Orders` (trading execution).

## Left rail, top to bottom

Drawing tools first (cursor, line, rectangle, ruler, brush, text, ...), then a separator, then the
plugin toggles as vertical text labels:

`CPL` · `CPR` · `Mrk` · `Big` · `VA` · `POC` · `Rkt` · `OFA`

= Composite Profile Left, Composite Profile Right, Markers, Big Trades, Value Area, POC,
REKT (liquidations), Order Flow Analysis.

## What this tells the mobile design

- **Every overlay has its settings reachable from where the overlay is named**, not only from a
  central settings tree. The `VWAP UTC+00` label carries its own gear; each indicator pane carries
  its own gear. On a phone this becomes tap-the-label-to-configure.
- **Panes are individually collapsible and closable** from their own top-right controls. That maps
  directly to a phone: collapsed panes become a single row each.
- **The toolbar is dense but flat** - one row, no nesting, everything one click away. Preserving
  that flatness is what will make it feel like Exo on a phone; a hamburger menu would not.
- **Tick and TPO both have inline steppers** in the toolbar, not buried in a dialog. These are the
  two values he changes constantly, so they need to be one tap away on mobile too.
