/* Footprint viewer.
 *
 * Layout follows Exocharts' information architecture - price pane with clusters, CVD below,
 * footprint bar statistics at the foot, flat toolbar - because that is the muscle memory we are
 * matching. Palette, type and chrome are ours.
 *
 * Perf shape is the one the plan specifies: the server sends only the visible window, the client
 * draws it. Fills are batched by colour, DPR is capped at 2 (iPhone reports 3, and the third
 * sample is invisible on a grid of small rectangles while costing 2.25x the fill rate), and
 * cluster text is only drawn when a cell is actually big enough to read.
 */

const S = {
  symbol: 'BTCUSD',
  tf: 15,
  tick: 10,
  mode: 'bidask',
  date: null,
  bars: [],
  // viewport
  i0: 0,          // index of leftmost visible bar
  barW: 84,       // px per bar
  priceLo: 0,
  priceHi: 0,
  hover: null,
  imbalanceRatio: 2.5,   // read 1:1 from his Exocharts install (imbalancePerc = 250)
  minStack: 3,           // stackedImbalancesSettings.minStack
  valueAreaPct: 0.68,
};

const cv = document.getElementById('chart');
const ctx = cv.getContext('2d', { alpha: false });
const $ = (id) => document.getElementById(id);

const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const fmt = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const short = (n) => {
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return Math.round(n).toString();
};
const hhmm = (ms) => new Date(ms).toISOString().slice(11, 16);

/* ---------------------------------------------------------------- data */

async function loadMeta() {
  const r = await fetch('/api/meta').then((x) => x.json());
  const ds = r.datasets || [];
  if (!ds.length) return null;
  const best = ds.slice().sort((a, b) => (a.last < b.last ? 1 : -1))[0];
  $('venue').textContent = best.venue;
  $('sym').textContent = best.symbol;
  S.symbol = best.symbol;
  const spread = ds.map((d) => `$${d.tick}/${d.tfMinutes}m ${d.first}..${d.last}`).join('   ');
  $('src').textContent = spread;
  return best;
}

async function load() {
  const q = new URLSearchParams({ symbol: S.symbol, tf: S.tf, tick: S.tick, from: S.date, to: S.date });
  const r = await fetch('/api/bars?' + q).then((x) => x.json());
  if (r.error) {
    $('info').innerHTML = `<span class="muted">${r.error}</span>`;
    S.bars = [];
    draw();
    return;
  }
  S.bars = r.bars;
  S.i0 = Math.max(0, S.bars.length - Math.floor(innerWidth / S.barW));
  fitPrice();
  draw();
}

/* ------------------------------------------------------------- geometry */

function visible() {
  const n = Math.max(1, Math.ceil((cv.clientWidth - 64) / S.barW));
  return S.bars.slice(S.i0, S.i0 + n);
}

function fitPrice() {
  const v = visible();
  if (!v.length) return;
  let lo = Infinity;
  let hi = -Infinity;
  for (const b of v) {
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
  }
  const pad = (hi - lo) * 0.08 || S.tick * 4;
  S.priceLo = lo - pad;
  S.priceHi = hi + pad;
}

/* Diagonal imbalance, the way footprint charts define it: compare the ask at price P against the
   bid one tick BELOW. Cells arrive sorted high -> low, so that is index i vs i+1. */
function marks(bar) {
  const c = bar.cells;
  const buy = new Set();
  const sell = new Set();
  for (let i = 0; i < c.length - 1; i++) {
    const ask = c[i].askVol;
    const bid = c[i + 1].bidVol;
    if (ask > 0 && (bid === 0 || ask >= S.imbalanceRatio * bid)) buy.add(i);
    if (bid > 0 && (ask === 0 || bid >= S.imbalanceRatio * ask)) sell.add(i + 1);
  }
  return { buy, sell };
}

/* --------------------------------------------------------------- render */

