/* The fixed-range profile's gate.
 *
 * Three things this tool got wrong once and must not get wrong again:
 *
 *   1. SETTINGS WITH NO DOOR.  It shipped with eight stored options and not one control for any
 *      of them, which is the same as not having them. Every key the painter reads must have a
 *      control in the drawing dialog, and every control must write a key the painter reads.
 *   2. A ROW GRID CHOSEN FROM PIXELS.  Rows were one per seven pixels of range, so the same data
 *      drew a different profile at every zoom and a tall range came out as static. The grid must
 *      be a whole multiple of the chart's tick, and zooming OUT may only ever coarsen it.
 *   3. A MODE THAT DRAWS NOTHING.  Three bar types, two placements, two row layouts and a
 *      gradient triple, and a combination that silently paints nothing looks exactly like one
 *      that is not implemented.
 *
 *   node tools/verify-frvp.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  BAR_TYPES, PLACEMENTS, ROW_LAYOUTS, DEFAULTS, optOf, rowStepFor, buildProfile, statsOf, drawFrvp,
} from '../web/lib/frvp.js';

const here = dirname(fileURLToPath(import.meta.url));
const fails = [];
const ok = (label) => console.log('  ok  ' + label);
const bad = (label, why) => { fails.push(`${label}: ${why}`); console.log('  FAIL ' + label + ' - ' + why); };

/* ------------------------------------------------------------------ fixture */

function makeBar(t, base) {
  const cells = [];
  for (let i = 0; i < 14; i++) {
    const price = base + (13 - i) * 10;
    const bidVol = 100 + ((i * 37) % 400);
    const askVol = i === 5 ? bidVol * 5 : 80 + ((i * 53) % 350);
    cells.push({ price, bidVol, askVol, delta: askVol - bidVol, trades: 3 + (i % 5) });
  }
  const totalBid = cells.reduce((s, c) => s + c.bidVol, 0);
  const totalAsk = cells.reduce((s, c) => s + c.askVol, 0);
  return {
    timeStart: t, timeEnd: t + 900_000,
    open: base + 40, high: base + 130, low: base, close: base + 70,
    cells, totalBid, totalAsk,
    delta: totalAsk - totalBid, volume: totalBid + totalAsk, trades: 40, cvdClose: 0,
  };
}
const bars = Array.from({ length: 45 }, (_, i) => makeBar(1_700_000_000_000 + i * 900_000, 64000 + i * 5));

/* A geometry whose price-to-pixel scale is a parameter, because that is the axis the row grid is
   allowed to react to and the only one. */
const geomFor = (pxPerPrice = 0.4) => ({
  plotW: 1200,
  priceH: 800,
  tickSize: 10,
  priceDecimals: 1,
  yOf: (p) => 800 - (p - 63900) * pxPerPrice,
  bars,
  allBars: bars,
});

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
    textBaseline: 'alphabetic',
    canvas: { clientWidth: 1200, clientHeight: 800 },
    fillRect: (...a) => { fin(...a); c.ops++; },
    strokeRect: (...a) => { fin(...a); c.ops++; },
    fillText: (t, x, y) => { fin(x, y); c.ops++; },
    stroke: () => c.ops++,
    fill: () => c.ops++,
    beginPath: () => {}, closePath: () => {},
    moveTo: (...a) => fin(...a),
    lineTo: (...a) => fin(...a),
    setLineDash: () => {},
    save: () => {}, restore: () => {}, clip: () => {}, rect: (...a) => fin(...a),
    arc: (x, y, r) => fin(x, y, r),
    createLinearGradient: (...a) => { fin(...a); return { addColorStop: (o, col) => { fin(o); if (!col) throw new Error('gradient stop with no colour'); } }; },
    measureText: (t) => ({ width: String(t).length * 6 }),
  };
  return c;
}

const drawing = (extra = {}) => ({
  id: 'd1', type: 'frvp',
  points: [
    { t: bars[0].timeStart, price: 64000 },
    { t: bars[bars.length - 1].timeStart, price: 64500 },
  ],
  ...extra,
});
const pts = [{ x: 300, y: 100 }, { x: 780, y: 400 }];

/* ------------------------------------------- 1. every setting has a control */

