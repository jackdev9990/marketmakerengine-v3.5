# Orderflow web app - build plan

Free public website. Orderflow charts with functional parity to Exocharts desktop, own visual
identity. Mobile-first (iPhone, PWA), desktop workspace later. Owner: Gustav.

---

## 1. Why this shape

Exocharts desktop is heavy because it keeps raw ticks locally and renders up to 15M bid-ask
clusters per frame across multiple monitors. A phone shows ~40 bars x ~20 price levels. That is
~800 cells. The weight is in the *data pipeline*, not the drawing - so the pipeline goes on the
server and the phone only ever receives and paints the visible window.

Measured 2026-08-18 on the real archive, not estimated:

| | value |
|---|---|
| Bybit BTCUSD raw archive, 2019-10-01 to date | 2,411 days, **108.12 GB** compressed |
| Same history aggregated at tick $10 / 15m | ~4.7M cells, **~250 MB** |
| Collapse factor | **~425x** |
| Cells per bar (30-day sample) | avg 20.4, median 17, max 216 |
| Bytes per cell in DuckDB | ~54 |

Cells per bar scales with price range and tick size, **not** with trade count. 2025 has ~150x the
trades of 2024 (verified: 2025-11-15 is a 416 MB daily file) and produces the same size footprint.
That is the whole reason this is cheap to host.

Projection for 10 pairs x 3 timeframes x 3 tick sizes: roughly 25 GB. A EUR 5-12/mo VPS handles it.

---

## 2. Architecture

```
  venue websockets  ->  normalize  ->  raw parquet  ->  footprint engine  ->  binary API  ->  PWA
  (bybit/binance/                     (venue/symbol/   (fixed menu of        (HTTP + WS)     (canvas)
   coinbase)                           date)            tf x tick)
```

**L1 Ingest.** One process per venue. Live WS tail plus historical backfill from public dumps.
Normalized to `{ts, price, size, aggressorSide, venue, symbol}` - one shape regardless of venue.

**L2 Warehouse.** Parquet partitioned `venue/symbol/date`, queried through DuckDB. Raw ticks are
kept hot for ~90 days and archived beyond that; the footprint store is the permanent artifact.

**L3 Aggregate. One base grid, rolled up at query time - not a menu of materialised grids.**

Footprint rollup is exact: cells are sums, high/low are max/min, open/close come from the first and
last sub-bar. So a $1/1m base can serve any tick that is a multiple of $1 and any timeframe that is
a multiple of 1m. This matters for parity, not just storage - Exocharts takes a free-form tick
value, and a fixed menu of nine grids can never match that.

Measured on real days (`npm run grid:cost`), against the nine grids it would replace:

| day | trades | base $1/1m | 9 menu grids | base/menu |
|---|---|---|---|---|
| 2026-08-17 quiet | 30,510 | 10,034 cells | 11,939 cells | 0.84x |
| 2024-03-15 volatile | 643,967 | 157,926 cells | 67,016 cells | 2.36x |
| 2025-11-15 heaviest | 17,422,567 | **62,006 cells** | - | - |

The third row is the important one. The heaviest trade day in the archive produces **fewer** cells
than a quieter but more volatile day, confirming that cell count tracks **price range and tick
size, never trade count**. So the base grid's worst case is ~8 MB/day, roughly **5 GB for the full
seven years** of one symbol - about 50 GB for ten. Affordable, and it eliminates the cache
explosion entirely rather than managing it.

Constraint: rollup only works for time-based bars whose coarse period is an integer multiple of the
base. Tick, volume, range, Renko and imbalance bars cannot be derived and would need their own
pass over raw trades.

The engine model itself (`Map<priceLevel, {bidVol, askVol, delta, trades}>` per bar) is unchanged,
extended with OI, liquidations, net longs/shorts, CVD, VWAP, imbalance detection, value area, TPO.

**L4 Serve.** HTTP for history windows, WS for the live partial bar. Binary payloads, not JSON.

**L5 Client.** React + Vite PWA. Canvas 2D. Decode in a Web Worker, paint on the main thread.

---

## 3. Making it fast on an iPhone

This is the requirement that drives the design, so it gets explicit budgets.

**Wire format - revised after surveying what vendors actually ship.**

