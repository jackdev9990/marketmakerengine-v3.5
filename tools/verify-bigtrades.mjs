/* THE TWO RULES THE BIG-TRADE AND LIQUIDATION MARKERS ARE FOR.
 *
 *   node tools/verify-bigtrades.mjs
 *
 * 1. A PRINT IS DRAWN WHERE IT HAPPENED.  Every circle's centre is exactly (xOfTime(t), yOf(p)).
 *    Before this gate existed the renderer pushed each mark off its own price by a percentage of
 *    its radius and then nudged it again to avoid its neighbours, so a print captioned
 *    "2.00M at 77,285" was drawn 110 pixels away from 77,285 - measured, not guessed.
 *
 * 2. WHAT IS DRAWN MAY NOT DEPEND ON THE VIEW.  Zooming changes which bars are on screen; it may
 *    not change how large a print is drawn, and it may not change whether a print is drawn at
 *    all. Both used to be computed off the visible slice, which is why a third of the marks
 *    appeared and disappeared as the chart moved.
 *
 * The two are checked by running the real renderer against a recording context under two
 * viewports of the same day, and comparing what came out.
 */
import { drawBigTrades, buildBigTradeConfig, drawMarkTip, radiusOf, scaleFor } from '../web/lib/bigtrades.js';
import { drawRekt, buildRektConfig } from '../web/lib/rekt.js';
import { defaults } from '../web/lib/settings.js';

let failures = 0;
const fail = (msg) => { failures++; console.log('  FAIL  ' + msg); };
const ok = (msg) => console.log('  ok    ' + msg);

/* ------------------------------------------------------------------ fixtures */

const DAY = Date.UTC(2026, 7, 17);
const MIN = 60_000;

/** A day of prints: 400 of them, sizes spread over two orders of magnitude. */
const trades = Array.from({ length: 400 }, (_, i) => ({
  t: DAY + i * 3 * MIN,
  p: 77_000 + ((i * 37) % 900),
  usd: 50_000 + ((i * 137_000) % 4_000_000),
  side: i % 3 === 0 ? 'sell' : 'buy',
}));
/* One print far larger than the rest, in the first hour - OUTSIDE the zoomed-in window used
   below. It is what makes the comparison mean something: a size basis that reads the visible
   slice normalises against it in the wide view and against a quarter of it in the narrow one, so
   every shared print comes out a different radius. Without an outlier the two windows have
   near-identical maxima and a broken renderer passes by luck. */
trades.splice(5, 0, { t: DAY + 17 * MIN, p: 77_400, usd: 12_000_000, side: 'buy' });

/**
 * A viewport over `bars`, built the way app.js builds one: index-spaced bars, x interpolated
 * inside the bar that contains the stamp.
 */
function geomFor(from, to, width = 1200) {
  const bars = [];
  for (let t = DAY; t < DAY + 24 * 60 * MIN; t += 5 * MIN) bars.push({ timeStart: t });
  const view = bars.slice(from, to);
  const bw = width / view.length;
  const tfMs = 5 * MIN;
  const priceLo = 76_800; const priceHi = 78_000; const h = 800;
  const xOfPrint = (ms) => {
    if (ms < view[0].timeStart || ms >= view[view.length - 1].timeStart + tfMs) return NaN;
    let lo = 0; let hi = view.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (view[m].timeStart <= ms) lo = m; else hi = m - 1; }
    const into = ms - view[lo].timeStart;
    if (into >= tfMs) return NaN;
    return lo * bw + (into / tfMs) * bw;
  };
  return {
    barsW: width, clipTop: 0, clipBottom: h,
    yOf: (p) => h - ((p - priceLo) / (priceHi - priceLo)) * h,
    xOfTime: xOfPrint, xOfPrint,
    lastBarX: width,
  };
}

/** A 2D context that records every shape it is asked to draw, and nothing else. */
function recCtx() {
  const c = {
    circles: [], rects: [], texts: [], path: null,
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '10px mono', textAlign: 'left',
    beginPath() { c.path = null; },
    arc(x, y, r) { c.path = { x, y, r }; },
    rect(x, y, w, h) { c.path = { x: x + w / 2, y: y + h / 2, r: w / 2 }; },
    moveTo() {}, lineTo() {}, closePath() {},
    fill() { if (c.path) c.circles.push({ ...c.path, op: 'fill' }); },
    stroke() { if (c.path) c.circles.push({ ...c.path, op: 'stroke' }); },
    fillRect(x, y, w, h) { c.rects.push({ x, y, w, h }); },
    strokeRect() {},
    fillText(t, x, y) { c.texts.push({ t: String(t), x, y }); },
    measureText: (t) => ({ width: String(t).length * 6 }),
    createRadialGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, setLineDash() {}, clip() {},
  };
  return c;
}

