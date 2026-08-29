/* Liquidation levels, drawn on the CHART - not on a chart of their own.
 *
 * WHY THIS EXISTS AT ALL, in his words: "Can't you add the BTCUSD chart that I use on normal
 * orderflow? If I click new tab, search, inverse, BTCUSD Bybit - why can't we put that same chart
 * on the liquidation heatmap instead of the current chart that's there? And then overlay the
 * liquidation levels on top of that."
 *
 * He is right, and it is the answer to almost every complaint the liquidation map has collected.
 * The map view draws its own candles with its own renderer, its own pan and zoom, its own price
 * axis and its own idea of how wide a candle is - so it could never behave like the chart he
 * spends the day in, however many of its behaviours were copied across one at a time. "I cannot
 * move around like on the BTCUSD chart", "the candles are still not the best", "measure their
 * candles so ours are the same": all one problem, and porting behaviours was always going to be
 * chasing it. Drawing on the real chart ends it by construction. The candles ARE the chart's
 * candles, at the chart's tick, on the chart's axis, moved by the chart's own gestures.
 *
 * It is also what his own build did. HyperDiscipline's LiqOverlay.jsx was exactly this - an
 * overlay pinned to the trading chart's price scale, not a second chart - and this file is that
 * component's drawing rules ported onto our own engine:
 *
 *   - right-flush bars growing LEFT from the price axis, length by notional;
 *   - BANDED heights: each level owns the price from the midpoint of the gap above it to the
 *     midpoint of the gap below, so neighbours touch and there are no invented gaps;
 *   - flat fill with a one-pixel rim a shade brighter, 2px radius on the tip only;
 *   - hovered or selected goes gold (#e8b14d, his HD.warn);
 *   - off-range totals named in plain text at the top and bottom right.
 *
 * This module owns its own polling of /api/liqmap, because the overlay has to work whether or not
 * anybody has opened the Liq Map view. Everything user-facing arrives from app.js each frame.
 */

const POLL_MS = 20_000;
const GOLD = '#e8b14d';

/* His build's half-band cap, in pixels. A lone level in a sparse ladder would otherwise own half
   the pane and read as a slab rather than as a price. */
const HALF_MAX = 30;

const state = {
  coin: '',
  on: false,
  map: null,      // the last good /api/liqmap payload
  at: 0,
  inflight: false,
  timer: 0,
  /* Set by the renderer each frame so the hit test and the app's hover card agree with the
     picture without recomputing the geometry. */
  rows: [],
  hot: null,      // the price under the pointer, or null
  selected: null, // the price whose drill-in window is open
};

/** Hyperliquid names coins, the chart names symbols. BTCUSD / BTCUSDT / BTC-USD all mean BTC. */
export function coinOf(symbol) {
  return String(symbol || '').replace(/USDT$/, '').replace(/-USD$/, '').replace(/USD$/, '').toUpperCase();
}

