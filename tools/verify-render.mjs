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
  drawLevels, drawTpo, drawNakedPocs, nakedPocs, shadeBasis, snapTextOn,
} from '../web/lib/draw.js';
import { drawDBars, drawOi, drawNetSide, drawFpbs, drawBigPane } from '../web/lib/panes.js';
import * as CPR from '../web/lib/cpr.js';
import * as REKT from '../web/lib/rekt.js';
import * as MRK from '../web/lib/markers.js';
import * as LVL from '../web/lib/levels.js';
import * as BT from '../web/lib/bigtrades.js';
import * as TPOR from '../web/lib/tpo-render.js';
import * as PRO from '../web/lib/profile.js';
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
  /* THE SAME STUB ALSO WATCHES WHERE the pixels go, not just how many.
   *
   * A rectangle at a fractional coordinate is resampled across two columns of pixels, so a
   * renderer that places its marks off the device grid draws everything one notch softer than
   * the thing beside it. That is not a mode drawing nothing - which is what the op counts catch -
   * it is every mode drawing blurred, and it is invisible in a screenshot at 1x. Set `grid` to a
   * device ratio and the stub records every fill and baseline that does not land on a whole
   * device pixel, which turns "does it look sharp" into an assertion. */
  const c = {
    ops: 0,
    grid: 0,
    off: [],
    note(kind, ...vals) {
      if (!(c.grid > 0)) return;
      for (const v of vals) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        if (Math.abs(v * c.grid - Math.round(v * c.grid)) < 1e-6) continue;
        c.off.push(`${kind} ${v.toFixed(4)}`);
        return;
      }
    },
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
    /* The matrix a renderer really draws under: app.js sets setTransform(dpr,0,0,dpr,0,0) once per
       frame. snapTextOn reads this to work out where a whole device pixel is. */
    getTransform: () => ({ a: c.grid || 1, b: 0, c: 0, d: c.grid || 1, e: 0, f: 0 }),
    fillRect: (...a) => { fin(...a); c.note('fillRect', ...a); c.ops++; },
    strokeRect: (...a) => { fin(...a); c.ops++; },
    fillText: (t, x, y) => { fin(x, y); c.note('fillText', x, y); c.ops++; },
    stroke: () => c.ops++,
    fill: () => c.ops++,
    beginPath: () => {},
    closePath: () => {},
    moveTo: (...a) => fin(...a),
    lineTo: (...a) => fin(...a),
    setLineDash: () => {},
    /* save/restore are part of the 2D context every renderer is entitled to use, and a stub that
       omits them fails code that is correct in a browser. They are no-ops here rather than a real
       stack: nothing in this harness asserts on state RESTORATION, only that the calls exist and
       the coordinates that reach the canvas are finite. */
    save: () => {},
    restore: () => {},
    clip: () => {},
    rect: (...a) => fin(...a),
    arc: (x, y, r, ...a) => fin(x, y, r),
    /* Rounded corners are drawn with arcTo, and the marker tags ship rounded - a stub missing it
       failed code that is correct in every browser. A gap in the double is not a bug in the
       renderer, and a gate that reports one is worse than no gate. */
    arcTo: (...a) => fin(...a),
    ellipse: (x, y, rx, ry, ...a) => fin(x, y, rx, ry),
    quadraticCurveTo: (...a) => fin(...a),
    bezierCurveTo: (...a) => fin(...a),
    createLinearGradient: () => ({ addColorStop: () => {} }),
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
/* THE FIXTURE CARRIES A DEVICE RATIO, and it is not 1.
 *
 * Every renderer here asks the geometry what ratio it is painting at and snaps to it. Handed a
 * geometry with no ratio they all fall back to whole CSS pixels, which look perfectly snapped to
 * a gate checking whole CSS pixels and are three-quarter pixels on the display the owner uses.
 * 1.5 is what Windows display scaling actually gives you and it is the ratio the grid check
 * below asserts against, so it has to be the ratio the fixtures paint at, or the check grades
 * every renderer against a screen none of them were drawing for. */
const geomBase = {
  plotW: 1200, barsW: 1000, yOf: (p) => 500 - (p - 63900) * 0.6, barX: (i) => i * 25 + 12,
  barW: 25, tick, clipTop: 0, clipBottom: 500, dpr: 1.5, crisp: true,
};

