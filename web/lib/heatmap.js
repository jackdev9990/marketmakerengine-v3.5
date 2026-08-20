/* Liquidity heatmap — Hyperdash-style price x time depth grid, sourced from Hyperliquid.
 *
 * A first-class settings-tree indicator (liq.* fields). This module owns STREAM state only;
 * user-facing values arrive from app.js via g.liq each frame.
 *
 * Visual: a full price x time grid filling the chart area, painted BEHIND the candles so the
 * footprint stays readable on top. Each column = one L2 snapshot from the ring, positioned by its
 * timestamp. Each row = one price bin. Cell intensity = resting order size. Bid-dominant bins are
 * green, ask-dominant are red. A colour-scale bar on the left shows the size mapping. This is the
 * Hyperdash "Historical" look — a dense heat grid you read at a glance.
 *
 * History: the ring holds ~10 min of 2s snapshots. As the server-side recorder (planned) writes
 * persistent history, the grid will fill further back in time. For now, when the ring is shorter
 * than the visible chart, the grid right-aligns to the live edge with a minimum column width so it
 * is always visible regardless of how little history exists.
 *
 * Mobile-fit: one canvas, skip-threshold on low-intensity cells, grouped fillRects. The server
 * bins to the chart's tick, so payload per poll is a few hundred numbers.
 *
 * This is a no-build plain-JS client module (like draw.js/panes.js): NO TypeScript annotations.
 */

import { PALETTE, short } from './draw.js';

const RING_MAX = 300; // matches the server ring (~10 min at 2s)
const POLL_MS = 2000;
const MIN_COL_W = 2;  // minimum column width in px so the grid is always visible

/* Stream state only. User-facing settings come from g.liq each frame. */
const state = {
  coin: '',
  on: false,
  q: '',
  step: 10,
  rangePct: 0.03,
  src: null,
  ring: [],
  lastMid: 0,
  connected: false,
};

function coinFromSymbol(sym) {
  return String(sym).replace(/USDT$/, '').replace(/-USD$/, '').replace(/USD$/, '');
}

function sync(symbol, liveDay, liq) {
  const coin = coinFromSymbol(symbol);
  const wantOn = liq.show && liveDay;
  const want = `coin=${coin}&step=${liq.step}&range=${liq.rangePct}&on=${wantOn}`;
  if (coin === state.coin && state.on === wantOn && state.q === want) return;
  state.coin = coin;
  state.on = wantOn;
  state.q = want;
  state.step = liq.step;
  state.rangePct = liq.rangePct;
  if (wantOn) startStream();
  else stopStream();
}

function startStream() {
  stopStream();
  const q = new URLSearchParams({
    coin: state.coin, step: String(state.step), range: String(state.rangePct),
  });
  state.src = new EventSource('/api/liquidity?' + q);
  state.src.addEventListener('seed', (ev) => {
    try {
      const snaps = JSON.parse(ev.data);
      state.ring = Array.isArray(snaps) ? snaps : [];
      state.lastMid = state.ring.length ? state.ring[state.ring.length - 1].mid : 0;
      state.connected = true;
    } catch (e) { /* ignore */ }
  });
  state.src.onmessage = (ev) => {
    try {
      const snaps = JSON.parse(ev.data);
      for (const s of snaps) state.ring.push(s);
      while (state.ring.length > RING_MAX) state.ring.shift();
      if (state.ring.length) state.lastMid = state.ring[state.ring.length - 1].mid;
    } catch (e) { /* ignore */ }
  };
  state.src.onerror = () => { state.connected = false; };
  state.connected = true;
}

function stopStream() {
  if (state.src) { state.src.close(); state.src = null; }
  state.ring = [];
  state.lastMid = 0;
  state.connected = false;
}

/** Find the max resting size across all snapshots in the ring, for global intensity scaling. */
function ringMax(ring) {
  let m = 0;
  for (const s of ring) {
    if (!s || !s.bins) continue;
    for (const b of s.bins) { if (b[1] > m) m = b[1]; if (b[2] > m) m = b[2]; }
  }
  return m || 1;
}

/* ---- thermal colour gradients: solid RGB computed from intensity, NOT alpha ----
 * This is the key visual difference from the old renderer. Instead of globalAlpha = opacity * size
 * (which made small orders invisible at 0.6% alpha), the COLOR itself encodes the size through a
 * thermal gradient (dark → bright), and every cell is painted as a SOLID block. Bids lean green,
 * asks lean red, so you see support/resistance walls at a glance. */
const BID_STOPS = [
  [0.00, 10, 14, 20], [0.15, 15, 40, 35], [0.30, 20, 70, 55], [0.50, 25, 120, 90],
  [0.70, 35, 180, 130], [0.85, 47, 211, 155], [1.00, 90, 255, 195],
];
const ASK_STOPS = [
  [0.00, 10, 14, 20], [0.15, 40, 20, 20], [0.30, 70, 30, 30], [0.50, 120, 45, 40],
  [0.70, 180, 60, 55], [0.85, 242, 99, 92], [1.00, 255, 140, 130],
];
function heat(t, stops) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const a = stops[i - 1], b = stops[i];
      const f = (t - a[0]) / (b[0] - a[0] || 1);
      return `rgb(${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)},${Math.round(a[3] + (b[3] - a[3]) * f)})`;
    }
  }
  return `rgb(${stops[stops.length-1][1]},${stops[stops.length-1][2]},${stops[stops.length-1][3]})`;
}

/**
 * Paint the liquidity heatmap as a full price x time grid with SOLID thermal colours.
 * Each cell is a solid block of colour from a gradient (dark → bright), not a transparent wash.
 * Bids are green, asks are red, brightness = resting order size (log-scaled so the big wall does
 * not drown out everything else). Painted behind the candles so the footprint stays readable on
 * top, and the heat shows through the bar gaps.
 */