function poll() {
  if (!state.on || state.inflight || !state.coin) return;
  if (Date.now() - state.at < POLL_MS) return;
  state.inflight = true;
  const coin = state.coin;
  fetch(`/api/liqmap?coin=${encodeURIComponent(coin)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => {
      /* KEEP THE LAST GOOD MAP. One refused tick used to empty everything for twenty seconds and
         then put it back, which is a flicker rather than a fact about the market. */
      if (m && Array.isArray(m.buckets) && state.coin === coin) {
        state.map = m;
        state.at = Date.now();
      }
    })
    .catch(() => { /* a blip is not a market with no levels in it */ })
    .finally(() => { state.inflight = false; });
}

/** Called every frame from app.js with the chart's symbol and whether the overlay is wanted. */
export function sync(symbol, on) {
  const coin = coinOf(symbol);
  if (coin !== state.coin) {
    state.coin = coin;
    state.map = null;
    state.at = 0;
    state.rows = [];
    state.selected = null;
  }
  state.on = !!on;
  if (state.on) {
    poll();
    if (!state.timer) state.timer = setInterval(poll, 4000);
  } else if (state.timer) {
    clearInterval(state.timer);
    state.timer = 0;
  }
}

export const mapOf = () => state.map;
export const setHot = (price) => { state.hot = price; };
export const setSelected = (price) => { state.selected = price; };

/**
 * The level under a y pixel, or null.
 *
 * Measured against the band each level actually owns rather than a fixed tolerance, so what
 * answers a click is exactly what is lit under the pointer at any zoom.
 */
export function hitAt(y) {
  let best = null;
  for (const r of state.rows) {
    if (y >= r.y && y <= r.y + r.h) {
      if (!best || r.h < best.h) best = r;   // the tighter band wins where two touch
    }
  }
  return best;
}

const hexA = (hex, a) => {
  const h = String(hex).replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};

const fmtUsd = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B`
  : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}k`);

/**
 * Draw the levels over the chart.
 *
 * @param ctx  the chart's own 2D context
 * @param g    { left, barsW, plotTop, plotBottom, yOf, priceLo, priceHi }
 * @param o    { opacity, maxLen, minPercent, showEdges, longColor, shortColor }
 */
export function render(ctx, g, o) {
  state.rows = [];
  const m = state.map;
  if (!m || !Array.isArray(m.buckets) || !m.buckets.length) return;
  const { left, barsW, plotTop, plotBottom, yOf, priceLo, priceHi } = g;
  if (!(barsW > 0) || !(plotBottom > plotTop) || !(priceHi > priceLo)) return;
  const right = left + barsW;

  /* On screen, and worth drawing. A bucket is nearly always one-sided, so the side is whichever
     of the two carries it and the notional is that side's - summing them would invent a level
     that is long and short at once. */
  const vis = [];
  let maxN = 0;
  let aboveUsd = 0;
  let belowUsd = 0;
  for (const b of m.buckets) {
    const price = Number(b.price);
    const ln = Number(b.longNotional) || 0;
    const sn = Number(b.shortNotional) || 0;
    const n = Math.max(ln, sn);
    if (!Number.isFinite(price) || price <= 0 || n <= 0) continue;
    if (price > priceHi) { aboveUsd += ln + sn; continue; }
    if (price < priceLo) { belowUsd += ln + sn; continue; }
    const y = yOf(price);
    if (!Number.isFinite(y) || y < plotTop - 2 || y > plotBottom + 2) continue;
    vis.push({ price, n, isLong: ln >= sn, y, b });
    if (n > maxN) maxN = n;
  }
  if (!vis.length && !aboveUsd && !belowUsd) return;

  /* THE BANDED HEIGHTS, his build's own rule: each level owns from the midpoint of the gap above
     it to the midpoint of the gap below, so adjacent bars TOUCH - a real ladder, not thin ticks
     with invented space around them - and a lone level in a sparse ladder is capped rather than
     becoming a slab. */
  vis.sort((a, b) => a.y - b.y);
  for (let i = 0; i < vis.length; i++) {
    const up = i > 0 ? vis[i].y - vis[i - 1].y : Infinity;
    const dn = i < vis.length - 1 ? vis[i + 1].y - vis[i].y : Infinity;
    const upH = Math.min(up / 2, HALF_MAX);
    const dnH = Math.min(dn / 2, HALF_MAX);
    vis[i].h = Math.max(3, (Number.isFinite(upH) ? upH : HALF_MAX) + (Number.isFinite(dnH) ? dnH : HALF_MAX));
    vis[i].top = vis[i].y - (Number.isFinite(upH) ? upH : HALF_MAX);
  }

  const alpha = Math.max(0.05, Math.min(1, (o.opacity ?? 70) / 100));
  const maxLen = Math.max(0.05, Math.min(1, (o.maxLen ?? 55) / 100)) * barsW;
  const floorFrac = Math.max(0, Math.min(0.9, (o.minPercent ?? 0) / 100));

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, plotTop, barsW, plotBottom - plotTop);
  ctx.clip();

  for (const r of vis) {
    const frac = maxN > 0 ? r.n / maxN : 0;
    if (frac < floorFrac) continue;
    const w = Math.max(6, frac * maxLen);
    const x0 = right - w;
    const top = Math.max(plotTop, r.top);
    const h = Math.min(r.h, plotBottom - top);
    if (h <= 0) continue;
    state.rows.push({ price: r.price, y: top, h, n: r.n, isLong: r.isLong, b: r.b });

    const lit = (state.hot != null && r.price === state.hot)
      || (state.selected != null && r.price === state.selected);
    const ink = lit ? GOLD : (r.isLong ? (o.longColor || '#ff7a8a') : (o.shortColor || '#4ade80'));
    /* Rounded at the tip, square against the axis: the bar is anchored at the price it names, and
       a radius on that end would leave a sliver of ground between the two. */
    const rad = h >= 5 ? 2 : 0;
    ctx.beginPath();
    ctx.moveTo(right, top);
    ctx.lineTo(x0 + rad, top);
    if (rad) ctx.arcTo(x0, top, x0, top + rad, rad);
    ctx.lineTo(x0, top + h - rad);
    if (rad) ctx.arcTo(x0, top + h, x0 + rad, top + h, rad);
    ctx.lineTo(right, top + h);
    ctx.closePath();
    ctx.fillStyle = hexA(ink, (lit ? 0.88 : 0.6) * alpha);
    ctx.fill();
    if (h >= 3) {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = hexA(ink, (lit ? 1 : 0.9) * alpha);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();

  /* What is off the top and the bottom. Without it a zoomed-in chart looks like a market with no
     levels above it, when in fact most of the ladder is just off screen. Plain coloured text: his
     own note on that line says a pill or an arrow glyph there reads as AI chrome. */
  if (o.showEdges !== false && (aboveUsd > 0 || belowUsd > 0)) {
    ctx.save();
    ctx.font = '600 10px Inter, system-ui';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    if (aboveUsd > 0) {
      ctx.fillStyle = hexA(o.shortColor || '#4ade80', 0.95);
      ctx.fillText(`${fmtUsd(aboveUsd)} short liqs above`, right - 8, plotTop + 12);
    }
    if (belowUsd > 0) {
      ctx.fillStyle = hexA(o.longColor || '#ff7a8a', 0.95);
      ctx.fillText(`${fmtUsd(belowUsd)} long liqs below`, right - 8, plotBottom - 12);
    }
    ctx.restore();
  }
}

/* Test seams. The renderer is the thing worth checking and it needs no network. */
export function __setMapForTest(m) { state.map = m; state.coin = m ? 'TEST' : ''; }
export function __rowsForTest() { return state.rows; }