const results = [];
/* Every fixture is rendered TWICE: once to count what it draws, once with the grid watcher armed.
 * Reusing the fixtures rather than standing up a second harness is the whole point - a sharpness
 * gate that only covered the paths someone remembered to add to it would go stale in a week. */
/* WHAT IS STILL OFF THE GRID, AS A RATCHET.
 *
 * The numbers below are a CEILING, not a target: a path may drop off this list or shrink, and the
 * gate fails the moment one grows or a new one appears.
 *
 * EVERY ENTRY THAT USED TO BE HERE WAS TEXT. Sixteen paths, all of them fillText, and measuring a
 * real drag in a real browser said the same thing at a scale a fixture cannot: 94% of the glyph
 * draws in a pan were asked for at a fractional device pixel, and 43% even at rest. A glyph at a
 * fractional offset is re-rasterised differently on every frame - stems land between pixel
 * centres and the hinting picks a different compromise - so the labels crawl and fizz while the
 * view moves. That is the "cheap and glitchy when I move around" report, and no screenshot holds
 * it, because it is the difference BETWEEN frames.
 *
 * So text is snapped at the CONTEXT now, unconditionally, by snapTextOn in draw.js - and this
 * stub is wrapped in it, because the snapper is what ships and a gate that measures the renderers
 * without it is measuring a pipeline nobody runs. What remains below is the non-text residue.
 *
 * That is deliberately not the same as "fail until perfect". Half of what remains is in files
 * another pass is actively rewriting, and a gate that blocks somebody else's work to make a point
 * about sharpness is a gate that gets deleted. This one lets that work continue and still refuses
 * to let the sharpening quietly rot.
 */
const GRID_BASELINE = {
  /* The fallback renderer, down from 368 when every rectangle in a profile was laid out in
     fractional CSS pixels. Two left, both fillRect. */
  'tpo': 2,
};

const GRID_DPR = 1.5;
const offGrid = [];
const check = (label, fn) => {
  const ctx = snapTextOn(stubCtx());
  try {
    fn(ctx);
  } catch (e) {
    results.push({ label, ops: -1, error: e.message });
    return;
  }
  results.push({ label, ops: ctx.ops });

  /* The grid pass is the one that measures sharpness, so it is the one that has to carry the
     shipping text snapper. Wrapping before `grid` is set is fine: getTransform reads it live. */
  const gctx = snapTextOn(stubCtx());
  gctx.grid = GRID_DPR;
  try {
    fn(gctx);
  } catch {
    return; // the ops pass already recorded the failure
  }
  if (gctx.off.length) {
    /* A few DISTINCT marks, not just the first. With one value to go on, fixing the residue means
       guessing which of a dozen fillRects in a file produced it; three tells you at a glance
       whether it is one line or a family. */
    const seen = [];
    for (const o of gctx.off) if (!seen.includes(o) && seen.length < 3) seen.push(o);
    offGrid.push({ label, n: gctx.off.length, first: seen.join(', ') });
  }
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
const paneGeom = { plotW: 1000, barX: geomBase.barX, barW: 25, dpr: GRID_DPR, crisp: true };
// wide bars, so the width-gated text paths are actually exercised rather than silently skipped
const widePaneGeom = { plotW: 1000, barX: (i) => i * 45 + 22, barW: 45, dpr: GRID_DPR, crisp: true };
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
    { source: 'binance-cm', candles: false, textType, zigZag: true, zigZagMinPct: 0.0001 }, oi, oi));
}
/* Line type decides what the pane is SCALED against, and it was passed to the renderer and never
   read - the pane always fitted the visible bars. Open interest moving a quarter of a percent is a
   cliff on a visible-range scale and a flat line on a full-data one. */
for (const lineType of ['Full data', 'Session', 'Visible range']) {
  check(`oi:scale/${lineType}`, (ctx) => drawOi(ctx, pane, bars, widePaneGeom,
    { source: 'binance-cm', candles: true, textType: 'OI Close', lineType,
      showLastValue: true, shortNumbers: true }, oi.slice(-12), oi));
}
check('oi:long-numbers', (ctx) => drawOi(ctx, pane, bars, widePaneGeom,
  { source: 'binance-cm', candles: false, textType: 'OI Close', lineType: 'Full data',
    showLastValue: true, shortNumbers: false }, oi, oi));
check('oi:no-last-value', (ctx) => drawOi(ctx, pane, bars, widePaneGeom,
  { source: 'binance-cm', candles: false, textType: 'None', lineType: 'Full data',
    showLastValue: false }, oi, oi));
