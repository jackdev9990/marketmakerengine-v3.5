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

/**
 * Paint the liquidity heatmap as a full price x time grid, behind the candles.
 * Called once per frame from app.js draw().
 */
export function render(ctx, g) {
  const liq = g.liq || { show: false };
  sync(g.symbol, g.liveDay, liq);
  if (!liq.show || !g.liveDay) return;
  const ring = state.ring;
  if (!ring.length) return;
  const latest = ring[ring.length - 1];
  if (!latest || !latest.bins || !latest.bins.length) return;

  const { plotW, barsW, priceH, yOf, priceLo, priceHi, atLiveEdge } = g;
  const step = liq.step;
  const opacity = liq.opacity;
  const gMax = ringMax(ring);

  /* ---- compute column layout ----
   * Each snapshot maps to an X via xOfTime(ts). If the time-based column width is >= MIN_COL_W,
   * use time-accurate positioning (correct as history grows). Otherwise right-align the grid to
   * the live edge with MIN_COL_W columns so it's always visible (the Hyperdash look, now). */
  let colX, colW, nCols;
  const hasXOfTime = typeof g.xOfTime === 'function';

  if (hasXOfTime) {
    // probe the time-based width
    const x0 = g.xOfTime(latest.ts);
    const x1 = g.xOfTime(latest.ts - POLL_MS);
    const timeW = Number.isFinite(x0) && Number.isFinite(x1) ? Math.abs(x0 - x1) : 0;

    if (timeW >= MIN_COL_W) {
      // time-accurate: each snapshot at its real position
      nCols = ring.length;
      colW = 0; // computed per-snapshot
      colX = (i) => g.xOfTime(ring[i].ts);
    } else {
      // right-aligned grid: fills from the right edge leftward
      nCols = Math.min(ring.length, Math.floor(barsW / MIN_COL_W));
      colW = Math.max(MIN_COL_W, barsW / nCols);
      const rightEdge = atLiveEdge ? barsW : (g.xOfTime(latest.ts) || barsW);
      colX = (i) => rightEdge - (nCols - i) * colW;
    }
  } else {
    // no time mapper: right-align to barsW
    nCols = Math.min(ring.length, Math.floor(barsW / MIN_COL_W));
    colW = Math.max(MIN_COL_W, barsW / nCols);
    colX = (i) => barsW - (nCols - i) * colW;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, plotW, priceH);
  ctx.clip();

  /* ---- draw the price x time grid ---- */
  for (let i = 0; i < nCols; i++) {
    const s = ring[ring.length - nCols + i];
    if (!s || !s.bins) continue;
    const x = colX(i);
    const w = colW > 0 ? colW + 0.5 : (colX(i + 1) - x + 0.5);
    if (x + w < 0 || x > plotW) continue;

    for (const b of s.bins) {
      const px = b[0];
      const bid = b[1];
      const ask = b[2];
      if (px + step < priceLo || px > priceHi) continue;
      const intensity = Math.max(bid, ask) / gMax;
      if (intensity < 0.015) continue; // skip near-empty cells — the big perf win

      const yTop = yOf(px + step);
      const yBot = yOf(px);
      const h = Math.max(1, yBot - yTop);

      ctx.globalAlpha = opacity * Math.min(1, intensity);
      ctx.fillStyle = bid >= ask ? PALETTE.buy : PALETTE.sell;
      ctx.fillRect(x, yTop, w, h);
    }
  }
  ctx.globalAlpha = 1;

  /* ---- colour-scale bar on the left (Hyperdash: "colour key scale on the left side") ---- */
  const scaleW = 5;
  const scaleX = 2;
  const grad = ctx.createLinearGradient(0, priceH - 2, 0, 2);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, PALETTE.buy);
  ctx.fillStyle = grad;
  ctx.fillRect(scaleX, 2, scaleW, priceH - 4);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(scaleX + 0.5, 1.5, scaleW, priceH - 3);

  // size labels at top and bottom of the scale
  ctx.font = `8px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(short(gMax), scaleX + scaleW + 3, 10);
  ctx.fillText('0', scaleX + scaleW + 3, priceH - 4);

  ctx.restore();

  /* ---- source disclosure label ---- */
  ctx.font = `9px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(`HL ${state.coin} liq - ${step}$/bin - ${state.ring.length} snaps`, 12, priceH - 6);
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
