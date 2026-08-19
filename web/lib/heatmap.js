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
 *
 * Design choices that make it READABLE rather than just "technically present":
 *  - AGGREGATE the ring into 30-40 wide columns that fill the full chart width, instead of 300
 *    2px streaks. Each column takes the MAX bid/ask per price bin across its snapshot window,
 *    so persistent walls stay bright.
 *  - LOG-SCALE intensity: log(1+size)/log(1+gMax). A single big wall no longer drowns out
 *    everything else; small resting orders are still visible.
 *  - MINIMUM ALPHA floor of 0.12: even small orders show as a faint band, so the grid always
 *    has visible structure instead of being mostly invisible.
 *  - MID-PRICE LINE: dashed horizontal so you can see where price sits relative to the walls.
 *  - LEGEND with actual size values at 4 points on the scale.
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
  const opacity = liq.opacity;
  const gMax = ringMax(ring);
  const logMax = Math.log(1 + gMax);

  /* ---- aggregate the ring into N wide columns that fill the full bars area ---- */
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

    // aggregate: max bid and max ask per price bin across this column's snapshots
    const agg = new Map();
    for (let j = ringStart; j < ringEnd; j++) {
      const s = ring[j];
      if (!s || !s.bins) continue;
      for (const b of s.bins) {
        let e = agg.get(b[0]);
        if (!e) { e = [0, 0]; agg.set(b[0], e); }
        if (b[1] > e[0]) e[0] = b[1];
        if (b[2] > e[1]) e[1] = b[2];
      }
    }

    const x = i * colW;
    const w = colW + 0.5;

    for (const [px, bid, ask] of agg) {
      if (px + step < priceLo || px > priceHi) continue;
      const val = Math.max(bid, ask);
      if (val <= 0) continue;

      // log-scale intensity with a minimum visibility floor
      const intensity = Math.log(1 + val) / logMax;
      const alpha = Math.max(0.12, opacity * intensity);

      const yTop = yOf(px + step);
      const yBot = yOf(px);
      const h = Math.max(1, yBot - yTop);

      ctx.globalAlpha = alpha;
      ctx.fillStyle = bid >= ask ? PALETTE.buy : PALETTE.sell;
      ctx.fillRect(x, yTop, w, h);
    }
  }
  ctx.globalAlpha = 1;

  /* ---- mid-price line: dashed, so you can see where price sits relative to the walls ---- */
  const mid = latest.mid;
  if (Number.isFinite(mid) && mid >= priceLo && mid <= priceHi) {
    const my = Math.round(yOf(mid)) + 0.5;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = PALETTE.inkDim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, my);
    ctx.lineTo(barsW, my);
    ctx.stroke();
    ctx.setLineDash([]);
    // mid label
    ctx.font = `9px ${PALETTE.mono}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkDim;
    ctx.fillText('mid ' + mid.toFixed(1), barsW - 60, my - 3);
  }

  ctx.restore();

  /* ---- legend: colour-scale bar on the left with real size values ---- */
  const lw = 6;
  const lx = 3;
  const ly = 14;
  const lh = priceH - 30;
  const grad = ctx.createLinearGradient(0, ly + lh, 0, ly);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.5, PALETTE.buy);
  grad.addColorStop(1, PALETTE.buyHi);
  ctx.fillStyle = grad;
  ctx.fillRect(lx, ly, lw, lh);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(lx + 0.5, ly - 0.5, lw, lh + 1);

  // 4 size labels along the scale
  ctx.font = `8px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkFaint;
  const ticks = [gMax, gMax * 0.5, gMax * 0.1, 0];
  for (let k = 0; k < ticks.length; k++) {
    const ty = ly + lh - (k / (ticks.length - 1)) * lh;
    ctx.fillText(short(ticks[k]), lx + lw + 3, ty + 3);
  }

  /* ---- bottom info bar ---- */
  ctx.font = `9px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(`HL ${state.coin} liq  ${step}$/bin  ${ring.length} snaps  ${nCols} cols`, 12, priceH - 5);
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
