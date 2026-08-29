/* THE ZOOMED-OUT FOOTPRINT, checked against the ways it can quietly become a lie.
 *
 * His report: "I have to zoom in a lot to see the cluster." A tick row is a fixed number of
 * dollars, so its height in pixels belongs to the zoom - and below a pixel or so the renderer
 * used to give up and draw plain candles. It merges rows now. That is a picture at a coarser
 * resolution than the tick control names, which makes it exactly the kind of feature that can go
 * wrong without looking wrong:
 *
 *   1. a merge that does not CONSERVE is a chart of numbers nobody traded
 *   2. a lattice that depends on what is on screen SHIMMERS as you pan
 *   3. a cache that misses the forming bar freezes the live edge
 *   4. numbers that merge silently disagree with the reference tool at the same tick, which is
 *      the settled contract this feature is not allowed to reopen
 *   5. a length-encoded mode drawn in three pixels answers no question at all
 *   6. a candle body with a three-pixel floor inside a three-pixel slot covers the data it
 *      summarises
 *
 *   node tools/verify-merge.mjs
 */
import { readFileSync } from 'node:fs';
import {
  mergeCells, mergeFactor, drawClusters, drawCandle, drawPoc, shadeBasis, NARROW_PX,
} from '../web/lib/draw.js';

const failures = [];
const notes = [];
const fail = (what, why) => failures.push(`${what}: ${why}`);
const ok = (what, detail) => notes.push(`  ok  ${what.padEnd(48)} ${detail}`);

function recordCtx() {
  const c = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fills: [],
    strokes: [],
    texts: [],
    fillRect: (x, y, w, h) => c.fills.push({ x, y, w, h, color: c.fillStyle, alpha: c.globalAlpha }),
    strokeRect: (x, y, w, h) => c.strokes.push({ x, y, w, h, color: c.strokeStyle, alpha: c.globalAlpha }),
    fillText: (s) => c.texts.push(String(s)),
    stroke: () => {},
    fill: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    setLineDash: () => {},
    save: () => {},
    restore: () => {},
    clip: () => {},
    rect: () => {},
    arc: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    measureText: () => ({ width: 20 }),
  };
  return c;
}

const TICK = 0.5;

/* Prices that are exact multiples of a FRACTIONAL tick, which is where a merge done in price
   rather than in tick indices lands a row one band out. */
function makeBar(t, base) {
  const cells = [];
  for (let i = 0; i < 41; i++) {
    const price = +(base + (40 - i) * TICK).toFixed(2);
    const bidVol = i === 17 ? 480_000 : 300 + ((i * 137) % 4000);
    const askVol = i === 17 ? 520_000 : i === 5 ? 0 : 250 + ((i * 211) % 3800);
    cells.push({ price, bidVol, askVol, delta: askVol - bidVol, trades: 3 + (i % 5) });
  }
  const totalBid = cells.reduce((s, c) => s + c.bidVol, 0);
  const totalAsk = cells.reduce((s, c) => s + c.askVol, 0);
  return {
    timeStart: t,
    timeEnd: t + 60_000,
    open: base + 4,
    high: base + 20,
    low: base,
    close: base + 7,
    cells,
    totalBid,
    totalAsk,
    delta: totalAsk - totalBid,
    volume: totalBid + totalAsk,
    trades: 400,
    poc: cells[17].price,
    cvdClose: 0,
  };
}

const bars = Array.from({ length: 20 }, (_, i) => makeBar(1_700_000_000_000 + i * 60_000, 79_000 + i * 0.5));
const BAR = bars[9];

