/* Liquidity heatmap — the Hyperdash-style depth overlay, sourced from Hyperliquid.
 *
 * Now a first-class settings-tree indicator: the toggle, right-click menu, RAIL button and settings
 * dialog all work through `liq.*` fields in the settings tree, exactly like every other indicator.
 * This module only owns STREAM state (the EventSource, the snapshot ring, connection status) —
 * user-facing values (show/step/rangePct/opacity) arrive from app.js via `g.liq` each frame.
 *
 * Rendering is two layers from the same binned-book ring:
 *  1. Depth bands — the latest snapshot painted as horizontal bands across the plot, one per price
 *     bin, intensity proportional to resting size. Big walls read as bright horizontal lines.
 *  2. Heat ribbon — the recent snapshot ring painted as a price x time mini-heatmap in the live-edge
 *     padding (the empty space left of the axis while pinned to now). The Hyperdash look.
 *
 * Mobile-fit: one canvas, grouped fillRects, a few hundred cells/frame. The server bins to the
 * chart's tick, so payload per poll is a few hundred numbers — trivial on cellular.
 *
 * This is a no-build plain-JS client module (like draw.js/panes.js): NO TypeScript annotations.
 */

import { PALETTE } from './draw.js';

const RING_MAX = 300; // matches the server ring (~10 min at 2s)

/* Stream state only. User-facing settings come from g.liq each frame. */
const state = {
  coin: '',
  on: false,        // whether the stream should currently be open
  q: '',            // last query string, to detect step/coin/on changes
  step: 10,         // active step (drives the SSE query)
  rangePct: 0.03,   // active rangePct (drives the SSE query)
  src: null,        // EventSource
  ring: [],         // LiqSnap[] {ts, mid, bins:[[px,bid,ask],...]}
  lastMid: 0,
  connected: false,
};

function coinFromSymbol(sym) {
  return String(sym).replace(/USDT$/, '').replace(/-USD$/, '').replace(/USD$/, '');
}

/** Ensure the SSE stream matches enabled/coin/step/liveDay. Called every frame from render().
 *  Only streams on the live day — current liquidity on a historical chart would be misleading. */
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
    } catch (e) { /* ignore malformed */ }
  });
  state.src.onmessage = (ev) => {
    try {
      const snaps = JSON.parse(ev.data);
      for (const s of snaps) state.ring.push(s);
      while (state.ring.length > RING_MAX) state.ring.shift();
      if (state.ring.length) state.lastMid = state.ring[state.ring.length - 1].mid;
    } catch (e) { /* ignore malformed */ }
  };
  state.src.onerror = () => { state.connected = false; /* EventSource auto-reconnects */ };
  state.connected = true;
}

function stopStream() {
  if (state.src) { state.src.close(); state.src = null; }
  state.ring = [];
  state.lastMid = 0;
  state.connected = false;
}

/* Largest resting size in a snapshot, used to normalise band width and opacity.
 *
 * Returns at least 1 so the callers' `size / max` can never divide by zero: an empty or all-zero
 * book would otherwise produce NaN widths and silently blank the overlay. */
function maxBin(snap) {
  let mx = 0;
  if (!snap || !snap.bins) return 1;
  for (const b of snap.bins) {
    if (b[1] > mx) mx = b[1];
    if (b[2] > mx) mx = b[2];
  }
  return mx > 0 ? mx : 1;
}

/**
 * Paint the liquidity overlay. Called once per frame from app.js draw(), behind the clusters.
 * `g.liq` carries the user-facing settings from the settings tree; the rest of `g` is geometry
 * the price axis already computed, so nothing is duplicated.
 */
export function render(ctx, g) {
  const liq = g.liq || { show: false };
  sync(g.symbol, g.liveDay, liq);
  if (!liq.show || !g.liveDay) return;
  const ring = state.ring;
  if (!ring.length) return;
  const latest = ring[ring.length - 1];
  if (!latest || !latest.bins || !latest.bins.length) return;

  const { plotW, barsW, priceH, yOf, priceLo, priceHi, edgePad, atLiveEdge } = g;
  const step = liq.step;
  const opacity = liq.opacity;
  const mx = maxBin(latest);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, plotW, priceH);
  ctx.clip();

  /* ---- 1. depth bands: one horizontal band per price bin, intensity = resting size ---- */
  for (const b of latest.bins) {
    const px = b[0];
    const bid = b[1];
    const ask = b[2];
    if (px + step < priceLo || px > priceHi) continue;
    const yTop = yOf(px + step);
    const yBot = yOf(px);
    const h = Math.max(1, yBot - yTop);
    if (bid > 0) {
      ctx.globalAlpha = opacity * (bid / mx);
      ctx.fillStyle = PALETTE.buy;
      ctx.fillRect(0, yTop, (bid / mx) * plotW, h);
    }
    if (ask > 0) {
      ctx.globalAlpha = opacity * (ask / mx);
      ctx.fillStyle = PALETTE.sell;
      const w = (ask / mx) * plotW;
      ctx.fillRect(plotW - w, yTop, w, h);
    }
  }
  ctx.globalAlpha = 1;

  /* ---- 2. heat ribbon: recent depth history in the live-edge padding (Hyperdash look) ---- */
  if (atLiveEdge && edgePad > 18 && ring.length > 1) {
    const rx = barsW;
    const rw = edgePad;
    const colW = Math.max(1.5, rw / Math.min(ring.length, 60));
    const n = Math.min(ring.length, Math.floor(rw / colW));
    let localMax = 0;
    for (let k = ring.length - n; k < ring.length; k++) {
      const s = ring[k];
      if (!s) continue;
      for (const b of s.bins) { if (b[1] > localMax) localMax = b[1]; if (b[2] > localMax) localMax = b[2]; }
    }
    localMax = localMax || 1;
    for (let i = 0; i < n; i++) {
      const s = ring[ring.length - n + i];
      if (!s) continue;
      const x = rx + i * colW;
      for (const b of s.bins) {
        const px = b[0];
        if (px + step < priceLo || px > priceHi) continue;
        const yTop = yOf(px + step);
        const yBot = yOf(px);
        const h = Math.max(1, yBot - yTop);
        const intensity = Math.max(b[1], b[2]) / localMax;
        if (intensity <= 0.02) continue;
        ctx.globalAlpha = opacity * intensity;
        ctx.fillStyle = b[1] >= b[2] ? PALETTE.buy : PALETTE.sell;
        ctx.fillRect(x, yTop, colW + 0.5, h);
      }
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 0.5, 0.5, rw - 1, priceH - 1);
    ctx.font = `9px ${PALETTE.mono}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText('HL liq', rx + 4, 11);
  }

  ctx.restore();

  ctx.font = `9px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(`HL ${state.coin} liq - ${step}$/bin`, 6, priceH - 6);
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