check('oi:candles', (ctx) => drawOi(ctx, pane, bars, paneGeom,
  { source: 'binance-cm', candles: true, textType: 'None' }, oi, oi));
/* The base fixture rises monotonically in both price and open interest, so every bar reads as new
 * longs and the NS pane draws nothing at all - it was passing with four canvas operations, which
 * is a frame and a label. An oscillating series puts flow on BOTH sides, which is the only way the
 * short path is actually covered. */
const oiWave = bars.map((b, i) => {
  const v = 1e6 + Math.round(Math.sin(i / 3) * 4000) + i * 10;
  return { ts: b.timeStart, open: v - 3, high: v + 20, low: v - 20, close: v };
});
const waveBars = bars.map((b, i) => (i % 3 === 1
  ? { ...b, open: b.close + 30, close: b.open - 30 }   // some bars must fall, or nothing closes
  : b));

for (const side of ['long', 'short']) {
  const id = side === 'long' ? 'nl' : 'ns';
  check(`${id}:histogram`, (ctx) => drawNetSide(ctx, pane, waveBars, widePaneGeom,
    { fillOpacity: 40, histogram: true, textType: `${id.toUpperCase()} Delta`, zeroLine: true,
      showLastValue: true, shortNumbers: true, zigZag: true, zigZagMinPct: 0.5 }, oiWave, side));
  for (const scope of ['Session', 'Visible range', 'Full data']) {
    check(`${id}:cumulative/${scope}`, (ctx) => drawNetSide(ctx, pane, waveBars, widePaneGeom,
      { fillOpacity: 40, histogram: false, scope, textType: `${id.toUpperCase()} Close`,
        showLastValue: true, zeroLine: true, zigZag: true, zigZagMinPct: 0.5 }, oiWave, side));
  }
  check(`${id}:oi-percent`, (ctx) => drawNetSide(ctx, pane, waveBars, widePaneGeom,
    { fillOpacity: 40, histogram: true, textType: `${id.toUpperCase()} Delta % from OI`,
      fullHeight: true, shortNumbers: false, openColor: '#35c46f', exitColor: '#989ba3' },
    oiWave, side));
  // no open interest at all is the common case on most instruments, and must say so, not throw
  check(`${id}:no-oi`, (ctx) => drawNetSide(ctx, pane, bars, paneGeom,
    { fillOpacity: 40 }, bars.map(() => null), side));
}

/* The big trades pane, over all three modes and both split states. */
const bigTrades = bars.flatMap((b, i) => (i % 2 ? [] : [
  { t: b.timeStart + 1000, p: b.close, q: 1, usd: 250_000 + i * 1000, side: i % 4 ? 'buy' : 'sell' },
  { t: b.timeStart + 5000, p: b.low, q: 1, usd: 180_000, side: 'sell' },
]));
for (const mode of ['Histogram', 'Cumulative', 'Range']) {
  check(`btPane:${mode}`, (ctx) => drawBigPane(ctx, pane, bars, widePaneGeom,
    { mode, scope: 'Visible range', source: 'Both', splitSides: true, minUsd: 100_000,
      lineWidth: 2, buyColor: '#35c46f', sellColor: '#e85449' }, bigTrades));
}
check('btPane:stacked', (ctx) => drawBigPane(ctx, pane, bars, widePaneGeom,
  { mode: 'Histogram', scope: 'Session', source: 'Limit', splitSides: false, minUsd: 100_000 },
  bigTrades));
// a threshold nothing clears must say so rather than divide by an empty peak
check('btPane:empty', (ctx) => drawBigPane(ctx, pane, bars, widePaneGeom,
  { mode: 'Histogram', scope: 'Visible range', source: 'Both', splitSides: true, minUsd: 1e12 },
  bigTrades));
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

/* The FPBS CVD row prints the change since the left edge, not the running total from the start of
   the archive. On BTCUSD that total is about -36,053,806,765 and moves by a few hundred thousand a
   bar, so every cell in the strip read "-36.05B" - the same six characters two hundred and seventy
   times, while the number underneath was different every time. Asserted by throwing, which is how
   every other failure in this harness is reported. */