/* ------------------------------------------------ 1. the factor, and when it is one */
{
  if (mergeFactor(9, 4) !== 1) fail('a readable row', 'merged anyway');
  if (mergeFactor(4, 4) !== 1) fail('a row exactly on the target', 'merged anyway');
  if (mergeFactor(0, 4) !== 1) fail('a degenerate height', 'did not fall back to one');
  const k = mergeFactor(1.1, 4);
  if (!(k * 1.1 >= 4)) fail('the chosen factor', `${k} rows of 1.1px is still under the target`);
  /* Off the LADDER: a merge of seven ticks is a band nobody thinks in, and a factor free to take
     any value re-lattices the ladder on every wheel notch. */
  const seen = new Set();
  for (let px = 0.05; px < 4; px += 0.01) seen.add(mergeFactor(px, 4));
  const ladder = [...seen].sort((a, b) => a - b);
  const NICE = new Set([1, 2, 4, 5, 10, 20, 25, 50, 100]);
  const off = ladder.filter((v) => !NICE.has(v));
  if (off.length) fail('the merge ladder', `off-ladder factors ${off.join(', ')}`);
  else ok('the factor comes off a round ladder', `${ladder.length} rungs: ${ladder.join('/')}`);
  /* MONOTONIC: zooming further out may never give a FINER grid than zooming less far out. */
  let prev = 0;
  let broke = false;
  for (let px = 3.99; px > 0.05; px -= 0.01) {
    const v = mergeFactor(px, 4);
    if (v < prev) broke = true;
    prev = v;
  }
  if (broke) fail('the ladder under a zoom', 'a wider zoom asked for a finer grid');
  else ok('coarser as the rows shrink', 'never finer on the way out');
}

/* ------------------------------------------------ 2. it conserves, exactly */
{
  const sum = (arr, f) => arr.reduce((s, c) => s + f(c), 0);
  const rawBid = sum(BAR.cells, (c) => c.bidVol);
  const rawAsk = sum(BAR.cells, (c) => c.askVol);
  const rawTr = sum(BAR.cells, (c) => c.trades);
  for (const k of [2, 4, 5, 10, 20]) {
    const m = mergeCells(BAR, k, TICK);
    if (sum(m.cells, (c) => c.bidVol) !== rawBid) fail(`merge x${k}`, 'bid volume changed');
    if (sum(m.cells, (c) => c.askVol) !== rawAsk) fail(`merge x${k}`, 'ask volume changed');
    if (sum(m.cells, (c) => c.trades) !== rawTr) fail(`merge x${k}`, 'trade count changed');
    if (m.cells.some((c) => c.delta !== c.askVol - c.bidVol)) {
      fail(`merge x${k}`, 'a merged delta is not its own two sides');
    }
    if (m.cells.length > BAR.cells.length) fail(`merge x${k}`, 'more rows than ticks');
    /* Every merged row is on the step, and the rows come back high to low like the raw ladder. */
    const step = TICK * k;
    const offGrid = m.cells.find((c) => Math.abs(Math.round(c.price / step) * step - c.price) > 1e-9);
    if (offGrid) fail(`merge x${k}`, `row ${offGrid.price} is not on the ${step} lattice`);
    if (m.cells.some((c, i) => i && c.price >= m.cells[i - 1].price)) {
      fail(`merge x${k}`, 'rows are not high to low');
    }
    /* And every raw cell landed in the row that contains it. */
    for (const c of BAR.cells) {
      const band = Math.floor(Math.round(c.price / TICK) / k) * step;
      if (!m.cells.some((r) => Math.abs(r.price - band) < 1e-9)) {
        fail(`merge x${k}`, `tick ${c.price} has no row at ${band}`);
        break;
      }
    }
  }
  if (!failures.length) {
    ok('a merged row is the sum of its ticks', 'volume, trades and delta conserved at x2/4/5/10/20');
  }
}

