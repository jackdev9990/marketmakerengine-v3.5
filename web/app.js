/* Application wiring: state, data, layout, interaction.
 *
 * Rendering lives in lib/draw.js and lib/panes.js, the settings tree in lib/settings.js, and the
 * menus in lib/menu.js. Indicator maths lives in lib/indicators.js, lib/levels.js and
 * lib/profile.js; those are imported defensively so the chart still runs if one is missing.
 */

import { loadSettings, saveSettings, v, setV, TIMEFRAMES } from './lib/settings.js';
import { showContextMenu, openSettingsDialog, openSymbolPicker, closeMenus } from './lib/menu.js';
import {
  PALETTE, short, full, shadeBasis, drawClusters, drawClusterText, drawCandle, drawPoc,
  drawStacks, drawSideProfile, drawVwap, drawLevels,
} from './lib/draw.js';
import { drawDBars, drawOi, drawNlNs, drawFpbs } from './lib/panes.js';

const opt = async (path) => {
  try {
    return await import(path);
  } catch {
    return null;
  }
};
const IND = await opt('./lib/indicators.js');
const LVL = await opt('./lib/levels.js');
const PRO = await opt('./lib/profile.js');

/* ------------------------------------------------------------------ state */

const S = {
  settings: loadSettings(),
  venue: 'bybit',
  symbol: 'BTCUSD',
  market: 'inverse',
  date: null,
  bars: [],
  oi: [],
  catalogue: [],
  oiSets: [],
  i0: 0,
  barW: 76,
  priceLo: 0,
  priceHi: 0,
  scaleLock: false,
  hover: null,
  loading: false,
  err: null,
};

const cv = document.getElementById('chart');
const ctx = cv.getContext('2d', { alpha: false });
const $ = (id) => document.getElementById(id);
const cfg = (path) => v(S.settings, path);

const tfMinutes = () => (TIMEFRAMES.find((t) => t.label === cfg('chart.timeframe')) || { minutes: 15 }).minutes;

/* ------------------------------------------------------------------- data */

async function loadSymbols() {
  const r = await fetch('/api/symbols').then((x) => x.json()).catch(() => null);
  if (!r) return;
  S.catalogue = (r.symbols || []).sort((a, b) => b.days - a.days);
  S.oiSets = r.oi || [];
  if (S.catalogue.length) {
    const cur = S.catalogue.find((c) => c.symbol === S.symbol) || S.catalogue[0];
    S.venue = cur.venue;
    S.symbol = cur.symbol;
    S.market = cur.market;
    if (!S.date) S.date = cur.last;
  }
  paintChrome();
}

async function loadBars() {
  if (!S.date) return;
  S.loading = true;
  S.err = null;
  paintChrome();
  const q = new URLSearchParams({
    symbol: S.symbol, venue: S.venue, tf: tfMinutes(), tick: cfg('chart.tickSize'),
    from: S.date, to: S.date,
  });
  const r = await fetch('/api/bars?' + q).then((x) => x.json()).catch((e) => ({ error: String(e) }));
  S.loading = false;
  if (r.error) {
    S.err = r.error;
    S.bars = [];
    S.oi = [];
    paintChrome();
    return draw();
  }
  S.bars = r.bars;
  S.i0 = Math.max(0, S.bars.length - Math.floor((cv.clientWidth - 70) / S.barW));
  await loadOi();
  fitPrice();
  paintChrome();
  draw();
}

async function loadOi() {
  S.oi = [];
  if (!cfg('oi.show') && !cfg('nlns.show')) return;
  const market = cfg('oi.source') === 'binance-um' ? 'um' : 'cm';
  const set = S.oiSets.find((o) => o.market === market);
  if (!set) return;
  const q = new URLSearchParams({ market, symbol: set.symbol, tf: tfMinutes(), from: S.date, to: S.date });
  const r = await fetch('/api/oi?' + q).then((x) => x.json()).catch(() => null);
  if (!r || !r.bars) return;
  // align OI buckets to the chart's bars by timestamp
  const byTs = new Map(r.bars.map((o) => [o.ts, o]));
  S.oi = S.bars.map((b) => byTs.get(b.timeStart) || null);
}

/* --------------------------------------------------------------- geometry */

