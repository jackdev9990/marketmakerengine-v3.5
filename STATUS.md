# Where this is, 2026-08-24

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

**The footprint survives being zoomed out.** A tick row is a fixed number of dollars, so its
height in pixels belongs to the zoom - and every footprint tool, this one included, used to give
up below a floor and draw plain candles. Rows **merge** instead: several ticks draw as one row,
summing both sides, off a round ladder (2/4/5/10/20/25/50 ticks) so the bands stay numbers you can
hold in your head. Volume is conserved exactly and the cell NUMBERS never merge - a printed figure
is always one tick. Cells now hold to about 550 bars of one-minute, and to any zoom at all on a
fine tick, at no measurable frame cost. The chart says how many ticks a row is while it is doing
it. Settings > Chart > Cluster: *Merge rows when zoomed out*.

**Panes:** CVD / delta bars, open interest, net long-short, and the footprint bar statistics strip
with all seven documented row types.

**Order book heatmap.** Resting limit orders drawn against time - the picture MMT and Bookmap are
opened for. Bybit's whole ladder is summed into price bins every ten seconds and written to a
journal (`data/depth/`, ~28MB a symbol-day, fourteen days kept), so an order that sits at a price
for hours is a horizontal LINE that long, and the line ends the moment it is filled or pulled.

The bin is the venue's own average level spacing - two dollars on BTCUSD, not five - because the
rows are sparse and a bin finer than the book is an empty bin, which costs nothing. The step is
stamped per FILE, so a day is a sequence of segments (`2026-08-24.csv`, `2026-08-24.2.csv`) and a
step that changes opens a new one rather than putting two resolutions in one file.

Two controls, both SHARES of the book rather than fractions of the biggest wall in it: show the
biggest 15%, full colour at the biggest 1%. A share is stable - a quarter is a quarter whether or
not a whale is on screen - and that is what keeps the map reading as lines on a dark ground in
every regime. Between the two it grades in log steps, because resting size spans three orders of
magnitude.

The map is placed by TIMESTAMP through the chart's own mapping, built once into an image and
blitted, so panning moves it with the candles rather than restretching it. Yesterday's depth draws
over yesterday's candles; a window from before the recording started is blank rather than guessed
at. Gates: `npm run verify:heatmap` (the pixels, including that it still asks for its history
while the chart is moving) and `verify:depth` (the journal). `Heat` on the toolbar, or
Indicators > Order flow.

**The order book.** A ladder - bid, price, ask - as a column on the right of the chart, a floating
window, or a cell of its own; one implementation, three places to put it. It is operated the way
every book is: you choose the SIZE OF A ROW, in dollars, from a stepper that prints the price and
opens the same list as a dropdown - Bybit groups by 0.1 / 1 / 10 / 50 / 100, Binance from 0.01, OKX
puts a minus and a plus around 0.1, the Exocharts DOM groups by a tick multiple. How far the column
reaches is then simply however many rows fit, which is the answer that cannot be wrong. Auto is the
default and is measured rather than guessed: the mean gap between the levels nearest the touch,
times three, because Bybit quotes inverse BTCUSD to a tenth of a dollar and fills it about every
two - a row per tick would be four empty rows in five. Fit still puts the entire published book in
the column at once, which is the one thing an exchange book cannot do.

Everything else is a menu row with a tick beside it: traded volume at price, session levels,
cumulative depth, resting size, the tape beside the ladder, an all-exchanges book, the dust filter,
the row height and the colour pair. The last price is a band in the ladder and the depth imbalance
is a strip at the foot, where the reference books put them.

**Interaction:** drag to pan, wheel to zoom (anchored on the cursor), drag the price axis to
scale, double-click the axis to restore auto-scale, crosshair with price and time tags, last-price
tag, Z / X / C / V / arrows / Home / End shortcuts.

**Right-click menu** reproduces Exocharts' documented structure group for group — Show, Edit, the
settings dialogs, Data, Reload chart.

