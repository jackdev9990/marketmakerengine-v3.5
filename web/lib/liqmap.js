/* The Hyperliquid liquidation map, drawn on the price pane.
 *
 * NOT the liquidity heatmap in heatmap.js. That one is resting ORDER BOOK depth - what people are
 * currently willing to do, and can cancel a millisecond later. This is where open positions get
 * FORCED out: every level here is an account that has already committed, and price arriving there
 * produces a market order whether anyone wants it or not.
 *
 * Longs liquidate BELOW mark and their liquidation is forced SELLING, so those clusters are red.
 * Shorts liquidate above and theirs is forced BUYING, so those are green. That is the opposite of
 * colouring by side, and it is the right way round: the colour says what the level DOES to price,
 * which is the only reason to look at it.
 *
 * The data is Hyperliquid's, whatever chart it is drawn on. BTC is BTC - a cascade on Hyperliquid
 * moves the price everywhere - but the levels are HL accounts, so the legend says so rather than
 * letting them read as the venue you are looking at.
 *
 * Plain-JS client module, like draw.js and panes.js. No TypeScript annotations.
 */

const state = {
  coin: '',
  map: null,
  at: 0,
  loading: false,
  error: '',
  /* The bars the last render put on screen, in canvas space, so a click can find its level.
     Rebuilt every frame the overlay draws; cleared when it does not. */
  bars: [],
  /* What the last render actually put on screen. An indicator that is ON and draws nothing looks
     broken, and here it usually is not: the levels exist, they are simply outside the price range
     you are looking at. The legend has to be able to tell those two apart. */
  drew: 0,
  total: 0,
};

/** The base asset of a chart symbol: BTCUSD -> BTC, ETHUSDT -> ETH, kPEPEUSDT -> kPEPE. */
export function baseCoin(symbol) {
  if (!symbol) return '';
  const s = String(symbol).toUpperCase();
  /* Longest suffix first, or USDT would be stripped as USD and leave a stray T. */
  for (const q of ['USDT', 'USDC', 'USD', 'PERP', '-PERP', '_PERP']) {
    if (s.endsWith(q)) return s.slice(0, -q.length).replace(/[-_]$/, '');
  }
  return s;
}

/**
 * Keep the map for `symbol` fresh. Safe to call every frame: it only fetches when the coin
 * changed or the copy in hand is older than the poll interval.
 */
export function sync(symbol, onLoad, ttlMs = 20_000) {
  const coin = baseCoin(symbol);
  if (!coin) return;
  const stale = Date.now() - state.at > ttlMs;
  if (state.loading || (coin === state.coin && !stale)) return;
  state.loading = true;
  const want = coin;
  fetch(`/api/liqmap?coin=${encodeURIComponent(coin)}`)
    .then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(e))))
    .then((map) => {
      /* A response for a coin nobody is looking at any more is dropped rather than drawn: the
         symbol can change while a request is in flight. */
      if (want !== baseCoin(symbol)) return;
      state.coin = want;
      state.map = map;
      state.error = '';
      state.at = Date.now();
      if (onLoad) onLoad();
    })
    .catch((e) => {
      if (want !== baseCoin(symbol)) return;
      state.coin = want;
      state.map = null;
      /* The server distinguishes "no map yet" from "no such coin", and the sweep percentage says
         which. Carried through so the chart can say "still filling" rather than "nothing here". */
      state.error = e && e.status && e.status.sweepPct < 90
        ? `filling ${e.status.sweepPct}%`
        : (e && e.error) || 'unavailable';
      state.at = Date.now();
      if (onLoad) onLoad();
    })
    .finally(() => { state.loading = false; });
}

export const currentMap = () => state.map;
export const currentError = () => state.error;

/**
 * Draw the map into the price pane.
 *
 * @param {object} g { yOf, plotW, priceH, priceLo, priceHi }
 * @param {object} o { width, minUsd, longColor, shortColor, opacity, showLabels }
 */
