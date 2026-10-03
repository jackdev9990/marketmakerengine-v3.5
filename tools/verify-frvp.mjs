/* The fixed-range profile's gate.
 *
 * Four things this tool got wrong once and must not get wrong again:
 *
 *   1. SETTINGS WITH NO DOOR.  It shipped with eight stored options and not one control for any
 *      of them, which is the same as not having them. Every key the painter reads must have a
 *      control in the drawing dialog, and every control must write a key the painter reads.
 *   2. A ROW GRID CHOSEN FROM PIXELS.  Rows were one per seven pixels of range, so the same data
 *      drew a different profile at every zoom and a tall range came out as static. The grid must
 *      be a whole multiple of the chart's tick, and zooming OUT may only ever coarsen it.
 *   3. A MODE THAT DRAWS NOTHING.  Four volume modes, two placements, two row layouts, five
 *      levels and a gradient triple; a combination that silently paints nothing looks exactly
 *      like one that is not implemented.
 *   4. A LABEL THAT PRINTS A NUMBER IT DOES NOT HAVE.  OI delta and the rekt totals come from
 *      series the tools layer only sees if app.js hands them over. Absent, the label must print
 *      a dash - never a zero, which is a claim.
 *
 *   node tools/verify-frvp.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PALETTE } from '../web/lib/draw.js';
import {
  VOLUME_MODES, PLACEMENTS, ROW_LAYOUTS, LINE_STYLES, TEXT_TYPES, CANDLE_TYPES,
  DEFAULTS, optOf, rowStepFor, buildProfile, developingSeries, infoRows, drawFrvp, axisLevelsOf, profileBuilds,
  histogramLayout, occlusionRects, snapFrvpPoints, frvpHoverInfo, FRVP_MIN_BARS,
} from '../web/lib/frvp.js';
import { frvpCovers } from '../web/lib/draw.js';
import { valueAreaOf } from '../web/lib/profile.js';

/* The painter leaves a diagnostic on `window` and node has none. Standing one up is not a
   convenience here - it is the only way to read the grid and the width the painter actually chose,
   which is what two of the checks below assert on. */
globalThis.window = globalThis.window || {};

const here = dirname(fileURLToPath(import.meta.url));
const fails = [];
const ok = (label) => console.log('  ok  ' + label);
const bad = (label, why) => { fails.push(`${label}: ${why}`); console.log('  FAIL ' + label + ' - ' + why); };

/* ------------------------------------------------------------------ fixture */

function makeBar(t, base, up) {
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
    open: up ? base + 20 : base + 110, high: base + 130, low: base, close: up ? base + 110 : base + 20,
    cells, totalBid, totalAsk,
    delta: totalAsk - totalBid, volume: totalBid + totalAsk, trades: 40, cvdClose: 0,
  };
}
/* Both directions in the range, or the up/down split has nothing to split. */
const bars = Array.from({ length: 45 }, (_, i) => makeBar(1_700_000_000_000 + i * 900_000, 64000 + i * 5, i % 3 !== 0));
const T0 = bars[0].timeStart;
const T1 = bars[bars.length - 1].timeStart;

/* OI runs parallel to the bars; liquidations are a flat list with their own stamps. */
const oiSeries = bars.map((b, i) => ({ ts: b.timeStart, open: 1000 + i, close: 1000 + i + 1 }));
const rekt = [
  { ts: T0 + 1000, price: 64100, usd: 250_000, side: 'long' },
  { ts: T0 + 2000, price: 64200, usd: 90_000, side: 'long' },
  { ts: T0 + 3000, price: 64300, usd: 400_000, side: 'short' },
  { ts: T1 + 9_000_000, price: 64400, usd: 999_000, side: 'short' }, // outside the range
];

const geomFor = (pxPerPrice = 0.4, extra = {}) => ({
  plotW: 1200,
  priceH: 800,
  tickSize: 10,
  priceDecimals: 1,
  tfMs: 900_000,
  yOf: (p) => 800 - (p - 63900) * pxPerPrice,
  bars,
  allBars: bars,
  ...extra,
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
    ops: 0, texts: [],
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
    textBaseline: 'alphabetic',
    canvas: { clientWidth: 1200, clientHeight: 800 },
    fillRect: (...a) => { fin(...a); c.ops++; },
    strokeRect: (...a) => { fin(...a); c.ops++; },
    fillText: (t, x, y) => { fin(x, y); c.texts.push(String(t)); c.ops++; },
    stroke: () => c.ops++,
    fill: () => c.ops++,
    beginPath: () => {}, closePath: () => {},
    moveTo: (...a) => fin(...a),
    lineTo: (...a) => fin(...a),
    /* Part of the 2D context every painter is entitled to use. A stub that omits a method fails
       code that is correct in every browser AND on the bench, which is a gate reporting on itself
       rather than on the thing it guards. */
    arcTo: (...a) => fin(...a),
    setLineDash: () => {},
    save: () => {}, restore: () => {}, clip: () => {}, rect: (...a) => fin(...a),
    arc: (x, y, r) => fin(x, y, r),
    createLinearGradient: (...a) => {
      fin(...a);
      return { addColorStop: (o, col) => { fin(o); if (!col) throw new Error('gradient stop with no colour'); } };
    },
    measureText: (t) => ({ width: String(t).length * 6 }),
  };
  return c;
}

const drawing = (extra = {}) => ({
  id: 'd1', type: 'frvp',
  points: [{ t: T0, price: 64000 }, { t: T1, price: 64500 }],
  ...extra,
});
const pts = [{ x: 300, y: 100 }, { x: 780, y: 400 }];

/* ------------------------------------------- 1. every setting has a control */

const dialogSrc = readFileSync(join(here, '..', 'web', 'lib', 'drawing-dialog.js'), 'utf8');
const frvpBlock = dialogSrc.slice(
  dialogSrc.indexOf('function openFrvpDialog'),
  dialogSrc.indexOf('export function openDrawingDialog'),
);
if (!frvpBlock) bad('dialog', 'openFrvpDialog is missing');
/* Anything the dialog names through its writers counts as wired; they all route through set(). */
/* levelRow is deliberately NOT in this list: its first argument is the row's LABEL, and reading
   that as a setting name is how a gate ends up failing on the word "VAH". Its real keys are
   picked up by the pattern below - three for the developing pair, four for VAH/VAL/POC, whose
   width setting arrived 2026-10-01. */