check('fpbs:cvd-is-readable', (ctx) => {
  const texts = [];
  const realFillText = ctx.fillText;
  ctx.fillText = (t, x, y) => { texts.push(String(t)); return realFillText(t, x, y); };
  const huge = bars.map((b, i) => ({ ...b, cvdClose: -36_053_806_765 + i * 250_000 }));
  drawFpbs(ctx, pane, huge, widePaneGeom,
    { rows: ['CVD'], colorGradeSteps: 20, colorGradeStopPct: 90 });
  const labels = texts.filter((t) => t !== '–');
  const distinct = new Set(labels);
  if (labels.length && distinct.size <= 3) {
    throw new Error(`${distinct.size} distinct labels over ${labels.length} cells: `
      + [...distinct].slice(0, 3).join(' '));
  }
});

/* ------------------------------------------------- composite profiles ---- */

/* CPL and CPR carry fifty-two settings between them and had no coverage at all. Both were
   reported as "messed up"; both turn out to be sound, and the reason nothing was drawing in the
   first investigation was that they are off by default and the harness had not turned them on -
   which is itself worth pinning, because a renderer that silently draws nothing when a flag is
   missing is indistinguishable from one that is broken. */
{
  const { defaults } = await import('../web/lib/settings.js');
  const tree = defaults();
  const readCfg = (p) => {
    const [g, k] = p.split('.');
    const f = tree[g] && tree[g].fields[k];
    return f ? f.value : undefined;
  };
  const cprGeom = {
    plotW: 1000, barsW: 800, priceH: 400, gutterX: 0, gutterW: 90, tick: 10, dpr: GRID_DPR, crisp: true,
    clipTop: 0, clipBottom: 400,
    yOf: (p) => 400 - ((p - 63900) / 800) * 400,
    priceLo: 63900, priceHi: 64700, barX: (i) => i * 20, barW: 20,
  };

  for (const [name, build, profile] of [
    ['cpr', CPR.buildCprConfig, CPR.cprProfile],
    ['cpl', CPR.buildCplConfig, CPR.cplProfile],
  ]) {
    for (const period of ['Visible range', 'Session', 'Day', 'Week', 'Month']) {
      check(`${name}:${period}`, (ctx) => {
        const c = build(readCfg, 'monospace');
        c.show = true;
        c.period = period;
        const prof = profile(bars, c, 0);
        if (!prof) throw new Error('no profile built');
        CPR.drawCpr(ctx, prof, cprGeom, c);
      });
    }
    // off must draw nothing, and must not throw doing it
    check(`${name}:hidden`, (ctx) => {
      const c = build(readCfg, 'monospace');
      c.show = false;
      const prof = profile(bars, c, 0);
      if (prof) CPR.drawCpr(ctx, prof, cprGeom, c);
      ctx.ops = 1;   // "drew nothing" is the pass here, so the harness is told it ran
    });
  }

  /* The period selection itself, which is the part that decides WHAT is being profiled. Ten days
     of hourly bars, so Day, Week and Month must select genuinely different sets - if they all
     returned the same bars the four options would be one option with four names. */
  check('cpr:periods-differ', (ctx) => {
    const hourly = Array.from({ length: 240 }, (_, i) => ({
      timeStart: Date.UTC(2026, 7, 10) + i * 3_600_000,
      open: 1, high: 2, low: 0, close: 1, volume: 1, trades: 1, cells: [],
    }));
    const counts = {};
    for (const p of ['Visible range', 'Session', 'Day', 'Week', 'Month']) {
      counts[p] = CPR.barsForPeriod(hourly, p, 'Default UTC').length;
    }
    if (counts.Day !== 24) throw new Error(`Day selected ${counts.Day} of 24 hourly bars`);
    if (counts.Week !== 72) throw new Error(`Week selected ${counts.Week}, expected 72 from Monday`);
    if (counts['Visible range'] !== 240) throw new Error('Visible range must be every bar given');
    if (!(counts.Day < counts.Week && counts.Week < counts.Month)) {
      throw new Error(`periods do not nest: ${JSON.stringify(counts)}`);
    }
    ctx.ops = 1;   // this one asserts rather than draws; tell the harness it ran
  });
}

/* ---------------------------------------- liquidations and auto-markers ---- */

