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

/* His build's HD.warn. The one colour in this file that is not the product's own ink, because it
   is the one thing on the overlay that is not saying which way price would move. */
/* The only import this file has. It is otherwise self-contained on purpose - palette and font
   arrive as arguments - but a spread Math.max over a mapped array is the one thing that turns
   a long list into a stack overflow, and there is no reason to keep a second answer to it. */
import { maxOf } from './extent.js';

const GOLD = '#e8b14d';

const state = {
  coin: '',
  hot: null,      // the level price under the pointer
  tip: null,      // where the pointer is, for the hover readout
  selected: null, // the level whose drill-in window is open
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

/* Its own record rather than a field on state: the two are polled from different routes, and a
   coin with a ladder and no resting stops is ordinary. */
const stops = { coin: '', map: null, at: 0, loading: false };

export function syncStops(symbol, onLoad, ttlMs = 20_000) {
  const coin = baseCoin(symbol);
  if (!coin) return;
  const stale = Date.now() - stops.at > ttlMs;
  if (stops.loading || (coin === stops.coin && !stale)) return;
  stops.loading = true;
  const want = coin;
  fetch(`/api/stops?coin=${encodeURIComponent(coin)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => {
      if (want !== baseCoin(symbol)) return;
      stops.coin = want;
      /* A 404 is ORDINARY here in a way it is not for the ladder: stops are a far thinner dataset
         and most coins carry none at all. */
      stops.map = m && Array.isArray(m.buckets) ? m : null;
      stops.at = Date.now();
      if (onLoad) onLoad();
    })
    .catch(() => {
      if (want !== baseCoin(symbol)) return;
      stops.coin = want;
      stops.map = null;
      stops.at = Date.now();
    })
    .finally(() => { stops.loading = false; });
}

export const currentStops = () => stops.map;
export const currentMap = () => state.map;
export const currentError = () => state.error;

/**
 * Draw the map into the price pane.
 *
 * @param {object} g { yOf, plotW, priceH, priceLo, priceHi }
 * @param {object} o { width, minUsd, longColor, shortColor, opacity }
 */
export function render(ctx, g, palette, font, o = {}) {
  paint(ctx, g, palette, font, o, state.map, true);
}

/* THE OTHER THING THAT RESTS ON THIS BOOK, drawn by the same code.
 *
 * A resting stop is the same event as a liquidation from price's point of view: an order that is
 * not there until price arrives, and is a market order the moment it does. Sell stops arm below
 * and fire as forced selling; buy stops arm above and fire as forced buying - which is exactly
 * the long/short mapping the ladder already paints, so the buckets are renamed into that shape
 * rather than a second renderer being written for them.
 *
 * Not interactive: a stop bucket has no positions behind it to drill into, so it never takes the
 * pointer from a liquidation level at the same price.
 */
const stopsAsMap = () => {
  const m = stops.map;
  if (!m || !Array.isArray(m.buckets) || !m.buckets.length) return null;
  return {
    mark: m.mark,
    bucketSize: m.bucketSize,
    buckets: m.buckets.map((b) => ({
      price: b.price,
      longNotional: b.sellNotional || 0,
      shortNotional: b.buyNotional || 0,
    })),
  };
};

export function renderStops(ctx, g, palette, font, o = {}) {
  paint(ctx, g, palette, font, o, stopsAsMap(), false);
}

/** The map's 98th-percentile bucket, computed once per payload - the stable width denominator. */
let scaleCache = null;
function scaleOf(map) {
  if (scaleCache && scaleCache.map === map) return scaleCache.v;
  const totals = map.buckets.map((b) => b.longNotional + b.shortNotional).sort((a, b) => a - b);
  const v = totals.length ? Math.max(1, totals[Math.floor(totals.length * 0.98)] ?? totals.at(-1)) : 1;
  scaleCache = { map, v };
  return v;
}

function paint(ctx, g, palette, font, o, map, interactive) {
  if (!map || !map.buckets || !map.buckets.length) return;

  const maxW = Math.max(40, Math.min(g.plotW * 0.4, Number(o.width) || 190));
  const minUsd = Number(o.minUsd) || 0;
  const alpha = (Number(o.opacity) || 70) / 100;

  /* Scaled against the largest bucket ON SCREEN, not the largest in the map.
   *
   * A single whale parked forty per cent away flattens every bar near price into nothing if the
   * scale is global - and the levels near price are the entire point. Off-screen size is not
   * information the chart is being asked for. */
  const visible = [];
  for (const b of map.buckets) {
    const total = b.longNotional + b.shortNotional;
    if (total < minUsd) continue;
    if (b.price < g.priceLo || b.price > g.priceHi) continue;
    visible.push(b);
  }
  /* THE WIDTHS ARE SCALED AGAINST THE WHOLE MAP, NOT AGAINST WHAT IS ON SCREEN.
   *
   * Scaling to the largest VISIBLE bucket meant every bar re-sized whenever the biggest one
   * scrolled off the top or bottom - the ladder breathed in and out as you panned, which is the
   * other half of "it jumps around when I zoom". The denominator is the map's own 98th percentile
   * so it changes only when the sweep does, and the percentile rather than the maximum so one
   * whale parked forty per cent away cannot flatten every level near price. Anything above it is
   * simply full width. */
  const peak = scaleOf(map);
  if (interactive) {
    state.drew = visible.length;
    state.total = map.buckets.length;
  }

  /* NO TEXT ON THIS OVERLAY AT ALL. A chip naming the nearest wall off the top and bottom -
     "$1.4M -17.9%" - stood at the edge of the plot, and his read of it was the same as of the
     numbers that used to sit on the bars: "it's not supposed to say any text". The ladder is a
     picture of where the walls are; what one says is what the hover readout is for. */

  if (!visible.length || peak <= 0) return;

  /* A BAR IS EXACTLY THE PRICE IT OWNS, AND NOTHING ELSE DECIDES ITS HEIGHT.
   *
   * "It changes size frequently, randomly, without me doing anything - from thick to small." Three
   * rules were fighting over the height: the bucket's own band, half the gap to its nearest drawn
   * neighbour, and a flat pixel cap. The middle one is why it moved on its own - the nearest
   * neighbour is whichever level happens to be DRAWN, so a level appearing or dropping out on the
   * twenty-second refresh, or a pan bringing one into view, silently re-sized the bars around it.
   *
   * The buckets are a uniform ladder now ($100 on BTC), so they tile by construction: the band in
   * pixels is the whole answer, it scales smoothly with any zoom, and nothing outside the bar can
   * change it. One pixel is the floor, because a bar that rounds to nothing is a level that is not
   * on the chart. */
  const stepPx = Number(map.bucketSize) > 0
    ? Math.abs(g.yOf(g.priceLo) - g.yOf(g.priceLo + Number(map.bucketSize)))
    : 3;
  const barH = Math.max(1, stepPx);
  const rows = visible
    .map((b) => ({ b, y: g.yOf(b.price), total: b.longNotional + b.shortNotional }))
    .filter((r) => Number.isFinite(r.y))
    .sort((a, b) => a.y - b.y);
  for (const r of rows) {
    r.top = r.y - barH / 2;
    r.h = barH;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  if (interactive) state.bars = [];
  for (const r of rows) {
    const b = r.b;
    const w = Math.max(6, Math.min(1, r.total / peak) * maxW);
    const x0 = g.plotW - w;
    /* Which side dominates decides the colour, and a bucket is almost always one-sided: a price
       is either below the longs or above the shorts, rarely both. */
    const longer = b.longNotional >= b.shortNotional;
    /* LIT IS GOLD. His build used HD.warn - #e8b14d - for the hovered level and for the one whose
       drill-in window is open, and it is the "yellow rectangle highlight when you hover on the
       candles" he asked for by name. */
    const lit = interactive && ((state.hot != null && b.price === state.hot)
      || (state.selected != null && b.price === state.selected));
    const ink = lit ? GOLD : (longer ? (o.longColor || palette.sell) : (o.shortColor || palette.buy));
    /* Rounded at the tip, square against the axis - the bar is anchored at the price it names, and
       a radius on that end would leave a sliver of ground between the two. */
    const rad = r.h >= 5 ? 2 : 0;
    ctx.beginPath();
    ctx.moveTo(g.plotW, r.top);
    ctx.lineTo(x0 + rad, r.top);
    if (rad) ctx.arcTo(x0, r.top, x0, r.top + rad, rad);
    ctx.lineTo(x0, r.top + r.h - rad);
    if (rad) ctx.arcTo(x0, r.top + r.h, x0 + rad, r.top + r.h, rad);
    ctx.lineTo(g.plotW, r.top + r.h);
    ctx.closePath();
    ctx.globalAlpha = alpha * (lit ? 1 : 0.9);
    ctx.fillStyle = ink;
    ctx.fill();
    /* A one-pixel rim a shade brighter, drawn INSIDE the shape. A flat fill with no edge lets a
       run of neighbouring levels blur into one smear; the rim is what makes the ladder countable,
       and it is what his build used. */
    if (r.h >= 3) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = alpha;
    if (interactive) state.bars.push({ x: x0, y0: r.top - 1, y1: r.top + r.h + 1, bucket: b });
  }

  /* NO NUMBERS ON THE BARS. The five largest used to carry their notional in white, and his read
     of it was flat: "you don't need to add numbers on the liquidation heat map - when you hover or
     click them it will show". A value printed over a ladder is a label the reader did not ask for
     on four levels out of four hundred; the tooltip below answers for whichever one they point at.
     The reference draws none either. */
  /* 20j, THE PHONE CANNOT HOVER. The desktop's answer to "what does one of these say" is the
     hover tip; a thumb has none, so the biggest levels on screen name themselves - price then
     size, biggest first, and a tag that would print on top of the last one is skipped. The
     desktop keeps the quiet ladder: "it's not supposed to say any text" was his verdict on the
     DESKTOP overlay, where the hover readout exists to answer the question. */
  const tagTop = Math.max(0, Number(o.tagTop) || 0);
  if (tagTop > 0 && rows.length) {
    const tagged = [...rows].sort((a, b) => b.total - a.total).slice(0, tagTop);
    ctx.save();
    ctx.font = `10px ${font}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    let lastY = -100;
    for (const r of tagged) {
      const mid = r.top + r.h / 2;
      if (Math.abs(mid - lastY) < 13) continue;
      const price = r.b.price >= 1000 ? Math.round(r.b.price).toLocaleString() : r.b.price.toFixed(2);
      const text = `${price}  ${compact(r.total)}`;
      const tw = ctx.measureText(text).width;
      const y = Math.max(8, Math.min(mid, g.priceH - 8));
      ctx.fillStyle = 'rgba(10, 12, 16, 0.72)';
      ctx.fillRect(g.plotW - tw - 12, y - 8, tw + 10, 16);
      ctx.fillStyle = palette.ink;
      ctx.fillText(text, g.plotW - 7, y);
      lastY = mid;
    }
    ctx.restore();
  }
  if (interactive && state.hot != null && state.tip) drawTip(ctx, g, palette, font, map);
  /* Diagnostic, in the shape the rest of this app uses (window.__marks, window.__colEdges): where
     the bars actually landed, so a headless run can point at one instead of guessing pixels. */
  if (interactive && typeof window !== 'undefined') window.__liqBars = () => state.bars;
  ctx.restore();
}

/* THEIR TOOLTIP, WORD FOR WORD: the band, then the side and what sits in it.
 *
 *   Price: $82,800 - $82,900
 *   Short Liquidations: $48.3M
 */
function drawTip(ctx, g, palette, font, map) {
  const b = map.buckets.find((x) => x.price === state.hot);
  if (!b) return;
  const step = Number(map.bucketSize) || 0;
  const lo = b.price - step / 2;
  const hi = b.price + step / 2;
  const dp = step > 0 && step < 1 ? Math.max(0, Math.ceil(-Math.log10(step))) : 0;
  const px = (v) => `$${v.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
  const longer = b.longNotional >= b.shortNotional;
  const side = longer ? 'Long' : 'Short';
  const total = longer ? b.longNotional : b.shortNotional;
  const lines = [
    { text: `Price: ${px(lo)} - ${px(hi)}`, ink: palette.ink },
    { text: `${side} Liquidations: $${compact(total)}`, ink: longer ? palette.sell : palette.buy },
  ];
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.font = `11px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const w = maxOf(lines, (l) => ctx.measureText(l.text).width) + 20;
  const h = 44;
  /* Left of the pointer and inside the plot: the ladder lives on the right wall, so a tip drawn
     to the right of the bar would hang off the chart on every level. */
  let x = state.tip.x - w - 14;
  if (x < 4) x = Math.min(state.tip.x + 14, g.plotW - w - 4);
  const y = Math.max(2, Math.min(state.tip.y - h / 2, g.priceH - h - 2));
  ctx.fillStyle = palette.panel || palette.bg;
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, w, h, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = lines[0].ink;
  ctx.fillText(lines[0].text, x + 10, y + 14);
  ctx.fillStyle = lines[1].ink;
  ctx.fillText(lines[1].text, x + 10, y + 30);
  ctx.restore();
}

const compact = (v) => (v >= 1e9 ? `${(v / 1e9).toFixed(1)}B`
  : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M`
  : `${Math.round(v / 1e3)}k`);

export const setHot = (price, x = null, y = null) => {
  state.hot = price;
  /* Where to draw the tip. Null when the pointer left the ladder, so a stale box cannot outlive
     the hover that made it. */
  state.tip = price != null && x != null ? { x, y } : null;
};
export const setSelected = (price) => { state.selected = price; };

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

/**
 * The price range these LEVELS need, so the chart can be asked to show them.
 *
 * The chart pins its axis to the candles - a couple of per cent of price - and a liquidation
 * ladder runs tens of per cent either way. So with this overlay on and the axis left alone, every
 * level is outside the range and the honest picture is two lines of off-screen totals and nothing
 * else. That is what it looked like, and it is what his own build hit: the note on that line reads
 * "TV pins the axis to the candles (~3%), which made the candles huge and hid most levels
 * off-screen ... the candles shrink and the whole map shows at once".
 *
 * Central band by WEIGHT, not min to max: one account with a liquidation price at four thousand
 * dollars would otherwise own the axis. The candles are always inside it, because a chart whose
 * own price runs off the top is broken however good the overlay looks. And the reach is capped,
 * because the far tail of the ladder is what the Liq Map view's cumulative panel is for.
 *
 * @returns {[lo, hi] | null}
 */
export function bandOf(candleLo, candleHi, awayCap = 0.12, trim = 0.08) {
  const map = state.map;
  if (!map || !Array.isArray(map.buckets) || !map.buckets.length) return null;
  const mark = Number(map.mark) > 0 ? Number(map.mark)
    : (Number.isFinite(candleHi) && Number.isFinite(candleLo) ? (candleHi + candleLo) / 2 : 0);
  if (!mark) return null;

  /* A liquidation price this far from the mark is not a liquidation price - Hyperliquid reports
     some at 163 billion against a 77,000 mark, and one of those sets the top of the axis. */
  const rows = [];
  let total = 0;
  for (const b of map.buckets) {
    const p = Number(b.price);
    const nUsd = (Number(b.longNotional) || 0) + (Number(b.shortNotional) || 0);
    if (!Number.isFinite(p) || p <= mark / 20 || p >= mark * 20 || nUsd <= 0) continue;
    rows.push([p, nUsd]);
    total += nUsd;
  }
  if (!rows.length || total <= 0) return null;
  rows.sort((a, b) => a[0] - b[0]);
  const cut = total * trim;
  let acc = 0;
  let lo = rows[0][0];
  for (const r of rows) { acc += r[1]; if (acc >= cut) { lo = r[0]; break; } }
  acc = 0;
  let hi = rows[rows.length - 1][0];
  for (let i = rows.length - 1; i >= 0; i--) { acc += rows[i][1]; if (acc >= cut) { hi = rows[i][0]; break; } }

  lo = Math.max(lo, mark * (1 - awayCap));
  hi = Math.min(hi, mark * (1 + awayCap));
  if (Number.isFinite(candleLo)) lo = Math.min(lo, candleLo);
  if (Number.isFinite(candleHi)) hi = Math.max(hi, candleHi);
  if (!(hi > lo)) return null;
  /* THE CANDLES KEEP A QUARTER OF THE AXIS. The ladder runs by per cents around the mark and the
     candles by fractions of one - at the ladder's natural scale the candles compressed into a
     sliver at the bottom edge, and the map read as confetti with no chart in it (his report:
     "can't see the ... candles"). When the ladder outgrows ~3.5x the candle range, the band is
     drawn back toward the mark until the candles own 28% of it: nearest levels survive, the far
     reach does not, and the chart is a chart again. */
  if (Number.isFinite(candleLo) && Number.isFinite(candleHi) && candleHi > candleLo) {
    const span = hi - lo;
    const minShare = 0.28;
    if (span > 0 && candleHi - candleLo < minShare * span) {
      const k = ((candleHi - candleLo) / minShare) / span;
      lo = mark - (mark - lo) * k;
      hi = mark + (hi - mark) * k;
    }
  }
  const pad = (hi - lo) * 0.04;
  return [lo - pad, hi + pad];
}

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
export function summary(topN = 5, markFallback = null) {
  const m = state.map;
  if (!m) return null;
  /* HYPERLIQUID'S MARK GOES MISSING IN BURSTS - one 429 anywhere puts every read into a cooldown
     that yields null - and `away` used to answer 0 for it. So a panel of levels five to thirty
     per cent from price printed "+0.0%" down the whole column: not a missing number, a wrong one,
     and the one column that decides whether a level can be reached today.
     The chart under this panel always has a price, so the caller hands it over; with neither, the
     distance is left unsaid. */
  const mark = Number.isFinite(m.mark) && m.mark > 0 ? m.mark
    : (Number.isFinite(markFallback) && markFallback > 0 ? markFallback : null);
  let longUsd = 0;
  let shortUsd = 0;
  for (const b of m.buckets) {
    longUsd += b.longNotional;
    shortUsd += b.shortNotional;
  }
  const away = (px) => (mark ? ((px - mark) / mark) * 100 : null);
  /* THE ROW'S DOLLARS ARE THE POSITION AT ITS LIQUIDATION PRICE, which is what the reference
     prints: 1268 BTC at $28,933 is a $36.7M row there and was a $100.1M row here, because
     `notional` is the same position valued at the MARK. Both numbers are true and only one of
     them answers "how much gets forced out when this level is reached". The totals stay at the
     mark - theirs do too: 17,725 BTC against $1.4B is the mark, not the ladder. */
  const rows = (list, side) => (list || []).slice(0, topN).map((r) => ({
    address: r.address,
    short: r.address.slice(0, 6),
    liqPx: r.liqPx,
    sz: r.sz,
    notional: r.notional,
    usd: fmtUsd(r.notional),
    atLiq: r.sz * r.liqPx,
    atLiqLabel: fmtUsd(r.sz * r.liqPx),
    awayPct: away(r.liqPx),
    side,
  }));
  return {
    coin: m.coin,
    mark,
    whaleCount: m.whaleCount,
    longUsd,
    shortUsd,
    longLabel: fmtUsd(longUsd),
    shortLabel: fmtUsd(shortUsd),
    /* The two headline figures the reference leads with: the side in COINS and how many positions
       are on it. Both come off the map itself, never off the top-N list - that list is five rows
       and the sentence is about every account on the side. */
    longSz: m.longSz ?? 0,
    shortSz: m.shortSz ?? 0,
    longCount: m.longCount ?? 0,
    shortCount: m.shortCount ?? 0,
    /* The bar under each total is the SHARE, not the absolute - which side is heavier is the
       question, and two bars scaled independently cannot answer it. */
    longShare: longUsd + shortUsd > 0 ? longUsd / (longUsd + shortUsd) : 0.5,
    topLong: rows(m.topLong, 'long'),
    topShort: rows(m.topShort, 'short'),
  };
}