**Settings** are generated from one tree, so no control can exist without a value behind it.
Six tabs, mirroring the reference tool's own information architecture: Chart Settings, CPL, CPR,
Big Trades, Auto-Markers and TPO. 764 fields across 50-odd panels; 27 of them are shown DISABLED
with the reason printed on them, because a control that cannot work here is more honest visible
and explained than hidden.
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

## The grid

**Any arrangement, by dragging.** The layout is a TREE of splits - a node is a pane or a split with
an axis and its kids - so splitting a cell divides THAT cell. It used to be rows of columns, two
levels deep, which could not say the shape people actually build: a small feed top left, the wire
under it, and the chart tall down the whole right side. A top or bottom split there had to become a
full-width row, so whatever sat on top ran the whole width and the chart could never be the tall
one.

The drags, all of them measured by `npm run verify:grid`:

- **Drag a tab** onto any edge of a panel to open it there, or into its MIDDLE to hand the tab
  over - the panel takes it and the grid keeps its shape, which is the only way two panels ever
  become one again.
- **Drag the tab strip's empty ground** to move the whole panel, tabs and all.
- **Drag a view by its own header** - a feed, the wire, the book, a wallet - which is what a bare
  cell has instead of a tab strip.
- **Drop at the window's edge** to take that whole side, full height, whatever is already open.
- **Drag a divider** to resize the pair it sits between, or double click it to even the two out.

**Rearranging costs nothing.** Every cell is placed absolutely in one host, so no pane element is
ever re-parented - and re-parenting an iframe reloads the document inside it, taking that panel's
bars, its live tape, its scroll and its zoom with it. A move loads no documents at all; a split
loads exactly the one pane it creates; the four-up preset, which used to reload every pane that
changed row, now costs only the seats it has to fill. The gate asserts those numbers rather than
the picture, because a reloaded panel looks exactly like a panel.

**And it is cheap.** Every panel is a whole application in its own document - the choice that
makes two charts genuinely independent - so the bill was worth measuring rather than assuming:
a three-pane desk with the tape live spends about the same CPU as a single pane, roughly 2% of one
core over thirty seconds (`node tools/_probecost.mjs`).

The arithmetic lives in `web/lib/split-tree.js` with no DOM in it, so `npm run verify:shell`
exercises the real functions rather than a copy, and a workspace captures the grid along with the
tabs, so a saved desk comes back in the arrangement it was saved in.

## The data

| | coverage |
|---|---|
| **Bybit BTCUSD inverse, $1/1m base** | **COMPLETE: 2,520 days, 2019-10-01 → yesterday, 4.20B trades, zero gaps** |
| Bybit BTCUSD inverse, $10/15m + $5/5m | complete / recent 180d |
| Bybit USDT-perp, 1m base, 187d each | BTC, ETH, SOL, XRP, DOGE |
| Bybit SPOT, 1m base, 187d | BTCUSDT |
| Binance spot, 1m base, 187d each | BTC, ETH, SOL, XRP, DOGE, BNB |
| Binance USDT-perp, 1m base, 187d each | BTC, ETH, SOL, XRP, DOGE, BNB |
| Coinbase spot, 1m base, 23d | BTC-USD — no bulk archive anywhere, so it is walked a page at a time |
| **Open interest, 5-min, ~1,700-1,900 days each** | BTC (cm+um), ETH (cm+um), SOL, XRP, DOGE |
| Symbol catalogue | 8,441 symbols, 3,065 pairs; anything else fetches on demand from the picker |

Total ~15 GB. Open interest comes from Binance's free bulk metrics archive - the same files carry
long/short ratios, which is what Net Longs / Net Shorts uses. The OI pane resolves the series for
the chart's own symbol and names it; Bybit publishes no OI archive, so it is Binance's OI and
labelled as such.