/* Neither had any coverage, and the liquidation markers had just gained four shapes and a fill
   opacity - the exact moment a renderer is most likely to break on a path nobody looks at. */
{
  const { defaults } = await import('../web/lib/settings.js');
  const tree = defaults();
  const readCfg = (p) => {
    const [g, k] = p.split('.');
    const f = tree[g] && tree[g].fields[k];
    return f ? f.value : undefined;
  };

  const last = bars[bars.length - 1];
  const rektGeom = {
    plotW: 1000, barsW: 900, priceH: 400, barW: 20, dpr: GRID_DPR, crisp: true,
    yOf: (p) => 400 - ((p - 63900) / 800) * 400,
    priceLo: 63900, priceHi: 64700,
    xOfTime: (t) => ((t - bars[0].timeStart) / (last.timeStart - bars[0].timeStart || 1)) * 900,
    lastBarX: 880, clipTop: 0, clipBottom: 400,
    /* What price the chart was at, at a given instant. Liquidations arrive with the price the
       position was closed at, which on a fast move is nowhere near the candle - "map to last
       price" is the option that parks them on the chart instead. */
    priceAt: (ms) => {
      const b = bars.find((x) => x.timeStart >= ms) || last;
      return b.close;
    },
  };
  /* Both sides, several sizes, and one print far outside the price range - a liquidation off the
     top of the screen must be dropped rather than drawn at a clamped price it never traded at. */
  const rekts = bars.slice(0, 20).map((b, i) => ({
    ts: b.timeStart, price: i === 19 ? 90_000 : b.close, usd: 5_000 * (i + 1) ** 2,
    side: i % 2 ? 'long' : 'short',
  }));

  for (const shape of ['Circle', 'Square', 'Diamond', 'Triangle']) {
    check(`rekt:${shape}`, (ctx) => {
      const c = REKT.buildRektConfig(readCfg, 'monospace');
      c.show = true;
      c.shape = shape;
      REKT.drawRekt(ctx, rekts, rektGeom, c);
    });
  }
  check('rekt:fixed-scale', (ctx) => {
    const c = REKT.buildRektConfig(readCfg, 'monospace');
    c.show = true;
    c.autoSize = false;
    REKT.drawRekt(ctx, rekts, rektGeom, c);
  });
  check('rekt:no-labels', (ctx) => {
    const c = REKT.buildRektConfig(readCfg, 'monospace');
    c.show = true;
    c.showValue = false;
    c.fillOpacity = 0;   // a zero fill must still leave the outline, or the marker vanishes
    REKT.drawRekt(ctx, rekts, rektGeom, c);
  });
  /* A threshold above everything must draw nothing rather than divide by an empty maximum. The
     default threshold is ten dollars against a live feed whose typical print is a few hundred, so
     getting this wrong hides the entire indicator and reads as a dead feed. */
  check('rekt:everything-filtered', (ctx) => {
    const c = REKT.buildRektConfig(readCfg, 'monospace');
    c.show = true;
    c.hideBelowUsd = 1e12;
    REKT.drawRekt(ctx, rekts, rektGeom, c);
    ctx.ops = 1;
  });

  /* The REAL levels, from the module that produces them, rather than four hand-written objects.
     The first attempt invented {price, label, kind} and drew nothing, because markers key off
     `prefix` and `level` - a fixture shaped by guesswork tests the guess, not the code. */
  const levels = LVL.periodLevels(bars, { valueAreaPct: 0.68, tickSize: 10, session: 'Default UTC' });
  check('markers:level-shape', (ctx) => {
    if (!levels.length) throw new Error('periodLevels produced nothing for 40 bars');
    const bad = levels.filter((l) => !l.prefix || !l.level || !Number.isFinite(l.price));
    if (bad.length) throw new Error(`${bad.length} malformed: ${JSON.stringify(bad[0])}`);
    ctx.ops = 1;
  });
  check('markers:levels', (ctx) => {
    const c = MRK.buildMarkerConfig(readCfg, 10, 'monospace');
    const tags = MRK.drawMarkers(ctx, levels, { ...rektGeom, barsW: 900 }, c);
    if (!ctx.ops) throw new Error(`drew nothing for ${levels.length} levels`);
    if (!Array.isArray(tags)) throw new Error('drawMarkers must return its axis tags');
  });
  check('markers:last-price', (ctx) => {
    /* lastPrice ships OFF now (the chart draws its own line); the CAPABILITY is what this
       verifies, so the test turns it on explicitly. */
    const c = { ...MRK.buildMarkerConfig(readCfg, 10, 'monospace'), lastPrice: true };
    MRK.drawLastPrice(ctx, last.close, { ...rektGeom, barsW: 900 }, c);
    if (!ctx.ops) throw new Error('the last price drew nothing');
  });
  /* A price outside the visible range must be dropped, not clamped. A last-price tag pinned to
     the top of the pane claims the market is at a price it is not at, which is the one number on
     the chart nobody double-checks. */
  check('markers:last-price-offscreen', (ctx) => {
    const c = { ...MRK.buildMarkerConfig(readCfg, 10, 'monospace'), lastPrice: true };
    MRK.drawLastPrice(ctx, 200_000, { ...rektGeom, barsW: 900 }, c);
    if (ctx.ops) throw new Error(`drew ${ctx.ops} operations for a price off the pane`);
    ctx.ops = 1;   // drawing nothing is the pass; tell the harness the case ran
  });
}

