/* Exercise every render mode against a stubbed canvas context and assert each one actually draws.
 *
 * A mode that silently draws nothing looks identical to a mode that is not implemented, and both
 * look fine until someone selects it. This counts the drawing operations each mode issues, so a
 * regression shows up as a zero.
 *
 *   node tools/verify-render.mjs
 */
import {
  drawClusters, drawClusterText, drawCandle, drawPoc, drawVaLines, drawSideProfile, drawVwap,
  drawLevels, drawTpo, drawNakedPocs, nakedPocs, shadeBasis,
} from '../web/lib/draw.js';
import { drawDBars, drawOi, drawNetSide, drawFpbs } from '../web/lib/panes.js';
import { CLUSTER_MODES, CANDLE_MODES, TEXT_MODES } from '../web/lib/settings.js';
import * as FB from '../web/lib/fallbacks.js';

/** Minimal canvas 2D stub that counts anything that puts pixels on screen. */
function stubCtx() {
  const fin = (...args) => {
    for (const a of args) {
      if (typeof a === 'number' && !Number.isFinite(a)) {
        throw new Error('non-finite coordinate reached the canvas: ' + args.join(','));
      }
    }
  };
  const c = {
    ops: 0,
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
    fillRect: (...a) => { fin(...a); c.ops++; },
    strokeRect: (...a) => { fin(...a); c.ops++; },
    fillText: (t, x, y) => { fin(x, y); c.ops++; },
    stroke: () => c.ops++,
    fill: () => c.ops++,
    beginPath: () => {},
    closePath: () => {},
    moveTo: (...a) => fin(...a),
    lineTo: (...a) => fin(...a),
    setLineDash: () => {},
    measureText: () => ({ width: 20 }),
  };
  return c;
}

/** A realistic bar: several price levels, both sides, a clear POC and an imbalance. */
function makeBar(t, base) {
  const cells = [];
  for (let i = 0; i < 12; i++) {
    const price = base + (11 - i) * 10;
    const bidVol = 100 + ((i * 37) % 400);
    const askVol = i === 4 ? bidVol * 6 : 80 + ((i * 53) % 350);
    cells.push({ price, bidVol, askVol, delta: askVol - bidVol, trades: 3 + (i % 5) });
  }
  const totalBid = cells.reduce((s, c) => s + c.bidVol, 0);
  const totalAsk = cells.reduce((s, c) => s + c.askVol, 0);
  const poc = cells[4].price;
  return {
    timeStart: t, timeEnd: t + 900_000,
    open: base + 40, high: base + 110, low: base, close: base + 70,
    cells, totalBid, totalAsk,
    delta: totalAsk - totalBid, volume: totalBid + totalAsk, trades: 40, poc, cvdClose: 0,
  };
}

const bars = Array.from({ length: 40 }, (_, i) => makeBar(1_700_000_000_000 + i * 900_000, 64000 + i * 5));
FB.stackedImbalances(bars[0], {});
const tick = 10;
const geomBase = {
  plotW: 1200, barsW: 1000, yOf: (p) => 500 - (p - 63900) * 0.6, barX: (i) => i * 25 + 12,
  barW: 25, tick, clipTop: 0, clipBottom: 500,
};

const results = [];
const check = (label, fn) => {
  const ctx = stubCtx();
  try {
    fn(ctx);
  } catch (e) {
    results.push({ label, ops: -1, error: e.message });
    return;
  }
  results.push({ label, ops: ctx.ops });
};

const basisFor = shadeBasis(bars, 'Adaptive', 0);

for (const mode of CLUSTER_MODES) {
  check(`cluster:${mode}`, (ctx) => {
    for (const b of bars.slice(0, 5)) {
      drawClusters(ctx, b, { ...geomBase, x: 10, w: 22, cellH: 14 },
        { clusterMode: mode, tintSteps: 20, tintStop: 90, showVa: false }, basisFor);
    }
  });
}

for (const mode of CANDLE_MODES) {
  check(`candle:${mode}`, (ctx) => {
    for (const b of bars.slice(0, 5)) {
      drawCandle(ctx, b, { ...geomBase, x: 10, w: 22, cellH: 14 },
        { candleMode: mode, clusterMode: 'Delta Ladder Profile' });
    }
  });
}

for (const mode of TEXT_MODES) {
  check(`text:${mode}`, (ctx) => {
    for (const b of bars.slice(0, 5)) {
      const marks = FB.stackedImbalances(b, { ratio: 2.5, minStack: 3 });
      drawClusterText(ctx, b, { ...geomBase, x: 10, w: 60, cellH: 14 },
        { textMode: mode, showImbalanceBoxes: true }, marks);
    }
  });
}

check('poc', (ctx) => drawPoc(ctx, bars[0], { ...geomBase, x: 10, w: 22 },
  { showPoc: true, pocBorder: true, pocBorderWidth: 1, pocBorderFullSpan: true, pocFill: true }));
check('vaLines', (ctx) => drawVaLines(ctx, { ...geomBase, x: 10, w: 22, va: { high: 64080, low: 64010 } },
  { vaLines: true }));