**FIVE VENUES, ALL LIVE.** `bybit` (inverse + linear perps), `bybit-spot`, `binance-um`,
`binance-spot`, `coinbase`. Each has a websocket tape recording into the journal and folding into
the warehouse on the quarter hour, and each is repaired by the venue's own archive when it
publishes. Bybit spot had to be its own venue id: `BTCUSDT` names a linear perp AND a spot pair
on the same exchange. Coinbase publishes no bulk archive at all, so its history is walked
`?after=` a thousand trades at a time - 1.9M trades and about eight minutes per day - which is
why the picker's fetch button is capped at two days there and thirty everywhere else.

**PARITY IS MEASURED, NOT CLAIMED.** Exocharts keeps its own raw tape on the owner's machine, and
`npm run verify:exo` rebuilds our served bars and diffs them against it cell by cell. On
2026-08-22, 15m over $20 rows: bybit/BTCUSD 1,331 cells and **zero apart, +0.000%**;
binance-spot/BTCUSDT 1,336 cells, **zero apart**; bybit-spot zero short; coinbase 4 cells of 1,380
(-0.026%), which is microseconds - Coinbase stamps finer than a millisecond, so a print at .9995
of a second lands either side of a bar edge. Two differences that are NOT ours and are reported
as such: Exocharts merges the venue's liquidation stream into cluster volume (no venue's trade
archive carries those prints), and on Binance its live capture drops prints ours has.

## News

**A wire, as a view.** File > New tab > News, or Add Widget > News, or drag it into a split - it is
a panel like any other, so a chart beside a live feed is one drag.

Twenty sources are polled by default and fifteen more wait in the settings panel; the server does the polling, not the browser: Bloomberg (markets, economics,
technology), CNBC, Reuters, Associated Press, Benzinga, MarketWatch, Yahoo Finance, Investing.com,
ForexLive, the FT, Seeking Alpha, BBC, Al Jazeera, SEC press, CoinDesk, The Block, Cointelegraph,
Decrypt, CryptoSlate, the squawk accounts the owner named - Watcher Guru, Walter Bloomberg,
FinancialJuice, Wu Blockchain, The Kobeissi Letter - and two prediction markets, Kalshi and
Polymarket, read from their own APIs.

**Every row says what it moves, and only in markets you can take.** A headline is tagged with the
instruments it is about, each shown as a pill carrying the venue's own logo, the percentage AND the
price. The universe is deliberately narrow: 155 instruments, every one of them listed on
Hyperliquid, its HIP-3 `xyz` dex, or Bybit. That is the owner's rule - "the assets should be only
assets that are available on Bybit, Binance and Hyperliquid, because traders on ours are either
Hyperliquid or other CEX traders" - and it is why the equities are Apple, Nvidia, Samsung, SK
Hynix and the rest of the HIP-3 list rather than the S&P 500 by name. A story about JPMorgan tags
nothing, because nobody here can trade it.

Prices come from the venue that lists the market: crypto from our own tickers (Bybit +
Hyperliquid, the same numbers the watchlist shows), and every HIP-3 equity, commodity, index and
currency from one `metaAndAssetCtxs` call against the xyz dex - which is one request for all 116
markets, is the price this reader would actually trade at, and does not go stale over a weekend the
way an exchange close does. Logos are the venue's own art, downloaded once into `data/news/logos`.

`npm run news:universe` asks the venues whether every instrument in the dictionary is still listed,
and prints the HIP-3 markets the dictionary does not yet know. `npm run verify:news` holds the
tagger to 32 real headlines - including six that must tag NOTHING, because "Amazon rainforest" is
not a story about AMZN and Wells Fargo is not a market here.

**Filters.** Category chips (Crypto / Stocks / Macro / World), per-source on-off with each source's
health printed beside it, "only stories with a market", search with a veto grammar (`fed -opinion`),
and a click on any pill filters the feed to that instrument. A crypto pill opens its chart.
Keyword alerts mark matching headlines and can make one quiet sound. All of it is local and
instant; only the scrollback goes back to the server.

