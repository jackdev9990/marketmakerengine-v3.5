/* Rasterize the four rebuilt tabs against REAL server data, without a browser.
 *
 * Same idea as render-real.mjs, aimed at the panels this half owns: TPO, Auto-Markers, Big Trades
 * and CPR. Each output is one PNG of the plot area with that overlay switched on, so a change can
 * be LOOKED at rather than inferred from a test that only counts draw calls.
 *
 *   node tools/render-panels.mjs outDir [tfMinutes] [tick] [days]
 */
import { createCanvas } from 'canvas';
import { writeFileSync, mkdirSync } from 'node:fs';
import { PALETTE, shadeBasis, drawClusters, drawCandle } from '../web/lib/draw.js';
import { niceTicks, timeTicks, autoFitClusters } from '../web/lib/viewport.js';
import { defaults, v, setV } from '../web/lib/settings.js';
import { tpo } from '../web/lib/profile.js';
import { drawTpoSessions, buildTpoConfig } from '../web/lib/tpo-render.js';
import { periodLevels } from '../web/lib/levels.js';
import { drawMarkers, drawLastPrice, buildMarkerConfig } from '../web/lib/markers.js';
import { drawBigTrades, drawLiveFlow, buildBigTradeConfig, buildFlowConfig } from '../web/lib/bigtrades.js';
import { drawCpr, drawDom, cprProfile, buildCprConfig } from '../web/lib/cpr.js';

const OUT = process.argv[2] ?? 'shots';
const TF = Number(process.argv[3] ?? 15);
const TICK = Number(process.argv[4] ?? 10);
const DAYS = Number(process.argv[5] ?? 3);
const W = 1600;
const H = 820;
const AXIS_W = 74;

mkdirSync(OUT, { recursive: true });
const iso = (d) => d.toISOString().slice(0, 10);
const to = iso(new Date(Date.now() - 86_400_000));
const from = iso(new Date(Date.now() - (DAYS + 1) * 86_400_000));

const r = await fetch(
  `http://localhost:8080/api/bars?symbol=BTCUSD&venue=bybit&tf=${TF}&tick=${TICK}&from=${from}&to=${to}`,
).then((x) => x.json());
if (r.error) { console.error('API error:', r.error); process.exit(1); }
const allBars = r.bars;

const bt = await fetch(`http://localhost:8080/api/bigtrades?symbol=BTCUSD&venue=bybit&date=${to}&min=100000`)
  .then((x) => x.json()).catch(() => ({ limit: [], market: [] }));

/* One snapshot off the live book, so the DOM column is drawn from a real ladder rather than a
   synthetic one. Reads the SSE stream until the first message arrives, then hangs up. */
const book = await new Promise((resolve) => {
  const timer = setTimeout(() => resolve(null), 8000);
  fetch('http://localhost:8080/api/dom?symbol=BTCUSD&venue=bybit&levels=120').then(async (res) => {
    const reader = res.body.getReader();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += new TextDecoder().decode(value);
      const line = buf.split('\n\n').find((x) => x.startsWith('data: '));
      if (line) {
        clearTimeout(timer);
        reader.cancel().catch(() => {});
        resolve(JSON.parse(line.slice(6)));
        return;
      }
    }
    resolve(null);
  }).catch(() => resolve(null));
});
console.log(book ? `book: ${book.b.length} bids / ${book.a.length} asks` : 'book: unavailable');