function draw() {
  const dpr = DPR();
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const css = getComputedStyle(document.documentElement);
  const C = (n) => css.getPropertyValue(n).trim();

  ctx.fillStyle = C('--bg');
  ctx.fillRect(0, 0, W, H);

  const bars = visible();
  if (!bars.length) {
    ctx.fillStyle = C('--ink-faint');
    ctx.font = '12px ' + C('--mono');
    ctx.fillText('no bars for this day', 14, 24);
    return;
  }

  const AXIS_W = 62;
  const plotW = W - AXIS_W;
  const priceH = Math.round(H * 0.66);
  const cvdH = Math.round(H * 0.15);
  const fpbsY = priceH + cvdH;
  const fpbsH = H - fpbsY;

  const y = (p) => priceH - ((p - S.priceLo) / (S.priceHi - S.priceLo)) * priceH;
  const cellH = Math.max(1, (S.tick / (S.priceHi - S.priceLo)) * priceH);
  const showText = cellH >= 9 && S.barW >= 58;

  /* grid + price axis */
  ctx.strokeStyle = C('--grid');
  ctx.fillStyle = C('--ink-faint');
  ctx.font = '10px ' + C('--mono');
  ctx.textAlign = 'left';
  ctx.lineWidth = 1;
  const steps = 8;
  for (let k = 0; k <= steps; k++) {
    const p = S.priceLo + ((S.priceHi - S.priceLo) * k) / steps;
    const yy = Math.round(y(p)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, yy);
    ctx.lineTo(plotW, yy);
    ctx.stroke();
    ctx.fillText(fmt(p, 1), plotW + 6, yy + 3);
  }

  /* ---- price pane: candle + clusters ---- */
  const pad = Math.min(8, S.barW * 0.12);
  bars.forEach((b, k) => {
    const x = k * S.barW;
    const bw = S.barW - pad;
    const { buy, sell } = marks(b);

    // cluster cells
    const maxCell = b.cells.reduce((m, c) => Math.max(m, c.bidVol + c.askVol), 1);
    b.cells.forEach((c, ci) => {
      const cy = y(c.price + S.tick);
      const h = Math.max(1, y(c.price) - cy);
      if (cy + h < 0 || cy > priceH) return;
      const vol = c.bidVol + c.askVol;
      const intensity = 0.14 + 0.5 * Math.sqrt(vol / maxCell);

      if (S.mode === 'delta') {
        ctx.fillStyle = c.delta >= 0 ? C('--buy') : C('--sell');
        ctx.globalAlpha = intensity;
        ctx.fillRect(x, cy, bw, h - 0.5);
      } else if (S.mode === 'volume') {
        ctx.fillStyle = C('--ink-dim');
        ctx.globalAlpha = intensity;
        ctx.fillRect(x, cy, bw, h - 0.5);
      } else if (S.mode === 'profile') {
        const w = (vol / maxCell) * bw;
        ctx.fillStyle = c.delta >= 0 ? C('--buy') : C('--sell');
        ctx.globalAlpha = 0.55;
        ctx.fillRect(x, cy, w, h - 0.5);
      } else {
        // bid | ask, split down the middle
        const half = bw / 2;
        ctx.globalAlpha = 0.16 + 0.45 * Math.sqrt(c.bidVol / maxCell);
        ctx.fillStyle = C('--sell');
        ctx.fillRect(x, cy, half, h - 0.5);
        ctx.globalAlpha = 0.16 + 0.45 * Math.sqrt(c.askVol / maxCell);
        ctx.fillStyle = C('--buy');
        ctx.fillRect(x + half, cy, half, h - 0.5);
      }
      ctx.globalAlpha = 1;

      // imbalance outline
      if (buy.has(ci) || sell.has(ci)) {
        ctx.strokeStyle = buy.has(ci) ? C('--imb-buy') : C('--imb-sell');
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, cy + 0.5, bw - 1, h - 1.5);
      }

      if (showText) {
        ctx.font = `${Math.min(11, Math.floor(cellH * 0.72))}px ` + C('--mono');
        ctx.fillStyle = C('--ink');
        ctx.globalAlpha = 0.92;
        if (S.mode === 'bidask') {
          ctx.textAlign = 'right';
          ctx.fillText(short(c.bidVol), x + bw / 2 - 3, cy + h - 2);
          ctx.textAlign = 'left';
          ctx.fillText(short(c.askVol), x + bw / 2 + 3, cy + h - 2);
        } else if (S.mode === 'delta') {
          ctx.textAlign = 'center';
          ctx.fillText((c.delta >= 0 ? '+' : '') + short(c.delta), x + bw / 2, cy + h - 2);
        } else {
          ctx.textAlign = 'center';
          ctx.fillText(short(vol), x + bw / 2, cy + h - 2);
        }
        ctx.globalAlpha = 1;
      }
    });

    // POC
    const pocY = y(b.poc + S.tick);
    const pocH = Math.max(1, y(b.poc) - pocY);
    ctx.strokeStyle = C('--poc');
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, pocY + 0.5, bw - 1, pocH - 1);

    // candle wick + body outline, drawn over the clusters
    const up = b.close >= b.open;
    ctx.strokeStyle = up ? C('--buy-hi') : C('--sell-hi');
    ctx.lineWidth = 1;
    const cx = Math.round(x + bw / 2) + 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, y(b.high));
    ctx.lineTo(cx, y(b.low));
    ctx.stroke();
    const oy = y(b.open);
    const clz = y(b.close);
    ctx.strokeRect(x + 0.5, Math.min(oy, clz) + 0.5, bw - 1, Math.max(1, Math.abs(clz - oy)) - 1);
  });

  /* ---- CVD pane ---- */
  ctx.strokeStyle = C('--line');
  ctx.beginPath();
  ctx.moveTo(0, priceH + 0.5);
  ctx.lineTo(plotW, priceH + 0.5);
  ctx.stroke();

  const cvds = bars.map((b) => b.cvdClose);
  const cLo = Math.min(...cvds);
  const cHi = Math.max(...cvds);
  const cy = (v) => priceH + cvdH - ((v - cLo) / ((cHi - cLo) || 1)) * (cvdH - 10) - 5;
  ctx.strokeStyle = C('--cvd');
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  bars.forEach((b, k) => {
    const x = k * S.barW + (S.barW - pad) / 2;
    if (k === 0) ctx.moveTo(x, cy(b.cvdClose));
    else ctx.lineTo(x, cy(b.cvdClose));
  });
  ctx.stroke();
  ctx.fillStyle = C('--ink-faint');
  ctx.font = '10px ' + C('--mono');
  ctx.textAlign = 'left';
  ctx.fillText('CVD', 6, priceH + 12);
  ctx.fillText(short(cHi), plotW + 6, priceH + 12);
  ctx.fillText(short(cLo), plotW + 6, priceH + cvdH - 4);

  /* ---- footprint bar statistics ---- */
  ctx.strokeStyle = C('--line');
  ctx.beginPath();
  ctx.moveTo(0, fpbsY + 0.5);
  ctx.lineTo(plotW, fpbsY + 0.5);
  ctx.stroke();

  const rows = [
    { label: 'Vol', get: (b) => b.volume, signed: false },
    { label: 'Delta', get: (b) => b.delta, signed: true },
    { label: 'CVD', get: (b) => b.cvdClose, signed: true },
  ];
  const rowH = fpbsH / rows.length;
  rows.forEach((row, ri) => {
    const vals = bars.map(row.get);
    const mx = Math.max(...vals.map(Math.abs)) || 1;
    const ry = fpbsY + ri * rowH;
    bars.forEach((b, k) => {
      const v = row.get(b);
      const x = k * S.barW;
      const t = Math.abs(v) / mx;
      ctx.globalAlpha = 0.12 + 0.62 * t;
      ctx.fillStyle = row.signed ? (v >= 0 ? C('--buy') : C('--sell')) : C('--ink-dim');
      ctx.fillRect(x, ry + 1, S.barW - pad, rowH - 2);
      ctx.globalAlpha = 1;
      if (S.barW >= 44) {
        ctx.fillStyle = C('--ink');
        ctx.font = '10px ' + C('--mono');
        ctx.textAlign = 'center';
        ctx.fillText(short(v), x + (S.barW - pad) / 2, ry + rowH / 2 + 3);
      }
    });
    ctx.fillStyle = C('--ink-faint');
    ctx.textAlign = 'left';
    ctx.font = '10px ' + C('--mono');
    ctx.fillText(row.label, plotW + 6, ry + rowH / 2 + 3);
  });

  /* crosshair */
  if (S.hover != null) {
    const x = (S.hover - S.i0) * S.barW + (S.barW - pad) / 2;
    if (x >= 0 && x <= plotW) {
      ctx.strokeStyle = C('--ink-faint');
      ctx.globalAlpha = 0.55;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, H);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }

  drawAxis(bars);
}