**How the sources are actually read**, because two of them are not what they look like:

| route | who | why |
|---|---|---|
| RSS / Atom | the publishers | their own feeds, polled every 45s to 5 min with conditional GETs |
| Google News | Reuters, AP | both retired their public RSS; theirs answers 404 and 401 |
| Telegram | Watcher Guru, Walter Bloomberg, FinancialJuice, Wu Blockchain, Kobeissi | public channel pages, no key, no quota |
| exchange API | Kalshi, Polymarket | the forecast at the source, before anyone tweets it |
| X embed | First Squawk, Unusual Whales | off by default: the only free route, rate limited per address |

X's embed endpoint is quota'd hard enough that eight handles polled in parallel refuse the whole
IP for minutes - measured from this machine and from the production box. Some handles also answer
a POLITE poll with a frozen timeline: unusual_whales came back seven weeks old with no error at
all, which is worse than a refusal because it reads as a quiet account. So everything that could
move off X did, and the two accounts that publish nowhere else ship OFF with the reason on them.

**Kalshi is read from its own exchange rather than from its account**, which is better than the
tweet it replaces: their public API carries the price, and the price IS the forecast the account
posts minutes later. Polymarket comes with it - the venue the reference tool quotes second-hand
through someone else's screenshot. A market becomes a headline only when it MOVES at least four
points since the last thing this feed said about it, on volume, five a poll at most: "Will Bitcoin
dip to $75,000 in August: 60%, down 9 points". Sport is filtered by the tagger rather than by a
list, because a question naming no instrument and no macro subject is not for this feed. The Kobeissi Letter has TWO Telegram channels: `KobeissiLetter`,
the obvious guess from the X handle, which parses cleanly and stopped posting in May 2024, and
`thekobeissiletter`, which is live. A dead channel is indistinguishable from a quiet one except by
its newest timestamp, so the poller measures that and the settings panel prints it.

Stories are deduped three ways - the source's own id, the canonical URL, and a normalised title
within six hours - which is what stops the same wire copy arriving through four publishers. The
archive is NDJSON per UTC day under `data/news/`, and it is re-tagged on the way back in, so
improving the dictionary improves the whole scrollback rather than only tomorrow.

## Support tickets

Help > Send feedback, or the button at the right of the status bar. Two fields (how to reach you,
what happened), one Send. `POST /api/feedback` appends the ticket to `data/tickets/tickets.ndjson`
FIRST - the file is the system of record - then forwards it if configured:

| env | effect |
|---|---|
| `FEEDBACK_TO` + `RESEND_API_KEY` | one email per ticket via Resend (`FEEDBACK_FROM` optional) |
| `FEEDBACK_TG_BOT_TOKEN` + `FEEDBACK_TG_CHAT_ID` | one Telegram message per ticket |

`npm run tickets` lists them newest first; `npm run tickets -- --id <id>` prints one in full with
its context (build, chart, viewport, panel title, UA). Five accepted tickets per address per ten
minutes; validation failures do not count.

## Market profile

**On the chart.** TPO is off by default; turn it on from the rail's TPO row, the legend's quick
menu, or TPO settings. When it is on, all twelve panels work: blocks AND letters with five colour
modes and volume fading, session split, value area, time and volume POC rays, single prints, buy
and sell tails, poor highs and lows, initial balance, an inline volume profile with a delta
overlay, and two statistics strips.

Three rules the layer obeys, each of them a bug it used to have:

- **A block is drawn for every TPO and the letter goes on top of it.** "Show TPO Letters" adds the
  letter; it does not remove the profile. These were alternatives once, so the shipped default -
  letters on - drew a scatter of characters with no silhouette behind them.
- **A session is drawn where it happened.** One that began before the viewport runs off the left
  edge; it used to be clamped to x=0, and every session that had scrolled past stacked into one
  smear in the left margin.