function visible() {
  const n = Math.max(1, Math.ceil((cv.clientWidth - 70) / S.barW));
  return S.bars.slice(S.i0, S.i0 + n);
}

function fitPrice() {
  if (S.scaleLock && !cfg('grid.autoPriceScale')) return;
  const vis = visible();
  if (!vis.length) return;
  let lo = Infinity;
  let hi = -Infinity;
  for (const b of vis) {
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
  }
  const pad = (hi - lo) * 0.07 || cfg('chart.tickSize') * 4;
  S.priceLo = lo - pad;
  S.priceHi = hi + pad;
}

function layout(H) {
  const panes = [];
  let used = 0;
  const add = (id, h) => {
    panes.push({ id, h });
    used += h;
  };
  if (cfg('dbars.show')) add('dbars', cfg('dbars.height'));
  if (cfg('oi.show')) add('oi', cfg('oi.height'));
  if (cfg('nlns.show')) add('nlns', cfg('nlns.height'));
  if (cfg('fpbs.show')) add('fpbs', cfg('fpbs.rowHeight') * cfg('fpbs.rows').length + 4);

  const priceH = Math.max(120, H - used);
  const out = { price: { y: 0, h: priceH }, list: [] };
  let y = priceH;
  for (const p of panes) {
    out.list.push({ ...p, y });
    y += p.h;
  }
  return out;
}

/* ---------------------------------------------------------------- rendering */

let raf = 0;
const schedule = () => {
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); });
};