export function render(ctx, g) {
  const liq = g.liq || { show: false };
  sync(g.symbol, g.liveDay, liq);
  if (!liq.show || !g.liveDay) return;
  const ring = state.ring;
  if (!ring.length) return;
  const latest = ring[ring.length - 1];
  if (!latest || !latest.bins || !latest.bins.length) return;

  const { plotW, barsW, priceH, yOf, priceLo, priceHi } = g;
  const step = liq.step;
  const gMax = ringMax(ring);
  const logMax = Math.log(1 + gMax);

  // aggregate the ring into 36 wide columns that fill the full bars area
  const nCols = Math.min(36, ring.length);
  const colW = barsW / nCols;
  const snapsPerCol = Math.max(1, Math.ceil(ring.length / nCols));

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, plotW, priceH);
  ctx.clip();

  for (let i = 0; i < nCols; i++) {
    const ringStart = i * snapsPerCol;
    const ringEnd = Math.min(ringStart + snapsPerCol, ring.length);
    if (ringStart >= ring.length) break;

    /* Aggregate: max bid and max ask per price bin across this column's snapshots.
     *
     * Each entry remembers the width its snapshot was binned at. The server bins no finer than
     * the book actually is, so that width varies with how coarse the book was at the time, and a
     * column can hold snapshots from either side of a change. Drawing them all at the CONFIGURED
     * width is what produced thin lines with gaps between them. */
    const agg = new Map();
    for (let j = ringStart; j < ringEnd; j++) {
      const s = ring[j];
      if (!s || !s.bins) continue;
      const sStep = s.step > 0 ? s.step : step;
      for (const b of s.bins) {
        let e = agg.get(b[0]);
        if (!e) { e = [0, 0, sStep]; agg.set(b[0], e); }
        if (b[1] > e[0]) e[0] = b[1];
        if (b[2] > e[1]) e[1] = b[2];
        if (sStep > e[2]) e[2] = sStep;
      }
    }

    const x = i * colW;
    const w = colW + 0.5;

    for (const [px, [bid, ask, binStep]] of agg) {
      if (px + binStep < priceLo || px > priceHi) continue;
      const val = Math.max(bid, ask);
      if (val <= 0) continue;

      // log-scale intensity → solid thermal colour (NOT alpha). Every cell is a visible block.
      const intensity = Math.log(1 + val) / logMax;
      const isBid = bid >= ask;

      const yTop = yOf(px + binStep);
      const yBot = yOf(px);
      const h = Math.max(1, yBot - yTop);

      ctx.globalAlpha = liq.opacity; // user's opacity preference; colour already encodes intensity
      ctx.fillStyle = heat(intensity, isBid ? BID_STOPS : ASK_STOPS);
      ctx.fillRect(x, yTop, w, h);
    }
  }
  ctx.globalAlpha = 1;

  // mid-price line: dashed, so you can see where price sits relative to the walls
  const mid = latest.mid;
  if (Number.isFinite(mid) && mid >= priceLo && mid <= priceHi) {
    const my = Math.round(yOf(mid)) + 0.5;
    ctx.setLineDash([4, 4]);
    /* Themed, with the alpha as alpha. This was a frozen rgba near-white sitting beside a label six
     lines below that correctly uses PALETTE.inkDim - so on a light ground the line vanished while
     its own caption stayed legible. */
    ctx.strokeStyle = PALETTE.inkDim;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, my);
    ctx.lineTo(barsW, my);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.font = `9px ${PALETTE.mono}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkDim;
    ctx.fillText('mid ' + mid.toFixed(1), barsW - 60, my - 3);
  }

  ctx.restore();

  // legend: thermal colour-scale bar on the left with real size values
  const lw = 8;
  const lx = 3;
  const ly = 16;
  const lh = priceH - 34;
  const lg = ctx.createLinearGradient(0, ly + lh, 0, ly);
  for (let k = 0; k <= 10; k++) {
    const t = k / 10;
    lg.addColorStop(1 - t, heat(t, BID_STOPS));
  }
  ctx.fillStyle = lg;
  ctx.fillRect(lx, ly, lw, lh);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(lx + 0.5, ly - 0.5, lw, lh + 1);
  ctx.font = `8px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkFaint;
  const ticks = [gMax, gMax * 0.5, gMax * 0.1, 0];
  for (let k = 0; k < ticks.length; k++) {
    const ty = ly + lh - (k / (ticks.length - 1)) * lh;
    ctx.fillText(short(ticks[k]), lx + lw + 3, ty + 3);
  }

  ctx.font = `9px ${PALETTE.mono}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(`HL ${state.coin}  ${step}$/bin  ${ring.length} snaps  ${nCols} cols`, 14, priceH - 5);
}

export function status() {
  return {
    coin: state.coin,
    step: state.step,
    connected: state.connected,
    snapshots: state.ring.length,
    lastMid: state.lastMid,
  };
}

/* A seam for the render check. The ring normally arrives over an EventSource, and the thing worth
 * testing is the RENDERER - the colour a size maps to, the height a bin is drawn at - not the
 * transport. Named so it cannot be mistaken for part of the interface. */
export function __setRingForTest(snaps, liq) {
  state.ring = snaps || [];
  state.on = true;
  state.coin = 'BTC';
  /* Match the key sync() will compute for these options, so the next render treats the stream as
     already established and does not tear the seeded ring down before drawing it. */
  state.q = liq
    ? `coin=BTC&step=${liq.step}&range=${liq.rangePct}&on=true`
    : 'test';
  state.step = liq ? liq.step : 10;
  state.rangePct = liq ? liq.rangePct : 0.01;
  state.connected = true;
}