- **A caption prints only if it fits the gap to the next profile.** Three lines per session reads
  well on three sessions and is a wall of text on twenty-five. The newest profile always keeps its
  own, because nothing is to its right.

The quick menu carries all eighteen of the reference's rows that mean anything here, including the
colour scheme as a one-of-five choice. The profile column width is a **stepper on the chart** -
`− 1x +`, bottom centre - because it is adjusted while looking at the profile.

**TPO Flow is the chart**, not a second surface. File > New tab > TPO Flow, the hub sheet, the
phone's view bar or the grid drawer's Market Profile cell all open a chart tab wearing the
reference's TPO chart type (`tpo.chartMode`, its `TPOChartType`): the same toolbar, the same rail,
the same price axis, crosshair, legend, watermark and status bar, with candles, clusters and cell
text stood down and profiles drawn instead. It opens on twenty sessions at 30m, which is the span
market profile is read at.

It used to be a board of its own - its own header, its own chips, its own axis, its own table,
mounted over the stage with the chart's chrome hidden. Two charts in one product, and the smaller
one lost every comparison it invited. The reference has no TPO window either.

The mode belongs to the TAB, like the timeframe and the tick. It is one flag in a settings tree the
whole panel shares, so a profile tab used to strip the candles off every other tab in the panel;
`tpoMode` on the record puts the dress on when the tab opens and takes it off when you leave.

- **Naked POCs** - a POC no later session traded back to - are marked and run forward to where
  price came back. It is a fact about the sequence, so no single session can know it.
- **Merge**: shift-click one profile, then another, and the range becomes one composite with its
  own value area, POC and initial balance, built by running the same model over the merged range
  with the split off. Stored per instrument by session key; TPO > Reset all merges.
- The **day type** (Trend, Double Distribution, Neutral, Neutral Extreme, Normal, Normal Variation,
  Non-trend) and the numbers a profile reader writes down are the statistics strips, on the profile
  where the reference puts them.

**A profile tab spawns fresh.** The indicator toggles live in a settings tree the whole panel
shares, so a mode tab inherited whatever the last chart was wearing - day and week markers, VWAP,
big-trade bubbles, four panes. Both chart modes, TPO and the liquidation map, stand the whole
indicator row down on the way in and give it back on the way out, over INDICATORS and RAIL: the
one table the toolbar and the rail are generated from, so a plugin added there is stood down on
the day it is added. The on-chart width stepper (`- 1x +`) is off by default for the same reason -
a widget floating over the plot is furniture no other chart here has - and one checkbox in TPO
settings brings it back.

**The wheel keeps working.** ZOOM.max is 1,500 bars and twenty 30m sessions are already 960, so
two notches out of the opening view used to hit the ceiling and the third did nothing. A mode
drawing one shape per session is not bound by the cluster grid's cost, so the viewport carries its
own ceiling: 120 profiles, deeper than the window ever loads.

**And it stops re-bucketing while you zoom.** The auto row tick was chosen from the current price
span on every frame, so a notch that crossed a rung recomputed every session's rows, value area
and POC at a different grid - the page reshuffled mid-gesture and the profile appeared to change
shape rather than size. The rung is held while it still draws a row between five and twenty
pixels. `__tpoRung` reports the rung in force and `verify:tpoflow` wiggles the wheel six times and
fails if it moves; `tools/_tporung.mjs` is the longer sweep. The fit-to-slot cell is decided once
per frame rather than per session, so a notch resizes every profile together and they stay on one
scale. The blocks go on the device lattice on a still frame, the same helper the candles use.

**The shape is the whole point, and the renderer used to erase it.** The cell was sized from the
letter and every row was then clipped to whatever fitted the slot, so at twenty sessions on screen
- a forty-five pixel slot, a ten pixel cell - every row came out four cells long: the busiest price
and the thinnest tail drew the same rectangle. The letter still sets the cell and the slot now caps
it, shrinking every cell by one factor so nothing is truncated. Rows meet rather than leaving a
one-pixel gap once they are under seven pixels tall, because at three pixels a third of the profile
was gaps and the silhouette read as static.