export function render(ctx, g, palette, font, o = {}) {
  const map = state.map;
  if (!map || !map.buckets || !map.buckets.length) return;

  const maxW = Math.max(40, Math.min(g.plotW * 0.4, Number(o.width) || 190));
  const minUsd = Number(o.minUsd) || 0;
  const alpha = (Number(o.opacity) || 70) / 100;

  /* Scaled against the largest bucket ON SCREEN, not the largest in the map.
   *
   * A single whale parked forty per cent away flattens every bar near price into nothing if the
   * scale is global - and the levels near price are the entire point. Off-screen size is not
   * information the chart is being asked for. */
  let peak = 0;
  const visible = [];
  for (const b of map.buckets) {
    const total = b.longNotional + b.shortNotional;
    if (total < minUsd) continue;
    if (b.price < g.priceLo || b.price > g.priceHi) continue;
    visible.push(b);
    if (total > peak) peak = total;
  }
  state.drew = visible.length;
  state.total = map.buckets.length;

  /* WHAT IS JUST OFF THE TOP AND BOTTOM.
   *
   * Liquidation levels sit five to sixty per cent from price; a chart showing a two-per-cent band
   * contains none of them, and the overlay's honest answer was an empty column and a legend
   * reading "none in view of 196". True, and useless - the reason to put this on a chart is to
   * know what is waiting, and "nothing here" is not the same as "nothing".
   *
   * BEFORE the early return, deliberately: nothing in view is precisely when this is the only
   * thing worth drawing, and behind the return it could never once have run. */
  drawEdges(ctx, g, map, palette, font, o, minUsd);

  if (!visible.length || peak <= 0) return;

  const rowH = Math.max(1, Math.min(10, (g.priceH / Math.max(12, visible.length)) * 0.8));

  ctx.save();
  ctx.globalAlpha = alpha;
  state.bars = [];
  for (const b of visible) {
    const total = b.longNotional + b.shortNotional;
    const w = Math.max(1, (total / peak) * maxW);
    const y = Math.round(g.yOf(b.price) - rowH / 2);
    /* Which side dominates decides the colour, and a bucket is almost always one-sided: a price
       is either below the longs or above the shorts, rarely both. */
    const longer = b.longNotional >= b.shortNotional;
    ctx.fillStyle = longer ? (o.longColor || palette.sell) : (o.shortColor || palette.buy);
    ctx.fillRect(g.plotW - w, y, w, Math.max(1, rowH));
    state.bars.push({ x: g.plotW - w, y0: y - 2, y1: y + Math.max(1, rowH) + 2, bucket: b });
  }

  /* The largest few get their size printed, because "there is a wall at 71,400" is only useful
     with the number beside it. Drawn after every bar so no bar can cover a label. */
  if (o.showLabels !== false) {
    ctx.globalAlpha = 1;
    ctx.font = `10px ${font}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const top = [...visible].sort(
      (a, b) => (b.longNotional + b.shortNotional) - (a.longNotional + a.shortNotional),
    ).slice(0, 5);
    for (const b of top) {
      const total = b.longNotional + b.shortNotional;
      const txt = total >= 1e9 ? `${(total / 1e9).toFixed(1)}B`
        : total >= 1e6 ? `${(total / 1e6).toFixed(1)}M`
        : `${Math.round(total / 1e3)}k`;
      const y = Math.round(g.yOf(b.price));
      ctx.fillStyle = palette.bg;
      const tw = ctx.measureText(txt).width + 8;
      ctx.fillRect(g.plotW - tw - 3, y - 7, tw, 14);
      ctx.fillStyle = palette.ink;
      ctx.fillText(txt, g.plotW - 7, y);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

const compact = (v) => (v >= 1e9 ? `${(v / 1e9).toFixed(1)}B`
  : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M`
  : `${Math.round(v / 1e3)}k`);

/**
 * Name the nearest cluster above the top of the pane and below the bottom, with its distance.
 * Drawn only when there IS something out there - an edge chip on an empty market would be noise.
 */
function drawEdges(ctx, g, map, palette, font, o, minUsd) {
  const mark = Number(map.mark);
  let above = null;
  let below = null;
  for (const b of map.buckets) {
    const total = b.longNotional + b.shortNotional;
    if (total < minUsd) continue;
    if (b.price > g.priceHi) { if (!above || b.price < above.price) above = { price: b.price, total }; }
    else if (b.price < g.priceLo) { if (!below || b.price > below.price) below = { price: b.price, total }; }
  }
  if (!above && !below) return;

  ctx.save();
  ctx.font = `10px ${font}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const draw = (side, y, up) => {
    if (!side) return;
    const pct = Number.isFinite(mark) && mark > 0 ? ((side.price - mark) / mark) * 100 : null;
    const txt = pct == null
      ? `${up ? '▲' : '▼'} $${compact(side.total)}`
      : `${up ? '▲' : '▼'} $${compact(side.total)}  ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
    const w = ctx.measureText(txt).width + 12;
    const x = g.plotW - 4;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(x - w, y - 8, w, 16);
    ctx.globalAlpha = 1;
    ctx.fillStyle = up ? (o.shortColor || palette.buy) : (o.longColor || palette.sell);
    ctx.fillText(txt, x - 6, y);
  };
  /* Pinned just inside the pane so they read as edges of THIS view rather than as levels. The
     lower one sits further in than the upper: the price pane's bottom runs to the time axis, and
     at ten pixels the chip printed across the hour labels. */
  draw(above, 12, true);
  draw(below, g.priceH - 26, false);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

/**
 * The level under a pointer, if any - the click side of "click a bar and see whose it is".
 * The hit band is the bar's row plus two pixels of grace, from the bar's left edge to the wall.
 */
export function levelAt(x, y) {
  if (!state.bars.length) return null;
  for (const r of state.bars) {
    if (y >= r.y0 && y <= r.y1 && x >= r.x - 4) return r.bucket;
  }
  return null;
}

/**
 * The accounts behind one bucket. The payload's top lists carry the 200 largest per side with
 * address, liquidation price, notional and leverage - which is every position that can matter
 * to a bar you can see - so the drill-in is a filter, not a second request.
 */
export function positionsAt(bucketPrice) {
  const m = state.map;
  if (!m) return [];
  const half = (m.bucketSize || 1) / 2;
  const near = (p) => Math.abs(p.liqPx - bucketPrice) <= half;
  return [...m.topLong.filter(near), ...m.topShort.filter(near)]
    .sort((a, b) => b.notional - a.notional);
}

/** The current mark, for distance columns. */
export const markPrice = () => (state.map ? state.map.mark : null);

/** The raw buckets and mark, for the profile chart. */
export const mapData = () => (state.map
  ? { buckets: state.map.buckets, mark: state.map.mark, bucketSize: state.map.bucketSize }
  : null);

/** The legend row's text, which has to name the venue: these are Hyperliquid accounts. */
export function legendLabel() {
  const m = state.map;
  if (state.error) return `Liq Map HL - ${state.error}`;
  if (!m) return 'Liq Map HL';
  /* "none in view" rather than silence. The difference between "there is nothing" and "there is
     nothing HERE" is the whole reading, and an empty overlay cannot express it on its own. */
  const where = state.total && !state.drew
    ? `none in view of ${state.total}`
    : `${state.drew} levels`;
  return `Liq Map HL ${m.coin} - ${where}, ${m.whaleCount} accounts`;
}

/* ------------------------------------------------------ the summary panel

 * What the map ADDS UP TO, beside the chart: totals per side, then the largest individual
 * liquidations with how far away each one is.
 *
 * The distance is the column that matters and it is the one a bar chart cannot show. A $71M long
 * liquidation is interesting; a $71M long liquidation three per cent below price is a different
 * fact entirely, and the difference between them is whether it can be reached today.
 */

const fmtUsd = (n) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${Math.round(n / 1e3)}k`;
  return `$${Math.round(n)}`;
};

/** Totals and the top rows per side, ready to render. Null when there is no map yet. */
export function summary(topN = 5) {
  const m = state.map;
  if (!m) return null;
  let longUsd = 0;
  let shortUsd = 0;
  for (const b of m.buckets) {
    longUsd += b.longNotional;
    shortUsd += b.shortNotional;
  }
  const away = (px) => (m.mark ? ((px - m.mark) / m.mark) * 100 : 0);
  const rows = (list, side) => (list || []).slice(0, topN).map((r) => ({
    address: r.address,
    short: `${r.address.slice(0, 6)}...`,
    liqPx: r.liqPx,
    notional: r.notional,
    usd: fmtUsd(r.notional),
    awayPct: away(r.liqPx),
    side,
  }));
  return {
    coin: m.coin,
    mark: m.mark,
    whaleCount: m.whaleCount,
    longUsd,
    shortUsd,
    longLabel: fmtUsd(longUsd),
    shortLabel: fmtUsd(shortUsd),
    /* The bar under each total is the SHARE, not the absolute - which side is heavier is the
       question, and two bars scaled independently cannot answer it. */
    longShare: longUsd + shortUsd > 0 ? longUsd / (longUsd + shortUsd) : 0.5,
    topLong: rows(m.topLong, 'long'),
    topShort: rows(m.topShort, 'short'),
  };
}