Every browser-facing market data feed surveyed is JSON, with no exceptions found: Polygon/Massive,
Coinbase, Kraken, Bybit, OKX, Deribit, Binance streams, dxLink, TradingView's own socket. Fixed-
length binary (Nasdaq ITCH big-endian, CME MDP 3.0 SBE little-endian, Databento DBN) appears only
on colocation-facing feeds. The practical middle ground is not protobuf - it is **positional JSON**:
dxFeed's dxLink negotiates the field list once via `acceptEventFields` and then sends bare value
arrays; TradingView ships OHLCV as `v:[t,o,h,l,c,v]`; Coinbase's level2 is `[["10101.10","0.45"]]`.
Schema-once, values-after keeps `JSON.parse` and drops nearly all key overhead.

So, split by purpose rather than picking one - which is exactly what Sierra Chart's DTC protocol
does (it negotiates encoding at connect: binary for market data, JSON for order entry):

- **History windows -> binary.** Bar header block plus a packed `Int32Array` of cells
  (levelIndex, bidVol, askVol), memcpy'd into typed arrays with zero per-object allocation. This is
  where volume actually lives - a zoomed-out request can be 10k+ bars - and a footprint grid is the
  ideal binary case: homogeneous, fixed-width, numeric.
- **Live partial bar -> positional JSON over WebSocket** with `permessage-deflate`. At one bar's
  worth of cells the parse cost is negligible, and it stays debuggable in devtools. OKX explicitly
  migrated off app-level gzip to RFC 7692 so clients stop hand-decompressing; there is no reason to
  reinvent that.

At the measured 20.4 cells/bar, a 60-bar viewport is ~1,200 cells - about **15 KB** binary against
~120 KB of naive JSON, and the binary path has no parse cost at all.

**Conflation beats encoding.** The single biggest lever is not the format, it is how often you
send. Every venue conflates: Coinbase `level2_batch` at 50 ms, Binance depth at 100 ms, Bybit L1000
at 200 ms, dxLink exposes `acceptAggregationPeriod` and `acceptDepthLimit` as protocol options.
The live partial bar goes out on a fixed ~200 ms cadence, not per trade. That cuts more bytes than
any encoding change, and it caps the client's repaint rate for free.

**Threading.** WS frames land in a Web Worker, get decoded into transferable `ArrayBuffer`s, and
are handed to the main thread. The main thread never parses, only paints.

**Rendering.** Canvas 2D. `devicePixelRatio` capped at 2 (iPhone reports 3; the third sample is
invisible on a footprint grid and costs 2.25x the fill rate). Cells batched by colour bucket to
minimise context state changes. Cluster numbers switch to a pre-rendered glyph atlas if text
profiling shows it dominating. Only bars inside the viewport are drawn.

**Multiple charts.** On a phone these are tabs, not tiles - matching how Exo's 1h/15m/5m tabs
already work. The visible tab paints; background tabs hold their ArrayBuffer and repaint on
switch. Target: 60fps pan/zoom, <150ms tab switch, <400ms cold open of a symbol.

**Memory.** Mobile Safari kills tabs that balloon. The client holds only the loaded window plus
one screen of lookahead, and releases buffers outside that range.

---

## 4. Data sources, and where the gaps are

| Venue | Contract | Backfill | Live |
|---|---|---|---|
| Bybit | BTCUSD inverse, USDT linear | `public.bybit.com` daily CSV, back to 2019-10-01 | v5 WS `publicTrade`, `tickers` for OI |
| Binance | Spot, USDT perp | `data.binance.vision` monthly, back to 2017 | WS `aggTrade` |
| Coinbase | Spot | **none - no bulk dump exists** | WS `matches` |

Three honest constraints:

1. **Coinbase has no historical bulk data.** Either forward-only from launch, or slow paginated
   REST. Do not promise Coinbase history in the UI until this is settled.