**And a market profile is GREY, which is a measurement rather than a taste.** `tools/_palcmp.mjs`
decodes a screenshot and prints the colours that actually cover a region, background dropped. Over
the reference tool's own TPO chart every colour covering a profile is a pure grey - #303030 to
#f0f0f0, zero saturation - and exactly one saturated colour appears anywhere in the region: the
dark red of the POC line, on 0.3% of the pixels. Over ours, every entry came back between 17% and
55%, because the value area was painted in the VWAP blue. That is what "it feels like it's made by
AI" was. The blocks, the letters, the value-area lines and the profile candle are neutral now and
the POC keeps its red; `verify:tpo` holds it, in counts of chroma rather than saturation as a
percentage, because a near-black letter ink is not a colour however you divide it.

Both statistics strips are off, as the reference install has them: a three-line caption over each
of twenty profiles is sixty lines of small grey text over a chart whose subject is a shape.


Four defaults were also wrong against the owner's own install, and each is one line in the dump:
profile opacity 50 against its 100 (`TPO_opacity`), the POC drawn as a ray across the chart rather
than on its own profile (`TPO_ShowPOCRay` is off there), poor highs capping every session
(`TPO_ShowPoorHigh` off), and no initial balance (`TPO_ShowIB` on). Each moves only from the exact
value it shipped with, so anything anyone has touched is left alone.

`web/lib/tpo-render.js` draws every profile through `drawProfile()`, and `web/lib/tpo-merge.js`
folds one store for the chart and the composites.

Two gates. `npm run verify:tpo` holds the renderer's contract - blocks under letters, true
anchoring, naked-to-price, the stepper's targets, one profile drawn at two x positions differing
by exactly that translation, the day types, and the composites. `npm run verify:tpoflow` proves the
door opens a CHART - the toolbar, rail and axis are the chart's own and no board chrome exists
anywhere - that the dress is on and painting, that it belongs to the tab rather than the panel,
that a workspace saved when it was a board still opens, and that it survives the instruments it was
not built against: a 22-cent coin, a venue that publishes candles and no trades, an unknown
symbol.

## One definition of a day, enforced

`data.session` carries a real offset - Hong Kong two hours, London seven, NASDAQ thirteen and a
half - and four things on one screen disagreed about what it meant. The CVD pane honoured it; the
open-interest pane's Line type, the net long/short panes' scope and the statistics strip's CVD
basis all quietly used the UTC day instead, in options that all say **Session**. The chart's own
vertical session marks drew a line labelled as a session boundary thirteen hours from where its
TPO profiles began.

They all call `sessionKeyOf` or take the offset now. `npm run verify:panescope` renders each pane
twice, changing only the scope, and compares what landed - positions AND colour, because a heat
strip's cells never move, they only change shade. Its fixture spans three days on purpose: over
one session every scope is the same scope.

It also caught what `verify:controls` structurally cannot. That gate asks whether a control names
a real field and whether something reads it. The big-trades pane's **Data scope** passed it while
doing nothing: the setting was read, printed in the pane header, and applied to no calculation.
A path being read is not the same as a path doing something.

## Known gaps, honestly

- **Coinbase** has no bulk archive anywhere, so it is forward-only. The venue module is written.
- **The tape and the DOM are both live.** One Bybit order-book subscription per symbol, sequence
  checked, resubscribed on a gap, and pushed to viewers the moment the venue's update lands
  (50ms floor). Depth is per market - linear serves 500 levels, inverse only 200, both extended
  to 1000 by a REST seed - and a refused subscription steps the depth down rather than leaving a
  silent empty column. Bybit only; other venues fall back to traded volume. The on-chart book
  ("Order book on chart") additionally offers the COMPLETE Coinbase spot ladder as a source -
  every level to the bottom of the book, polled every 30s - which is where the bids parked at
  50,000 live.