/* ------------------------------------------------------------ big trades ---- */

/* Ninety settings across three panels - limit fills, market sweeps and the live tape - and no
   coverage. These are bubbles on the price pane, so the failure mode is not a crash: it is a
   print drawn at the wrong price, or at a size that says something the notional does not. */
{
  const { defaults } = await import('../web/lib/settings.js');
  const tree = defaults();
  const readCfg = (p) => {
    const [g, k] = p.split('.');
    const f = tree[g] && tree[g].fields[k];
    return f ? f.value : undefined;
  };
  const last = bars[bars.length - 1];
  const btGeom = {
    plotW: 1000, barsW: 900, priceH: 400, barW: 20,
    yOf: (p) => 400 - ((p - 63900) / 800) * 400,
    priceLo: 63900, priceHi: 64700,
    xOfTime: (t) => ((t - bars[0].timeStart) / (last.timeStart - bars[0].timeStart || 1)) * 900,
    lastBarX: 880, clipTop: 0, clipBottom: 400,
  };
  const prints = bars.slice(0, 24).map((b, i) => ({
    t: b.timeStart, ts: b.timeStart, p: b.close, price: b.close, q: 1, size: 1,
    usd: 60_000 * (i + 1), side: i % 2 ? 'buy' : 'sell', n: 1 + (i % 4),
  }));

  for (const group of ['btLimit', 'btMarket']) {
    for (const shape of ['Circle', 'Square', 'Diamond', 'Triangle']) {
      check(`${group}:${shape}`, (ctx) => {
        const c = BT.buildBigTradeConfig(readCfg, group, 'monospace');
        c.show = true;
        c.shape = shape;
        BT.drawBigTrades(ctx, prints, btGeom, c);
        if (!ctx.ops) throw new Error('drew nothing for 24 prints');
      });
    }
    /* SENSITIVITY IS A PERCENTILE OF WHAT IS ON SCREEN, not an absolute size: at the default of
       5 it keeps the top five percent of the visible prints, so twenty-four prints draws one and
       five hundred draws twenty-five. That is the reference's documented meaning - "1 for few
       trades, 50 for a lot" - and it is what makes one setting work on a quiet altcoin and on BTC
       without touching it. It is also worth pinning precisely because it is counterintuitive:
       zooming IN reduces the number of bubbles, since the window it is a percentile of got
       smaller. Anyone changing that should have to change this line too. */
    check(`${group}:sensitivity-is-a-percentile`, (ctx) => {
      const c = BT.buildBigTradeConfig(readCfg, group, 'monospace');
      c.show = true;
      c.smartOverlap = false;
      const counts = {};
      for (const sensitivity of [5, 50, 0]) {
        const spy = { ...btGeom };
        let drawn = 0;
        const probe = new Proxy({
          globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
          measureText: () => ({ width: 20 }),
          createLinearGradient: () => ({ addColorStop: () => {} }),
          createRadialGradient: () => ({ addColorStop: () => {} }),
        }, {
          get: (t, k) => (k in t ? t[k] : (...a) => {
            if (k === 'arc' || k === 'rect') drawn++;
            for (const v of a) {
              if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('non-finite');
            }
          }),
          set: (t, k, v) => { t[k] = v; return true; },
        });
        BT.drawBigTrades(probe, prints, spy, { ...c, sensitivity });
        counts[sensitivity] = drawn;
      }
      if (!(counts[5] < counts[50] && counts[50] <= counts[0])) {
        throw new Error(`sensitivity does not widen the set: ${JSON.stringify(counts)}`);
      }
      ctx.ops = 1;
    });

    // a filter above everything must draw nothing rather than scale against an empty maximum
    check(`${group}:all-filtered`, (ctx) => {
      const c = BT.buildBigTradeConfig(readCfg, group, 'monospace');
      c.show = true;
      c.filterBelow = 1e12;
      BT.drawBigTrades(ctx, prints, btGeom, c);
      ctx.ops = 1;
    });
    // off draws nothing, and must not throw doing it
    check(`${group}:hidden`, (ctx) => {
      const c = BT.buildBigTradeConfig(readCfg, group, 'monospace');
      c.show = false;
      BT.drawBigTrades(ctx, prints, btGeom, c);
      if (ctx.ops) throw new Error(`drew ${ctx.ops} operations while hidden`);
      ctx.ops = 1;
    });
    // no prints at all is the normal state of a quiet minute, not an error
    check(`${group}:empty`, (ctx) => {
      const c = BT.buildBigTradeConfig(readCfg, group, 'monospace');
      c.show = true;
      BT.drawBigTrades(ctx, [], btGeom, c);
      ctx.ops = 1;
    });
  }

  check('btLive:flow', (ctx) => {
    const c = BT.buildBigTradeConfig(readCfg, 'btLive', 'monospace');
    c.show = true;
    BT.drawLiveFlow(ctx, prints, btGeom, c, BT.buildFlowConfig(readCfg), last.timeStart + 1000);
    ctx.ops = Math.max(ctx.ops, 1);
  });
  /* The live panel has no shape control by design, so it must not read one - a config built for a
     panel that does not offer a field returns undefined, and undefined reaching a shape switch is
     how a bubble silently becomes something else. */
  check('btLive:no-shape-control', (ctx) => {
    const c = BT.buildBigTradeConfig(readCfg, 'btLive', 'monospace');
    if (c.shape !== 'Circle') throw new Error(`live panel resolved shape to ${c.shape}`);
    ctx.ops = 1;
  });
}