/** Fills of the marker bodies only - one per print, in draw order. */
const bodies = (ctx) => ctx.circles.filter((c) => c.op === 'fill');

function cfgFrom(tree, group) {
  const read = (path) => {
    const [g, k] = path.split('.');
    return tree[g]?.fields?.[k]?.value;
  };
  return buildBigTradeConfig(read, group, 'mono');
}

const tree = defaults();
const cfg = cfgFrom(tree, 'btMarket');
cfg.show = true;

/* ------------------------------------------------- 1. drawn where it happened */

{
  const geom = geomFor(0, 288);
  const ctx = recCtx();
  const out = drawBigTrades(ctx, trades, geom, cfg);
  const drawn = bodies(ctx);
  if (!drawn.length) fail('the renderer drew nothing at all - the rest of this gate is vacuous');

  /* Every body has to sit on a print's own coordinates. Matching by coordinate rather than by
     order is deliberate: a renderer that silently reordered its output would still have to put
     each mark in a place a print actually is. */
  const wanted = new Set();
  for (const t of trades) {
    const x = geom.xOfPrint(t.t);
    if (Number.isFinite(x)) wanted.add(`${x.toFixed(3)}|${geom.yOf(t.p).toFixed(3)}`);
  }
  let off = 0; let worst = 0;
  for (const c of drawn) {
    if (wanted.has(`${c.x.toFixed(3)}|${c.y.toFixed(3)}`)) continue;
    off++;
    let best = Infinity;
    for (const t of trades) {
      const x = geom.xOfPrint(t.t);
      if (!Number.isFinite(x)) continue;
      best = Math.min(best, Math.hypot(x - c.x, geom.yOf(t.p) - c.y));
    }
    worst = Math.max(worst, best);
  }
  if (off) fail(`${off} of ${drawn.length} marks are not on any print's (time, price) - worst off by ${worst.toFixed(1)}px`);
  else ok(`${drawn.length} marks, every one on its own time and price`);
  if (!out || !out.scale) fail('drawBigTrades returned no scale, so the size key cannot state one');
}

/* ------------------------------------- 2. the view does not change what is drawn */

{
  const wide = recCtx(); const tight = recCtx();
  const gWide = geomFor(0, 288);
  const gTight = geomFor(180, 240);
  drawBigTrades(wide, trades, gWide, cfg);
  drawBigTrades(tight, trades, gTight, cfg);

  /* Same print, two zoom levels: same radius. Keyed on the y coordinate, which is the price and
     does not move between the two viewports. */
  const rOf = (ctx) => {
    const m = new Map();
    for (const c of bodies(ctx)) m.set(c.y.toFixed(3), c.r);
    return m;
  };
  const a = rOf(wide); const b = rOf(tight);
  let shared = 0; let moved = 0; let biggest = 0;
  for (const [k, ra] of a) {
    if (!b.has(k)) continue;
    shared++;
    const d = Math.abs(b.get(k) - ra);
    if (d > 0.01) { moved++; biggest = Math.max(biggest, d); }
  }
  if (!shared) fail('the two viewports share no prints, so nothing was compared');
  else if (moved) fail(`${moved} of ${shared} prints changed radius when the view zoomed (worst ${biggest.toFixed(1)}px)`);
  else ok(`${shared} prints keep their size across a 5x zoom`);
}

{
  /* Population. A print that clears the filters at one zoom clears them at every zoom: the
     percentile auto-filter reads the day, not the window. */
  const inWindow = (geom) => trades.filter((t) => Number.isFinite(geom.xOfPrint(t.t)));
  const gTight = geomFor(180, 240);
  const ctx = recCtx();
  drawBigTrades(ctx, trades, gTight, cfg);
  const drawnHere = bodies(ctx).length;

  const ctxWide = recCtx();
  drawBigTrades(ctxWide, trades, geomFor(0, 288), cfgFrom(tree, 'btMarket') && cfg);
  const wideYs = new Set(bodies(ctxWide).map((c) => c.y.toFixed(3)));
  const tightYs = new Set(bodies(ctx).map((c) => c.y.toFixed(3)));
  const windowCount = inWindow(gTight).length;
  let missing = 0;
  for (const y of tightYs) if (!wideYs.has(y)) missing++;
  if (missing) fail(`${missing} prints are drawn zoomed IN that are not drawn zoomed out - the population follows the view`);
  else ok(`the zoomed-in window draws ${drawnHere} of its ${windowCount} prints, all of which the wide view draws too`);
}

/* ------------------- 2b. the bar area starts after the left gutter, not at zero */