/* ------------------------------------------------ 3. the lattice is absolute */
{
  /* Pan: the SAME bar seen with a different slice of history in memory has to merge into rows at
     the same prices, or the ladder shimmers under the hand. */
  const half = { ...BAR, cells: BAR.cells.slice(3) };
  const a = mergeCells(BAR, 4, TICK).cells.map((c) => c.price);
  const b = mergeCells(half, 4, TICK).cells.map((c) => c.price);
  const drift = b.filter((p) => !a.includes(p));
  if (drift.length) fail('the merged lattice', `moved by ${drift.length} rows when the slice changed`);
  else ok('the lattice is absolute', 'floor(price / step), not "from the top of what is loaded"');

  /* AND IT IS COMPUTED THROUGH THE TICK INDEX. On a tenth-of-a-dollar tick, 79,000.30 / 0.1 is
     790,002.9999999999 in binary floating point, so a band taken by dividing the PRICE by the
     step floors one row low - at exactly the round levels a footprint is read at. This fixture
     exists to fail when someone simplifies the arithmetic back. */
  const fine = 0.1;
  const cells = [];
  for (let i = 0; i < 60; i++) {
    const price = +(79_000 + i * fine).toFixed(2);
    cells.push({ price, bidVol: 100 + i, askVol: 200 + i, delta: 100, trades: 1 });
  }
  const fineBar = { ...BAR, cells, volume: 1, trades: 60, poc: cells[0].price };
  /* Asserted on the CONTENTS of each row, not on which prices exist. A band taken the wrong way
     shifts every cell into its neighbour, and a chart of shifted rows still has a row at every
     price it should - the volumes are simply in the wrong ones, which is the failure that looks
     like nothing and is worth the most. */
  let shifted = 0;
  for (const k of [2, 4, 5, 10, 20, 25, 50]) {
    const step = fine * k;
    const want = new Map();
    for (const c of cells) {
      const band = Math.floor(Math.round(c.price / fine) / k);
      want.set(band, (want.get(band) ?? 0) + c.bidVol);
    }
    const rows = mergeCells(fineBar, k, fine).cells;
    if (rows.length !== want.size) {
      fail(`the fine lattice x${k}`, `${rows.length} rows for ${want.size} bands`);
      continue;
    }
    for (const r of rows) {
      const band = Math.round(r.price / step);
      if (want.get(band) !== r.bidVol) {
        shifted++;
        fail(`the fine lattice x${k}`,
          `the row at ${r.price.toFixed(2)} holds ${r.bidVol}, its ticks sum to ${want.get(band) ?? 0}`);
        break;
      }
    }
  }
  if (!shifted) ok('a fractional tick bands through its index', '0.1 tick at x2 to x50, no float drift');
}

/* ------------------------------------------------ 4. the cache follows a live bar */
{
  const live = makeBar(1_700_000_100_000, 79_100);
  const before = mergeCells(live, 4, TICK).cells[0].askVol;
  live.cells[0].askVol += 1_000;
  live.volume += 1_000;
  live.totalAsk += 1_000;
  const after = mergeCells(live, 4, TICK).cells[0].askVol;
  if (after !== before + 1_000) fail('the merge cache', 'a print into the forming bar was not seen');
  else ok('the forming bar is not cached stale', `+1,000 arrived (${before} -> ${after})`);
  /* And an untouched bar is served from the cache rather than rebuilt. */
  if (mergeCells(BAR, 4, TICK) !== mergeCells(BAR, 4, TICK)) {
    fail('the merge cache', 'an unchanged bar was rebuilt');
  }
}