function drawAxis(bars) {
  const every = S.barW < 40 ? 8 : S.barW < 70 ? 4 : 2;
  const parts = bars.filter((_, k) => k % every === 0).map((b) => hhmm(b.timeStart));
  document.getElementById('axis').textContent = parts.join('   ');
}

function info(b) {
  if (!b) {
    $('info').innerHTML = '<span class="muted">hover a bar</span>';
    return;
  }
  const cls = (v) => (v >= 0 ? 'pos' : 'neg');
  $('info').innerHTML = `
    <span><span class="k">O</span> <b>${fmt(b.open, 1)}</b></span>
    <span><span class="k">H</span> <b>${fmt(b.high, 1)}</b></span>
    <span><span class="k">L</span> <b>${fmt(b.low, 1)}</b></span>
    <span><span class="k">C</span> <b>${fmt(b.close, 1)}</b></span>
    <span><span class="k">Vol</span> <b>${short(b.volume)}</b></span>
    <span><span class="k">Delta</span> <b class="${cls(b.delta)}">${(b.delta >= 0 ? '+' : '') + short(b.delta)}</b></span>
    <span><span class="k">Buys</span> <b class="pos">${short(b.totalAsk)}</b></span>
    <span><span class="k">Sells</span> <b class="neg">${short(b.totalBid)}</b></span>
    <span><span class="k">CVD</span> <b class="${cls(b.cvdClose)}">${short(b.cvdClose)}</b></span>
    <span><span class="k">POC</span> <b>${fmt(b.poc, 1)}</b></span>
    <span><span class="k">Trades</span> <b>${fmt(b.trades)}</b></span>
    <span class="muted">${hhmm(b.timeStart)} UTC</span>`;
}