- **Big trades are archive-backed for history and live for today.** `/api/bigtrades` streams a
  venue's own daily trade archive once per symbol-day and caches every print over $50k, so raising
  the on-screen filter never re-reads. Coinbase has no archive, so history is Bybit and Binance.
  Today AND yesterday come from this server's own recording, because the venue publishes about a
  day late; a journal-derived day is never cached, since it is only as complete as the uptime was.
  Every day the visible window covers is loaded, newest first, cached days first and one cold
  archive read at a time - the legend row says "2 of 4 days loaded" while that runs.
- **The markers are placed, not arranged.** A big trade and a liquidation are drawn at exactly the
  time and price they happened; captions declutter, circles never move. Size is a stated basis -
  Day, Fixed (USD) or Visible - and both the size scale and the percentile auto-filter read the
  whole day, so zooming changes neither how large a print is drawn nor whether it is drawn.
  `npm run verify:bigtrades` runs the real renderers under two viewports and fails on any of that.
  The live flow is a QUEUE, not a clock, so it is confined to the empty lane after the newest bar.
- **Trading execution** is not in scope.
- Bybit's own OI and liquidation history cannot be backfilled at all — those must be recorded
  forward from the day the VPS starts.

## The four tabs the settings work rebuilt

**TPO** — twelve panels, driven by a real market-profile model: tPOC and vPOC as separate objects,
tails as single prints running from an extreme, poor highs as flat multi-TPO edges, rotation factor
per period, and MP statistics with fifteen block types.

**Auto-Markers** — six period panels, developing and previous day, week and month. Nine levels each
(open, high, low, close, VWAP, EQ, POC, VAH, VAL), each with its own line and label colour.

The levels are computed from the markers' OWN series - one bar per completed day, back to the
earliest day any of the six periods can need - joined to the chart's bars at the live edge. They
used to come from whatever the chart had loaded, so on a 15m chart the "month" was a week and the
previous week and month did not exist. Traded prices (open, high, low, close) are never rounded;
only POC, VAH and VAL come off a row grid and only those may be. Each period reports its own
coverage: one with gaps in its recorded history draws faint and labels itself `~`, and the quick
menu says how many and why.

The window is the legend row's gear or its quick menu, both landing on the same nine pages: the
master switch and five presets, last price, the six periods, then session and source. Every level
row carries the two or three words that say what it is. `npm run verify:levels` checks the numbers
against two months of synthetic bars whose prices are driven off the day of the month, so a level
taken from the wrong period cannot accidentally be right.

**Big Trades** — three renderers over two different objects. A LIMIT print is one large fill against
a resting order: someone was waiting. A MARKET print is consecutive same-side fills merged into the
aggressive order that caused them. On BTCUSD 2026-08-17 the largest single fill was $612k and the
largest actual market order was $5.8M across 388 fills, which is the whole reason both exist. The
third renderer is the live tape as a flow beside the forming bar.

**CPR** — the period profile in its own column, over visible range, session, day, week or month, or
the **live order book**. The book is a different question to everything else on the chart: traded
volume is what DID happen, the book is what someone is currently willing to do and can cancel a
millisecond later. Accumulate mode turns each row into the depth up to that price, which is the
curve a taker actually eats through.

## No dead controls, enforced

`npm run audit:settings` fails the build if any settings field is never read by any code path. It
found 34 of 110 dead on its first run. It is zero now, across 764.

It works two ways, because two kinds of field need two kinds of proof. Fields read as a literal
path are found by scanning source. Fields read through a COMPUTED path - which is how the six
marker panels and the two statistics strips are written - cannot be. So the audit runs the config
builders against a recording accessor, twice, with every boolean off and then on, and asserts every
field was touched. That proves the value reached a draw call, not that its name appears somewhere.