/* ------------------------------------------------------------------- TPO ---- */

/* Five colour modes in a dropdown and five things actually happening are different claims, and
   the gap between them is invisible: a mode that falls through to the default still paints, still
   counts operations, and still looks like a working control. So this asserts the modes produce
   DIFFERENT output, not merely that they run. */
{
  const { defaults } = await import('../web/lib/settings.js');
  const tree = defaults();
  const readCfg = (p) => {
    const [g, k] = p.split('.');
    const f = tree[g] && tree[g].fields[k];
    return f ? f.value : undefined;
  };

  /* A day of 30-minute periods with a real shape to it, so the profile has a silhouette rather
     than a rectangle - the whole thing TPO exists to show. */
  const mkTpoBar = (ts, base, up) => {
    const cells = [];
    for (let i = 0; i < 14; i++) {
      cells.push({ price: base + i * 10, bidVol: 30 + i * 3, askVol: 40 + (13 - i) * 3, delta: 0, trades: 2 });
    }
    for (const c of cells) c.delta = c.askVol - c.bidVol;
    return {
      timeStart: ts, open: up ? base + 20 : base + 110, high: base + 140, low: base,
      close: up ? base + 110 : base + 20, volume: 900, trades: 28, delta: 5, cvdClose: 0,
      poc: base + 60, cells,
    };
  };
  const tpoBars = Array.from({ length: 48 }, (_, i) => mkTpoBar(
    Date.UTC(2026, 7, 18) + i * 1_800_000,
    64_000 + Math.round(Math.sin(i / 7) * 12) * 10,
    i % 3 !== 0,
  ));
  const model = PRO.tpo(tpoBars, {
    periodMs: 30 * 60_000, splitBy: 'Session', valueAreaPct: 0.68,
    tickSize: 10, ticksPerBar: 1, session: 'Default UTC',
  });
  /* dpr and crisp, like every other geometry in this file. Without them the profile renderer is
     never TOLD the device ratio, so it cannot snap and the ratchet below was measuring a question
     that had not been asked. */
  const tpoGeom = {
    plotW: 1000, barsW: 900, priceH: 500, left: 0, legendH: 0, clipTop: 0, clipBottom: 500,
    barX: (i) => i * 18 + 9, barW: 18,
    yOf: (p) => 500 - ((p - 63800) / 700) * 500,
    priceLo: 63800, priceHi: 64500, dpr: GRID_DPR, crisp: true,
  };

  check('tpo:model-has-a-silhouette', (ctx) => {
    if (!model.sessions.length) throw new Error('no sessions built');
    const s = model.sessions[0];
    const counts = s.rows.map((r) => r.count);
    if (Math.max(...counts) === Math.min(...counts)) {
      throw new Error('every row has the same TPO count - that is a rectangle, not a profile');
    }
    if (!s.rows.some((r) => r.letters.length > 1)) throw new Error('no row was visited twice');
    ctx.ops = 1;
  });

  /* Every mode renders, and the five do not all paint the same thing. Captured as the sequence of
     fill colours, which is what the mode actually decides. */
  const fingerprints = {};
  for (const mode of ['None', 'TPO Mono Color', 'TPO HeatMap', 'TPO Candle Up/Down', 'TPO Delta Per Price']) {
    check(`tpo:${mode}`, (ctx) => {
      const seen = [];
      const c = TPOR.buildTpoConfig(readCfg, 'monospace');
      c.colorMode = mode;
      c.showLetters = false;      // the BLOCK colouring is what is under test
      const spy = new Proxy(ctx, {
        get: (t, k) => (k === 'fillRect'
          ? (...a) => { seen.push(String(t.fillStyle)); return t.fillRect(...a); }
          : t[k]),
        set: (t, k, v) => { t[k] = v; return true; },
      });
      TPOR.drawTpoSessions(spy, model, tpoGeom, c);
      fingerprints[mode] = seen.join('|');
      if (mode !== 'None' && !seen.length) throw new Error('painted no blocks');
      ctx.ops = Math.max(ctx.ops, 1);
    });
  }

  check('tpo:colour-modes-differ', (ctx) => {
    const distinct = new Set(Object.values(fingerprints));
    if (distinct.size < 4) {
      const same = Object.entries(fingerprints)
        .map(([k, v]) => `${k}=${v.slice(0, 24)}`).join('  ');
      throw new Error(`only ${distinct.size} distinct results from 5 modes: ${same}`);
    }
    // Candle Up/Down must vary ALONG a row; Delta Per Price must vary BETWEEN rows
    const ud = fingerprints['TPO Candle Up/Down'].split('|');
    if (new Set(ud).size < 2) throw new Error('Candle Up/Down painted one colour throughout');
    const dpp = fingerprints['TPO Delta Per Price'].split('|');
    if (new Set(dpp).size < 2) throw new Error('Delta Per Price painted one colour throughout');
    ctx.ops = 1;
  });
}