{
  /* The CPL column takes its width off the LEFT, so the bars run from `left` to `left + barsW`.
     Measuring the right-hand edge as barsW alone dropped every print in the last third of the
     chart the moment that column was switched on. */
  const base = geomFor(0, 288);
  const gutter = 300;
  const shifted = {
    ...base,
    left: gutter,
    xOfTime: (ms) => base.xOfTime(ms) + gutter,
    xOfPrint: (ms) => base.xOfPrint(ms) + gutter,
  };
  const plain = recCtx();
  const gutterCtx = recCtx();
  drawBigTrades(plain, trades, base, cfg);
  drawBigTrades(gutterCtx, trades, shifted, cfg);
  const a = bodies(plain).length;
  const b = bodies(gutterCtx).length;
  if (a !== b) fail(`${a} marks without a left gutter, ${b} with one - the gutter is eating prints`);
  else ok(`the same ${a} marks are drawn with and without a left gutter`);
}

/* ------------------------ 2c. the readout points at the mark it is reading */

{
  const geom = { ...geomFor(0, 288), hits: [] };
  const ctx = recCtx();
  drawBigTrades(ctx, trades, geom, cfg);
  const drawn = bodies(ctx);
  if (geom.hits.length !== drawn.length) {
    fail(`${drawn.length} marks drawn but ${geom.hits.length} collected for the readout`);
  } else {
    /* Same coordinates, not merely the same count: the readout is placed off the hit record, so a
       record that drifts from its circle is a box pointing at empty chart. */
    const off = geom.hits.filter((h, i) => Math.abs(h.x - drawn[i].x) > 1e-9
      || Math.abs(h.y - drawn[i].y) > 1e-9).length;
    if (off) fail(`${off} readout records do not sit on the mark they belong to`);
    else ok(`${geom.hits.length} readout records, each on its own mark`);
  }
  const hit = geom.hits[0];
  if (hit) {
    const tip = recCtx();
    drawMarkTip(tip, geom, hit, 'mono');
    if (!tip.texts.length) fail('the readout drew no text');
    else {
      const out = tip.texts.filter((t) => t.x < 0 || t.x > geom.barsW
        || t.y < geom.clipTop || t.y > geom.clipBottom).length;
      if (out) fail(`${out} lines of the readout printed outside the pane`);
      else ok(`the readout prints ${tip.texts.length} lines, inside the pane`);
    }
  }
}

/* ---------------------------------------------------- 3. the fixed scale is fixed */

{
  const fixed = { ...cfg, sizeBasis: 'Fixed (USD)', sizeMinUsd: 0, sizeMaxUsd: 4_000_000 };
  const s1 = scaleFor(fixed, 1_000_000, 200_000);
  const s2 = scaleFor(fixed, 9_000_000, 8_000_000);
  if (s1.lo !== s2.lo || s1.hi !== s2.hi) fail('a fixed scale moved when the population changed');
  else if (Math.abs(radiusOf(1_000_000, s1, fixed) - radiusOf(1_000_000, s2, fixed)) > 1e-9) {
    fail('a fixed scale drew the same notional at two different radii');
  } else ok('Fixed (USD) draws the same dollars at the same radius whatever else is on screen');

  const day = { ...cfg, sizeBasis: 'Day' };
  if (scaleFor(day, 3_000_000, 100).hi !== 3_000_000) fail('Day basis did not take the day maximum');
  else ok('Day basis takes the day maximum, not the visible one');
}

/* ------------------------------------------ 4. a caption never moves its own mark */

{
  const noText = { ...cfg, showText: false };
  const withText = { ...cfg, showText: true, hideTextBelowRadius: 0 };
  const geom = geomFor(0, 288);
  const a = recCtx(); const b = recCtx();
  drawBigTrades(a, trades, geom, noText);
  drawBigTrades(b, trades, geom, withText);
  const pa = bodies(a).map((c) => `${c.x.toFixed(3)}|${c.y.toFixed(3)}|${c.r.toFixed(3)}`).join();
  const pb = bodies(b).map((c) => `${c.x.toFixed(3)}|${c.y.toFixed(3)}|${c.r.toFixed(3)}`).join();
  if (pa !== pb) fail('turning the captions on moved the circles');
  else ok('captions do not move the circles');

  if (!b.texts.length) fail('captions are on and nothing was written');
}

/* ------------------------------------- 5. a print in a data hole is not drawn at a seam */

{
  /* Two bars either side of a two-hour recorder gap, and a print inside the gap. */
  const bars = [{ timeStart: DAY }, { timeStart: DAY + 5 * MIN }, { timeStart: DAY + 125 * MIN }];
  const tfMs = 5 * MIN;
  const bw = 100;
  const xOfPrint = (ms) => {
    if (ms < bars[0].timeStart || ms >= bars[bars.length - 1].timeStart + tfMs) return NaN;
    let lo = 0; let hi = bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].timeStart <= ms) lo = m; else hi = m - 1; }
    const into = ms - bars[lo].timeStart;
    if (into >= tfMs) return NaN;
    return lo * bw + (into / tfMs) * bw;
  };
  const geom = {
    barsW: 300, clipTop: 0, clipBottom: 400,
    yOf: (p) => 400 - (p - 76_000) / 10,
    xOfTime: () => 199, xOfPrint,
    lastBarX: 300,
  };
  const inGap = [{ t: DAY + 60 * MIN, p: 77_000, usd: 5_000_000, side: 'buy' }];
  const ctx = recCtx();
  drawBigTrades(ctx, inGap, geom, { ...cfg, sensitivity: 0 });
  if (bodies(ctx).length) fail('a print inside a recorder gap was drawn at the seam');
  else ok('a print with no bar to stand on is not drawn');
}