2. **Bybit rate-limits hard.** ~5,000 HEAD requests in a few minutes tripped their CloudFront and
   every URL returned 403, including known-good ones.
   **Corrected after re-testing un-throttled:** 403 does *not* mean "missing". Bybit returns a
   clean **404** for a key that does not exist and **403 only when throttling**. The earlier
   conclusion that the two were indistinguishable was an artifact of testing while already blocked
   - at that moment everything 403s. So: retry 403 forever, treat 404 as absence.
   **And the HEAD sweep was never needed.** `GET public.bybit.com/trading/<SYMBOL>/` returns the
   whole directory listing - 2,513 filenames for BTCUSD in one 178 KB response, which also shows
   the archive has **zero gaps**: every day from 2019-10-01 to 2026-08-17 is published.
3. **Open interest has short retention.** OI history cannot be reconstructed after the fact the
   way trades can. Start collecting on day one. APEP has been storing OI and liquidations since
   July - that series is worth keeping.

APEP already ingests all three venues (`ws_bybit_inverse.py`, `ws_binance.py`, `of_spot.py`), so
the feed logic is proven. Note its Coinbase feed is REST-polled every 30s, which is fine for CVD
but **not tick-complete** for footprint - the product needs the WS `matches` channel.

### 4.1 Free archives worth more than we assumed

Research turned up deeper and wider free data than the Bybit dumps alone:

| Source | What | From |
|---|---|---|
| **BitMEX** `s3-eu-west-1.amazonaws.com/public.bitmex.com/data/trade/` | microsecond ticks, **XBTUSD inverse**, plus a separate top-of-book `quote/` feed | **2014-11-22** (~11.7 years) |
| **Binance** `data.binance.vision/data/futures/cm/` | **COIN-M inverse** `BTCUSD_PERP` tick trades | 2020-08-11 |
| **Binance** `.../futures/um/daily/bookDepth/` | **order-book depth history, free** | 2023-01-01 |
| **OKX** `static.okx.com/cdn/okex/traderecords/trades/daily/` | tick trades incl. `BTC-USD-SWAP` inverse | 2022-01-01 |
| **Hyperliquid** `s3://hyperliquid-archive` | perp archive - **Requester-Pays**: data free, AWS egress billed to us | - |
| **Tardis.dev free tier** | first-day-of-every-month datasets, **no key**, including `incremental_book_L2` | ~2020 |

Two consequences worth acting on:

1. **Binance's free `bookDepth` is an order-book heatmap Exocharts does not have at all** (their own
   2021 roadmap still lists heatmaps as unshipped). That is a feature we can ship past Exo, from
   free data, rather than merely matching them.
2. **Tardis's free first-of-month datasets are the cheapest way to validate the replay pipeline**
   against a professional vendor's normalised L2 before paying anyone anything.

### 4.2 Per-venue correctness traps

These produce plausible-looking but silently inverted or mis-scaled output. Each one must be
encoded explicitly in the venue adapter and covered by a test:

- **Coinbase `side` is the MAKER side** - the only venue in the set that inverts. `side="buy"`
  means the taker **sold**. Get it wrong and every delta, CVD and imbalance is backwards for that
  venue while still looking like a plausible chart. Corroborated independently by APEP's own
  `of_spot.py`, which documents the same inversion.
- **OKX daily archive files are UTC+8 days**, not UTC. Aligning them as UTC shifts every bar.
- **OKX swap `size` is in contracts**, not base units - a 100x error on `BTC-USDT-SWAP`.
- **Bybit inverse `size` is USD contracts** (1 = $1); linear is base units. Already handled, but it
  is the same class of bug.
- **Bybit daily dumps are not reliably chronological**, which is why the accumulator resolves
  open/close from earliest/latest timestamp rather than arrival order.

---

## 5. Pairs

Start: Bybit BTCUSD inverse (matches his Exo setup), Binance BTCUSDT spot, Coinbase BTC-USD.
Then the ~10 most-traded pairs. Proposed: BTC, ETH, SOL, XRP, DOGE, BNB, ADA, AVAX, LINK, SUI.
To be confirmed against his actual Exo watchlist.

---

## 6. Feature parity checklist

**The full spec is mirrored locally.** `help.exocharts.com` blocks page fetches but its Zendesk
API is open, so the entire Desktop Pro manual - 168 articles, 354 KB - is in `reference/`:

- `reference/EXO-MANUAL.md` - full text of every article
- `reference/EXO-PARITY-CHECKLIST.md` - all 168 entries grouped by manual section, as checkboxes
- `reference/exo_articles.json` - raw source

