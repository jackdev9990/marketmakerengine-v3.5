# POLISH-PUNCHLIST.md — the "make it clean" pass (2026-09-20)

> Written from a prod pixel audit (tools/_polish21m.mjs → _mrk/polish/*.png): default ladder,
> readable FPBS, Delta-Ladder Profile, CPR/CPL dressed, TPO. Every item says WHERE, what is
> THERE NOW, and the exact CHANGE. Ground rules are the repo's DESIGN LAW + HD's
> DESIGN-REFERENCE.md: neutral carries ~90%, hierarchy from weight/size/mute (never boxes),
> one accent rationed, tabular figures, subtraction over chrome.

## P1 — subtraction + regrade (no new chrome, each is small)

1. **Legend scrim.** Now: the legend sits directly on the chart; at readable zoom the first
   ladder row (+18k) prints *behind* the stat line — text on text. Change: a top scrim —
   chart-bg gradient 78%→0% over the first ~96px (TradingView's trick). Zero chrome, no box.
2. **Stat row declutter.** Now: one line carries `Vol 864k D +26k Buys 445k Sells 419k CVD
   5.02M POC 81,228.0 T 169 2026-09-20 17:15 UTC Delta Cluster / Delta`. Mode name and
   timestamp are config, not stats, and `T` is cryptic. Change: end the line at `POC`;
   "Trades 169" spelled out; move `Delta Cluster / Delta` next to the Tick control (they are
   both aggregation config); keep the bar timestamp as the row's `<title>`, not printed.
   Labels stay dim, values bright, `+` sign dropped everywhere (minus keeps its sign).
3. **Ladder text axis (the big one).** Now: cell numbers are centered inside bars of varying
   width, so the eye gets a ragged text axis down every column. Change: in ladder/profile
   modes right-align the number to the bar's fat end with a fixed 8px inset — one constant
   vertical text axis; magnitude then scans down the column. Centered only ever made sense
   for narrow symmetric cells.
4. **Delta sign discipline.** Now: every delta number wears `+`. Change: drop the `+`, keep
   `-`; color already carries direction. Saves ~8% width per cell, halves the ink noise.
5. **Profile/DLP numbers regrade.** Now: the right gutter prints raw grouped magnitudes
   (`2,556,836`) in fully saturated blue/red for forty rows — the loudest object on screen.
   Change: abbreviate (`2.56M`, matching the ladder's k/M), set the NUMBER in neutral ink,
   keep the signed color on the BAR only. One colored element per row.
6. **Spread orphan.** Now: under the teal last-price pill, `6.14` floats bare between pills.
   Change: a second line inside the last-price tag (two-line pill, spread dim) or its own
   hairline pill. Bare text between containers reads as a rendering accident.
7. **Hint copy becomes transient.** Now: `cell numbers need taller rows - 2.1px now...` sits
   in the chart permanently at this zoom. Change: same copy as a bottom-center ghost chip
   that fades to 0 after ~5s (re-arms on zoom change), sentence case, en dash.
8. **Indicator legend rows.** Now: `⚙ Auto Markers / CPR / CPL` as three full rows with
   always-visible gears (~22px each). Change: 18px rows, name dim, gear + eye appear on
   hover only (TradingView behavior). Three rows of permanent chrome cost more than they pay.
9. **Axis labels one step brighter.** Now: `81,400` is ~3:1 on the bg — dimmer than the
   ladder text, but the axis is the primary reading. Change: +1 step of the ink ramp
   (still below values, above chrome).
10. **Watermark quieter.** Now: `BTCUSD / Bybit` large ghost center. Change: halve the alpha
    and drop the venue word (it's in the tab, the legend, and the toolbar). A watermark is
    texture, not a label.
11. **Volume pane de-dupe.** Now: bottom-left reads `⚙ Volume  Volume 864k`. Change:
    `⚙ Volume 864k` — pane name once, value bright.

## P2 — structure (small builds)

12. **Level tags (dHigh/pdVAL/dOpen).** Now: outlined pills floating mid-chart at the line's
    left anchor, colored borders per family (good system — keep the exo names). Change:
    attach flush to the line start with 3px clearance, and mirror a 4px colored tick of the
    same hue on the axis, so the eye can find the line's price without tracing it.
13. **"Now" button auto-hide.** Now: `Now` in the toolbar is permanent chrome that is dead
    when the view already sits at the live edge. Change: appear only when scrolled away from
    the live edge (with the goto-live arrow), fade on arrival.
14. **Tick stepper states.** Now: `Tick × − 10 +`; minus never disables. Change: disable at
    min/max (35% alpha, no pointer); value reads as one unit (`10×`).
15. **Bottom-right nav cluster.** Now: seven equal tiny icons in one row. Change: two groups
    (pan | zoom/fit) with a 1px hairline divider, 28px hit areas, hover bg, tooltips. Equal
    weight for unequal actions is the noise here.
16. **Gold discipline.** Gold = POC only, border never fill (current behavior is right).
    Audit everywhere else: non-POC golds (e.g. some level dashes) demote to slate hairlines.
17. **Profile hue contract.** Slate = neutral volume mass; blue only bid-side data; teal/red
    only signed delta; gold only POC. The right profile currently leans blue for everything —
    regrade the neutral mass to slate so blue means "bids" again.

## P3 — delight (only after P1/P2 land)

18. **Crosshair readout pills reuse the axis-tag geometry** (same radius, height, font) so
    the floating price and the axis price are visibly the same object.
19. **TPO**: the red POC line already runs behind the letters (correct). Optional: tint the
    POC row background 6% so the line alone doesn't carry it.
20. **Hover row tint** on ladder rows (6% lift) — the only motion allowed on desktop; no
    pulses, no springs.

## Measurement cheat sheet (observed, CSS px)

- Legend: 11px UI font, ~13px rows, symbol bright bold, labels dim; collision zone rows 3-5.
- Axis: 11px tabular, right-aligned ~10px gap; reference pills outlined 22px h r4; live pill
  teal filled; level dashes 1px dotted with 20px h r3 outlined tags.
- Ladder: 10-11px mono, centered (→ P1#3), k/M abbreviations, POC gold outline.
- DLP gutter: 11px tabular, raw-grouped, full-sat (→ P1#5), hairline separator to the axis.
- Time axis: 11px dim slate; TPO's `09-16 12:00` pattern reads clean.