`npm run verify:panels` goes further and drives the renderers themselves: 320 TPO paths across
every colour mode, letter mode and session split, 109 marker paths, 116 big-trade and CPR paths.
A path fails if it throws AND if it draws nothing, because to a user those are the same bug.

`node tools/render-panels.mjs <dir>` rasterizes all four tabs against real server data with no
browser, which is how two bugs were found that no counting test would have caught. The four trade filters cannot act on
precomputed bars — they change how bars are aggregated — so they are shown **disabled with that
explanation** rather than left silently inert.

## The numbers are the venue's numbers, enforced

`npm run verify:tape` reads the warehouse day files - the exact bars `/api/bars` serves - and
compares every one against Bybit's own kline for the same interval. Inflation fails the run. A
shortfall is reported and does not: that is a recording gap, and the venue's daily archive
overwrites it within about a day.

It exists because of 2026-08-23. A second server process on port 8099 - a dev instance another
session started and nobody stopped - held its own Bybit socket and appended its own copy of every
print to the same journal. From 12:26 UTC every trade was in the file twice, so every cluster cell
read double: right candles, right highs and lows, right POC, every volume in the ladder wrong. The
13:30 five-minute bar served 5,152,912 contracts where Bybit saw 2,576,456. Nothing crashed and no
test failed; the only symptom was that the figures did not match the reference tool's.

Three things came out of it:

- **One recorder per machine.** `data/journal/.recorder.lock`, taken at boot, heartbeat every 30s,
  re-verified on every beat. A process that does not hold it still serves charts and opens sockets;
  it just does not write to the record. The gate sits where a line becomes a byte on disk, not in
  the recorder, because a viewer's socket writes through the same path. `/api/live/status` says who
  is holding it.
- **The journal carries the exec id.** Fifth CSV column, and the fold drops repeats by id. Four
  fields describe a print and do not identify it - one taker sweeping several makers emits prints
  identical in timestamp, side, size and price, 1.70% of Bybit's own tape - so without an id a
  duplicate is a suspicion rather than a fact. Older four-field files still read.
- **`npm run repair:journal -- BTCUSD 2026-08-23 --apply`** walks a day minute by minute against
  the venue's klines and removes only what it can prove: a whole multiple where every print
  divides, a timestamp boundary inside the minute a second recorder started or stopped in, or a
  divide with the odd prints rounded up. Every candidate is re-summed against the venue and
  discarded unless it lands on it. Originals go to `data/journal/_backup/`, and the day's grids are
  re-folded on the way out.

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
- **`reference/EXO-SETTINGS-FULL.md` — EVERY setting in your install, ~2,455 of them across 25
  chart tabs, the DOM, both hotkey maps, the drawing tools and your 9 session definitions.
  READ THIS INSTEAD OF ASKING HIM. If a value is missing, re-run `tools/exo-snapshot.ps1`
  (it waits for Exocharts to close, copies the store and relaunches it) rather than asking him
  to read a dialog aloud. That round-trip across several chats is what this file exists to end.**
- `reference/exo-settings.json` — the same data machine-readable, used by `npm run verify:exoparity`
  to fail the build when our defaults drift from his install
- `reference/EXO-GAPS.md` — what he has that we have never built, bucketed by surface. The total
  is an upper bound: verify a gap before building it, because a name miss is not a missing feature
- `reference/EXO-LAYOUT-OBSERVED.md` — your live layout, from screenshots
- `reference/EXO-HOTKEYS.md` — his complete keyboard grammar, 45 chart actions in his own words.
  We answer 43 of them; the two we do not are drawing tools we have not built
- `reference/EXO-SESSIONS.md` — his nine session presets with every range. **Carries an open bug:**
  our session offsets are hardcoded SUMMER values, so London LSE / NASDAQ / CME go an hour wrong
  at the October clock change, and that flows into the auto-markers, profiles and CPR
- One command refreshes all of it: `npm run exo:refresh`, then `npm run verify:exoparity`
- `PLAN.md` — architecture, measurements, competitive positioning