/* ------------------------------------------------------------ interaction */

let drag = null;
cv.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, i0: S.i0 };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', (e) => {
  const r = cv.getBoundingClientRect();
  if (drag) {
    const shift = Math.round((drag.x - e.clientX) / S.barW);
    const next = Math.max(0, Math.min(S.bars.length - 2, drag.i0 + shift));
    if (next !== S.i0) {
      S.i0 = next;
      fitPrice();
      draw();
    }
    return;
  }
  const k = Math.floor((e.clientX - r.left) / S.barW);
  S.hover = S.i0 + k;
  info(S.bars[S.hover]);
  draw();
});
cv.addEventListener('pointerup', () => { drag = null; });
cv.addEventListener('pointerleave', () => { drag = null; S.hover = null; info(null); draw(); });

cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const f = e.deltaY > 0 ? 0.88 : 1.14;
  S.barW = Math.max(6, Math.min(320, S.barW * f));
  fitPrice();
  draw();
}, { passive: false });

/* controls */
$('tf').addEventListener('change', (e) => { S.tf = Number(e.target.value); load(); });
$('mode').addEventListener('change', (e) => { S.mode = e.target.value; draw(); });
$('date').addEventListener('change', (e) => { S.date = e.target.value; load(); });
const setTick = (v) => {
  S.tick = Math.max(1, Math.round(v));
  $('tick').value = S.tick;
  load();
};
$('tickUp').addEventListener('click', () => setTick(S.tick + (S.tick >= 25 ? 5 : 1)));
$('tickDown').addEventListener('click', () => setTick(S.tick - (S.tick > 25 ? 5 : 1)));
$('tick').addEventListener('change', (e) => setTick(Number(e.target.value) || 10));
addEventListener('resize', () => { fitPrice(); draw(); });

(async () => {
  const meta = await loadMeta();
  if (!meta) {
    $('info').innerHTML = '<span class="muted">no data yet - run the backfill</span>';
    return;
  }
  S.date = meta.last;
  $('date').value = S.date;
  $('date').min = meta.first;
  $('date').max = meta.last;
  await load();
})();