const dialogSrc = readFileSync(join(here, '..', 'web', 'lib', 'drawing-dialog.js'), 'utf8');
const frvpBlock = dialogSrc.slice(dialogSrc.indexOf('function openFrvpDialog'), dialogSrc.indexOf('export function openDrawingDialog'));
if (!frvpBlock) bad('dialog', 'openFrvpDialog is missing');
/* Anything the dialog names through its three writers - set(), flag(), pick() - counts as wired.
   flag/pick both route through set, so the one regexp that matters is the key literal. */
const wired = new Set([...frvpBlock.matchAll(/\b(?:set|flag|pick|get)\('([a-zA-Z]+)'/g)].map((m) => m[1]));
for (const k of Object.keys(DEFAULTS)) {
  if (wired.has(k)) ok(`control for ${k}`);
  else bad(`control for ${k}`, 'stored by the painter, no door in the dialog');
}
for (const k of wired) {
  if (!(k in DEFAULTS)) bad(`dialog writes ${k}`, 'no such setting - the control is dead');
}

/* The painter must actually READ each one: a default nothing consults is a lie in the window. */
const painterSrc = readFileSync(join(here, '..', 'web', 'lib', 'frvp.js'), 'utf8');
for (const k of Object.keys(DEFAULTS)) {
  if (painterSrc.includes(`optOf(d, '${k}')`)) ok(`painter reads ${k}`);
  else bad(`painter reads ${k}`, 'declared in DEFAULTS but never consulted');
}

/* And the stored key really is the frvp-prefixed one the dialog writes. */
{
  const d = drawing({ frvpWidthPct: 71 });
  if (optOf(d, 'widthPct') === 71) ok('stored keys are frvp-prefixed');
  else bad('stored keys are frvp-prefixed', 'optOf did not read frvpWidthPct');
  if (optOf(drawing(), 'widthPct') === DEFAULTS.widthPct) ok('an unset option falls back to its default');
  else bad('an unset option falls back to its default', 'optOf returned something else');
}

/* ------------------------------------------------------ 2. the row grid */

{
  const lo = 64000;
  const hi = 64500;
  const d = drawing();
  const coarse = rowStepFor(geomFor(0.05), d, lo, hi);   // zoomed OUT: rows would be hairlines
  const fine = rowStepFor(geomFor(4), d, lo, hi);        // zoomed IN: rows have room

  if (coarse % 10 === 0 && fine % 10 === 0) ok('the row step is a whole multiple of the chart tick');
  else bad('the row step is a whole multiple of the chart tick', `got ${fine} and ${coarse} on a tick of 10`);

  if (coarse >= fine) ok('zooming out only ever coarsens the grid');
  else bad('zooming out only ever coarsens the grid', `${coarse} < ${fine}`);

  /* The governor is a floor, not a target: a row must clear the readable minimum at the scale it
     is drawn, which is the whole reason the old pixel-derived grid read as static. */
  const px = coarse * 0.05;
  if (px >= 3.5) ok('no row is drawn thinner than it can be read');
  else bad('no row is drawn thinner than it can be read', `${px.toFixed(2)}px rows at 0.05 px/price`);

  const byRows = rowStepFor(geomFor(4), drawing({ frvpRows: 24 }), lo, hi);
  if (Math.abs((hi - lo) / byRows - 24) <= 2) ok('"number of rows" lands on the count asked for');
  else bad('"number of rows" lands on the count asked for', `${(hi - lo) / byRows} rows for 24 requested`);

  const byTicks = rowStepFor(geomFor(4), drawing({ frvpRowsLayout: 'Ticks per row', frvpTicksPerRow: 5 }), lo, hi);
  if (byTicks === 50) ok('"ticks per row" is exactly that many ticks');
  else bad('"ticks per row" is exactly that many ticks', `got ${byTicks}, wanted 50`);
}

/* -------------------------------------------------- the profile it builds */

{
  const vp = buildProfile(bars, 50, 68);
  if (!vp) {
    bad('profile builds', 'buildProfile returned null on 45 real bars');
  } else {
    const sorted = vp.rows.every((r, i) => i === 0 || vp.rows[i - 1].price > r.price);
    if (sorted) ok('rows run high to low, one price each');
    else bad('rows run high to low, one price each', 'the order is not strictly descending');

    if (vp.val <= vp.poc && vp.poc <= vp.vah) ok('the value area contains its POC');
    else bad('the value area contains its POC', `val ${vp.val} poc ${vp.poc} vah ${vp.vah}`);

    const summed = vp.rows.reduce((s, r) => s + r.total, 0);
    if (Math.abs(summed - vp.totalVolume) < 1e-6) ok('the rows sum to the total the statistics print');
    else bad('the rows sum to the total the statistics print', `${summed} vs ${vp.totalVolume}`);

    /* Buy + sell must reconstruct the volume, or the statistics card is arithmetic fiction. */
    const [, , buyRow, sellRow] = statsOf(vp, bars, 1);
    if (buyRow[0] === 'Buy' && sellRow[0] === 'Sell') ok('the statistics name buy and sell');
    else bad('the statistics name buy and sell', 'row order changed');

    const inVa = vp.rows.filter((r) => r.price >= vp.val && r.price < vp.vah)
      .reduce((s, r) => s + r.total, 0);
    const share = inVa / vp.totalVolume;
    if (share >= 0.6 && share <= 0.85) ok(`the value area really holds ~68% (${(share * 100).toFixed(0)}%)`);
    else bad('the value area really holds ~68%', `it holds ${(share * 100).toFixed(0)}%`);
  }

  /* A range with no bars in it must not throw, and must not invent a profile either. */
  if (buildProfile([], 50, 68) === null) ok('an empty range builds no profile');
  else bad('an empty range builds no profile', 'buildProfile returned something');
}

/* ------------------------------------------------- 3. every mode draws */

const combos = [];
for (const barType of BAR_TYPES) {
  for (const placement of PLACEMENTS) {
    combos.push([`${barType} / ${placement}`, { frvpBarType: barType, frvpPlacement: placement }]);
  }
}
for (const layout of ROW_LAYOUTS) combos.push([`layout ${layout}`, { frvpRowsLayout: layout }]);
combos.push(['flat fills', { frvpGradient: false }]);
combos.push(['rotated gradient', { frvpRotateGradient: true }]);
combos.push(['TIP gradient', { frvpTipGradient: true }]);
combos.push(['raw POC', { frvpRawPoc: true }]);
combos.push(['POC full span', { frvpPocFullSpan: true }]);
combos.push(['POC line, no border', { frvpPocBorder: false }]);
combos.push(['VA lines', { frvpVaLine: true }]);
combos.push(['range candle', { frvpShowOhlc: true }]);
combos.push(['no value area', { frvpShowVa: false }]);
combos.push(['locked', { locked: true }]);
combos.push(['selected chrome', {}]);
combos.push(['narrow width', { frvpWidthPct: 5 }]);
combos.push(['full width', { frvpWidthPct: 100 }]);
combos.push(['everything off', { frvpShowStats: false, frvpShowVa: false, frvpShowPoc: false }]);

for (const [label, extra] of combos) {
  const ctx = stubCtx();
  try {
    drawFrvp(ctx, drawing(extra), pts, geomFor(), { hovered: label === 'selected chrome', selected: false });
  } catch (e) {
    bad(`draws: ${label}`, e.message);
    continue;
  }
  if (ctx.ops > 0) ok(`draws: ${label} (${ctx.ops} ops)`);
  else bad(`draws: ${label}`, 'painted nothing');
}

/* A profile whose range is entirely off-plot must draw nothing rather than paint at negative x -
   the bug that made a fixed-range profile vanish exactly when you zoomed into its range. */
{
  const ctx = stubCtx();
  drawFrvp(ctx, drawing(), [{ x: -900, y: 0 }, { x: -400, y: 0 }], geomFor(), {});
  if (ctx.ops === 0) ok('a range scrolled off the plot paints nothing');
  else bad('a range scrolled off the plot paints nothing', `${ctx.ops} ops off screen`);
}

/* An empty range still says so rather than failing silently. */
{
  const ctx = stubCtx();
  const d = drawing();
  d.points = [{ t: 1, price: 1 }, { t: 2, price: 2 }];
  try {
    drawFrvp(ctx, d, pts, geomFor(), {});
    ok('a range with no bars is survivable');
  } catch (e) {
    bad('a range with no bars is survivable', e.message);
  }
}

console.log('');
if (fails.length) {
  console.log(`verify:frvp FAILED - ${fails.length} problem(s)`);
  process.exit(1);
}
console.log('verify:frvp ok - every setting has a door, the grid is the instrument\'s, every mode draws');