/* ------------- 5b. a calendar bucket is as long as the calendar says, not as long as the label */

{
  /* Three month bars, the middle one 31 days. The app's xOfPrint measures a bar by the distance
     to the next bar for calendar spans; a print on the 31st must land inside its own bar rather
     than past the end of it. This mirrors that rule so a change to it fails here too. */
  const M = 24 * 60 * MIN;
  const bars = [
    { timeStart: Date.UTC(2026, 5, 1) },   // June, 30 days
    { timeStart: Date.UTC(2026, 6, 1) },   // July, 31 days
    { timeStart: Date.UTC(2026, 7, 1) },   // August
  ];
  const tfMs = 30 * M;                     // what the "1M" label claims a month is
  const bw = 100;
  const xOfPrint = (ms) => {
    if (ms < bars[0].timeStart || ms >= bars[bars.length - 1].timeStart + tfMs) return NaN;
    let lo = 0; let hi = bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].timeStart <= ms) lo = m; else hi = m - 1; }
    const nextStart = bars[lo + 1] ? bars[lo + 1].timeStart : bars[lo].timeStart + tfMs;
    const span = nextStart - bars[lo].timeStart;   // calendar: the distance to the next bar
    const into = ms - bars[lo].timeStart;
    if (into >= span) return NaN;
    return lo * bw + (into / span) * bw;
  };
  const geom = {
    barsW: 300, clipTop: 0, clipBottom: 400,
    yOf: (p) => 400 - (p - 76_000) / 10,
    xOfTime: xOfPrint, xOfPrint, lastBarX: 300,
  };
  const onThe31st = [{ t: Date.UTC(2026, 6, 31, 12), p: 77_000, usd: 5_000_000, side: 'buy' }];
  const ctx = recCtx();
  drawBigTrades(ctx, onThe31st, geom, { ...cfg, sensitivity: 0 });
  const drawn = bodies(ctx);
  if (!drawn.length) fail('a print on the 31st of a month bar was dropped as if it were in a hole');
  else if (drawn[0].x < bw || drawn[0].x >= bw * 2) {
    fail(`a print on the 31st landed at x=${drawn[0].x.toFixed(1)}, outside its own month bar`);
  } else ok('a print on the 31st sits inside the month bar it belongs to');
}

/* -------------------------------------------- 6. liquidations follow the same rules */

{
  const rcfg = buildRektConfig((path) => {
    const [g, k] = path.split('.');
    return tree[g]?.fields?.[k]?.value;
  }, 'mono');
  rcfg.show = true;
  rcfg.mapToLastPrice = false;
  const list = trades.map((t) => ({ ts: t.t, price: t.p, usd: t.usd, side: t.side === 'buy' ? 'long' : 'short' }));
  const wide = recCtx(); const tight = recCtx();
  drawRekt(wide, list, geomFor(0, 288), rcfg);
  drawRekt(tight, list, geomFor(180, 240), rcfg);
  const rOf = (ctx) => new Map(bodies(ctx).map((c) => [c.y.toFixed(3), c.r]));
  const a = rOf(wide); const b = rOf(tight);
  let shared = 0; let moved = 0;
  for (const [k, ra] of a) { if (!b.has(k)) continue; shared++; if (Math.abs(b.get(k) - ra) > 0.01) moved++; }
  if (!shared) fail('rekt: the two viewports share no prints');
  else if (moved) fail(`rekt: ${moved} of ${shared} liquidations changed size when the view zoomed`);
  else ok(`rekt: ${shared} liquidations keep their size across a 5x zoom`);

  const geom = geomFor(0, 288);
  let off = 0;
  for (const c of bodies(wide)) {
    const hit = list.some((r) => Math.abs(geom.xOfPrint(r.ts) - c.x) < 1e-6
      && Math.abs(geom.yOf(r.price) - c.y) < 1e-6);
    if (!hit) off++;
  }
  if (off) fail(`rekt: ${off} liquidations are not on their own price`);
  else ok('rekt: every liquidation is on its own time and price');
}

console.log(failures ? `\n${failures} failing` : '\nbig trades and liquidations: placed where they happened, sized independently of the view');
process.exit(failures ? 1 : 0);