check('sideProfile', (ctx) => drawSideProfile(ctx, FB.volumeProfile(bars, { valueAreaPct: 0.68 }),
  { ...geomBase, gutterX: 1000, gutterW: 200 },
  { widthPct: 14, mode: 'Bid-Ask Profile', showPoc: true, showVaRays: true, showValues: true }));
check('vwap', (ctx) => drawVwap(ctx, FB.vwap(bars, { tickSize: tick }), bars, geomBase,
  { show: true, lineWidth: 2, fillBands: true, stDev1: true, stDev2: true, stDev3: true, showNaked: true }));
check('levels', (ctx) => drawLevels(ctx, FB.periodLevels(bars, { valueAreaPct: 0.68 }), geomBase,
  { show: true, showLabels: true, showPrices: true, extendLeft: true }));
check('nakedPocs', (ctx) => drawNakedPocs(ctx, nakedPocs(bars, 1000, 400), bars, geomBase));
check('tpo', (ctx) => drawTpo(ctx, FB.tpo(bars, { periodMs: 1_800_000, tickSize: tick }),
  { ...geomBase, tpoX: 0 }, { showLetters: true, showInitialBalance: true, letterWidth: 7 }));

const pane = { y: 520, h: 120 };
const paneGeom = { plotW: 1000, barX: geomBase.barX, barW: 25 };
// wide bars, so the width-gated text paths are actually exercised rather than silently skipped
const widePaneGeom = { plotW: 1000, barX: (i) => i * 45 + 22, barW: 45 };
const oi = bars.map((b, i) => ({ ts: b.timeStart, open: 1e6 + i, high: 1e6 + i + 5, low: 1e6 + i - 5, close: 1e6 + i + 2 }));

for (const cvdType of ['Full data', 'Visible range', 'Session']) {
  check(`dbars:CVD/${cvdType}`, (ctx) => drawDBars(ctx, pane, bars, paneGeom,
    { mode: 'CVD', showCvdLine: true, fillSides: true, fillOpacity: 35, cvdType, cvdFullHeight: true },
    bars.map((b, i) => i * 100)));
}
check('dbars:Histogram', (ctx) => drawDBars(ctx, pane, bars, paneGeom,
  { mode: 'Histogram', showHistogram: true }, null));
for (const textType of ['None', 'OI Close', 'OI Delta', 'OI Delta %']) {
  check(`oi:${textType}`, (ctx) => drawOi(ctx, pane, bars, widePaneGeom,
    { source: 'binance-cm', candles: false, textType, zigZag: true, zigZagMinPct: 0.0001 }, oi));
}
check('oi:candles', (ctx) => drawOi(ctx, pane, bars, paneGeom,
  { source: 'binance-cm', candles: true, textType: 'None' }, oi));
check('nl', (ctx) => drawNetSide(ctx, pane, bars, paneGeom, { fillOpacity: 40 }, oi, 'long'));
check('ns', (ctx) => drawNetSide(ctx, pane, bars, paneGeom, { fillOpacity: 40 }, oi, 'short'));
check('fpbs', (ctx) => drawFpbs(ctx, pane, bars, paneGeom,
  { rows: ['Volume', 'Delta', 'CVD', 'POC', 'High-Low', 'Time', 'Trades'], colorGradeSteps: 20,
    colorGradeStopPct: 90, showTitleBackground: true }));

// degenerate shapes real data produces: one bar, one cell, zero volume
const degen = [
  makeBar(1_700_000_000_000, 64000),
  { ...makeBar(1_700_000_900_000, 64000), cells: [{ price: 64000, bidVol: 0, askVol: 0, delta: 0, trades: 0 }], volume: 0, totalBid: 0, totalAsk: 0, delta: 0 },
];
check('degenerate:clusters', (ctx) => {
  const basis = shadeBasis(degen, 'Adaptive', 0);
  for (const b of degen) {
    drawClusters(ctx, b, { ...geomBase, x: 10, w: 22, cellH: 14 },
      { clusterMode: 'Delta Ladder Profile', tintSteps: 20, tintStop: 90, showZeroClusters: true }, basis);
  }
});
check('degenerate:vwap-single', (ctx) => drawVwap(ctx, FB.vwap([degen[0]], { tickSize: tick }), [degen[0]], geomBase,
  { show: true, lineWidth: 2 }));
check('degenerate:panes', (ctx) => {
  drawDBars(ctx, pane, degen, paneGeom, { mode: 'CVD', showCvdLine: true, cvdType: 'Full data' }, [0, 0]);
  drawFpbs(ctx, pane, degen, paneGeom, { rows: ['Volume', 'Delta'], colorGradeSteps: 20, colorGradeStopPct: 90 });
});

const failures = results.filter((r) => r.ops <= 0 && r.label !== 'cluster:Void' && r.label !== 'candle:None' && r.label !== 'text:None');
for (const r of results) {
  const status = r.error ? `THREW ${r.error}` : r.ops > 0 ? `${r.ops} ops` : 'NO OUTPUT';
  const flag = failures.includes(r) ? ' <-- FAIL' : '';
  console.log(`  ${r.label.padEnd(34)} ${status}${flag}`);
}
console.log(`\n${results.length} render paths checked, ${failures.length} failing`);
process.exitCode = failures.length ? 1 : 0;