const wired = new Set([...frvpBlock.matchAll(/\b(?:set|get|flag|pick|num|swatch)\(\s*'([a-zA-Z]+)'/g)].map((m) => m[1]));
for (const m of frvpBlock.matchAll(/levelRow\('[^']*',\s*'([a-zA-Z]+)',\s*'([a-zA-Z]+)',\s*'([a-zA-Z]+)'(?:,\s*'([a-zA-Z]+)')?\)/g)) {
  wired.add(m[1]); wired.add(m[2]); wired.add(m[3]);
  if (m[4]) wired.add(m[4]);
}
let missing = 0;
for (const k of Object.keys(DEFAULTS)) {
  if (wired.has(k)) continue;
  bad(`control for ${k}`, 'stored by the painter, no door in the dialog');
  missing++;
}
if (!missing) ok(`every one of the ${Object.keys(DEFAULTS).length} settings has a control`);
for (const k of wired) {
  if (!(k in DEFAULTS)) bad(`dialog writes ${k}`, 'no such setting - the control is dead');
}

/* The painter must actually consult each one: a default nothing reads is a lie in the window.
   optionsOf() reads the whole DEFAULTS key set, so the check is that each key is USED after. */
const painterSrc = readFileSync(join(here, '..', 'web', 'lib', 'frvp.js'), 'utf8');
/* The WHOLE painter, not drawFrvp's body: the row fill reads the gradient triple, the info label
   reads its own two, and the row grid reads the layout and the size - all of them outside
   drawFrvp, and a check that only looked there would call six working settings dead. */
let unread = 0;
for (const k of Object.keys(DEFAULTS)) {
  if (new RegExp(`\\bo\\.${k}\\b|optOf\\(d, '${k}'\\)`).test(painterSrc)) continue;
  bad(`painter reads ${k}`, 'declared in DEFAULTS but never consulted');
  unread++;
}
if (!unread) ok('the painter consults every setting it declares');

{
  const d = drawing({ frvpWidthPct: 71 });
  if (optOf(d, 'widthPct') === 71) ok('stored keys are frvp-prefixed');
  else bad('stored keys are frvp-prefixed', 'optOf did not read frvpWidthPct');
  if (optOf(drawing(), 'widthPct') === DEFAULTS.widthPct) ok('an unset option falls back to its default');
  else bad('an unset option falls back to its default', 'optOf returned something else');
}

/* A profile saved by the FIRST build must not silently reset when this one opens it. */
{
  const oldOne = drawing({ frvpBarType: 'Volume', frvpRows: 40, frvpShowStats: false, frvpRowsLayout: 'Number of rows' });
  const okMig = optOf(oldOne, 'volume') === 'Total'
    && optOf(oldOne, 'rowSize') === 40
    && optOf(oldOne, 'showInfo') === false
    && optOf(oldOne, 'rowsLayout') === 'Number Of Rows';
  if (okMig) ok('a profile saved under the old names still reads back');
  else bad('a profile saved under the old names still reads back',
    `volume=${optOf(oldOne, 'volume')} rowSize=${optOf(oldOne, 'rowSize')} showInfo=${optOf(oldOne, 'showInfo')} layout=${optOf(oldOne, 'rowsLayout')}`);
}

/* ------------------------------------------------------ 2. the row grid */

{
  const lo = 64000;
  const hi = 64500;
  const d = drawing();
  const coarse = rowStepFor(geomFor(0.05), d, lo, hi);
  const fine = rowStepFor(geomFor(4), d, lo, hi);

  /* THE SHIPPED LAYOUT IS NUMBER OF ROWS (2026-10-03) - TradingView's - so the default grid is an
     EQUAL DIVISION of the span: 500 / 24 = 20.833, exactly the count asked for, on every zoom
     until the pixel governor coarsens it. The whole-tick rule below belongs to the tick-aligned
     layouts only; an equal division of an arbitrary span cannot promise it and must not. */
  if (Math.abs((hi - lo) / fine - DEFAULTS.rowSize) < 1e-6) {
    ok(`the default layout divides the span into exactly ${DEFAULTS.rowSize} rows`);
  } else {
    bad('the default layout divides the span into the count asked for',
      `${(hi - lo) / fine} rows at ${fine}`);
  }

  if (coarse >= fine) ok('zooming out only ever coarsens the grid');
  else bad('zooming out only ever coarsens the grid', `${coarse} < ${fine}`);

  const px = coarse * 0.05;
  if (px >= 2) ok('no row is drawn thinner than it can be read');
  else bad('no row is drawn thinner than it can be read', `${px.toFixed(2)}px rows at 0.05 px/price`);

  /* THE TICK-ALIGNED LAYOUTS still land on whole multiples of the tick they count. */
  const tickFine = rowStepFor(geomFor(4), drawing({ frvpRowsLayout: 'Automatic' }), lo, hi);
  if (tickFine % 10 === 0) ok('the tick-aligned layouts step in whole multiples of the chart tick');
  else bad('the tick-aligned layouts step in whole multiples of the chart tick', `got ${tickFine} on a tick of 10`);

  /* NAMED, not left to the default. A layout test has to name its layout. */
  const byRows = rowStepFor(geomFor(4),
    drawing({ frvpRowsLayout: 'Number Of Rows', frvpRowSize: 24 }), lo, hi);
  if (Math.abs((hi - lo) / byRows - 24) <= 0.01) ok('"Number Of Rows" lands on the count asked for');
  else bad('"Number Of Rows" lands on the count asked for', `${(hi - lo) / byRows} rows for 24 requested`);

  /* ---- Automatic ----
   *
   * ONE ROW PER TICK, which is the reference's model and not a rule of our own. The three things
   * it must do: land on the chart's own grid, ignore how many BARS are in the range, and coarsen
   * only when the plot cannot draw a row that fine.
   *
   * The old rule read the count off the range's length in bars - an invention, and the one that
   * drew eleven eighty-seven-pixel slabs on the live chart. The gate asserted that invention, so
   * it went green the whole time the tool looked wrong. It asserts the reference now. */
  const autoStep = (ppp, n) => rowStepFor(geomFor(ppp), drawing({ frvpRowsLayout: 'Automatic' }), lo, hi, n);

  if (autoStep(4) === 10) ok('Automatic is one row per tick when the plot can hold it');
  else bad('Automatic is one row per tick', `step ${autoStep(4)} on a tick of 10`);

  const byBars = [1, 6, 60, 500, 5000].map((n) => autoStep(4, n));
  if (new Set(byBars).size === 1) ok(`Automatic never reads the bar count (${byBars.join(' / ')} at 1 / 6 / 60 / 500 / 5000 bars)`);
  else bad('Automatic never reads the bar count', byBars.join(' / '));

  /* SCALE-FREE. Same range, same data, three different price scales - and until the pixel
     governor has to step in, the same grid. */
  const s2 = autoStep(2);
  const s4 = autoStep(4);
  const s8 = autoStep(8);
  if (s2 === s4 && s4 === s8) ok('Automatic reads the tick, never the zoom');
  else bad('Automatic reads the tick, never the zoom', `${s2} / ${s4} / ${s8}`);

  /* ...and zooming out still only ever coarsens it, which is the governor doing its job on top.
     At a twentieth of a pixel per dollar a ten-dollar row is half a pixel, so this is the case
     the governor exists for. */
  const wide = autoStep(0.05);
  if (wide > s4 && wide * 0.05 >= 2) ok(`the governor coarsens rather than drawing half a pixel (${wide} at 0.05px/$)`);
  else bad('the governor coarsens when the plot cannot hold the rows', `${wide}`);

  /* And the ceiling on cost: no range may ask for more buckets than a frame will spend. */
  const huge = rowStepFor(geomFor(40), drawing({ frvpRowsLayout: 'Automatic' }), 0, 100000);
  if (100000 / huge <= 500) ok(`the bucket ceiling holds (${Math.round(100000 / huge)} rows over a 100k range)`);
  else bad('the bucket ceiling holds', `${Math.round(100000 / huge)} rows`);

  const byTicks = rowStepFor(geomFor(4), drawing({ frvpRowsLayout: 'Ticks Per Row', frvpRowSize: 5 }), lo, hi);
  if (byTicks === 50) ok('"Ticks Per Row" is exactly that many ticks');
  else bad('"Ticks Per Row" is exactly that many ticks', `got ${byTicks}, wanted 50`);

  /* THE OWNER'S NUMBER, IN THE OWNER'S UNIT. TradingView counts the venue's ticks, and since
     21z.50 so does Ticks Per Row here: his "Row Size 500" on a 0.1-tick venue is the same $50
     row on both charts, which is the whole of his "here it's like big squares" complaint.
     geomFor carries no exchangeTick unless the test gives it one - the no-table path is what
     the two asserts above already walk. */
  const tvTicks = rowStepFor(geomFor(4, { exchangeTick: 0.1 }),
    drawing({ frvpRowsLayout: 'Ticks Per Row', frvpRowSize: 500 }), lo, hi);
  if (tvTicks === 50) ok('a TV "Row Size 500" counts venue ticks (0.1 -> a $50 row)');
  else bad('a TV "Row Size 500" counts venue ticks', `got ${tvTicks}, wanted 50`);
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
    if (Math.abs(summed - vp.totalVolume) < 1e-6) ok('the rows sum to the total the label prints');
    else bad('the rows sum to the total the label prints', `${summed} vs ${vp.totalVolume}`);

    /* BOTH SPLITS must reconstruct the same row. They are different questions over the same
       volume, and a split that does not add back up is a different number wearing the name. */
    const badUpDown = vp.rows.find((r) => Math.abs(r.upVol + r.downVol - r.total) > 1e-6);
    if (!badUpDown) ok('up + down volume reconstructs the row');
    else bad('up + down volume reconstructs the row', `${badUpDown.upVol}+${badUpDown.downVol} != ${badUpDown.total}`);

    const badSides = vp.rows.find((r) => Math.abs(r.bidVol + r.askVol - r.total) > 1e-6);
    if (!badSides) ok('bid + ask volume reconstructs the row');
    else bad('bid + ask volume reconstructs the row', `${badSides.bidVol}+${badSides.askVol} != ${badSides.total}`);

    /* ...and they must not be the SAME split under two names, or one of the two modes is a lie. */
    const differ = vp.rows.some((r) => Math.abs(r.upVol - r.askVol) > 1e-6);
    if (differ) ok('the up/down split is not just the bid/ask split renamed');
    else bad('the up/down split is not just the bid/ask split renamed', 'every row agrees exactly');

    const inVa = vp.rows.filter((r) => r.price >= vp.val && r.price < vp.vah)
      .reduce((s, r) => s + r.total, 0);
    const share = inVa / vp.totalVolume;
    if (share >= 0.6 && share <= 0.9) ok(`the value area really holds ~68% (${(share * 100).toFixed(0)}%)`);
    else bad('the value area really holds ~68%', `it holds ${(share * 100).toFixed(0)}%`);
  }

  if (buildProfile([], 50, 68) === null) ok('an empty range builds no profile');
  else bad('an empty range builds no profile', 'buildProfile returned something');

  /* THE ROWS MUST ANSWER TO THE CANDLES (2026-10-03). "Total volume across all rows must equal
     the sum of the candles' volume in the range" - on the footprint path exact, by construction;
     this is the check that keeps it exact, plus the two sums the debug log prints. */
  {
    const vp = buildProfile(bars, 50, 68);
    const candleSum = bars.reduce((s, b) => s + b.volume, 0);
    if (vp && Math.abs(vp.totalVolume - candleSum) < 1e-6 && Math.abs(vp.candleVolume - candleSum) < 1e-6) {
      ok(`the rows sum to the candles' volume exactly (${Math.round(candleSum / 1000)}k)`);
    } else {
      bad('the rows sum to the candles\' volume',
        vp ? `rows ${vp.totalVolume} vs candles ${candleSum}` : 'no profile');
    }
  }

  /* THE OHLCV FALLBACK. A bar with no cells must not vanish and must not land whole on one row:
     spread evenly across the rows its own high-to-low range overlaps, the volume conserved. This
     is the path a venue without a footprint takes, and the fault it guards against is the one
     that makes a profile read as a spiky low-volume ghost of itself. */
  {
    const naked = bars.map((b) => ({ ...b, cells: [] }));
    const vp = buildProfile(naked, 50, 68);
    const candleSum = naked.reduce((s, b) => s + b.volume, 0);
    if (vp && Math.abs(vp.totalVolume - candleSum) < 1e-6) {
      ok(`a venue without cells conserves the candles' volume (${Math.round(candleSum / 1000)}k)`);
    } else {
      bad('a venue without cells conserves the candles\' volume',
        vp ? `rows ${vp.totalVolume} vs candles ${candleSum}` : 'no profile');
    }
    /* The fixture's bars each span $130 of a $500 range: at $50 a bar touches 3-4 rows, so the
       whole range must fill far more rows than one-per-close would. */
    if (vp && vp.rows.length > 4) ok(`the fallback spreads across the rows it traded (${vp.rows.length} rows)`);
    else bad('the fallback spreads across the rows it traded', vp ? `${vp.rows.length} rows` : 'no profile');
    /* ...and every row it fills is inside some candle's range, never dumped at the close alone. */
    if (vp && vp.rows.every((r) => r.total > 0)) ok('every fallback row carries its share of volume');
    else bad('every fallback row carries its share of volume', 'an empty row survived the filter');
  }

  /* THE GRID SPANS THE CANDLES. Rows run from the range's low to its high - the boundaries the
     painter draws and the extent the tint fills - not from traded cell to traded cell. */
  {
    const lo = Math.min(...bars.map((b) => b.low));
    const hi = Math.max(...bars.map((b) => b.high));
    const step = (hi - lo) / 24;
    const vp = buildProfile(bars, step, 68, false);
    if (vp && vp.rows.length <= 24) ok(`an equal division lands on at most the count asked for (${vp.rows.length})`);
    else bad('an equal division lands on the count asked for', vp ? `${vp.rows.length} rows` : 'no profile');
    if (vp && vp.lo >= lo - 1e-9 && vp.hi <= hi + step + 1e-9) ok('the rows stay inside the candles\' extent');
    else bad('the rows stay inside the candles\' extent', vp ? `${vp.lo}..${vp.hi} vs ${lo}..${hi}` : 'no profile');
  }
}

/* -------------------------------------------- 2b. the anchors are candles */

/* Snap, clamp, and the two-candle minimum - the whole of the placement physics, checked at
   every edge that matters: between candles, past the first bar, past the last bar, on one bar,
   and the idempotence that says a snapped range is stable. */
{
  const b0 = bars[0].timeStart;
  const b1 = bars[1].timeStart;
  const b44 = bars[44].timeStart;
  const mid = b0 + (b1 - b0) / 2;

  const at = (t0, t1) => snapFrvpPoints([{ t: t0, price: 0 }, { t: t1, price: 0 }], bars);
  const idx = (t) => bars.findIndex((b) => b.timeStart === t);

  const snappedMid = at(mid, b44);
  if (idx(snappedMid[0].t) === 0 && idx(snappedMid[1].t) === 44) {
    ok('a click between candles takes the candle it landed in');
  } else {
    bad('a click between candles takes the candle it landed in', JSON.stringify(snappedMid));
  }

  const clamped = at(b0 - 10 * 900_000, b44 + 10 * 900_000);
  if (idx(clamped[0].t) === 0 && idx(clamped[1].t) === 44) {
    ok('anchors clamp inside the loaded window - no empty space, no future');
  } else {
    bad('anchors clamp inside the loaded window', JSON.stringify(clamped));
  }

  const tiny = at(b0 + 5, b0 + 10);
  const nTiny = Math.abs(idx(tiny[1].t) - idx(tiny[0].t)) + 1;
  if (nTiny >= FRVP_MIN_BARS) ok(`a one-candle gesture is held to the two-candle minimum (${nTiny})`);
  else bad('a one-candle gesture is held to the two-candle minimum', `${nTiny} candles`);

  const stable = snapFrvpPoints(at(b0, b44), bars);
  if (stable === at(b0, b44) || (stable[0].t === b0 && stable[1].t === b44)) {
    ok('a snapped range is stable - snapping it again changes nothing');
  } else {
    bad('a snapped range is stable', JSON.stringify(stable));
  }

  const bare = snapFrvpPoints([{ t: 1, price: 0 }, { t: 2, price: 0 }], []);
  if (Array.isArray(bare) && bare.length === 2 && bare[0].t === 1) {
    ok('a range with no bars behind it survives unchanged');
  } else {
    bad('a range with no bars behind it survives unchanged', JSON.stringify(bare));
  }
}

/* THE SHIPPED DEFAULTS ARE THE REFERENCE'S. 24 rows on Number of Rows, 70% of the anchor
   distance, the label off and the numbers on the tooltip - the picture has to come out looking
   right with no settings visit at all. */
{
  const WANTS = [
    ['rowsLayout', 'Number Of Rows'], ['rowSize', 24], ['widthPct', 70], ['vaPct', 70],
    ['volume', 'Up/Down'], ['placement', 'Left'], ['extendRight', false], ['showInfo', false],
    ['showPoc', true], ['showVah', true], ['showVal', true], ['showValues', false],
  ];
  const wrong = WANTS.filter(([k, v]) => DEFAULTS[k] !== v);
  if (!wrong.length) ok('the shipped defaults are the reference\'s (24 rows, 70%, quiet labels)');
  else bad('the shipped defaults are the reference\'s', wrong.map(([k, v]) => `${k}=${DEFAULTS[k]} wanted ${v}`).join(' '));
}

/* THE HOVER READOUT - where the numbers live now. It must carry the range's readings (volume,
   delta, POC/VAH/VAL) on the tool's own geometry, and say nothing for a range that is not there. */
{
  const geom = geomFor(0.4, { oiSeries, rekt, xOfTime: (ms) => 300 + ((ms - T0) / (T1 - T0)) * 480 });
  const text = frvpHoverInfo(drawing(), geom);
  if (text && /Vol /.test(text) && /POC /.test(text) && /VAH /.test(text) && /VAL /.test(text)) {
    ok('the hover readout carries volume, delta and the three levels');
  } else {
    bad('the hover readout carries volume, delta and the three levels', JSON.stringify(text));
  }
  if (text && text.includes('45 bars')) ok('the hover readout names the range in bars');
  else bad('the hover readout names the range in bars', JSON.stringify(text && text.split('\n')[0]));
  const gone = frvpHoverInfo(drawing(), geomFor(0.4, { xOfTime: () => -5000 }));
  if (!gone) ok('a range off the plot has no readout');
  else bad('a range off the plot has no readout', JSON.stringify(gone));
}

/* ------------------------------------------------- the developing pair */

{
  const dev = developingSeries(bars, 50, 68, 'gate:a');
  if (dev.length === bars.length) ok('the developing series carries one reading per bar');
  else bad('the developing series carries one reading per bar', `${dev.length} for ${bars.length} bars`);

  const last = dev[dev.length - 1];
  const vp = buildProfile(bars, 50, 68);
  if (last && Math.abs(last.poc - vp.poc) < 1e-6) ok('the developing POC ends on the final POC');
  else bad('the developing POC ends on the final POC', `${last && last.poc} vs ${vp.poc}`);

  const monotone = dev.every((v) => v.val <= v.poc && v.poc <= v.vah);
  if (monotone) ok('every developing reading is a well-formed value area');
  else bad('every developing reading is a well-formed value area', 'one has poc outside val..vah');

  /* The cache is keyed on the question, so the same question must come back identical. */
  if (developingSeries(bars, 50, 68, 'gate:a') === dev) ok('the developing series is cached per question');
  else bad('the developing series is cached per question', 'a repeat call recomputed');
}

/* ------------------------------------------------------- the info label */

{
  const vp = buildProfile(bars, 50, 68);
  const cols = infoRows(vp, bars, { dec: 1, oiSeries, i0: 0, i1: bars.length - 1, rekt, t0: T0, t1: T1 });
  const flat = cols.flat();
  const names = flat.map((r) => r[0]).join(',');
  if (names === 'From,To,Vol,CVD,ΔOI,H,L,ΔRng,LRekt,SRekt') ok('the label carries the reference\'s ten fields, in order');
  else bad('the label carries the reference\'s ten fields, in order', names);

  const oiRow = flat.find((r) => r[0] === 'ΔOI');
  if (oiRow && oiRow[1] !== '-' && oiRow[1] !== '0') ok(`OI delta is read from the series (${oiRow[1]})`);
  else bad('OI delta is read from the series', `printed ${oiRow && oiRow[1]}`);

  /* WITHOUT the series it must say so. A zero here would be a claim the tool cannot support. */
  const bare = infoRows(vp, bars, { dec: 1, t0: T0, t1: T1 }).flat();
  const bareOi = bare.find((r) => r[0] === 'ΔOI');
  const bareL = bare.find((r) => r[0] === 'LRekt');
  if (bareOi[1] === '-' && bareL[1] === '-') ok('with no OI or rekt series the label prints a dash, not a zero');
  else bad('with no OI or rekt series the label prints a dash, not a zero', `${bareOi[1]} / ${bareL[1]}`);

  /* Liquidations OUTSIDE the range must not be counted - the whole point of a fixed range. */
  const lr = flat.find((r) => r[0] === 'LRekt')[1];
  const sr = flat.find((r) => r[0] === 'SRekt')[1];
  if (lr.includes('(2)') && sr.includes('(1)')) ok('rekts outside the range are not counted');
  else bad('rekts outside the range are not counted', `${lr} / ${sr}`);

  /* Long liquidations are forced sells, so their total prints negative. */
  if (lr.startsWith('-')) ok('long liquidations print as the sell pressure they are');
  else bad('long liquidations print as the sell pressure they are', lr);

  /* ...AND SOMETHING HAS TO OPEN THE FEED.
   *
   * The two rekt rows printed a dash on every chart for a different reason than "no data": the
   * liquidation stream only opened when the REKT indicator was switched on, so a label asking
   * for the totals got the honest dash for numbers already sitting in the recorder's files. The
   * dash was right and the feed was wrong. app.js must therefore let a labelled profile be a
   * reason to open it, which is a source-level fact this gate can hold. */
  const appSrc = readFileSync(join(here, '..', 'web', 'app.js'), 'utf8');
  const wants = appSrc.includes('const rektWanted =') && appSrc.includes('frvpLabelOn');
  const gates = [...appSrc.matchAll(/if \(!rektWanted\(\)/g)].length;
  if (wants && gates >= 2) ok('a profile that shows the label opens the liquidation feed');
  else bad('a profile that shows the label opens the liquidation feed', `rektWanted: ${wants}, gates: ${gates}`);
}

/* ------------------------------------------------- 3. every mode draws */

const combos = [];
for (const volume of VOLUME_MODES) {
  for (const placement of PLACEMENTS) {
    combos.push([`${volume} / ${placement}`, { frvpVolume: volume, frvpPlacement: placement }]);
  }
}
for (const layout of ROW_LAYOUTS) combos.push([`layout ${layout}`, { frvpRowsLayout: layout }]);
for (const style of LINE_STYLES) combos.push([`POC ${style}`, { frvpPocStyle: style }]);
for (const t of TEXT_TYPES) combos.push([`text ${t}`, { frvpShowValues: true, frvpTextType: t }]);
for (const t of CANDLE_TYPES) combos.push([`candle ${t}`, { frvpCandleType: t }]);
combos.push(['border', { frvpBorderColor: '#5b8299' }]);
combos.push(['border dashed', { frvpBorderColor: '#5b8299', frvpDashCustom: true, frvpDashDefined: 'Dotted' }]);
combos.push(['margin removed', { frvpRemoveMargin: true }]);
combos.push(['pixel width cap', { frvpMaxWidthOn: true, frvpMaxWidthPx: 60 }]);
combos.push(['gradient', { frvpGradient: true }]);
combos.push(['rotated gradient', { frvpGradient: true, frvpRotateGradient: true }]);
combos.push(['TIP gradient', { frvpGradient: true, frvpTipGradient: true }]);
combos.push(['values', { frvpShowValues: true }]);
combos.push(['histogram box', { frvpHistogramBox: '#5b8299' }]);
combos.push(['extend right', { frvpExtendRight: true }]);
combos.push(['developing POC', { frvpShowDevPoc: true }]);
combos.push(['developing VA', { frvpShowDevVa: true }]);
combos.push(['both developing', { frvpShowDevPoc: true, frvpShowDevVa: true }]);
combos.push(['raw POC', { frvpRawPoc: true }]);
combos.push(['POC border, full span', { frvpPocBorder: true, frvpPocFullSpan: true }]);
combos.push(['no value area', { frvpShowVa: false }]);
combos.push(['range candle', { frvpShowOhlc: true }]);
combos.push(['info, no background', { frvpInfoBackground: false }]);
combos.push(['locked', { locked: true }]);
combos.push(['narrow width', { frvpWidthPct: 5 }]);
combos.push(['full width', { frvpWidthPct: 100 }]);
combos.push(['profile off, levels on', { frvpShowProfile: false }]);
combos.push(['everything off', {
  frvpShowInfo: false, frvpShowVa: false, frvpShowPoc: false,
  frvpShowVah: false, frvpShowVal: false, frvpShowProfile: false,
}]);

for (const [label, extra] of combos) {
  const ctx = stubCtx();
  try {
    drawFrvp(ctx, drawing(extra), pts, geomFor(0.4, { oiSeries, rekt }), {});
  } catch (e) {
    bad(`draws: ${label}`, e.message);
    continue;
  }
  if (label === 'everything off') {
    /* Every reading switched off paints NOTHING at rest (2026-10-03): the boundary lines and
       handles are hover chrome now, like the reference's, and at rest the tint alone says where
       the range is - with the tint switched off too, there is honestly nothing to draw. The
       object is still findable (the edges stay grabbable) and still listed in the object tree. */
    if (ctx.ops === 0) ok('draws: everything off paints nothing at rest (the chrome is hover-only)');
    else bad('draws: everything off', `${ctx.ops} ops with every switch off, expected 0`);
    continue;
  }
  if (ctx.ops > 0) ok(`draws: ${label} (${ctx.ops} ops)`);
  else bad(`draws: ${label}`, 'painted nothing');
}

/* EVERY DEFAULT COLOUR HAS TO SURVIVE EVERY GROUND THE APP SHIPS.
 *
 * Eleven backgrounds ship and four are light. The profile was tuned against a near-black only, and
 * on white the info panel was a dark slab and the POC - the most important price on a profile -
 * was pale gold on white, which is very close to invisible. Nothing caught either, because nothing
 * looked. This composites each default over each ground and asks whether the result can be seen.
 */
{
  const lum = (hex) => {
    const h = String(hex).replace('#', '');
    const n = parseInt(h.slice(0, 6), 16);
    return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  };
  /* Composite over the ground first: a colour at 20% alpha is not the colour it names. */
  const over = (hex, bg) => {
    const h = String(hex).replace('#', '');
    const n = parseInt(h.slice(0, 6), 16);
    const a = h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    const b = parseInt(String(bg).replace('#', ''), 16);
    const mix = (sh) => Math.round((((n >> sh) & 255) * a) + (((b >> sh) & 255) * (1 - a)));
    return (mix(16) << 16) | (mix(8) << 8) | mix(0);
  };
  const hexOf = (n) => '#' + n.toString(16).padStart(6, '0');

  /* The keys that MUST be visible - a fill or a line that carries meaning. Deliberately not the
     ones whose default is transparent on purpose (the border, the histogram box): those are off,
     and off is a decision rather than a fault. */
  const MUST_SEE = ['vaUpColor', 'vaDownColor', 'upColor', 'downColor', 'vahColor', 'valColor',
    'pocColor', 'valuesColor', 'devPocColor', 'devVaColor'];
  const GROUNDS = [['dark', '#131722'], ['light', '#ffffff'], ['Exo dark', '#1f1f1f'],
    ['Solarized light', '#fdf6e3']];
  const saved = PALETTE.bg;
  let dim = 0;
  for (const [gname, bg] of GROUNDS) {
    PALETTE.bg = bg;
    const gl = lum(bg);
    for (const k of MUST_SEE) {
      const c = optOf(drawing(), k);
      const d = Math.abs(lum(hexOf(over(c, bg))) - gl);
      /* A fifteenth of the luminance range. Below that a row is a rumour rather than a mark - it
         is roughly where the neutral tails sat on white before the light defaults went in. */
      if (d >= 0.045) continue;
      bad(`${k} is visible on ${gname}`, `luminance differs by ${d.toFixed(3)} (${c} on ${bg})`);
      dim++;
    }
  }
  PALETTE.bg = saved;
  if (!dim) ok(`every meaningful default is visible on all ${GROUNDS.length} grounds tested`);

  /* THE INFO PANEL is judged differently and on purpose. Its job is not to be seen - it is to
     KNOCK OUT the candles behind its text - and its edge is a hairline in the palette's own line
     colour. So what it owes is opacity, and membership of the ground: a dark slab on a white page
     is the exact fault that shipped, and a blue-grey card on a neutral ground is the subtler one
     underneath it. */
  let wrongSide = 0;
  for (const [gname, bg] of GROUNDS) {
    PALETTE.bg = bg;
    PALETTE.panel2 = bg;   // the palette derives its furniture from the ground; stand in for that
    const panel = optOf(drawing(), 'infoColor');
    const a = parseInt(String(panel).replace('#', '').slice(6, 8) || 'ff', 16) / 255;
    if (a < 0.85) { bad(`the info panel knocks out on ${gname}`, `alpha ${a.toFixed(2)}`); wrongSide++; }
    if ((lum(bg) >= 0.5) !== (lum(hexOf(over(panel, bg))) >= 0.5)) {
      bad(`the info panel belongs to the ${gname} ground`, `${panel} on ${bg}`);
      wrongSide++;
    }
  }
  PALETTE.bg = saved;
  if (!wrongSide) ok('the info panel belongs to its ground and knocks out what is behind it');
}

/* BEHIND PRICE IS A SWITCH, AND BOTH SIDES OF IT HAVE TO WORK.
 *
 * Behind is right on a candle chart and wrong on a footprint, where the cluster boxes are opaque
 * and a profile under them is not quiet but gone. The failure mode of a layer switch is painting
 * the histogram in BOTH passes, which on a translucent fill is a different colour from the one
 * that was chosen and looks like a palette bug rather than a layering one. */
{
  const geom = geomFor(0.4, { oiSeries, rekt });
  for (const [name, extra] of [['behind', { frvpBehindPrice: true }], ['in front', {}]]) {
    const u = stubCtx();
    const o2 = stubCtx();
    const both = stubCtx();
    drawFrvp(u, drawing(extra), pts, geom, { layer: 'under' });
    drawFrvp(o2, drawing(extra), pts, geom, { layer: 'over' });
    drawFrvp(both, drawing(extra), pts, geom, {});
    if (u.ops + o2.ops === both.ops) ok(`${name}: the passes still partition the drawing`);
    else bad(`${name}: the passes partition the drawing`, `${u.ops} + ${o2.ops} != ${both.ops}`);
  }
  /* ...and in front means the under-pass has nothing to do at all. */
  const front = stubCtx();
  drawFrvp(front, drawing(), pts, geom, { layer: 'under' });
  if (front.ops === 0) ok('in front (the default): the under pass paints nothing');
  else bad('in front: the under pass paints nothing', `${front.ops} ops`);
}

/* THE TWO PASSES SHARE ONE BUILD.
 *
 * Both need the rows, the value area and the POC, and both used to derive them from every cell in
 * the range - 1.9ms of a 16.7ms frame thrown away per profile on an ordinary week of bars, before
 * anything was drawn. Nothing about the picture changes when that regresses, which is exactly why
 * it needs an assertion rather than an eye. */
{
  const geom = geomFor(0.4, { oiSeries, rekt });
  /* A value-area percentage no earlier check has used. NOT a row size: the grid governor quantises
     those to whole ticks, so 33 and 34 rows are frequently the same step - and two questions with
     the same answer SHOULD share a build, which is the cache working rather than failing. */
  const d = drawing({ frvpVaPct: 61 });
  const before = profileBuilds();
  drawFrvp(stubCtx(), d, pts, geom, { layer: 'under' });
  const mid = profileBuilds();
  drawFrvp(stubCtx(), d, pts, geom, { layer: 'over' });
  const after = profileBuilds();
  if (mid - before === 1) ok('the first pass builds the profile once');
  else bad('the first pass builds the profile once', `${mid - before} builds`);
  if (after === mid) ok('the second pass reuses it');
  else bad('the second pass reuses it', `${after - mid} extra builds`);

  /* ...and a real change must still rebuild, or the cache is just a stale answer. */
  drawFrvp(stubCtx(), drawing({ frvpVaPct: 62 }), pts, geom, { layer: 'under' });
  if (profileBuilds() > after) ok('a different question builds a new profile');
  else bad('a different question builds a new profile', 'the cache answered a different question');
}

/* THE ROW UNDER THE CURSOR - GONE. Owner, 2026-10-01: the hover highlight and the number that
 * followed it read as a hover effect the profile should not have, and he asked for both by
 * name. The contract flips from "it names the row" to "the pointer is not a third voice": a
 * cursor anywhere - outside, on the histogram, above the profile - costs exactly nothing, and
 * no bare number reaches the canvas from a hover. Values (the switch) is still how a row gets
 * its number; the label (showInfo) is still how the range does. */
{
  const geom = geomFor(0.4, { oiSeries, rekt, priceOfY: (y) => 63900 + (800 - y) / 0.4 });
  const rowY = (price) => geom.yOf(price);
  /* An explicit layout: the shipped default became Ticks Per Row (21z.50), and this bench's
     10-tick geom would turn the default 500 into one giant row over the fixture's $500 range.
     The contract under test is the paint, not the grid, so it names the grid it was written
     against. */
  const vpx = buildProfile(bars, rowStepFor(geom, drawing({ frvpRowsLayout: 'Automatic' }), 64000, 64500), 68);

  const none = stubCtx();
  drawFrvp(none, drawing(), pts, geom, {});

  const away = stubCtx();
  drawFrvp(away, drawing(), pts, { ...geom, cursor: { x: 1100, y: 400 } }, {});
  if (away.ops === none.ops) ok('a cursor outside the histogram costs nothing');
  else bad('a cursor outside the histogram costs nothing', `${away.ops} vs ${none.ops}`);

  const on = stubCtx();
  drawFrvp(on, drawing(), pts, { ...geom, cursor: { x: 320, y: rowY(vpx.poc) } }, {});
  if (on.ops === none.ops) ok('a cursor on the histogram costs nothing - the hover readout is gone');
  else bad('a cursor on the histogram costs nothing - the hover readout is gone', `${on.ops} vs ${none.ops}`);
  if (on.texts.join('|') === none.texts.join('|')) ok('no row number follows the cursor');
  else bad('no row number follows the cursor', on.texts.join('|'));

  /* A price outside the profile was never a row, however close the pointer is horizontally. */
  const above = stubCtx();
  drawFrvp(above, drawing(), pts, { ...geom, cursor: { x: 320, y: rowY(vpx.hi + 500) } }, {});
  if (above.ops === none.ops) ok('a cursor above the profile marks nothing');
  else bad('a cursor above the profile marks nothing', `${above.ops} vs ${none.ops}`);
}

/* THE LABEL HAS TO FIT THE CHART IT IS ON.
 *
 * Ten fields laid out for a desktop panel take three quarters of a phone. The reference's fields
 * do not change; how they are folded does - the weekday goes first, then the two columns become
 * one - and the whole point is that nothing is dropped, so the count is checked as well as the
 * width. */
{
  for (const plotW of [1200, 700, 420, 300]) {
    const ctx = stubCtx();
    /* The anchors scale with the plot. Left at desktop pixels they fall off a narrow one, the
       painter returns before it draws anything, and the check then reads the PREVIOUS run's
       diagnostic and reports on a label that was never drawn - which is what it did. */
    const near = [{ x: plotW * 0.25, y: 0 }, { x: plotW * 0.65, y: 0 }];
    globalThis.window.__frvpDiag = null;
    /* The label ships OFF - it is a panel of numbers over the chart, and the tool is a profile
       until someone asks for the table - so the layout contract is checked with it switched on,
       which is the state the contract is about. */
    drawFrvp(ctx, drawing({ frvpShowStats: true }), near, geomFor(0.4, { plotW, oiSeries, rekt }), {});
    const box = globalThis.window.__frvpDiag && globalThis.window.__frvpDiag.label;
    const budget = Math.max(150, plotW * 0.6);
    if (!box) { bad(`the label is drawn at ${plotW}px`, 'no label box recorded'); continue; }
    if (box.w > budget + 1) bad(`the label fits at ${plotW}px`, `${box.w} > ${Math.round(budget)}`);
    else if (box.x < 0 || box.x + box.w > plotW) bad(`the label stays on the plot at ${plotW}px`, `${box.x}..${box.x + box.w}`);
    else ok(`the label fits a ${plotW}px plot (${box.w}px wide)`);
  }
  /* Folding must never cost a field: ten in, ten out, at every width. */
  const rows = infoRows(buildProfile(bars, 50, 68), bars, { dec: 1, t0: T0, t1: T1 }).flat();
  if (rows.length === 10) ok('folding the label does not drop a field');
  else bad('folding the label does not drop a field', `${rows.length} fields`);
}

/* THE AXIS TAGS.
 *
 * The chart reads these partway through its frame, BEFORE the drawing layer's over-pass runs, so
 * the under-pass alone has to leave them correct. Recording them in the over-pass instead meant
 * every tag was a frame stale and none appeared on the first frame at all - which is exactly how
 * it shipped and exactly what nothing caught. */
{
  const geom = geomFor(0.4, { oiSeries, rekt });
  /* The levels are OFF by default now - a profile dropped on a chart is a profile, not a profile
     plus three lines and three tags nobody asked for - so the tag contract is checked with them
     switched on, which is the state the contract is about. */
  const ALL = { frvpShowVah: true, frvpShowVal: true, frvpShowPoc: true };
  const d = drawing(ALL);
  drawFrvp(stubCtx(), d, pts, geom, { layer: 'under' });
  const tags = axisLevelsOf(d);
  if (tags && tags.length === 3) ok('three shown levels leave three axis tags');
  else bad('three shown levels leave three axis tags', JSON.stringify(tags));

  /* ...and the default itself: all three levels ship on (since 21z.36), so the axis names the
     POC and both value-area edges, each in its own line's colour - pushed in vah, poc, val
     order. The colours are read from DEFAULTS rather than written out here: what this is
     checking is that each tag wears its own level's colour, and a hex copied into the gate
     turns a palette decision into a second place that has to be edited to change it. */
  const bareD = drawing();
  drawFrvp(stubCtx(), bareD, pts, geom, { layer: 'under' });
  const bareTags = axisLevelsOf(bareD) || [];
  const bareOk = bareTags.length === 3
    && bareTags[0].color === DEFAULTS.vahColor
    && bareTags[1].color === DEFAULTS.pocColor
    && bareTags[2].color === DEFAULTS.valColor;
  if (bareOk) ok('a default profile tags all three levels, each in its own colour');
  else bad('a default profile tags all three levels, each in its own colour', JSON.stringify(bareTags));

  /* Checked against what the PAINTER computed, not against a second computation with a second
     row grid - a test that rebuilds the profile its own way is testing its own arithmetic. */
  const diag = globalThis.window.__frvpDiag;
  const prices = (tags || []).map((t) => t.price).sort((a, b) => a - b);
  if (prices.length === 3 && prices[0] === diag.val && prices[1] === diag.poc && prices[2] === diag.vah) {
    ok('the tags carry the value area and POC the painter drew');
  } else bad('the tags carry the value area and POC the painter drew',
    `${JSON.stringify(prices)} vs val ${diag.val} poc ${diag.poc} vah ${diag.vah}`);

  /* Each tag wears the colour of the line it labels, or the axis and the plot disagree. */
  const off = (tags || []).find((t) => ![DEFAULTS.vahColor, DEFAULTS.valColor, DEFAULTS.pocColor].includes(t.color));
  if (!off) ok('each tag wears the colour of the line it labels');
  else bad('each tag wears the colour of the line it labels', JSON.stringify(off));

  /* A level that is switched off must not be tagged. */
  const bare = drawing({ ...ALL, frvpShowVah: false, frvpShowVal: false });
  drawFrvp(stubCtx(), bare, pts, geom, { layer: 'under' });
  const one = axisLevelsOf(bare);
  if (one && one.length === 1) ok('a hidden level is not tagged');
  else bad('a hidden level is not tagged', JSON.stringify(one));

  /* ...and neither is a profile that painted nothing. */
  const gone = drawing(ALL);
  drawFrvp(stubCtx(), gone, [{ x: -900, y: 0 }, { x: -400, y: 0 }], geom, { layer: 'under' });
  if (!axisLevelsOf(gone)) ok('a profile scrolled off the plot tags nothing');
  else bad('a profile scrolled off the plot tags nothing', JSON.stringify(axisLevelsOf(gone)));
}

/* THE TWO PASSES MUST NOT BOTH PAINT THE SAME THING. Anything drawn in both is drawn twice, which
   on a translucent fill is a different colour from the one that was chosen. */
{
  const u = stubCtx();
  const o2 = stubCtx();
  const both = stubCtx();
  const geom = geomFor(0.4, { oiSeries, rekt });
  /* Checked with the histogram BEHIND, because that is the arrangement that has two populated
     passes to partition. The default draws in front - the shipped chart is a footprint and behind
     an opaque cluster box is invisible - and that arrangement is covered on its own below. */
  const behind = { frvpBehindPrice: true };
  drawFrvp(u, drawing(behind), pts, geom, { layer: 'under' });
  drawFrvp(o2, drawing(behind), pts, geom, { layer: 'over' });
  drawFrvp(both, drawing(behind), pts, geom, {});
  if (u.ops + o2.ops === both.ops) ok(`the passes partition the drawing (${u.ops} + ${o2.ops})`);
  else bad('the passes partition the drawing', `${u.ops} + ${o2.ops} != ${both.ops}`);
  if (u.ops > 0 && o2.ops > 0) ok('behind: both passes paint something');
  else bad('behind: both passes paint something', `under ${u.ops}, over ${o2.ops}`);
}

/* THE PIXEL CAP CAN ONLY EVER NARROW. If it could widen, "max" would be the wrong word on the
   control and a profile would grow when its ceiling was lowered. Measured off the diagnostic the
   painter leaves behind rather than inferred. */
{
  const geom = geomFor(0.4, { oiSeries, rekt });
  drawFrvp(stubCtx(), drawing(), pts, geom, {});
  const free = globalThis.window.__frvpDiag.maxW;
  drawFrvp(stubCtx(), drawing({ frvpMaxWidthOn: true, frvpMaxWidthPx: 60 }), pts, geom, {});
  const capped = globalThis.window.__frvpDiag.maxW;
  if (capped <= free && capped <= 60) ok(`the pixel cap only narrows (${free.toFixed(0)} -> ${capped.toFixed(0)})`);
  else bad('the pixel cap only narrows', `${free} -> ${capped}`);
}

/* EVERY TEXT TYPE SAYS SOMETHING DIFFERENT. Four options that render the same string are three
   dead controls wearing a dropdown. */
{
  const seen = new Map();
  for (const t of TEXT_TYPES) {
    const ctx = stubCtx();
    drawFrvp(ctx, drawing({ frvpShowValues: true, frvpTextType: t, frvpRowSize: 8 }),
      pts, geomFor(1.6, { oiSeries, rekt }), {});
    seen.set(t, ctx.texts.join('|'));
  }
  const distinct = new Set(seen.values()).size;
  if (distinct === TEXT_TYPES.length) ok('every text type prints a different reading');
  else bad('every text type prints a different reading', `${distinct} distinct of ${TEXT_TYPES.length}`);
}

/* ...and every candle type draws a different picture, for the same reason. */
{
  const shapes = new Set();
  for (const t of CANDLE_TYPES) {
    const ctx = stubCtx();
    drawFrvp(ctx, drawing({ frvpCandleType: t }), pts, geomFor(0.4, { oiSeries, rekt }), {});
    shapes.add(ctx.ops);
  }
  if (shapes.size >= 4) ok(`the candle types are ${shapes.size} different shapes`);
  else bad('the candle types are different shapes', `only ${shapes.size} distinct op counts`);
}

/* The two-column ladder must scale BOTH columns against the same maximum, or the picture it exists
   to give - how big each side was - compares two different rulers. */
{
  const vp = buildProfile(bars, 50, 68);
  const biggest = vp.rows.reduce((m, r) => Math.max(m, r.bidVol, r.askVol), 0);
  if (Math.abs(vp.maxSide - biggest) < 1e-6) ok('the ladder scales both columns against one maximum');
  else bad('the ladder scales both columns against one maximum', `${vp.maxSide} vs ${biggest}`);
}

/* A range-candle switch saved before the type existed still shows a candle. */
{
  const old = drawing({ frvpShowOhlc: true });
  if (optOf(old, 'candleType') === 'OHLC') ok('the old range-candle switch migrates to a candle type');
  else bad('the old range-candle switch migrates to a candle type', optOf(old, 'candleType'));
  if (optOf(drawing({ frvpShowOhlc: false }), 'candleType') === 'None') ok('...and off stays off');
  else bad('...and off stays off', optOf(drawing({ frvpShowOhlc: false }), 'candleType'));
}

/* The hovered chrome is its own path and has its own way of being wrong. */
{
  const ctx = stubCtx();
  drawFrvp(ctx, drawing(), pts, geomFor(0.4, { oiSeries, rekt }), { hovered: true });
  if (ctx.ops > 0) ok('draws: hovered chrome');
  else bad('draws: hovered chrome', 'painted nothing');
}

/* Values must actually print numbers, not just cost ops. */
{
  const ctx = stubCtx();
  drawFrvp(ctx, drawing({ frvpShowValues: true, frvpRowSize: 10 }), pts, geomFor(1.2, { oiSeries, rekt }), {});
  if (ctx.texts.some((t) => /^[\d.,]+[kMB]?$/.test(t))) ok('Values prints a volume on the rows');
  else bad('Values prints a volume on the rows', 'no numeric row label reached the canvas');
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

/* ------------------------------- 5. one geometry, three readers -------------
 *
 * The painter, the cluster text that must not print under the bars, and the hit test that decides
 * whether a click landed on the drawing all have to agree on where the histogram IS. They did not
 * once: the hit test worked its width out from widthPct alone and knew nothing about the pixel
 * cap, so with the cap on, a long range was grabbable well past the shape drawn in it. A geometry
 * computed in two places is two answers, and this is what catches the drift.
 */
{
  /* xOfTime, which histogramLayout needs and the paint geometry above does not carry. */
  const geomT = geomFor(0.4, {
    xOfTime: (ms) => 300 + ((ms - T0) / (T1 - T0)) * 480,
  });

  /* THE SHIPPED WIDTH IS THE SHARE AND NOTHING ELSE. The reference has no pixel cap and the
     default follows it (2026-10-02, one-to-one), so a full-width range is grabbable exactly as
     far as its bars reach. The cap is a switch, and turned on it must still bind. */
  const geomWide = geomFor(0.4, { xOfTime: (ms) => ((ms - T0) / (T1 - T0)) * 1180 });
  const layWide = histogramLayout(drawing(), geomWide);
  if (!layWide) {
    bad('the shipped width is the share, uncapped', 'no layout for a full-width range');
  } else {
    const share = 1180 * (DEFAULTS.widthPct / 100);
    const bandW = layWide.bx1 - layWide.bx0;
    if (!DEFAULTS.maxWidthOn && Math.abs(bandW - share) <= 1) {
      ok(`the shipped width is the share, uncapped (${Math.round(bandW)}px = ${Math.round(share)})`);
    } else {
      bad('the shipped width is the share, uncapped',
        `band ${bandW} vs share ${share}, cap on: ${DEFAULTS.maxWidthOn}`);
    }
  }
  const capped = drawing({ frvpMaxWidthOn: true, frvpMaxWidthPx: 60 });
  const layCap = histogramLayout(capped, geomWide);
  if (layCap && (layCap.bx1 - layCap.bx0) <= 60.5) {
    ok(`the pixel cap still binds when it is on (${Math.round(layCap.bx1 - layCap.bx0)}px of ${Math.round(1180 * (DEFAULTS.widthPct / 100))})`);
  } else {
    bad('the pixel cap still binds when it is on',
      layCap ? `band ${layCap.bx1 - layCap.bx0}` : 'no layout');
  }

  /* Everything the profile hides is inside the band the hit test offers: a rect outside it would
     be text suppressed where no bar is drawn, which is the fault this feature exists to remove. */
  const lay = histogramLayout(drawing(), geomT);
  const rects = occlusionRects(drawing(), geomT);
  if (!lay || !rects || !rects.length) {
    bad('the mask lies inside the histogram', `layout=${!!lay} rects=${rects ? rects.length : 0}`);
  } else {
    const stray = rects.find((r) => r.x0 < lay.bx0 - 0.5 || r.x1 > lay.bx1 + 0.5
      || r.y0 < lay.by0 - 0.5 || r.y1 > lay.by1 + 0.5);
    if (!stray) ok(`every one of the ${rects.length} masked rows is inside the histogram`);
    else bad('the mask lies inside the histogram', JSON.stringify(stray));
  }

  /* A row's rect is its OWN length. If the mask were the bounding box, every row would be the
     widest one - and a column of numbers beside a short row would be blanked for nothing. */
  if (rects && rects.length > 2) {
    const widths = rects.map((r) => r.x1 - r.x0);
    const spread = Math.max(...widths) - Math.min(...widths);
    if (spread > 1) ok("the mask follows each row's own length, not the bounding box");
    else bad("the mask follows each row's own length", `every row is ${widths[0]}px wide`);
  }

  /* Behind price, the cells are painted OVER the profile, so it hides nothing. */
  const behind = occlusionRects(drawing({ frvpBehindPrice: true }), geomT);
  if (behind === null) ok('a profile behind price masks nothing');
  else bad('a profile behind price masks nothing', `${behind.length} rects`);

  /* ...and with the histogram switched off there is no shape to hide behind. */
  const noShape = occlusionRects(drawing({ frvpShowProfile: false }), geomT);
  if (noShape === null) ok('a profile with no histogram masks nothing');
  else bad('a profile with no histogram masks nothing', `${noShape.length} rects`);

  /* The overlap test itself: a band clear of every rect must survive, one across a rect must not.
     This is what stands between "the number is absent" and "the number is absent for no reason". */
  if (rects && rects.length) {
    const r0 = rects.reduce((a, b) => ((b.x1 - b.x0) > (a.x1 - a.x0) ? b : a));
    const midY = (r0.y0 + r0.y1) / 2;
    const hit = frvpCovers(rects, r0.x0 + 1, r0.x1 - 1, midY - 1, midY + 1);
    const miss = frvpCovers(rects, r0.x1 + 40, r0.x1 + 80, midY - 1, midY + 1);
    if (hit && !miss) ok('the cover test hits the bar and clears the chart beside it');
    else bad('the cover test hits the bar and clears the chart beside it', `hit=${hit} miss=${miss}`);
  }
}

/* ------------------------- 6. no fade that a cluster cell can colour ---------
 *
 * The single fault that made this tool look broken was translucency. A row drawn at part opacity
 * takes its colour from whatever it crosses, and this chart's cells are opaque - so the same row
 * came out steel over bare chart and a pale wash where it met a cluster box, and a silhouette
 * that changes colour along its own length reads as a rendering fault rather than as a profile.
 *
 * It was fixed three times, because it comes back by three different routes: the row colours
 * themselves, the gradient's stops, and the delta mode's dim for rows outside the value area.
 * The rule is one rule - a fade is a change of TONE, mixed toward the ground, never a change of
 * alpha - and these are the three places it has to hold.
 */
{
  const alphaOf = (hex) => {
    const h = String(hex).replace('#', '');
    return h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  };
  const ROW_FILLS = ['upColor', 'downColor', 'vaUpColor', 'vaDownColor', 'pocColor'];
  const sheer = ROW_FILLS.filter((k) => alphaOf(DEFAULTS[k]) < 1);
  if (!sheer.length) ok('every shipped row colour is opaque');
  else bad('every shipped row colour is opaque', sheer.map((k) => `${k}=${DEFAULTS[k]}`).join(' '));

  /* ...and the light-ground pair, which is a second set of defaults nobody looks at. */
  const savedBg = PALETTE.bg;
  PALETTE.bg = '#ffffff';
  const sheerLight = ROW_FILLS.filter((k) => alphaOf(optOf(drawing(), k)) < 1);
  PALETTE.bg = savedBg;
  if (!sheerLight.length) ok('...on a light ground too');
  else bad('...on a light ground too', sheerLight.join(' '));

  /* The two computed fades, read off the source: a gradient stop or a delta dim written as an
     alpha is the fault returning, and it is invisible in any render taken over bare chart. */
  const src = readFileSync(join(here, '..', 'web', 'lib', 'frvp.js'), 'utf8');
  const rowBlock = src.slice(src.indexOf('---- rows ----'), src.indexOf('if (!over) return;'));
  const fade = /globalAlpha\s*=\s*dim\s*\*\s*(?:0?\.\d+|\()/.exec(rowBlock);
  if (!fade) ok('no row is painted through a partial alpha');
  else bad('no row is painted through a partial alpha', fade[0]);

  const grad = src.slice(src.indexOf('function barPaint'), src.indexOf('function mixHex'));
  /* A stop written `rgba(col)` is the colour at full strength and is fine; `rgba(col, 0.12)` is
     the fade. The comma is the whole difference, so it is the comma the pattern looks for. */
  const faded = /addColorStop\([^)]*rgba\(\s*col\s*,/.exec(grad);
  if (!faded && /rampStop\(/.test(grad)) ok('the gradient ramps through tone, not opacity');
  else bad('the gradient ramps through tone, not opacity', faded ? faded[0] : 'no rampStop in barPaint');
}

/* ------------------ 7. the range's bars, found rather than scanned ----------
 *
 * Both the painter and the mask used to cut their range out of the loaded window with a filter -
 * a scan of every bar on the machine and a fresh array, per profile, per frame, thrown away
 * unread on every frame that hit the profile cache. Bars are time-ordered, so it is a bisection;
 * measured over a 5,760-bar window that took one call from 0.19ms to 0.02ms.
 *
 * A bisection is also exactly the shape that goes wrong by one at the ends, and silently: the
 * profile would simply be built over a range one bar short. So the bounds are checked against the
 * filter they replaced, at every edge that matters - the first bar, the last bar, a single bar, a
 * range that starts before the data, and one that ends after it.
 */
{
  const wide = Array.from({ length: 20 }, (_, i) => ({
    timeStart: 1000 + i * 100, timeEnd: 1100 + i * 100,
    low: 1, high: 2, open: 1, close: 2, volume: 2,
    cells: [{ price: 1, bidVol: 1, askVol: 1, trades: 1 }],
  }));
  /* Time spread wide enough that even a one-bar range clears the too-narrow guard, or that guard
     gets mistaken for an index fault - which is exactly what it did the first time this was run. */
  const gW = {
    plotW: 4000, priceH: 100, tickSize: 1, tfMs: 100,
    yOf: (p) => p * 10, bars: wide, allBars: wide, xOfTime: (t) => (t - 1000) * 1.5,
  };
  const EDGES = [[1000, 1900], [1000, 1050], [1850, 1900], [1050, 1250],
    [0, 999], [1901, 5000], [900, 1150]];
  let off = 0;
  for (const [a, b] of EDGES) {
    const want = wide.filter((x) => x.timeStart >= a && x.timeStart <= b).length > 0;
    const got = !!histogramLayout({ id: 'e', type: 'frvp', points: [{ t: a, price: 0 }, { t: b, price: 0 }] }, gW);
    if (want === got) continue;
    bad(`the range's bars are found at [${a},${b}]`, `filter says ${want}, bisection says ${got}`);
    off++;
  }
  if (!off) ok(`the range's bars are found, not scanned, at all ${EDGES.length} edges`);

  /* And the profile is built ONCE for a range, not once per reader: the mask, the hit test and
     the painter all ask, and on a cache hit none of them may pay for a build. */
  const geomT = geomFor(0.4, { xOfTime: (ms) => 300 + ((ms - T0) / (T1 - T0)) * 480 });
  histogramLayout(drawing(), geomT);
  const before = profileBuilds();
  for (let i = 0; i < 25; i++) histogramLayout(drawing(), geomT);
  const built = profileBuilds() - before;
  if (built === 0) ok('twenty-five more asks about the same range build nothing');
  else bad('twenty-five more asks about the same range build nothing', `${built} builds`);
}

/* ------------- 8. the developing pair is built forward, not from scratch ----
 *
 * Where the POC and the value area STOOD at each bar is an accumulation, so it was written as
 * one: fold a bar in, take the value area, repeat. Correct, and rebuilt from bar zero on every
 * call - and the caller keyed it on the live bar's volume, so "every call" meant every tape
 * update. Over a range of fifteen hundred bars that is 67ms, four dropped frames, per profile,
 * per tick, behind a switch one click away in the Style tab.
 *
 * The settled prefix is paid for once now and the forming bar is folded into a copy. That is a
 * cache with four ways to be wrong - a range that grew, one that shrank, one that moved, and a
 * grid or percentage that changed underneath it - and every one of them shows up as a series
 * that is quietly a few bars stale rather than as anything that looks broken. So each is checked
 * against a full rebuild, which is the only definition of the right answer there is.
 */
{
  const mk = (n, shift = 0) => Array.from({ length: n }, (_, i) => ({
    ...bars[i % bars.length],
    timeStart: T0 + shift + i * 900_000,
    timeEnd: T0 + shift + (i + 1) * 900_000,
  }));
  const same = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v.poc, b[i].poc)
    && Object.is(v.vah, b[i].vah) && Object.is(v.val, b[i].val));
  /* The reference: the same fold, written out here, so what the cache is checked against is a
     plain accumulation and not another copy of the thing being tested. */
  const full = (list, step, pct) => {
    const acc = new Map();
    return list.map((bar) => {
      for (const c of bar.cells) {
        const pr = Math.floor(c.price / step) * step;
        acc.set(pr, (acc.get(pr) || 0) + c.bidVol + c.askVol);
      }
      const rows = [...acc.entries()].sort((a, b) => b[0] - a[0])
        .map(([price, total]) => ({ price, total }));
      const va = valueAreaOf(rows, pct / 100);
      return { poc: va.poc, vah: va.vah + step, val: va.val };
    });
  };

  let drift = 0;
  for (let n = 1; n <= 24; n++) {
    if (same(developingSeries(mk(n), 40, 68, 'gate-grow'), full(mk(n), 40, 68))) continue;
    bad('bars arriving one at a time extend the series', `wrong at ${n} bars`);
    drift++;
    break;
  }
  if (!drift) ok('bars arriving one at a time extend the series, exactly');

  const CASES = [
    ['a finer row grid', () => developingSeries(mk(24), 10, 68, 'gate-inv'), () => full(mk(24), 10, 68)],
    ['a different value area', () => developingSeries(mk(24), 10, 80, 'gate-inv'), () => full(mk(24), 10, 80)],
    ['a range that shrank', () => developingSeries(mk(9), 10, 80, 'gate-inv'), () => full(mk(9), 10, 80)],
    ['a range that moved', () => developingSeries(mk(24, 7e6), 10, 80, 'gate-inv'), () => full(mk(24, 7e6), 10, 80)],
  ];
  developingSeries(mk(24), 40, 68, 'gate-inv');   // prime it, so each case really is a change
  let stale = 0;
  for (const [label, got, want] of CASES) {
    if (same(got(), want())) continue;
    bad(`${label} rebuilds the developing pair`, 'the cached prefix was extended instead');
    stale++;
  }
  if (!stale) ok(`all ${CASES.length} ways the cached prefix can go stale rebuild it`);
}

/* ------------- 9. a stored row count survives the default changing --------
 *
 * The shipped layout changed twice (Automatic, then Ticks Per Row - the owner's TradingView
 * Inputs, 21z.50). A profile drawn in the
 * first build stored only a NUMBER - no layout, because there was only one - so without a
 * migration it would come back reading its rows off the range and quietly ignoring the number
 * somebody typed. A migration that drops the setting it is migrating is not a migration.
 */
{
  const MIG = [
    ['a first-build row count', { frvpRows: 90 }, 'Number Of Rows', 90],
    ['a first-build ticks-per-row', { frvpTicksPerRow: 4, frvpRowsLayout: 'Ticks per row' }, 'Ticks Per Row', 4],
    ['a profile that named its layout', { frvpRowsLayout: 'Number Of Rows', frvpRowSize: 40 }, 'Number Of Rows', 40],
    ['a profile with nothing stored', {}, DEFAULTS.rowsLayout, DEFAULTS.rowSize],
  ];
  let wrong = 0;
  for (const [label, extra, wantLayout, wantSize] of MIG) {
    const d = drawing(extra);
    const gotL = optOf(d, 'rowsLayout');
    const gotS = optOf(d, 'rowSize');
    if (gotL === wantLayout && gotS === wantSize) continue;
    bad(`${label} keeps what it stored`, `layout ${gotL} size ${gotS}, wanted ${wantLayout} ${wantSize}`);
    wrong++;
  }
  if (!wrong) ok(`all ${MIG.length} stored row settings survive the shipped layout changing`);
}

/* ------------------- 10. every mark lands on the device grid ---------------
 *
 * A rectangle at a fractional coordinate is resampled across two columns of pixels, and a shape
 * whose every edge is a two-pixel gradient reads soft next to a footprint whose cells are
 * carefully snapped. draw.js does this seventeen times and frvp.js did it zero times, which is
 * most of what "cheap" meant: not a colour, not a shape, just everything being drawn one notch
 * blurrier than the thing beside it.
 *
 * Measured on a real canvas the answer is a blend fraction, and it is zero at every ratio from 1
 * to 2 - but a gate that needs a rasteriser is a gate that gets skipped. This one intercepts the
 * COORDINATES instead: at a ratio of 1.5 every fill and every baseline must land on a whole
 * device pixel, which is a multiple of 2/3 of a CSS one. Anything that does not is a mark that
 * will be drawn soft, named by the value that made it.
 */
{
  const DPR = 1.5;
  const offGrid = [];
  const onGrid = (v) => !Number.isFinite(v) || Math.abs(v * DPR - Math.round(v * DPR)) < 1e-6;
  const watch = stubCtx();
  const check2 = (label, ...vals) => {
    for (const v of vals) if (!onGrid(v)) offGrid.push(`${label}(${vals.map((n) => (typeof n === 'number' ? n.toFixed(3) : n)).join(', ')})`);
  };
  watch.fillRect = (...a) => { check2('fillRect', ...a); watch.ops++; };
  watch.fillText = (t, x, y) => { check2('fillText', x, y); watch.texts.push(String(t)); watch.ops++; };

  /* Everything ON at once, so the check reaches the parts a default profile never paints. */
  const loud = drawing({
    frvpShowValues: true, frvpShowInfo: true, frvpShowVah: true, frvpShowVal: true,
    frvpShowDevPoc: true, frvpShowDevVa: true, frvpCandleType: 'Color Candle',
    frvpHistogramBox: '#ffffff10', frvpBorderColor: '#3a4152',
  });
  const gGrid = geomFor(0.4, {
    dpr: DPR, crisp: true, oiSeries, rekt,
    cursor: { x: 320, y: 260 },
  });
  for (const layer of ['under', 'over']) drawFrvp(watch, loud, pts, gGrid, { layer, selected: true });

  if (!offGrid.length) ok(`every fill and every baseline lands on a whole device pixel at ${DPR}x`);
  else bad('every fill and every baseline lands on a whole device pixel', `${offGrid.length}, e.g. ${offGrid.slice(0, 3).join('  ')}`);

  /* ...and the OTHER half of the bargain: while the viewport is moving nothing snaps, because
     quantising a drag is what makes a pan advance in visible steps. A gate that only checked the
     still frame would happily pass an implementation that had frozen the moving one too. */
  const moving = [];
  const watch2 = stubCtx();
  watch2.fillRect = (...a) => {
    for (const v of a) if (Number.isFinite(v) && Math.abs(v * DPR - Math.round(v * DPR)) > 1e-6) moving.push(v);
    watch2.ops++;
  };
  for (const layer of ['under', 'over']) {
    drawFrvp(watch2, loud, pts, geomFor(0.4, { dpr: DPR, crisp: false, oiSeries, rekt }), { layer });
  }
  if (moving.length) ok('while the viewport moves the profile keeps its sub-pixel positions');
  else bad('while the viewport moves the profile keeps its sub-pixel positions', 'everything snapped mid-gesture');
}

console.log('');
if (fails.length) {
  console.log(`verify:frvp FAILED - ${fails.length} problem(s)`);
  process.exit(1);
}
console.log('verify:frvp ok - every setting has a door, the grid is the instrument\'s, every mode draws');