function frame(name, tune, opts = {}) {
  const S = defaults();
  const cfg = (p) => v(S, p);
  const set = (p, val) => setV(S, p, val);
  tune(set, S);

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, W, H);

  const priceH = H - 24;
  const plotW = W - AXIS_W;
  const cprW = cfg('cprSettings.show') ? Math.min(Math.round(plotW * 0.4), cfg('cprDisplay.width')) : 0;
  const barsW = plotW - cprW;

  const count = autoFitClusters(allBars, priceH, TICK);
  const bars = allBars.slice(-count);
  let lo = Infinity;
  let hi = -Infinity;
  for (const b of bars) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }
  const pad = (hi - lo) * 0.04 || TICK * 4;
  lo -= pad; hi += pad;

  /* The archive lags a day, so a live book sits outside a historical window's price range and every
     DOM row clips away. Re-centre on the book for those frames - the chart is the backdrop here,
     the ladder is the subject. */
  if (opts.centerOn && Number.isFinite(opts.centerOn)) {
    const span = hi - lo;
    lo = opts.centerOn - span / 2;
    hi = opts.centerOn + span / 2;
  }

  const bw = barsW / bars.length;
  const tfMs = TF * 60_000;
  const yOf = (p) => priceH - ((p - lo) / (hi - lo)) * priceH;
  const barX = (i) => i * bw + bw / 2;
  const xOfTime = (ms) => {
    if (ms < bars[0].timeStart || ms >= bars[bars.length - 1].timeStart + tfMs) return NaN;
    let a = 0;
    let b = bars.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (bars[m].timeStart <= ms) a = m; else b = m - 1; }
    return a * bw + Math.max(0, Math.min(1, (ms - bars[a].timeStart) / tfMs)) * bw;
  };
  const geom = {
    plotW, barsW, yOf, barX, barW: bw, tick: TICK, clipTop: 0, clipBottom: priceH, xOfTime,
    lastBarX: barX(bars.length - 1),
  };

  ctx.font = '10px monospace';
  for (const p of niceTicks(lo, hi, Math.max(4, Math.round(priceH / 56)))) {
    const y = Math.round(yOf(p)) + 0.5;
    ctx.strokeStyle = PALETTE.grid;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(plotW, y); ctx.stroke();
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText(p.toLocaleString('en-US'), plotW + 7, y + 3);
  }
  ctx.strokeStyle = PALETTE.grid;
  for (const t of timeTicks(bars, Math.max(4, Math.round(plotW / 110)))) {
    const x = Math.round(t.index * bw) + 0.5;
    if (x <= barsW) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, priceH); ctx.stroke(); }
  }

  if (cfg('tpo.show')) {
    const model = tpo(bars, {
      periodMs: cfg('tpo.periodMinutes') * 60_000, splitBy: cfg('tpo.splitBy'), tickSize: TICK,
      ticksPerBar: cfg('tpoSet.ticksPerBarMult'), valueAreaPct: cfg('tpo.vaPerc') / 100,
      useVolumeForVa: cfg('tpoVa.useVolumeForVa'), ibCandles: cfg('tpoIb.candles'),
      singleMinRows: cfg('tpoSingle.minRows'), buyTailMinRows: cfg('tpoTails.btMinRows'),
      sellTailMinRows: cfg('tpoTails.stMinRows'), poorHighMinBlocks: cfg('tpoPoor.phMinBlocks'),
      poorLowMinBlocks: cfg('tpoPoor.plMinBlocks'),
    });
    drawTpoSessions(ctx, model, geom, buildTpoConfig(cfg, 'monospace'));
  }

  if (cprW > 0) {
    const c = buildCprConfig(cfg, 'monospace');
    const cgeom = { ...geom, gutterX: barsW, gutterW: cprW };
    if (c.period === 'Live DOM' && book) {
      drawDom(ctx, book, cgeom, c);
    } else {
      const prof = cprProfile(bars, c, 0);
      if (prof) drawCpr(ctx, prof, cgeom, c);
    }
  }

  const basisFor = shadeBasis(bars, 'Adaptive', 0);
  const cellH = (TICK / (hi - lo)) * priceH;
  const cc = {
    clusterMode: 'Delta Ladder Profile', textMode: 'None', candleMode: 'Bordered Candle',
    showVa: true, outsideVaOpacity: 100, showPoc: true, pocBorder: true, pocBorderWidth: 1,
    pocBorderFullSpan: true, tintSteps: 20, tintStop: 90,
  };
  // per-bar geometry keys must match app.js exactly: x, w, cellH - not cw
  const gap = bw > 6 ? Math.min(6, bw * 0.16) : 0;
  const cw = Math.max(1, bw - gap);
  bars.forEach((b, i) => {
    const g = { ...geom, x: i * bw + gap / 2, w: cw, cellH };
    if (cellH >= 2.5 && bw >= 5) drawClusters(ctx, b, g, cc, basisFor);
    drawCandle(ctx, b, g, { ...cc, candleMode: bw < 3 ? 'HL' : 'Bordered Candle' });
  });

  for (const group of ['btLimit', 'btMarket']) {
    if (!cfg(`${group}.show`)) continue;
    drawBigTrades(ctx, group === 'btLimit' ? (bt.limit ?? []) : (bt.market ?? []), geom,
      buildBigTradeConfig(cfg, group, 'monospace'));
  }
  if (cfg('btLive.show')) {
    const now = bars[bars.length - 1].timeStart;
    const live = (bt.market ?? []).slice(-120).map((t, i) => ({ ...t, t: now - (120 - i) * 500 }));
    drawLiveFlow(ctx, live, geom, buildBigTradeConfig(cfg, 'btLive', 'monospace'), buildFlowConfig(cfg), now);
  }

  if (cfg('markers.show')) {
    const mcfg = buildMarkerConfig(cfg, TICK, 'monospace');
    const levels = periodLevels(bars, { valueAreaPct: 0.68, tickSize: TICK, rawPoc: mcfg.rawPoc });
    drawMarkers(ctx, levels, geom, mcfg);
    drawLastPrice(ctx, bars[bars.length - 1].close, geom, mcfg);
  }

  const path = `${OUT}/${name}.png`;
  writeFileSync(path, canvas.toBuffer('image/png'));
  console.log(`${path}  ${bars.length} bars`);
}