That is the build spec, with real ranges and defaults (imbalance 250-400% recommended, VA% default
68, FPBS row height min 8 max 50, POC border width 1-5, and so on). Reference only: never copy
their wording, palette, font or icons.

Two articles are empty stubs on their side - `Stacked Imbalance > Main settings` and
`TSize main settings` - so the stacked-imbalance minimum count is the one parameter still unknown.
His own settings DB will have it.

The summary below is the short version. Each item ships tested, not stubbed.

**Chart core**
- [ ] Footprint clusters, cluster text modes: Bid-Ask, Delta, Volume, Profile
- [ ] Delta Ladder Profile inside the candle (his current mode)
- [ ] Candles with configurable bar width and zoom behaviour
- [ ] Right-side volume profile
- [ ] TPO profiles, composite and dynamic
- [ ] Level lines: dHigh, dOpen, dVAH, pwHigh, POC

**Indicators** (Exo's built-in set)
- [ ] Footprint bar statistics strip: Volume, Delta, CVD, POC, High-Low, Time rows
- [ ] Delta bars
- [ ] CVD line, with CVD split
- [ ] Open Interest
- [ ] Net Longs / Net Shorts
- [ ] Trades size / trade-size clustering
- [ ] VWAP, including anchored VWAP and trade-size VWAP
- [ ] Stacked imbalances
- [ ] Delta divergences

**Settings** (must all work, and be verified)
- [ ] Tick size, TPO size, value area %, imbalance ratio, stacked imbalance count
- [ ] Opacity / colour scaling
- [ ] Row height, hide zeros, legend side, border colour, title background
- [ ] Multi-venue aggregation
- [ ] Sessions
- [ ] Timeframe set

**Deferred add-ons** (after the above, explicitly not v1)
- [ ] Godel-Terminal-style movable multi-window workspace on a single page (desktop widths)
- [ ] Replay
- [ ] DOM / tape

---

## 7. Phases

| Phase | Deliverable |
|---|---|
| 0 | Multi-venue ingest + resumable, rate-limited backfill. BTC first. |
| 1 | Binary API + one footprint chart live on his iPhone. |
| 2 | The panels: CVD, OI, NL/NS, volume profile, level lines, FPBS strip. |
| 3 | Settings parity, each one tested. |
| 4 | 10 pairs, Cloudflare in front, public launch on the domain. |
| 5 | Multi-window workspace, replay, DOM. |

---

## 8. Rules for this build

- **Do not copy Exocharts.** Not their code, not their cache data, not their sampled palette, not
  their bundled font. Functional parity, own identity. The prototype's Exo-Dark hexes and their
  NotoSansDisplay file come out before anything ships publicly.
- Bybit's public dumps are the history source. They are free and redistributable-as-derived; their
  cache is not.
- Every setting ships tested. A settings panel with dead controls is worse than a missing one.
- No AI-generated visuals or AI design chrome.

---

## 9. The actual goal (2026-08-18, owner's words)

> "exocharts 1:1 but add historical + hyperdash like liquidity directly onto the exocharts right
> side like hyperdash hyperliquid liquidity and stop loss charts and then hover over them like an
> add on indicator in exocharts settings"

So: Exo's feature set and Exo's information architecture, plus deep history, plus a Hyperliquid
liquidation/liquidity overlay that Exo does not have. Own visual style.

### 9.1 What "1:1" safely means

Familiarity lives in **position and behaviour**, not in pixels. That distinction is the whole
answer, because everything that has to change is something his muscle memory never touches.

**Keep (this is functionality, and it is what makes it feel like Exo):**
- Same information architecture. The FPBS strip is at the bottom. CVD/OI/NL/NS stack below the
  price pane in that order. Volume profile on the right. Tick size lives in the same menu, in the
  same position within that menu.
- Same interaction grammar: same gestures, same toggles, same defaults, same units and numbers.
- Industry-standard vocabulary: Footprint, Delta, CVD, POC, VWAP, Value Area, Imbalance, Open
  Interest, TPO, Net Longs/Shorts. This is generic trading language, not Exocharts' property.

**Change (none of it affects familiarity):**
- Colour palette. The prototype's sampled Exo-Dark hexes come out.
- Typography. Their bundled NotoSansDisplay Condensed file comes out.
- Icon set.
- Any *invented* string that is distinctively theirs rather than a standard term.
- Overall visual identity: spacing, chrome, borders, panel styling.

One-line rule: **identical skeleton, different skin.** Copy the layout logic, never the assets.

### 9.2 Hyperliquid liquidity overlay (the differentiator)

This is only possible on Hyperliquid, and that is exactly why it is worth building.
Hyperliquid positions are **on-chain and public** - every open position, its size, entry and
leverage, therefore its liquidation price. Bybit and Binance positions are private, so no one can
build this for them. Hyperdash exists because of that asymmetry.

**Corrected 2026-08-18 after research: MMT already has both halves.** It covers Hyperliquid
(`hyperliquid`, `hyperliquid-xyz`) and ships `liquidation_heatmap`, `stop_heatmap` and
`tp_heatmap` layers, Hyperliquid-only for the same on-chain reason. So "footprint plus HL
liquidity" is not an empty space - it is MMT's space.

| | footprint | HL liquidity map | free | mobile-first | history depth |
|---|---|---|---|---|---|
| Exocharts | yes | liquidations only (Jul 2025) | no, EUR 49/mo | no | **6 years tick** |
| MMT | yes | **yes** | no, $348-499/yr | no (desktop web) | **starts May 2025** |
| Hyperdash | no | yes | yes | partly | n/a |
| this | yes | planned | **yes** | **yes** | **2019 via Bybit dumps** |

So the differentiators are **free, mobile-first, and history depth** - not the liquidity map on its
own. MMT's history is its weakest point: it only has data from when it first subscribed, and it
backfilled just BTC/ETH/SOL/BNB/DOGE on Binance Futures to July 2023. Bybit's public dumps go back
to 2019-10-01 for anyone willing to process them, which is exactly what section 1 measured.

Design:
- Rendered as a right-side depth strip aligned to the price axis, the same way Exo's volume
  profile sits on the right - so it reads as a native part of the chart, not a bolted-on panel.
- Hover a band to get the detail: notional at risk, position count, average leverage.
- Toggled like any other indicator, from the same settings tree as the built-ins.
- Sourced from Hyperliquid and **labelled as such**. If it is overlaid on a Bybit or Binance
  chart, the UI says so - the prices track closely but they are different books, and quietly
  implying otherwise is how a tool loses trust.
- APEP already has a Hyperliquid feed (`ws_hl.py`) to build from.

Open question to resolve before building: how to enumerate the full position set. Per-user
`clearinghouseState` does not scale; needs either an indexed approach or HL's aggregate endpoints.

---

## 10. Positioning (research 2026-08-18, 14 platforms surveyed first-hand)

### 10.1 The gap is real and unoccupied

Every product in the category holds two of the three attributes, never all three:

- **Free + mobile, not orderflow.** Coinglass, Coinank, Velo. Real PWAs, free tiers, but they are
  derivatives *metric* dashboards - OI, funding, long/short, liquidation maps. No footprint, no
  DOM, no tape. **Do not drift into this space. Coinglass gives away BTC liquidation heatmaps with
  6- and 12-month ranges for free, and that fight is unwinnable.**
- **Free + orderflow, not mobile.** Aggr (open source, tape-only - no order book at all, so no
  heatmap, no DOM, no footprint) and MMT's free tier (4 widgets, 2,500 bars, desktop workstation).
- **Mobile + orderflow, not free.** Nobody. GoCharting ships native iOS/Android apps, but its free
  tier explicitly excludes footprint, DOM, Time & Sales, CVD and every orderflow indicator.

Free AND mobile-first AND real BTC-perp orderflow primitives has **no occupant**.

### 10.2 The strongest card is history, and it is quantified

**Every browser-delivered tool caps history by bar count, not by time.**

| Product | History ceiling | Price |
|---|---|---|
| TapeSurf free / MMT free | 2,500 bars | free |
| GoCharting paid | 15,000 bars | paid |
| MMT Pro | 25,000 bars (5k sub-1m) | $348/yr |
| MMT Ultra | 50,000 bars (10k sub-1m) | $499/yr |
| Coinglass API Professional | **12 days** of 1-minute data | $699/mo |
| Coinglass **footprint** (Professional tier only) | **90 days** | $699/mo |
| Velo, billed monthly | 3 months | $199/mo |
| Exocharts Desktop Pro | **6 years tick-by-tick** | EUR 49/mo, desktop download only |
| **this, measured** | **231,000 bars at 15m; 694,000 at 5m** | **free** |

2,411 published days x 96 bars = ~231k 15m bars, from the Bybit archive measured in section 1.
That is **4.6x MMT's top tier**, for free, on a phone.

Exocharts is the only deep-history product in the category and it deliberately caps its own web
tier ("Historic data, limited by period") to protect the EUR 49/mo desktop download. That is the
opening.

**Nobody sells years of tick-level or footprint history at any price.** The ceiling across the
whole market is Coinglass's 90-day footprint on its $699/mo tier. Every vendor surveyed - Coinglass,
Coinank, Velo included - serves server-side precomputed aggregates, finest granularity a 1-minute
bucket, and none streams raw trades. Anyone wanting multi-year trade-level data has to build it
from the exchange archives themselves. That is exactly what section 1 measured and what the
existing backfill already does.

**A second unclaimed gap: TPO / market profile.** Coinglass, Coinank and Velo have none of it.
Exocharts' TPO module is the richest thing in either desktop product. Nothing web-delivered
competes with it.

**Mobile is an afterthought even for the mobile-first ones.** Coinglass's native app explicitly
does not carry the Prime liquidation heatmap ("supported on the web only"). Velo ships a PWA
manifest but actively unregisters its own service worker on load. Coinank is the only one with a
real PWA plus native apps - and its footprint tier is $209.99/mo with a realtime-only heatmap.

### 10.3 The defensible slice: inverse perps

Buildix carries **no spot and no inverse at all** - linear perps only. Only Exocharts (desktop),
Cignals (desktop-shaped) and Aggr (tape-only) carry coin-margined/inverse as first-class.

Mobile-first inverse-perp orderflow is narrow, real, unserved, and exactly the slice the existing
Bybit BTCUSD inverse backfill already covers.

### 10.4 Three warnings worth taking seriously

1. **Orderflow is the paywall everywhere.** Across all 14 products, the orderflow primitives are
   the *first* thing gated - GoCharting gates footprint/DOM/CVD, Tensorcharts gates realtime
   itself, TapeSurf gates all derivatives, Buildix gates footprint at $19. Giving footprint away
   free inverts the category's pricing logic. That is the differentiator, but there is no revenue
   behind it yet and that needs an answer eventually.
2. **Server-side precompute is the cost centre.** Coinglass charges $299-699/mo and still retains
   only 6-12 days of 1-minute data. The one architecture that avoids the bill is Aggr's - browser
   connects straight to exchange WebSockets, no server - and that is precisely why Aggr has no
   order book, no heatmap and no history. Section 1's measurements are what make the middle path
   viable here: aggregate once, serve small windows, cache immutable history at the edge.
3. **History is unclaimed because it is expensive**, not because nobody thought of it. The 425x
   collapse from aggregation is the reason it is affordable in this case.

### 10.5 Architecture validation

Cignals runs an Elixir/Phoenix tick plant and exposes a **server-side `Footprints` endpoint
parameterised by `price_step` and `time_step`** - the same precompute-and-serve-windows shape as
section 2, arrived at independently by a production system. Tensorcharts drives its heatmap with a
GLSL vertex shader (GPU point cloud). MMT prices its endpoints by compute weight and ships
"flattened, optimised for rendering" structures - server-side prerender.

No competitor publishes engineering blogs or talks. There is no prior art to copy here; the
architecture in sections 2 and 3 stands on its own measurements.

**Exocharts confirms the split from their own side.** On the web version: *"heavy-weight work is
done for you on the cloud and is delivered as a final data set to your browser."* Their published
rendering ceilings are desktop **15M** bid-ask clusters per frame against web **10k-20k** - a
~1000x gap. Our phone viewport is ~1,200 cells, comfortably inside even the web ceiling, which is
the quantitative reason this works on a phone at all.