function draw() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, W, H);

  const bars = visible();
  if (!bars.length) {
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `12px ${PALETTE.mono}`;
    ctx.fillText(S.err || (S.loading ? 'loading…' : 'no bars for this day'), 16, 28);
    return;
  }

  const AXIS_W = 66;
  const plotW = W - AXIS_W;
  const L = layout(H);
  const tick = cfg('chart.tickSize');
  const pad = Math.min(9, S.barW * 0.13);
  const barWidth = S.barW - pad;

  const yOf = (p) => L.price.h - ((p - S.priceLo) / (S.priceHi - S.priceLo)) * L.price.h;
  const barX = (i) => i * S.barW + barWidth / 2;
  const geomBase = { plotW, yOf, barX, barW: S.barW, tick, clipTop: 0, clipBottom: L.price.h };

  /* grid + price axis */
  ctx.font = `10px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  const steps = 8;
  for (let k = 0; k <= steps; k++) {
    const p = S.priceLo + ((S.priceHi - S.priceLo) * k) / steps;
    const yy = Math.round(yOf(p)) + 0.5;
    if (cfg('grid.showYGrid')) {
      ctx.strokeStyle = PALETTE.grid;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(plotW, yy);
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText(full(p, 1), plotW + 6, yy + 3);
  }
  if (cfg('grid.showXGrid')) {
    ctx.strokeStyle = PALETTE.grid;
    for (let i = 0; i < bars.length; i += Math.max(1, Math.round(60 / S.barW) * 4)) {
      const x = Math.round(i * S.barW) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, L.price.h);
      ctx.stroke();
    }
  }

  /* right-hand volume profile, drawn under the clusters */
  if (cfg('profile.show') && PRO?.volumeProfile) {
    try {
      const prof = PRO.volumeProfile(bars, { valueAreaPct: cfg('va.vaPerc') / 100, tickSize: tick, mode: 'volume' });
      drawSideProfile(ctx, prof, geomBase, {
        widthPct: cfg('profile.widthPct'),
        mode: cfg('profile.mode'),
        showPoc: cfg('profile.showPoc'),
        showVaRays: cfg('profile.showVaRays'),
        flipSide: cfg('profile.flipSide'),
      });
    } catch { /* a bad profile must never take the chart down */ }
  }

  /* clusters + candles */
  const basisFor = shadeBasis(bars, cfg('chart.barWidthMode') === 'Fixed volume' ? 'Fixed volume' : 'Adaptive', 0);
  const dense = cfg('chart.fastMode') && S.barW < cfg('chart.fastModeRatio');
  const clusterCfg = {
    clusterMode: cfg('chart.clusterMode'),
    textMode: dense ? 'None' : cfg('chart.textMode'),
    candleMode: cfg('chart.candleMode'),
    showVa: cfg('va.showVa'),
    outsideVaOpacity: cfg('va.outsideVaOpacity'),
    showPoc: cfg('va.showPoc'),
    pocFill: cfg('va.pocFill'),
    pocBorder: cfg('va.pocBorder'),
    pocBorderWidth: cfg('va.pocBorderWidth'),
    pocBorderFullSpan: cfg('va.pocBorderFullSpan'),
    showImbalanceBoxes: cfg('va.showImbalanceBoxes'),
    directionCandleThick: cfg('chart.directionCandleThick'),
    tintSteps: cfg('fpbs.colorGradeSteps'),
    tintStop: cfg('fpbs.colorGradeStopPct'),
  };

  const imbOpts = {
    ratio: cfg('va.imbalancePerc') / 100,
    minStack: cfg('va.minStack'),
    ignoreZeros: cfg('va.imbalanceIgnoreZeros'),
    minVol: cfg('va.minImbalanceVol'),
  };

  bars.forEach((b, k) => {
    const x = k * S.barW;
    const geom = { ...geomBase, x, w: barWidth, cellH: (tick / (S.priceHi - S.priceLo)) * L.price.h };

    let marks = null;
    if (IND?.stackedImbalances) {
      try { marks = IND.stackedImbalances(b, imbOpts); } catch { marks = null; }
    }
    if (!marks) marks = fallbackImbalance(b, imbOpts);

    if (cfg('va.showVa')) geom.va = valueAreaOf(b);
    drawClusters(ctx, b, geom, clusterCfg, basisFor);
    drawPoc(ctx, b, geom, clusterCfg);
    if (!dense) drawClusterText(ctx, b, geom, clusterCfg, marks);
    if (cfg('va.showStackedImbalances') && marks.stacks) drawStacks(ctx, marks.stacks, b, geom);
    drawCandle(ctx, b, geom, clusterCfg);
  });

  /* overlays */
  if (cfg('vwap.show') && IND?.vwap) {
    try {
      const anchorMap = {
        'UTC+00': 'utc-day', Session: 'utc-day', 'Chart day': 'utc-day',
        'Chart Week': 'utc-week', 'Chart Month': 'utc-month',
        'Visible Range': 'visible', 'Full data': 'full',
      };
      const series = IND.vwap(bars, { anchor: anchorMap[cfg('vwap.anchor')] || 'utc-day', tickSize: tick,
        mult: [cfg('vwap.stDev1Mult'), cfg('vwap.stDev2Mult'), cfg('vwap.stDev3Mult')] });
      drawVwap(ctx, series, bars, geomBase, {
        show: true, lineWidth: cfg('vwap.lineWidth'), fillBands: cfg('vwap.fillBands'),
        stDev1: cfg('vwap.stDev1'), stDev2: cfg('vwap.stDev2'), stDev3: cfg('vwap.stDev3'),
      });
    } catch { /* keep drawing the chart */ }
  }

  if (cfg('markers.show') && LVL?.periodLevels) {
    try {
      const levels = LVL.periodLevels(S.bars, { valueAreaPct: cfg('va.vaPerc') / 100 });
      drawLevels(ctx, levels, geomBase, {
        show: true, extendLeft: cfg('markers.extendLeft'),
        showLabels: cfg('markers.showLabels'), showPrices: cfg('markers.showPrices'),
      });
    } catch { /* levels are optional chrome */ }
  }

  /* panes */
  const paneGeom = { plotW, barX, barW: S.barW };
  for (const pane of L.list) {
    if (pane.id === 'dbars') {
      drawDBars(ctx, pane, bars, paneGeom, {
        mode: cfg('dbars.mode'), showCvdLine: cfg('dbars.showCvdLine'),
        cvdLineWidth: cfg('dbars.cvdLineWidth'), fillSides: cfg('dbars.fillSides'),
        fillOpacity: cfg('dbars.fillOpacity'), showDeltaDivergence: cfg('dbars.showDeltaDivergence'),
        showHistogram: cfg('dbars.mode') === 'Histogram',
      }, bars.map((b) => b.cvdClose));
    } else if (pane.id === 'oi') {
      drawOi(ctx, pane, bars, paneGeom, {
        source: cfg('oi.source'), candles: cfg('oi.candles'),
      }, S.oi.slice(S.i0, S.i0 + bars.length));
    } else if (pane.id === 'nlns') {
      drawNlNs(ctx, pane, bars, paneGeom, { fillOpacity: cfg('nlns.fillOpacity') },
        S.oi.slice(S.i0, S.i0 + bars.length));
    } else if (pane.id === 'fpbs') {
      drawFpbs(ctx, pane, bars, paneGeom, {
        rows: cfg('fpbs.rows'), hideZeros: cfg('fpbs.hideZeros'), legendLeft: cfg('fpbs.legendLeft'),
        colorGradeSteps: cfg('fpbs.colorGradeSteps'), colorGradeStopPct: cfg('fpbs.colorGradeStopPct'),
      });
    }
  }

  /* crosshair */
  if (cfg('grid.showCrosshair') && S.hover != null) {
    const x = (S.hover - S.i0) * S.barW + barWidth / 2;
    if (x >= 0 && x <= plotW) {
      ctx.strokeStyle = PALETTE.inkFaint;
      ctx.globalAlpha = 0.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, H);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }

  if (cfg('grid.showMemoryUsage') && performance.memory) {
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `10px ${PALETTE.mono}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB`, plotW - 6, H - 6);
  }

  drawTimeAxis(bars);
}

/** Used when lib/indicators.js is unavailable, so imbalance still renders. */
function fallbackImbalance(bar, o) {
  const c = bar.cells;
  const buy = new Set();
  const sell = new Set();
  for (let i = 0; i < c.length - 1; i++) {
    const ask = c[i].askVol;
    const bid = c[i + 1].bidVol;
    if (ask >= o.minVol && (bid === 0 ? !o.ignoreZeros : ask >= o.ratio * bid)) buy.add(i);
    if (bid >= o.minVol && (ask === 0 ? !o.ignoreZeros : bid >= o.ratio * ask)) sell.add(i + 1);
  }
  return { buy, sell, stacks: [] };
}

function valueAreaOf(bar) {
  const pct = cfg('va.vaPerc') / 100;
  const cells = bar.cells;
  if (!cells.length) return null;
  const target = bar.volume * pct;
  let idx = cells.findIndex((c) => c.price === bar.poc);
  if (idx < 0) idx = 0;
  let lo = idx;
  let hi = idx;
  let acc = cells[idx].bidVol + cells[idx].askVol;
  while (acc < target && (lo > 0 || hi < cells.length - 1)) {
    const up = lo > 0 ? cells[lo - 1].bidVol + cells[lo - 1].askVol : -1;
    const dn = hi < cells.length - 1 ? cells[hi + 1].bidVol + cells[hi + 1].askVol : -1;
    if (up < 0 && dn < 0) break;
    if (up >= dn) { lo--; acc += up; } else { hi++; acc += dn; }
  }
  return { high: cells[lo].price, low: cells[hi].price };
}

function drawTimeAxis(bars) {
  const every = S.barW < 34 ? 10 : S.barW < 60 ? 6 : 3;
  const parts = [];
  for (let i = 0; i < bars.length; i += every) {
    parts.push(new Date(bars[i].timeStart).toISOString().slice(11, 16));
  }
  $('axis').textContent = parts.join('   ');
}

/* ------------------------------------------------------------------ chrome */

function paintChrome() {
  $('symBtn').textContent = `${S.symbol}`;
  $('venueBtn').textContent = `${S.venue}${S.market ? ' · ' + S.market : ''}`;
  $('tfBtn').textContent = cfg('chart.timeframe');
  $('tickVal').textContent = cfg('chart.tickSize');
  $('clusterBtn').textContent = cfg('chart.clusterMode');
  $('textBtn').textContent = cfg('chart.textMode');
  $('dateInput').value = S.date || '';
  const set = S.catalogue.find((c) => c.symbol === S.symbol && c.venue === S.venue);
  $('range').textContent = set ? `${set.days} days  ${set.first} → ${set.last}` : '';
  const oiSet = S.oiSets.find((o) => o.market === (cfg('oi.source') === 'binance-um' ? 'um' : 'cm'));
  $('oiState').textContent = oiSet ? `OI ${oiSet.days}d` : 'OI none';
}

function infoRow(b) {
  if (!b) {
    $('info').innerHTML = '<span class="muted">hover a bar</span>';
    return;
  }
  const cls = (x) => (x >= 0 ? 'pos' : 'neg');
  const sn = cfg('chart.shortNumbers');
  const n = (x) => (sn ? short(x) : full(x));
  $('info').innerHTML = `
    <span><i>O</i><b>${full(b.open, 1)}</b></span>
    <span><i>H</i><b>${full(b.high, 1)}</b></span>
    <span><i>L</i><b>${full(b.low, 1)}</b></span>
    <span><i>C</i><b>${full(b.close, 1)}</b></span>
    <span><i>Vol</i><b>${n(b.volume)}</b></span>
    <span><i>D</i><b class="${cls(b.delta)}">${b.delta >= 0 ? '+' : ''}${n(b.delta)}</b></span>
    <span><i>Buys</i><b class="pos">${n(b.totalAsk)}</b></span>
    <span><i>Sells</i><b class="neg">${n(b.totalBid)}</b></span>
    <span><i>CVD</i><b class="${cls(b.cvdClose)}">${n(b.cvdClose)}</b></span>
    <span><i>POC</i><b>${full(b.poc, 1)}</b></span>
    <span><i>Trades</i><b>${full(b.trades)}</b></span>
    <span class="muted">CL: ${cfg('chart.clusterMode')}  TXT: ${cfg('chart.textMode')}</span>
    <span class="muted">${new Date(b.timeStart).toISOString().slice(0, 16).replace('T', ' ')} UTC</span>`;
}

/* -------------------------------------------------------------- interaction */

let drag = null;
let scaleDrag = null;

cv.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  showContextMenu({ x: e.clientX, y: e.clientY }, api);
});

cv.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  closeMenus();
  const r = cv.getBoundingClientRect();
  if (e.clientX - r.left > cv.clientWidth - 66) {
    scaleDrag = { y: e.clientY, lo: S.priceLo, hi: S.priceHi };
  } else {
    drag = { x: e.clientX, i0: S.i0 };
  }
  cv.setPointerCapture(e.pointerId);
});

cv.addEventListener('pointermove', (e) => {
  const r = cv.getBoundingClientRect();
  if (scaleDrag) {
    const dy = (e.clientY - scaleDrag.y) / 200;
    const mid = (scaleDrag.lo + scaleDrag.hi) / 2;
    const half = ((scaleDrag.hi - scaleDrag.lo) / 2) * (1 + dy);
    if (half > 0) {
      S.priceLo = mid - half;
      S.priceHi = mid + half;
      S.scaleLock = true;
      schedule();
    }
    return;
  }
  if (drag) {
    const shift = Math.round((drag.x - e.clientX) / S.barW);
    const next = Math.max(0, Math.min(Math.max(0, S.bars.length - 2), drag.i0 + shift));
    if (next !== S.i0) {
      S.i0 = next;
      fitPrice();
      schedule();
    }
    return;
  }
  const k = Math.floor((e.clientX - r.left) / S.barW);
  const idx = S.i0 + k;
  if (idx !== S.hover) {
    S.hover = idx;
    infoRow(S.bars[idx]);
    schedule();
  }
});

const endDrag = () => { drag = null; scaleDrag = null; };
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('pointerleave', () => {
  endDrag();
  S.hover = null;
  infoRow(null);
  schedule();
});

cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const sens = cfg('grid.mouseZoomSensitivity') / 12;
  let f = e.deltaY > 0 ? 1 - 0.11 * sens : 1 + 0.13 * sens;
  if (cfg('grid.inverseScrollZoom')) f = 1 / f;
  const before = S.barW;
  S.barW = Math.max(4, Math.min(400, S.barW * f));
  if (cfg('grid.zoomToCursor')) {
    const r = cv.getBoundingClientRect();
    const anchor = (e.clientX - r.left) / before;
    S.i0 = Math.max(0, Math.round(S.i0 + anchor - (e.clientX - r.left) / S.barW));
  }
  fitPrice();
  schedule();
}, { passive: false });

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k === 'z') { S.scaleLock = false; setV(S.settings, 'grid.autoPriceScale', true); fitPrice(); draw(); }
  else if (k === 'x') { S.scaleLock = false; fitPrice(); draw(); }
  else if (k === 'c') { S.scaleLock = !S.scaleLock; }
  else if (k === 'v') { setV(S.settings, 'grid.zoomToCursor', !cfg('grid.zoomToCursor')); saveSettings(S.settings); }
  else if (k === 'r' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); loadBars(); }
  else if (k === 'arrowleft') { S.i0 = Math.max(0, S.i0 - 1); fitPrice(); draw(); }
  else if (k === 'arrowright') { S.i0 = Math.min(S.bars.length - 1, S.i0 + 1); fitPrice(); draw(); }
});

addEventListener('resize', () => { fitPrice(); schedule(); });

/* ------------------------------------------------------------------- api */

const api = {
  get settings() { return S.settings; },
  replaceSettings(next) { S.settings = next; },
  apply() {
    paintChrome();
    loadBars();
  },
  openSettings(group) { openSettingsDialog(group, api); },
  action(name) {
    if (name === 'resetScale') { S.scaleLock = false; fitPrice(); draw(); }
    else if (name === 'reload') { loadSymbols().then(loadBars); }
    else if (name === 'redownloadDay' || name === 'redownloadWeek') {
      alert('Re-download runs server side. Stop the backfill, delete the day file under\n' +
        'data/bars/<venue>/<symbol>/<grid>/, then re-run npm run backfill:range for that date.');
    } else if (name === 'resetSettings') {
      localStorage.removeItem('orderflow.settings.v1');
      location.reload();
    }
  },
};

/* toolbar wiring */
$('symBtn').addEventListener('click', () => {
  openSymbolPicker(S.catalogue, { venue: S.venue, symbol: S.symbol, market: S.market }, (row) => {
    S.venue = row.venue;
    S.symbol = row.symbol;
    S.market = row.market;
    S.date = row.last;
    loadBars();
  });
});
$('venueBtn').addEventListener('click', () => $('symBtn').click());

$('tfBtn').addEventListener('click', (e) => {
  const menu = document.createElement('div');
  menu.className = 'ctxmenu compact';
  for (const t of TIMEFRAMES) {
    const it = document.createElement('div');
    it.className = 'ctx-item' + (t.label === cfg('chart.timeframe') ? ' on' : '');
    it.innerHTML = `<span class="tick">${t.label === cfg('chart.timeframe') ? '&#10003;' : ''}</span><span>${t.label}</span>`;
    it.addEventListener('click', () => {
      setV(S.settings, 'chart.timeframe', t.label);
      saveSettings(S.settings);
      menu.remove();
      loadBars();
    });
    menu.appendChild(it);
  }
  document.body.appendChild(menu);
  const r = e.target.getBoundingClientRect();
  menu.style.left = r.left + 'px';
  menu.style.top = r.bottom + 4 + 'px';
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
});

const bumpTick = (d) => {
  const cur = cfg('chart.tickSize');
  const step = cur >= 100 ? 25 : cur >= 25 ? 5 : 1;
  setV(S.settings, 'chart.tickSize', Math.max(1, cur + d * step));
  saveSettings(S.settings);
  loadBars();
};
$('tickUp').addEventListener('click', () => bumpTick(1));
$('tickDown').addEventListener('click', () => bumpTick(-1));

const cycle = (path, options) => {
  const cur = cfg(path);
  const i = options.indexOf(cur);
  setV(S.settings, path, options[(i + 1) % options.length]);
  saveSettings(S.settings);
  paintChrome();
  draw();
};
$('clusterBtn').addEventListener('click', () => cycle('chart.clusterMode', S.settings.chart.fields.clusterMode.options));
$('textBtn').addEventListener('click', () => cycle('chart.textMode', S.settings.chart.fields.textMode.options));
$('settingsBtn').addEventListener('click', () => openSettingsDialog('chart', api));
$('dateInput').addEventListener('change', (e) => { S.date = e.target.value; loadBars(); });

/* ------------------------------------------------------------------- boot */

await loadSymbols();
await loadBars();
infoRow(null);