const bookMid = book && book.b.length && book.a.length ? (book.b[0][0] + book.a[0][0]) / 2 : null;

frame('tpo-letters', (set) => {
  set('tpo.show', true);
  set('tpoMp.show', true);
  set('tpoVa.showVaLines', true);
  set('tpoPoc.timePocRay', true);
  set('tpoPoc.timePocPrice', true);
});
frame('tpo-blocks', (set) => {
  set('tpo.show', true);
  set('tpoBlocks.showLetters', false);
  set('tpoBlocks.colorMode', 'TPO HeatMap');
  set('tpoVa.showVaArea', true);
  set('tpoSingle.show', true);
  set('tpoTails.buyTail', true);
  set('tpoTails.sellTail', true);
  set('tpoIb.show', true);
  set('tpoIb.showLines', true);
});
frame('tpo-volume-profile', (set) => {
  set('tpo.show', true);
  set('tpoBlocks.showLetters', false);
  set('tpoVp.show', true);
  set('tpoVp.textType', 'Volume');
  set('tpoVp.deltaOverlay', true);
  set('tpoMp2.show', true);
});
frame('markers', (set) => set('markers.show', true));
frame('bigtrades', (set) => {
  set('btLimit.show', true);
  set('btMarket.show', true);
  set('btMarket.filterBelow', 250000);
});
frame('bigtrades-live', (set) => set('btLive.show', true));
frame('cpr', (set) => {
  set('cprSettings.show', true);
  set('cprVaPoc.showVa', true);
  set('cprVaPoc.pocBorder', true);
  set('cprDisplay.width', 110);
});
frame('dom', (set) => {
  set('cprSettings.show', true);
  set('cprSettings.period', 'Live DOM');
  set('cprDisplay.width', 120);
  set('cprSettings.textType', 'Text Single');
  set('cprSettings.domShortNumbers', true);
}, { centerOn: bookMid });
frame('dom-accumulate', (set) => {
  set('cprSettings.show', true);
  set('cprSettings.period', 'Live DOM');
  set('cprSettings.domAccumulate', true);
  set('cprSettings.domBarType', 'DOM Split bid/ask');
  set('cprDisplay.width', 140);
}, { centerOn: bookMid });
frame('all-on', (set) => {
  set('tpo.show', true);
  set('markers.show', true);
  set('btMarket.show', true);
  set('btMarket.filterBelow', 400000);
  set('cprSettings.show', true);
  set('tpoMp.show', true);
});