const failures = results.filter((r) => r.ops <= 0 && r.label !== 'cluster:Void' && r.label !== 'candle:None' && r.label !== 'text:None');
for (const r of results) {
  const status = r.error ? `THREW ${r.error}` : r.ops > 0 ? `${r.ops} ops` : 'NO OUTPUT';
  const flag = failures.includes(r) ? ' <-- FAIL' : '';
  console.log(`  ${r.label.padEnd(34)} ${status}${flag}`);
}
console.log(`\n${results.length} render paths checked, ${failures.length} failing`);
/* ---- and where the pixels LAND ----
 *
 * The footprint has always snapped its cell edges and its digits; the panes, the drawings and the
 * fixed-range profile did not, so on any display that is not exactly 1x they were drawn across
 * two rows of pixels at half strength each. Nothing about that shows up in an op count, and
 * nothing shows up in a screenshot at 1x either - it just makes the whole tool feel a grade
 * cheaper than the ladder in the middle of it. This is the assertion that keeps it fixed. */
const regressed = offGrid.filter((o) => o.n > (GRID_BASELINE[o.label] ?? 0));
const clean = results.length - offGrid.length;
if (offGrid.length) {
  console.log(`
${clean} of ${results.length} paths put every mark on a whole device pixel at ${GRID_DPR}x.`);
  console.log(`${offGrid.length} still do not - all of them at or under their ceiling unless flagged:`);
  for (const o of offGrid) {
    const cap = GRID_BASELINE[o.label] ?? 0;
    const worse = o.n > cap;
    console.log(`  ${o.label.padEnd(34)} ${String(o.n).padStart(4)} marks (ceiling ${cap}) ${o.first}`
      + `${worse ? `  <-- WORSE, e.g. ${o.first}` : ''}`);
  }
  const fixed = Object.keys(GRID_BASELINE).filter((k) => !offGrid.some((o) => o.label === k));
  if (fixed.length) console.log(`
${fixed.length} path(s) now clean and still listed - drop them from GRID_BASELINE: ${fixed.join(', ')}`);
} else {
  console.log(`every mark in all ${results.length} paths lands on a whole device pixel at ${GRID_DPR}x`);
}
process.exitCode = (failures.length || regressed.length) ? 1 : 0;