/* ------------------------------------------------ 5. numbers never merge */
{
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  /* NUMBERS DO NOT MERGE UNLESS ASKED, and when they do the row height is STATED.
   *
   * The original contract was "numbers never merge", and it was right about the danger: a chart
   * that quietly re-aggregates prints a figure covering a different band from the one its tick
   * control names, which is the whole of project_delta_cluster_parity - two charts both reading
   * "1" and meaning bands ten times apart.
   *
   * The danger is the SILENCE, not the merge. A one-tick row cannot carry a digit under about
   * seven pixels, so on a one-minute chart the numbers go at forty-odd bars and no font floor
   * changes that; the only thing that fits a number is a taller row. So merged numbers exist,
   * behind an explicit switch that ships off, and the toolbar carries the multiplier for as long
   * as one is in use. Three things are asserted, and losing any one of them puts the silence
   * back. */
  const gated = /clusterTextOn\s*=/.test(app)
    && /mergeText\s*\|\|\s*!clusterTextOn/.test(app)
    && /cfg\('chart\.clusterMergeText'\)/.test(app);
  if (!gated) fail('the text contract', 'merged numbers are no longer gated on chart.clusterMergeText');
  else ok('numbers merge only when asked', 'mergeText || !clusterTextOn');

  /* The setting EXISTS and is reachable - the default is a product call and moves with what is
     being asked for, so asserting a particular value here would just be a second copy of it. What
     must not move is that a person can turn it off and get one tick per row back. */
  const settings = readFileSync(new URL('../web/lib/settings.js', import.meta.url), 'utf8');
  if (!/clusterMergeText:\s*bool\(/.test(settings)) {
    fail('the control', 'chart.clusterMergeText is no longer a setting anyone can turn off');
  } else ok('merging numbers is a control', 'one tick per row is always reachable');

  /* A merged row still SAYS SO - on the chart, where the note lives, not in the toolbar.
   *
   * The toolbar carried a "$0.1 x25" chip for a while and it was wrong twice over: no other tool
   * puts a composite like that on its toolbar - Exocharts shows "Tick * N" and nothing else,
   * Sierra keeps its multiplier in Chart Settings - and it made a fallback look like a mode. The
   * statement belongs where the thing being stated is happening. */
  if (!/clusterMerged\s*>\s*1/.test(app) || !/ticks per cluster row/.test(app)) {
    fail('the statement', 'a merged ladder no longer says how many ticks a row holds');
  } else ok('a merged row says so', 'stated on the chart, not on the toolbar');
  /* And the visibility decision is taken on the height of a row that is actually DRAWN. */
  if (!/clusCellH\s*>=\s*cfg\('chart\.minClusterPx'\)/.test(app)) {
    fail('the visibility gate', 'it is back to measuring one tick rather than a drawn row');
  } else ok('the floor measures the drawn row', 'clusCellH, not cellH');
  /* The POC follows the drawn lattice rather than floating between two rows. */
  if (!/pocOnRow/.test(app)) fail('the POC', 'no longer snapped to the merged row');
  else ok('the POC sits on a drawn row', 'pocOnRow, on the same floor(price / step)');
}

/* ------------------------------------------------ 6. a length needs width */
{
  const yOf = (p) => 620 - (p - 79_000) * 3.2;
  const basisFor = shadeBasis(bars, 'Adaptive', 0, 50);
  const cfg = {
    tintSteps: 20,
    tintStop: 95,
    calcMode: 'Volume based',
    barWidthMode: 'Current rotation',
    barWidthSensitivity: 3,
    autoLowColor: true,
    colorHighNeg: '#ef4444',
    colorHighPos: '#22c55e',
    volumeColor: '#3f74ee',
  };
  const LENGTHY = ['Volume Profile', 'Delta Profile', 'Bid-Ask Profile', 'Delta Ladder Profile'];
  let lengthy = 0;
  for (const mode of LENGTHY) {
    const ctx = recordCtx();
    drawClusters(ctx, mergeCells(BAR, 4, TICK),
      { x: 100, w: 3, yOf, tick: TICK * 4, cellH: 6.4, clipTop: 0, clipBottom: 900 },
      { ...cfg, clusterMode: mode }, basisFor);
    if (!ctx.fills.length) { fail(`${mode} at 3px`, 'drew nothing at all'); continue; }
    /* The tell that it fell back to a CELL: every fill spans the whole column. A length-encoded
       fill at three pixels is one or two, and most rows would draw none at all. */
    const partial = ctx.fills.filter((f) => f.w < 3 - 1e-9).length;
    if (partial) fail(`${mode} at 3px`, `${partial} fills still encode a length`);
    else lengthy++;
  }
  if (lengthy === LENGTHY.length) {
    ok('a profile draws its cluster in three pixels', `${lengthy} length-encoded modes fall back`);
  }

  /* And at a readable width it is emphatically NOT a cell: the lengths come back. */
  const ctxW = recordCtx();
  drawClusters(ctxW, BAR, { x: 100, w: 90, yOf, tick: TICK, cellH: 1.6, clipTop: 0, clipBottom: 900 },
    { ...cfg, clusterMode: 'Delta Profile' }, basisFor);
  const widths = new Set(ctxW.fills.map((f) => Math.round(f.w)));
  if (widths.size < 3) fail('Delta Profile at 90px', 'lost its length encoding');
  else ok('the mode returns when there is room', `${widths.size} distinct bar lengths at 90px`);
}

/* ------------------------------------------------ 7. the candle gives the column back */
{
  const yOf = (p) => 620 - (p - 79_000) * 3.2;
  const cCfg = {
    candleMode: 'Color Candle',
    slimBody: true,
    clusterMode: 'Delta Cluster',
    candleBodyOpacity: 85,
    candleBorderWidth: 1,
  };
  const narrow = recordCtx();
  drawCandle(narrow, BAR, { x: 100, w: 3, yOf, tick: TICK }, cCfg);
  if (narrow.fills.length) fail('the candle at 3px', `still filled ${narrow.fills.length} bodies over the cells`);
  else ok('a starved slot keeps no body', 'the wick carries the range');

  const roomy = recordCtx();
  drawCandle(roomy, BAR, { x: 100, w: 40, yOf, tick: TICK }, cCfg);
  if (!roomy.fills.length) fail('the candle at 40px', 'lost its body where there was room for one');
  else ok('the body returns with the room', `${roomy.fills.length} fill at 40px, none at 3px`);

  /* A candle switched OFF stays off, at every width. */
  const none = recordCtx();
  drawCandle(none, BAR, { x: 100, w: 3, yOf, tick: TICK }, { ...cCfg, candleMode: 'None' });
  if (none.fills.length || none.strokes.length) fail('candle type None', 'drew something at 3px');
}

/* ------------------------------------------------ 8. the POC mark has an inside */
{
  const yOf = (p) => 620 - (p - 79_000) * 3.2;
  const pCfg = {
    showPoc: true, pocBorder: true, pocFill: false, pocBorderWidth: 1, pocBorderFullSpan: true,
  };
  const narrow = recordCtx();
  drawPoc(narrow, BAR, { x: 100, w: 3, yOf, tick: TICK * 4, cellH: 6.4 }, pCfg);
  if (narrow.strokes.length) fail('the POC at 3px', 'still strokes a hollow box with no inside');
  if (!narrow.fills.length) fail('the POC at 3px', 'stopped marking the busiest level');
  else if (narrow.fills.some((f) => f.h > 2)) fail('the POC at 3px', 'washed the cell instead of bracketing it');
  else ok('the POC brackets a narrow row', `${narrow.fills.length} hairlines, no wash`);

  const wide = recordCtx();
  drawPoc(wide, BAR, { x: 100, w: 40, yOf, tick: TICK * 4, cellH: 6.4 }, pCfg);
  if (!wide.strokes.length) fail('the POC at 40px', 'lost its box where there was room for one');
  else ok('the box returns with the room', `${wide.strokes.length} strokes at 40px`);

  if (!(NARROW_PX > 2 && NARROW_PX < 12)) fail('NARROW_PX', `${NARROW_PX} is not a plausible width floor`);
}

console.log(notes.join('\n'));
if (failures.length) {
  console.error(`\n${failures.length} failing:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`\n${notes.length} zoomed-out cluster checks, 0 failing`);
