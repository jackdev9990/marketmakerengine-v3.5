/* THE FIXED-RANGE PROFILE: where volume traded between two candles.
 *
 * This is the engine and the painter. The drawing layer owns two anchors and a settings window;
 * everything about what the profile IS lives here, so there is one implementation and the tool,
 * the dialog and any future session profile all read the same maths.
 *
 * WHOSE TOOL THIS IS.  TradingView's, one to one - the owner's order, 2026-10-03: "Rebuild the
 * Fixed Range Volume Profile so it behaves and looks like TradingView's." The profile is NOT a
 * rectangle. It is a TIME RANGE:
 *
 *   1. THE ANCHORS ARE CANDLES, not pixels and not prices.  Each anchor is a candle's opening
 *      stamp. Where inside the candle the click landed - and at what height - is deliberately
 *      thrown away. Panning, zooming and resizing cannot move the profile off its candles because
 *      nothing pixel-shaped is stored. A click between candles takes the candle it landed in; a
 *      click past the ends clamps to the first or last loaded candle; an anchor is never in empty
 *      space or in the future.
 *
 *   2. THE VERTICAL EXTENT IS THE RANGE'S OWN.  Top = the highest high of the candles between the
 *      anchors, bottom = their lowest low, recomputed whenever those candles change - including
 *      the live candle, so a violent move on a range that ends at the right edge stretches the
 *      profile in real time. There is no manual height and no rectangle to resize; the 2026-10-02
 *      corner-box experiment (`frvpBoxV2`) is superseded by this and gone.
 *
 *   3. THE ROW GRID IS THE REFERENCE'S.  "Number of Rows" (the shipped layout, 24 of them -
 *      TradingView's own default) cuts the range's high-to-low span into that many equal rows.
 *      "Ticks Per Row" makes every row N of the venue's own ticks, aligned to the tick grid, for
 *      the installs that run 500 x $0.1 = $50 rows. "Automatic" stays ours: one row per tick of
 *      the chart's own grid.
 *
 *   4. THE VOLUME IS THE RANGE'S, ALL OF IT.  Rows are built from every bar between the anchors -
 *      the whole loaded window, not the visible slice - and each bar's volume is spread across
 *      the price levels it actually traded (the footprint's per-price cells; an OHLCV spread
 *      where a venue publishes no footprint), never dumped into one row at the close. The sum of
 *      the rows equals the sum of the candles' volume, and a debug check below says both numbers
 *      aloud so the claim is never taken on faith. Bar lengths are normalised against the largest
 *      row in THIS profile only.
 *
 * WHAT THE PICTURE LOOKS LIKE is the owner's pinned reference, sampled off his own TradingView
 * (2026-10-02): the value area a crimson-and-amber pair with the same two hues dropped dark for
 * the tails, up over down from the row's origin (the overlap), POC red, VAH/VAL solid blue, the
 * range's slate tint under everything, rows OPAQUE with proportional gaps. Bars grow from the
 * START anchor toward the right (placement) at up to Width % (70, the reference's proportion) of
 * the anchor distance. The clutter is gone: no numbers on the bars by default, no boxed label -
 * POC, VAH and VAL speak on the price axis, and the exact numbers live in the hover tooltip.
 *
 * WHAT A PROFILE HAS TO GET RIGHT, AND WHAT THE FIRST BUILD GOT WRONG (kept from the earlier
 * passes, because those lessons are why this one is shaped like it is):
 *
 *   - THE ROW HEIGHT IS THE INSTRUMENT'S, NOT THE SCREEN'S. The first build chose its row count
 *     from pixels, so the same range drew a different profile at every zoom. Rows here follow the
 *     price grid (whichever layout is chosen), and pixels only ever COARSEN.
 *
 *   - THE PROFILE IS A SHAPE, SO IT MUST NOT COMPETE WITH PRICE - and on a chart whose footprint
 *     cells are opaque, a translucent bar takes its colour from whatever it crosses. Every fill
 *     here is opaque; "lighter outside the value area" is carried by the tail hues, not by alpha.
 *
 *   - POC AND THE VALUE AREA ARE THE READING. Not decoration on it.
 *
 * WHAT THE VALUE AREA IS, once: the price range containing N% of the profile's volume (70 here -
 * TradingView's number), grown from the POC row by repeatedly taking the larger neighbour.
 */

import {
  PALETTE, short, full as fullNum, DASH_PATTERNS, snapTo, deviceRatio, crispStroke,
} from './draw.js';
import { aggregateCells, valueAreaOf } from './profile.js';
import { stamp, displayZone } from './timefmt.js';
import { maxOf } from './extent.js';

/* TradingView's own words, so the dropdown reads the way the reference's does. The fourth volume
   mode is ours: the reference cannot split a row by AGGRESSOR because it has no footprint under
   it, and that split is the whole reason this product exists. */
/* THREE LAYOUTS, and the first two are the reference's.
 *
 * TradingView keeps the row COUNT constant ("Number of Rows", 24 by default) and lets the height
 * follow the range; "Ticks Per Row" pins the height to the venue's tick and lets the count follow.
 * Automatic is Exocharts' model - one row per tick of the chart's own grid, the finest honest
 * answer on a chart that draws those very cells - kept for the installs that ran it. The SHIPPED
 * layout is Number of Rows: a fresh profile now comes out the reference's shape with no settings
 * visit at all. */
export const ROW_LAYOUTS = ['Number Of Rows', 'Ticks Per Row', 'Automatic'];

/* The fifth is the desktop app's literal wording for its bid-ask profile - "divides the volume
   profile into 2 columns where one shows the amount of bids and the other asks" - which is a
   different picture from the stacked split, not the same one described loosely. */
export const VOLUME_MODES = ['Up/Down', 'Total', 'Delta', 'Bid-Ask', 'Bid-Ask Ladder'];
export const PLACEMENTS = ['Left', 'Right'];
export const LINE_STYLES = ['Solid', 'Dashed', 'Dotted'];
/* WHAT the number on a row says. The desktop app calls this Text type and offers exactly these;
   whether a number appears at all is the drawing reference's separate "Values" switch, so the two
   controls are one decision each rather than two halves of the same one. */
export const TEXT_TYPES = ['Volume', 'Delta', 'Bid-Ask', 'Imbalance'];
/* The desktop app's Candle type, for the range's own summary candle. */
export const CANDLE_TYPES = ['None', 'Color Candle', 'Color Box', 'Bordered Candle', 'OHLC', 'OC'];

/* THE FLOOR IS THE THINNEST ROW THAT IS STILL A ROW, and it is TWO device-independent pixels.
   The painter drops the inter-row rule below six pixels, so a fine profile is drawn SOLID and a
   solid fine profile is exactly the silhouette every desktop tool draws. */
const MIN_ROW_PX = 2;
/* A hard ceiling on buckets, so a pathological tick on a long range cannot spend a frame. Five
   hundred two-pixel rows is a thousand pixels, which is taller than any pane this ships in - so
   the ceiling binds on cost, never on the picture. */
const MAX_ROWS = 500;
/* The plot's top band, owned by the chart legend. */
const LEGEND_H = 50;
/* THE SMALLEST RANGE IS TWO CANDLES. One candle is not a range; TradingView will not draw a
   one-bar profile either, and the clamp in snapFrvpPoints holds every gesture to at least a
   two-candle span. */
export const FRVP_MIN_BARS = 2;

export const DEFAULTS = {
  /* ---- Inputs ---- */
  /* NUMBER OF ROWS IS THE SHIPPED LAYOUT, and 24 is the reference's own number. Owner,
     2026-10-03: the profile must come out looking right "with no tuning" - his TradingView runs
     Row Size 24 on Number of Rows, so that is what a fresh profile here runs. Ticks Per Row (his
     other install habit, 500 venue ticks) is one dropdown stop away and still counted in the
     venue's own unit. */
  rowsLayout: 'Number Of Rows',
  /* ONE FIELD, and it means whatever the layout above says it means - a row COUNT under Number
     Of Rows, venue ticks under Ticks Per Row. 24 is TradingView's row-count default. */
  rowSize: 24,
  /* UP/DOWN, the reference's own split - each row carries its up volume and its down volume from
   * the row's origin, the overlap, so the balance flips row by row. */
  volume: 'Up/Down',
  vaPct: 70,
  /* THE LEVELS END WHERE THE RANGE ENDS - TradingView's own default. One click runs them out to
     the plot edge for the standard-deviation read. */
  extendRight: false,

  /* ---- Style ---- */
  showProfile: true,
  showValues: false,
  valuesColor: '#9598a1',
  /* SEVENTY PER CENT OF THE ANCHOR DISTANCE - the reference's proportion. It shipped at 30% of
     the box, which read at arm's length as a profile with too little volume in it: the widest
     bar could only ever reach a third of the way across the range the profile was describing.
     Width is a share of the FULL span between the two anchors (clamped to what is on screen),
     so two profiles stay comparable. */
  widthPct: 70,
  placement: 'Left',
  /* THE PALETTE IS THE REFERENCE'S, PIXEL FOR PIXEL (2026-10-02, sampled off the owner's own
   * screenshot, kept verbatim): the value area a crimson-and-amber pair, the tails the same two
   * hues dropped to near-dark - up volume RED (drawn on top), down volume ORANGE beneath it, the
   * two overlapping from the row's origin so every row reads as red out to the shorter side and
   * orange on to the longer.
   *
   * THESE ARE OPAQUE, and that is the correction that matters most. Both references draw
   * translucent rows over CANDLES; this chart draws opaque footprint cells, and a translucent
   * bar takes its colour from whatever it crosses - the silhouette changed colour along its own
   * length and read as a rendering fault. Opaque, the shape is the same shape everywhere. The
   * tails' "lighter, more transparent" look the reference gets from alpha is carried here by the
   * darker tail hues - same read on this ground, none of the fault. */
  upColor: '#6b2a30',
  downColor: '#5c4a1a',
  vaUpColor: '#cd333c',
  vaDownColor: '#dc8616',
  /* THE LEVEL LINES: plain blue for the value-area edges, red for the POC - the owner's words,
   * "value area low, value area high, plain blue; POC line color, red, by default". Solid, 1px,
   * because his are; the names default OFF - "it should just be lines". */
  showVah: true,
  vahColor: '#3163d9',
  vahStyle: 'Solid',
  vahWidth: 1,
  showVal: true,
  valColor: '#3163d9',
  valStyle: 'Solid',
  valWidth: 1,
  levelNames: false,
  showPoc: true,
  pocColor: '#e13c4a',
  pocStyle: 'Solid',
  pocWidth: 1,
  showDevPoc: false,
  devPocColor: '#7ea3c9',
  devPocStyle: 'Solid',
  showDevVa: false,
  devVaColor: '#4a6d99',
  devVaStyle: 'Solid',
  /* THE BOX IS THE TOOL'S SURFACE: the range's slate tint, under the rows, over the whole span
     the two anchors describe - the reference's panel, which is what says "this is the range"
     while the handles and their lines are hidden at rest. */
  histogramBox: '#2e3d554d',

  /* ---- Info label (the reference's "Show Info, Background") ---- */
  /* OFF NOW (2026-10-03): "remove the clutter and the boxed or heavy text on the profile." The
     numbers did not stop existing - they moved to the HOVER TOOLTIP, which carries the range's
     volume, delta, POC/VAH/VAL, the OI change and the liquidation totals in the app's native
     card. The panel itself stays one switch away for whoever wants it parked on the chart. */
  showInfo: false,
  infoBackground: true,
  infoColor: '#222634',

  /* ---- The desktop app's rows ---- */
  borderColor: '#00000000',
  dashCustom: false,
  dashDefined: 'Dashed',
  textType: 'Volume',
  candleType: 'None',
  removeMargin: false,
  maxWidthOn: false,
  maxWidthPx: 250,

  /* WHERE THE HISTOGRAM SITS IN THE STACK. In front, because cluster boxes are opaque and a
     profile underneath them is invisible. */
  behindPrice: false,

  /* ---- Ours, beyond either reference ---- */
  gradient: false,
  rotateGradient: false,
  tipGradient: false,
  pocBorder: false,
  pocFullSpan: false,
  rawPoc: false,
  showVa: true,
};

/* THE GROUND THIS IS DRAWN ON IS NOT ALWAYS DARK.
 *
 * Eleven backgrounds ship and four of them are light. These are the defaults for a LIGHT ground,
 * and only for the keys whose dark value genuinely fails there. A colour the user has actually
 * chosen is never touched.
 */
const LIGHT_DEFAULTS = {
  /* The same four-step red/orange idea, run the other way: on white the tails have to be LIGHTER
     than the value area, or the quiet rows are the loudest thing on the chart. Opaque here too,
     for the same reason - a light-ground chart has opaque cluster cells on it as well. */
  upColor: '#e0b183',
  downColor: '#dda49e',
  vaUpColor: '#c8862f',
  vaDownColor: '#c0463e',
  pocColor: '#8f2f2f',
};

/* Two of them are not a light/dark pair at all - they are FURNITURE, and the product already
   derives its furniture from whatever ground is loaded. */
const THEMED = {
  infoColor: () => rgbaHex(PALETTE.panel2 || PALETTE.panel || '#222634', 1),
  valuesColor: () => PALETTE.inkDim || '#9598a1',
};

/** '#rrggbb' plus an alpha, as the 8-digit hex the rest of this module speaks. */
function rgbaHex(hex, a) {
  const h = String(hex).replace('#', '').slice(0, 6);
  return '#' + h + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
}

/** Whether this profile's histogram belongs under the candles. Read by the drawing layer, which
    decides which pass a drawing appears in before it knows anything else about it. */
export const drawsUnderPrice = (d) => optOf(d, 'behindPrice') !== false;

/** True when the chart is drawn on a light ground; perceptual, because green carries the weight. */
function lightGround() {
  const h = String(PALETTE.bg || '#131722').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  if (!Number.isFinite(n)) return false;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 >= 0.5;
}

/* THE RIGHT-GUTTER PROFILE WEARS THE SAME FOUR COLOURS (21z.64).
 *
 * The auto (visible-range) profile in the right gutter is drawn by draw.js, which cannot import
 * this file - this file imports draw.js. But the owner reads both profiles as ONE THING, so the
 * gutter reads these values through this helper and a future re-tune moves both. */
export function sideProfilePalette() {
  const src = lightGround() ? LIGHT_DEFAULTS : DEFAULTS;
  return { up: src.upColor, down: src.downColor, vaUp: src.vaUpColor, vaDown: src.vaDownColor };
}

/* The first build's names, so a profile drawn before this one does not silently reset. */
const RENAMED = {
  frvpBarType: (v, out) => {
    out.volume = v === 'Volume' ? 'Total' : v === 'Delta' ? 'Delta' : 'Bid-Ask';
  },
  /* A STORED ROW COUNT CARRIES ITS LAYOUT WITH IT. Someone who typed a number meant the number. */
  frvpRows: (v, out) => { out.rowSize = v; out.rowsLayout = 'Number Of Rows'; },
  frvpTicksPerRow: (v, out) => { out.rowSize = v; out.rowsLayout = 'Ticks Per Row'; },
  frvpShowStats: (v, out) => { out.showInfo = v; },
  frvpVaLine: (v, out) => { out.showVah = v; out.showVal = v; },
  frvpShowOhlc: (v, out) => { out.candleType = v ? 'OHLC' : 'None'; },
};

const LEGACY_VALUES = {
  rowsLayout: { 'Number of rows': 'Number Of Rows', 'Ticks per row': 'Ticks Per Row' },
};

/** Read one setting off a drawing, falling back to the default. Stored keys are `frvp`-prefixed. */
export function optOf(d, k) {
  const v = d['frvp' + k[0].toUpperCase() + k.slice(1)];
  if (v !== undefined && v !== null) return (LEGACY_VALUES[k] && LEGACY_VALUES[k][v]) || v;
  for (const [oldKey, map] of Object.entries(RENAMED)) {
    if (d[oldKey] === undefined || d[oldKey] === null) continue;
    const out = {};
    map(d[oldKey], out);
    if (out[k] !== undefined) {
      if (k === 'rowSize' && oldKey === 'frvpRows' && d.frvpRowsLayout === 'Ticks per row') continue;
      return out[k];
    }
  }
  if (THEMED[k]) return THEMED[k]();
  if (lightGround() && LIGHT_DEFAULTS[k] !== undefined) return LIGHT_DEFAULTS[k];
  return DEFAULTS[k];
}

/* ------------------------------------------------------------ the anchors */

/** Index of the bar whose slot contains `t` (the last bar opening at or before it), clamped to
    the window. The CANDLE a click between candles belongs to. */
function barIndexContaining(bars, t) {
  let lo = 0;
  let hi = bars.length - 1;
  if (t <= bars[0].timeStart) return 0;
  if (t >= bars[hi].timeStart) return hi;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (bars[m].timeStart <= t) lo = m;
    else hi = m - 1;
  }
  return lo;
}

/**
 * Snap two anchors to CANDLES - the whole of the new model's placement physics in one function.
 *
 * Each anchor's time becomes the opening stamp of the bar its slot contains; a time past either
 * end of the loaded window clamps to the first or last bar, so an anchor can never sit in empty
 * space or in the future. The two are then held at least FRVP_MIN_BARS apart, pushed along the
 * drag's own direction (the second anchor gives way from the first). Order is free - the painter
 * reads min/max - so "dragging one past the other" needs no swap ceremony: the indices simply
 * cross and the range stays two candles wide at the crossing.
 *
 * Returns the snapped points ALWAYS (a new array when anything moved, the input when nothing
 * did, so callers can cheaply tell whether to persist). Prices ride along untouched - they are
 * storage-shape only now; nothing reads them for extent.
 */
export function snapFrvpPoints(points, bars) {
  if (!points || points.length < 2) return points;
  if (!bars || bars.length < FRVP_MIN_BARS) return points;
  const last = bars.length - 1;
  let a = Math.max(0, Math.min(last, barIndexContaining(bars, Number(points[0].t))));
  let b = Math.max(0, Math.min(last, barIndexContaining(bars, Number(points[1].t))));
  const gap = FRVP_MIN_BARS - 1;
  if (b - a < gap) {
    /* Push B, because B is the anchor the hand was carrying in every gesture that lands here
       (dragging B; or dragging A, which is handled by the caller swapping roles). */
    b = Math.min(last, a + gap);
    if (b - a < gap) a = Math.max(0, b - gap);
  }
  const tA = bars[a].timeStart;
  const tB = bars[b].timeStart;
  if (tA === points[0].t && tB === points[1].t) return points;
  return [{ ...points[0], t: tA }, { ...points[1], t: tB }];
}

/* ------------------------------------------------------------------ colour */

/** Split '#rrggbb' or '#rrggbbaa' into its channels; alpha defaults to 1. */
function rgba(hex, mul = 1) {
  const h = String(hex || '#888888').replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(s.slice(0, 6), 16);
  const a = s.length >= 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a * mul))})`;
}
const isVisible = (hex) => {
  const h = String(hex || '').replace('#', '');
  return !!h && !(h.length >= 8 && parseInt(h.slice(6, 8), 16) === 0);
};

/**
 * The row fill. Flat by default, because that is what the reference draws; the Exocharts gradient
 * triple is still here for anyone who wants their profile to look like their desktop app. The
 * ramp runs through TONE, never through alpha - a translucent bar takes its colour from whatever
 * it crosses, which is the fault the flat rows were cured of.
 */
function barPaint(ctx, col, x0, x1, y0, y1, o) {
  if (!o.gradient) return rgba(col);
  const g = o.rotateGradient
    ? ctx.createLinearGradient(0, y0, 0, y1)
    : ctx.createLinearGradient(x0, 0, x1, 0);
  if (o.tipGradient) {
    g.addColorStop(0, rampStop(col, 0.12));
    g.addColorStop(0.6, rampStop(col, 0.3));
    g.addColorStop(1, rgba(col));
  } else {
    g.addColorStop(0, rampStop(col, 0.22));
    g.addColorStop(1, rgba(col));
  }
  return g;
}

/** The colour mixed `f` of the way from the chart's ground toward itself, as HEX. */
function mixHex(hex, f) {
  const h = String(hex || '#888888').replace('#', '');
  const src = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(src.slice(0, 6), 16);
  const bg = parseInt(String(PALETTE.bg || '#131722').replace('#', '').slice(0, 6), 16);
  const ch = (sh) => Math.round((((n >> sh) & 255) * f) + (((bg >> sh) & 255) * (1 - f)));
  const hx = (v) => v.toString(16).padStart(2, '0');
  return '#' + hx(ch(16)) + hx(ch(8)) + hx(ch(0)) + (src.length >= 8 ? src.slice(6, 8) : '');
}

/** One stop on a bar's ramp: the colour mixed toward the ground, OPAQUE. */
function rampStop(hex, f) {
  const h = String(hex || '#888888').replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(s.slice(0, 6), 16);
  const a = s.length >= 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1;
  const bg = parseInt(String(PALETTE.bg || '#131722').replace('#', '').slice(0, 6), 16);
  const ch = (sh) => Math.round((((n >> sh) & 255) * f) + (((bg >> sh) & 255) * (1 - f)));
  return `rgba(${ch(16)},${ch(8)},${ch(0)},${a})`;
}

/**
 * What a row's label says, per the desktop app's Text type.
 *
 * Imbalance is the ratio of the heavier side to the lighter one, printed with the side that won.
 */
function rowText(r, type) {
  if (type === 'Delta') return (r.delta >= 0 ? '+' : '') + short(r.delta);
  if (type === 'Bid-Ask') return `${short(r.bidVol)} x ${short(r.askVol)}`;
  if (type === 'Imbalance') {
    const hi = Math.max(r.bidVol, r.askVol);
    const lo = Math.min(r.bidVol, r.askVol);
    const side = r.askVol >= r.bidVol ? 'A' : 'B';
    if (!lo) return hi ? `${side} ${short(hi)}` : '';
    return `${side} ${(hi / lo).toFixed(1)}x`;
  }
  return short(r.total);
}

/* A rounded rectangle path. Written out rather than using ctx.roundRect: the bench renders on
   node-canvas and the chart on four browsers, and one of them will be the one without it. */
function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function dashFor(style) {
  return style === 'Dashed' ? DASH_PATTERNS.Dashed || [6, 5]
    : style === 'Dotted' ? DASH_PATTERNS.Dotted || [1, 3]
      : [];
}

/* ------------------------------------------------------------- the row grid */

/**
 * The row grid, in PRICE.
 *
 * NUMBER OF ROWS cuts the range's high-to-low span into N equal rows - TradingView's model, and
 * the shipped one: the rows tile exactly the candles' extent, unaligned to the tick grid because
 * an equal division of an arbitrary span generally cannot be. TICKS PER ROW makes every row a
 * whole multiple of the VENUE'S OWN TICK (the unit TradingView counts; 500 x $0.1 = $50 on Bybit
 * BTCUSD), aligned to the tick grid. AUTOMATIC is one row per tick of the chart's own grid.
 *
 * Whichever layout is chosen, ONE governor sits after it: a row is never drawn thinner than it
 * can be read. It can only ever make rows COARSER, so it cannot turn a legible profile into the
 * sawtooth it exists to prevent.
 */
export function rowStepFor(g, d, lo, hi) {
  const span = Math.max(1e-9, hi - lo);
  const tick = Number(d.frvpTick) > 0 ? Number(d.frvpTick) : (g.tickSize > 0 ? g.tickSize : 1);
  const size = Math.max(1, Math.round(optOf(d, 'rowSize')));
  const layout = optOf(d, 'rowsLayout');
  /* TICKS PER ROW COUNTS THE VENUE'S OWN TICKS - the unit TradingView counts - and only falls
     down the grids when the venue has not answered. g.exchangeTick is the venue's own quoting
     step; the volume still SUMS the recorded cells, so nothing claims a resolution the data
     does not have. */
  const raw = Number(d.frvpTick) > 0 ? Number(d.frvpTick)
    : Number(g.exchangeTick) > 0 ? g.exchangeTick
      : Number(g.finestTick) > 0 ? g.finestTick : tick;
  const q = layout === 'Ticks Per Row' ? raw : tick;
  let step;
  if (layout === 'Number Of Rows') {
    /* The reference's own arithmetic: span / N, EXACT. Quantising it to the tick would let the
       floor governor below re-cut the count (24 rows of an $80 span is a $3.33 row, and the
       nearest whole $1 tick is a 10% different picture on exactly the ranges people measure
       with). The span itself is a whole candle range, so the rows still land where the candles
       land; the y-mapping snaps every edge to the device grid. */
    step = span / Math.max(4, Math.min(2000, size));
  } else if (layout === 'Ticks Per Row') {
    step = q * size;
    /* A venue tick of 0.1 lands q * size on float dust (500 * 0.1 = 50.00000000000001); one
       decimal clean-up keeps a row edge a hair off the grid from becoming a bucket that comes
       and goes with the range. */
    step = +step.toFixed(8);
  } else {
    step = tick;   // Automatic: one row per tick of the chart's own grid
  }

  const pxPerPrice = Math.abs(g.yOf(lo) - g.yOf(hi)) / span;
  if (pxPerPrice > 0) {
    const minStep = MIN_ROW_PX / pxPerPrice;
    if (step < minStep) step = layout === 'Number Of Rows' ? minStep : q * Math.ceil(minStep / q);
  }
  if (span / step > MAX_ROWS) step = span / MAX_ROWS;
  return step;
}

/* --------------------------------------------------------------- the maths */

/**
 * Build the profile over `bars` on a price grid of `step`.
 *
 * The grid spans the RANGE'S OWN high and low - the candles' extremes, not the traded cells' -
 * so Number-of-Rows divides exactly the extent the boundary lines and the tint describe, and a
 * wick that traded nothing still claims its rows (as an even spread, below).
 *
 * Each row carries four splits of the same volume:
 *
 *   up / down    which DIRECTION the bar that traded it closed - TradingView's split
 *   bid / ask    which side of the book the AGGRESSOR took - the real one, and ours
 *
 * THE OHLCV FALLBACK: a bar with no cells (a venue that publishes candles but not trades - the
 * hyperliquid snapshot path, an older server) does not vanish from the profile. Its whole volume
 * is spread EVENLY across the rows its high-to-low range overlaps, classified up or down by the
 * candle's own direction - never dumped into one row at the close, which is the fault that makes
 * a profile read as a spiky low-volume ghost of itself.
 *
 * `rows` runs HIGH to LOW, like every other profile in this codebase, so index 0 is the top of the
 * range.
 */
export function buildProfile(bars, step, vaPct, aligned = true) {
  if (!bars || !bars.length || !(step > 0)) return null;

  let lo = Infinity;
  let hi = -Infinity;
  let candleVolume = 0;
  for (const b of bars) {
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
    candleVolume += Number(b.volume) || 0;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;

  const base = aligned ? Math.floor(lo / step) * step : lo;
  const n = aligned
    ? Math.max(1, Math.floor((hi - base) / step) + 1)
    : Math.max(1, Math.min(MAX_ROWS, Math.ceil((hi - lo) / step - 1e-9)));
  const idx = (price) => Math.min(n - 1, Math.max(0, Math.floor((price - base) / step)));

  const buckets = Array.from({ length: n }, (_, i) => ({
    price: base + i * step,
    bidVol: 0, askVol: 0, upVol: 0, downVol: 0, trades: 0, delta: 0, total: 0,
  }));

  for (const bar of bars) {
    const cells = bar.cells || [];
    if (cells.length) {
      const up = (bar.close ?? 0) >= (bar.open ?? 0);
      for (const c of cells) {
        const b = buckets[idx(c.price)];
        b.bidVol += c.bidVol;
        b.askVol += c.askVol;
        b.trades += c.trades || 0;
        const v = c.bidVol + c.askVol;
        if (up) b.upVol += v;
        else b.downVol += v;
      }
    } else if (Number(bar.volume) > 0) {
      /* THE EVEN SPREAD: every row the candle's own range overlaps takes an equal share of its
         volume, so the silhouette says "traded through here" rather than "closed here". The
         candle's direction carries the up/down split - the only honest aggressor proxy an
         OHLC bar has. */
      const v = Number(bar.volume);
      const i0 = Math.max(0, Math.min(n - 1, Math.floor((bar.low - base) / step)));
      const i1 = Math.max(0, Math.min(n - 1, Math.floor((bar.high - base) / step)));
      const k = i1 - i0 + 1;
      const share = v / k;
      for (let i = i0; i <= i1; i++) {
        const b = buckets[i];
        b.bidVol += share / 2;
        b.askVol += share / 2;
        if ((bar.close ?? 0) >= (bar.open ?? 0)) b.upVol += share;
        else b.downVol += share;
      }
    }
  }
  for (const b of buckets) {
    b.delta = b.askVol - b.bidVol;
    b.total = b.bidVol + b.askVol;
  }

  const rows = buckets.filter((b) => b.total > 0).reverse(); // high -> low
  if (!rows.length) return null;

  const va = valueAreaOf(rows, Math.max(0.05, Math.min(0.999, vaPct / 100)));
  /* The RAW poc is the busiest single tick, which on a coarse grid is a different price from the
     busiest row - the row is where the market spent its time, the tick is where one price did
     the work. */
  const cells = aggregateCells(bars);
  const rawPoc = cells.length ? valueAreaOf(cells, 0.68).poc : va.poc;

  let totalVolume = 0;
  let totalDelta = 0;
  let totalTrades = 0;
  let maxTotal = 0;
  let maxDelta = 0;
  let maxSide = 0;
  let maxUD = 0;
  for (const r of rows) {
    totalVolume += r.total;
    totalDelta += r.delta;
    totalTrades += r.trades;
    if (r.total > maxTotal) maxTotal = r.total;
    if (Math.abs(r.delta) > maxDelta) maxDelta = Math.abs(r.delta);
    /* ONE scale for both columns of the ladder - two self-scaled columns are two pictures that
       cannot be compared, which is the only thing that view is for. */
    if (r.bidVol > maxSide) maxSide = r.bidVol;
    if (r.askVol > maxSide) maxSide = r.askVol;
    /* ...and one for the overlap pair, whose sides are the up/down (or bid/ask split by row) -
       a different quantity from the ladder's columns, with its own maximum, so no row can
       outgrow its own histogram. THIS PROFILE'S maximum, nobody else's: normalising against a
       global or all-time max is the other way a profile comes to read as too small. */
    if (r.upVol > maxUD) maxUD = r.upVol;
    if (r.downVol > maxUD) maxUD = r.downVol;
  }

  return {
    rows,
    step,
    lo: rows[rows.length - 1].price,
    hi: rows[0].price + step,
    poc: va.poc,
    vah: va.vah + step,        // the value area's OUTER edges, so a line on it bounds the rows
    val: va.val,
    rawPoc,
    maxTotal: Math.max(1, maxTotal),
    maxDelta: Math.max(1, maxDelta),
    maxSide: Math.max(1, maxSide),
    maxUD: Math.max(1, maxUD),
    totalVolume,
    totalDelta,
    totalTrades,
    candleVolume,             // the sum the rows have to answer to - see the check below
  };
}

/* THE GRID AND ITS ALIGNMENT, decided in one place: tick-aligned layouts (Ticks Per Row,
   Automatic) floor the grid onto the tick grid; Number of Rows is an equal division of the
   span, which floors onto the span's own low and ends exactly at its high. Callers hand BOTH
   to buildProfile so the rows a bar lands in are the rows the painter draws. */
export function rowGridFor(g, d, lo, hi) {
  const step = rowStepFor(g, d, lo, hi);
  return { step, aligned: optOf(d, 'rowsLayout') !== 'Number Of Rows' };
}

/* THE VOLUME CONSERVATION CHECK.
 *
 * "Total volume across all rows must equal the sum of the candles' volume in the range." Both
 * numbers are computed on every build; a divergence above half a per cent is logged - one line,
 * throttled to one per drawing per five seconds so a live range (a build per tape tick) cannot
 * flood the console. The numbers are ALWAYS on __frvpDiag, so the field question "why is this
 * profile shaped like that" is answered without a debugger. */
const volCheckAt = new Map();
function logVolumeCheck(id, candleVolume, rowVolume, rowCount) {
  const rel = candleVolume > 0 ? Math.abs(rowVolume - candleVolume) / candleVolume : 0;
  if (rel <= 0.005) return;
  const now = Date.now();
  const at = volCheckAt.get(id) || 0;
  if (now - at < 5000) return;
  volCheckAt.set(id, now);
  if (typeof console !== 'undefined' && console.debug) {
    console.debug(`[frvp] volume check FAILED: candles ${candleVolume} vs rows ${rowVolume}`
      + ` (${(rel * 100).toFixed(2)}% apart, ${rowCount} rows)`);
  }
}

/* THE PROFILE IS BUILT ONCE PER FRAME, NOT ONCE PER PASS.
 *
 * The key is everything the answer depends on: the two anchors, the row grid, the value-area
 * percentage, how many bars are in the range, and the last bar's volume - which is what changes
 * when the live bar updates and nothing else does. A live end anchor therefore stretches the
 * profile in real time for the price of one rebuild per tick.
 */
const profileCache = new Map();
let builds = 0;
/** How many profiles have actually been built. A frame counter that climbs is a cache that is
    missing, which is the only symptom this has from outside. */
export const profileBuilds = () => builds;
/* `getBars` is a THUNK, not the bars: callers find the range's INDEX bounds, which costs a binary
   search and allocates nothing, and hand over a function that builds the slice only if the
   answer is actually going to be computed. */
function profileFor(getBars, step, vaPct, key, id = '', aligned = true) {
  const hit = profileCache.get(key);
  if (hit !== undefined) return hit;
  builds++;
  const vp = buildProfile(getBars(), step, vaPct, aligned);
  if (vp) logVolumeCheck(id, vp.candleVolume, vp.totalVolume, vp.rows.length);
  if (profileCache.size > 24) profileCache.clear();
  profileCache.set(key, vp);
  return vp;
}

/** First index whose bar starts at or after `t`, by bisection. */
function lowerBound(bars, t) {
  let lo = 0;
  let hi = bars.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (bars[m].timeStart < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** The index range of the bars between two stamps, inclusive, or null when there are none. */
export function rangeIndices(bars, t0, t1) {
  if (!bars || !bars.length) return null;
  const i0 = lowerBound(bars, t0);
  let i1 = lowerBound(bars, t1 + 1) - 1;
  if (i1 >= bars.length) i1 = bars.length - 1;
  return i0 <= i1 && i0 >= 0 ? [i0, i1] : null;
}

/**
 * Where the POC and the value area STOOD at each bar of the range. Opt-in (the developing pair),
 * O(bars x rows), cached against the exact question; the settled prefix is paid for once and the
 * forming bar alone is recomputed per tick.
 */
const devCache = new Map();
export function developingSeries(bars, step, vaPct, id) {
  const pct = Math.max(0.05, Math.min(0.999, vaPct / 100));
  const vaAt = (acc) => {
    const rows = [...acc.entries()].sort((a, b) => b[0] - a[0])
      .map(([price, total]) => ({ price, total }));
    const va = valueAreaOf(rows, pct);
    return { poc: va.poc, vah: va.vah + step, val: va.val };
  };
  const fold = (acc, bar) => {
    for (const c of bar.cells) {
      const p = Math.floor(c.price / step) * step;
      acc.set(p, (acc.get(p) || 0) + c.bidVol + c.askVol);
    }
  };
  if (!bars.length) return [];

  let st = devCache.get(id);
  if (st && (st.step !== step || st.pct !== pct || st.n > bars.length
    || (st.n > 0 && st.t0 !== bars[0].timeStart))) st = null;
  if (!st) {
    if (devCache.size > 24) devCache.clear();
    st = { step, pct, n: 0, acc: new Map(), out: [], t0: bars[0].timeStart };
    devCache.set(id, st);
  }

  for (let i = st.n; i < bars.length - 1; i++) {
    fold(st.acc, bars[i]);
    st.out.push(vaAt(st.acc));
    st.series = null;
    st.liveKey = null;
  }
  st.n = bars.length - 1;

  const bar = bars[bars.length - 1];
  const liveKey = `${bar.timeStart}|${bar.timeEnd}|${bar.volume}`;
  if (st.liveKey === liveKey && st.series) return st.series;

  const live = new Map(st.acc);
  fold(live, bar);
  st.liveKey = liveKey;
  st.series = st.out.concat(vaAt(live));
  return st.series;
}

/* ---------------------------------------------------------------- the info */

/**
 * The reference measure tool's own ten fields, in its own two columns and its own order.
 *
 * Returned as rows of [label, value, tone] rather than painted here, because the same numbers
 * belong in the hover tooltip (which is where they live by default now) and in the object tree
 * eventually.
 */
export function infoRows(vp, bars, ctx2) {
  const { dec = 1, oiSeries = null, i0 = -1, i1 = -1, rekt = null, rektFrom = null, t0, t1 } = ctx2 || {};
  const zone = displayZone();

  let hi = -Infinity;
  let lo = Infinity;
  for (const b of bars) {
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
  }
  const open = bars.length ? bars[0].open : NaN;
  const close = bars.length ? bars[bars.length - 1].close : NaN;
  const rng = close - open;
  const rngPct = open ? (rng / open) * 100 : 0;

  /* OI DELTA is the change across the range, not the total. A range with no OI series behind it
     prints a dash rather than a zero. */
  let dOi = null;
  if (oiSeries && i0 >= 0 && i1 >= i0) {
    let first = null;
    let last = null;
    for (let i = i0; i <= i1 && i < oiSeries.length; i++) {
      const p = oiSeries[i];
      if (!p) continue;
      if (first === null) first = p;
      last = p;
    }
    if (first && last) dOi = (last.close ?? 0) - (first.open ?? first.close ?? 0);
  }

  /* LONG liquidations are forced SELLS and short liquidations are forced BUYS, so the long total
     is printed negative: the sign is the direction of the pressure. */
  let lUsd = 0;
  let lN = 0;
  let sUsd = 0;
  let sN = 0;
  if (rekt && rekt.length) {
    for (const r of rekt) {
      if (r.ts < t0 || r.ts > t1) continue;
      if (r.side === 'long') { lUsd += r.usd; lN++; } else { sUsd += r.usd; sN++; }
    }
  }
  /* DASH MEANS NOT-FETCHED; ZERO MEANS NONE. The recorder keeps liquidations only from the day it
     first ran, so the era start splits the two cases - and an era start nobody supplied is the
     NOT-FETCHED case, not a claim that the whole past was recorded. */
  const inEra = rektFrom != null ? t1 >= rektFrom : false;

  const sgn = (n) => (n >= 0 ? '+' : '');
  const short2 = (ms) => stamp(zone, ms, 'tv').replace(/^[A-Za-z]{3}, /, '');
  return [
    [
      ['From', stamp(zone, t0, 'tv'), null, short2(t0)],
      ['To', stamp(zone, t1, 'tv'), null, short2(t1)],
      ['Vol', short(vp.totalVolume), null],
      ['CVD', `${sgn(vp.totalDelta)}${short(vp.totalDelta)}`, vp.totalDelta >= 0 ? 'buy' : 'sell'],
      ['ΔOI', dOi === null ? '-' : `${sgn(dOi)}${short(dOi)}`,
        dOi === null ? null : dOi >= 0 ? 'buy' : 'sell'],
    ],
    [
      ['H', fullNum(hi, dec), null],
      ['L', fullNum(lo, dec), null],
      ['ΔRng', `${sgn(rng)}${fullNum(rng, dec)}  ${sgn(rngPct)}${rngPct.toFixed(2)}%`,
        rng >= 0 ? 'buy' : 'sell'],
      ['LRekt', lN ? `-${short(lUsd)} (${lN})` : inEra ? '0' : '-', lN ? 'sell' : null],
      ['SRekt', sN ? `${short(sUsd)} (${sN})` : inEra ? '0' : '-', sN ? 'buy' : null],
    ],
  ];
}

/** The hover tooltip's readout, as plain lines the app's native card prints. This is where the
    numbers LIVE now - the boxed label is off by default and the bars carry none. */
export function frvpHoverInfo(d, g) {
  const lay = histogramLayout(d, g);
  if (!lay) return null;
  const { vp } = lay;
  const all = g.allBars || g.bars || [];
  const t0 = Math.min(d.points[0].t, d.points[1].t);
  const t1 = Math.max(d.points[0].t, d.points[1].t);
  const span = rangeIndices(all, t0, t1);
  if (!span) return null;
  const zone = displayZone();
  const dec = Number.isFinite(g.priceDecimals) ? g.priceDecimals : 1;
  let upVol = 0;
  let dnVol = 0;
  for (const r of vp.rows) { upVol += r.upVol; dnVol += r.downVol; }
  const sgn = (n) => (n >= 0 ? '+' : '');
  const lines = [
    `${stamp(zone, t0, 'tv')}  →  ${stamp(zone, t1, 'tv')}   (${span[1] - span[0] + 1} bars)`,
    `Vol ${short(vp.totalVolume)}   Δ ${sgn(vp.totalDelta)}${short(vp.totalDelta)}`,
    `Up ${short(upVol)}   Down ${short(dnVol)}`,
    `POC ${fullNum(vp.poc, dec)}   VAH ${fullNum(vp.vah, dec)}   VAL ${fullNum(vp.val, dec)}`,
  ];
  /* The OI change and the liquidation totals ride along when the series are already in the
     geometry - the ten-field label's own numbers, on the card instead of the chart. */
  const ctx2 = {
    dec, oiSeries: g.oiSeries, i0: span[0], i1: span[1], rekt: g.rekt, rektFrom: g.rektFrom, t0, t1,
  };
  const rows = infoRows(vp, all.slice(span[0], span[1] + 1), ctx2);
  const flat = rows.flat();
  for (const key of ['ΔOI', 'LRekt', 'SRekt']) {
    const r = flat.find((x) => x[0] === key);
    if (r) lines.push(`${key === 'ΔOI' ? 'OI' : key} ${r[1]}`);
  }
  return lines.join('\n');
}

/* THE LABEL IS MONOCHROME - every value carries its own sign, and a minus is a stronger signal
   than a hue because it survives a colourblind reader, a light theme and a screenshot. */
const toneInk = () => PALETTE.ink;

/**
 * The info label (opt-in since 2026-10-03): two columns, `label: value`, on its own background.
 */
function drawInfo(ctx, cols, anchorX, alignRight, yTop, yBot, plotW, priceH, o, dim, dpr, crisp) {
  const sn = (v) => (crisp === false ? v : snapTo(v, dpr || 1));
  const PAD_X = 9;
  const PAD_Y = 6;
  const LH = 14;
  const GUTTER = 20;   // between the two columns
  const KEYGAP = 14;   // the least air between a label and the number it belongs to

  /* ONE TYPE SIZE, ONE FACE - a terminal prints one size and lets the eye find the numbers
     because they are brighter and right-aligned. The tabular face on both, or the columns reflow
     every time a digit changes width. */
  const KEY_FONT = `11px ${PALETTE.uiNum || PALETTE.ui}`;
  const VAL_FONT = KEY_FONT;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  const measure = (grid, useShort) => {
    const metrics = grid.map((col) => {
      let kw = 0;
      let vw = 0;
      for (const row of col) {
        ctx.font = KEY_FONT;
        kw = Math.max(kw, ctx.measureText(row[0]).width);
        ctx.font = VAL_FONT;
        vw = Math.max(vw, ctx.measureText(useShort && row[3] ? row[3] : row[1]).width);
      }
      return { kw: Math.ceil(kw), vw: Math.ceil(vw), w: Math.ceil(kw + KEYGAP + vw) };
    });
    return {
      metrics,
      w: metrics.reduce((a, m) => a + m.w, 0) + GUTTER * (grid.length - 1) + PAD_X * 2,
      h: maxOf(grid, (c) => c.length) * LH + PAD_Y * 2,
    };
  };

  const BUDGET = Math.max(150, plotW * 0.6);
  let grid = cols;
  let useShort = false;
  let m = measure(grid, useShort);
  if (m.w > BUDGET) {
    useShort = true;
    m = measure(grid, useShort);
  }
  if (m.w > BUDGET && cols.length > 1) {
    grid = [cols.flat()];
    m = measure(grid, useShort);
  }
  const { metrics } = m;
  const w = m.w;
  const h = m.h;

  const x = sn(Math.max(2, Math.min(alignRight ? anchorX - w : anchorX, plotW - w - 2)));
  const above = yTop - h - 8;
  const y = sn(above >= LEGEND_H ? above : Math.min(yBot + 8, priceH - h - 4));

  /* THE PANEL IS OPAQUE ON PURPOSE: five percent of a saturated cluster cell is a legible
     fragment of somebody else's number sitting between this label's key and its value. */
  ctx.globalAlpha = dim;
  if (o.infoBackground && isVisible(o.infoColor)) {
    const eg = crispStroke(x, dpr || 1, 1);
    const inset = eg.width / 2;
    roundRect(ctx, x + inset, y + inset, w - eg.width, h - eg.width, 4);
    ctx.fillStyle = rgba(o.infoColor);
    ctx.fill();
    ctx.strokeStyle = rgba(PALETTE.line);
    ctx.lineWidth = eg.width;
    ctx.stroke();
  }

  let cx = x + PAD_X;
  grid.forEach((col, ci) => {
    const cm = metrics[ci];
    col.forEach(([k, v, tone, vShort], ri) => {
      const yy = sn(y + PAD_Y + 11 + ri * LH);
      ctx.font = KEY_FONT;
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.textAlign = 'left';
      ctx.fillText(k, sn(cx), yy);
      ctx.font = VAL_FONT;
      ctx.fillStyle = toneInk(tone);
      ctx.textAlign = 'right';
      ctx.fillText(useShort && vShort ? vShort : v, sn(cx + cm.w), yy);
    });
    cx += cm.w + GUTTER;
  });
  ctx.textAlign = 'left';
  return { x, y, w, h };
}

/* ------------------------------------------------------- what the axis says */

/* WHAT THE PROFILE LAST DREW, so the axis can label it without building the profile twice.
 * POC, VAH and VAL speak HERE - small clean tags in the chart's own axis style; the profile
 * itself carries no numbers. Keyed by drawing id, written on every paint. */
const lastLevels = new Map();

/** The price tags this drawing wants on the axis, newest paint. */
export function axisLevelsOf(d) {
  return lastLevels.get(d.id) || null;
}

/* ---------------------------------------------------------- what it covers */

/* THE HISTOGRAM'S GEOMETRY, ONCE.
 *
 * Three callers need to agree on where the bars are: the painter, the cluster text that must not
 * be printed under them, and the hit test that decides whether a click landed on the drawing.
 * This is the one place it is computed. The extent is ALWAYS the range's candles - their highest
 * high to their lowest low, live candle included - and the profile's cache key carries the last
 * bar's volume and end time, so a forming candle that breaks the range stretches the shape on the
 * very frame it breaks it.
 *
 * Null whenever there is nothing to hit: no bars in the range, or the range scrolled off.
 */
export function histogramLayout(d, g) {
  if (!d || d.type !== 'frvp' || !d.points || d.points.length < 2) return null;
  if (!g || !g.yOf || !g.xOfTime) return null;

  const t0 = Math.min(d.points[0].t, d.points[1].t);
  const t1 = Math.max(d.points[0].t, d.points[1].t);
  const all = g.allBars || g.bars || [];
  const span = rangeIndices(all, t0, t1);
  if (!span) return null;
  const [i0, i1] = span;

  let plo = Infinity;
  let phi = -Infinity;
  for (let i = i0; i <= i1; i++) {
    const b = all[i];
    if (b.low < plo) plo = b.low;
    if (b.high > phi) phi = b.high;
  }
  if (!Number.isFinite(plo) || !Number.isFinite(phi)) return null;

  const x0 = Math.min(g.xOfTime(t0), g.xOfTime(t1));
  const x1 = Math.max(g.xOfTime(t0), g.xOfTime(t1));
  const vx0 = Math.max(0, x0);
  const vx1 = Math.min(g.plotW, x1);
  if (vx1 - vx0 < 2) return null;

  const n = i1 - i0 + 1;
  const { step, aligned } = rowGridFor(g, d, plo, phi);
  const last = all[i1];
  const key = `${t0}|${t1}|${step}|${aligned}|${optOf(d, 'vaPct')}|${n}|${last.volume}|${last.timeEnd}`;
  const vp = profileFor(() => all.slice(i0, i1 + 1), step, optOf(d, 'vaPct'), key, d.id, aligned);
  if (!vp) return null;

  const boxW = Math.max(2, x1 - x0);
  let maxW = Math.max(14, Math.min(vx1 - vx0,
    boxW * (Math.max(5, Math.min(100, optOf(d, 'widthPct'))) / 100)));
  if (optOf(d, 'maxWidthOn')) maxW = Math.max(14, Math.min(maxW, optOf(d, 'maxWidthPx')));
  const right = optOf(d, 'placement') === 'Right';
  const baseX = right ? vx1 : vx0;
  const dir = right ? -1 : 1;
  return {
    vp, step, maxW, baseX, dir,
    /* The band the bars live in, as a plain rectangle. */
    bx0: Math.min(baseX, baseX + dir * maxW),
    bx1: Math.max(baseX, baseX + dir * maxW),
    by0: Math.min(g.yOf(vp.hi), g.yOf(vp.lo)),
    by1: Math.max(g.yOf(vp.hi), g.yOf(vp.lo)),
    /* The RANGE's rectangle: the full span between the anchors, over the candles' extent - the
       tint, and the boundary lines' height. */
    fx0: vx0,
    fx1: vx1,
    fy0: Math.min(g.yOf(phi), g.yOf(plo)),
    fy1: Math.max(g.yOf(phi), g.yOf(plo)),
  };
}

export function occlusionRects(d, g) {
  if (!d || d.type !== 'frvp' || d.hidden) return null;
  if (optOf(d, 'behindPrice') !== false) return null;
  if (!optOf(d, 'showProfile')) return null;

  const lay = histogramLayout(d, g);
  if (!lay) return null;
  const { vp, step, maxW, baseX, dir } = lay;
  const volume = optOf(d, 'volume');

  const out = [];
  for (const r of vp.rows) {
    const w = volume === 'Bid-Ask Ladder'
      ? Math.max((r.bidVol / vp.maxSide), (r.askVol / vp.maxSide)) * maxW
      : volume === 'Delta'
        ? (Math.abs(r.delta) / vp.maxDelta) * maxW
        : volume === 'Total'
          ? (r.total / vp.maxTotal) * maxW
          : Math.max(r.upVol, r.downVol) / vp.maxUD * maxW;
    if (w < 1) continue;
    const yT = g.yOf(r.price + step);
    const yB = g.yOf(r.price);
    out.push({
      x0: Math.min(baseX, baseX + dir * w),
      x1: Math.max(baseX, baseX + dir * w),
      y0: Math.min(yT, yB),
      y1: Math.max(yT, yB),
    });
  }
  return out.length ? out : null;
}

/* ------------------------------------------------------------------ paint */

/** Every setting the painter consults, read once. */
function optionsOf(d) {
  const o = {};
  for (const k of Object.keys(DEFAULTS)) o[k] = optOf(d, k);
  return o;
}

/**
 * Paint one fixed-range profile.
 *
 * `pts` are the anchors already in screen space; `d` is the drawing; `g` is the chart geometry.
 */
export function drawFrvp(ctx, d, pts, g, { hovered, selected, layer, alpha } = {}) {
  const o = optionsOf(d);
  /* THE DEVICE LATTICE. `sn` snaps a coordinate to a whole device pixel and `hair` is one device
     pixel wide, so a hairline is a hairline rather than one-and-a-half pixels of grey. Both go
     through the chart's own `crisp` flag, which is false while the viewport is moving. */
  const dpr = deviceRatio(g);
  const crisp = g.crisp !== false;
  const sn = (v) => (crisp ? snapTo(v, dpr) : v);
  const hair = 1 / dpr;

  const dim = alpha != null ? alpha : (d.locked ? 0.65 : 1);
  /* THE PROFILE IS TWO OBJECTS IN ONE. The histogram is CONTEXT and belongs behind the candles
     when the drawing is set to behind; the levels, the developing pair and the info label are
     READINGS and always belong to the over-pass. */
  const behind = optOf(d, 'behindPrice') !== false;
  const under = behind ? layer !== 'over' : layer === undefined || layer === 'over';
  const over = layer !== 'under';

  const t0 = Math.min(d.points[0].t, d.points[1].t);
  const t1 = Math.max(d.points[0].t, d.points[1].t);
  const all = g.allBars || g.bars || [];
  const span = rangeIndices(all, t0, t1);
  const i0 = span ? span[0] : -1;
  const i1 = span ? span[1] : -1;
  const bars = span ? all.slice(i0, i1 + 1) : [];

  const x0 = Math.min(pts[0].x, pts[1].x);
  const x1 = Math.max(pts[0].x, pts[1].x);
  const boxW = Math.max(2, x1 - x0);

  /* NOTHING LOADED BEHIND IT. The drawing exists and describes bars this chart has not got, so
     the only honest thing it can draw is the span itself. */
  if (!bars.length) {
    if (over && x1 >= 0 && x0 <= g.plotW) {
      ctx.globalAlpha = dim * 0.05;
      ctx.fillStyle = d.color || PALETTE.inkDim;
      ctx.fillRect(x0, 0, boxW, g.priceH);
      ctx.globalAlpha = dim * 0.7;
      ctx.strokeStyle = d.color || PALETTE.inkDim;
      const ea0 = crispStroke(x0, dpr, 1);
      const eb0 = crispStroke(x1, dpr, 1);
      ctx.lineWidth = ea0.width;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(ea0.pos, 0);
      ctx.lineTo(ea0.pos, g.priceH);
      ctx.moveTo(eb0.pos, 0);
      ctx.lineTo(eb0.pos, g.priceH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = dim;
    }
    lastLevels.delete(d.id);
    return;
  }

  let plo = Infinity;
  let phi = -Infinity;
  for (const b of bars) {
    if (b.low < plo) plo = b.low;
    if (b.high > phi) phi = b.high;
  }
  if (!Number.isFinite(plo) || !Number.isFinite(phi)) { lastLevels.delete(d.id); return; }

  /* THE RANGE'S WORKING CHROME - a thin vertical line at each anchor and the two square handles
   * - shows ONLY while the drawing is selected or hovered, exactly like the reference; at rest
   * the tint rectangle alone says where the range is. Solid hairlines, full height: the dashed
   * bracket of the earlier passes read as scaffolding that outweighed the object it served. */
  if (over && (hovered || selected) && x1 >= 0 && x0 <= g.plotW) {
    ctx.globalAlpha = dim * 0.7;
    ctx.strokeStyle = d.color || PALETTE.inkDim;
    const ea = crispStroke(x0, dpr, 1);
    const eb = crispStroke(x1, dpr, 1);
    ctx.lineWidth = ea.width;
    ctx.beginPath();
    ctx.moveTo(ea.pos, 0);
    ctx.lineTo(ea.pos, g.priceH);
    ctx.moveTo(eb.pos, 0);
    ctx.lineTo(eb.pos, g.priceH);
    ctx.stroke();
    ctx.globalAlpha = dim;
  }

  const { step, aligned } = rowGridFor(g, d, plo, phi);
  const last = bars[bars.length - 1];
  const key = `${t0}|${t1}|${step}|${aligned}|${o.vaPct}|${bars.length}|${last.volume}|${last.timeEnd}`;
  const vp = profileFor(() => bars, step, o.vaPct, key, d.id, aligned);
  if (!vp) { lastLevels.delete(d.id); return; }
  const poc = o.rawPoc && Number.isFinite(vp.rawPoc) ? vp.rawPoc : vp.poc;

  /* WHAT THE AXIS WILL SAY - POC, VAH and VAL as tags in the axis's own chip style; recorded
     before either pass gates itself so they are current for whatever reads them this frame. */
  const tags = [];
  if (o.showVah) tags.push({ price: vp.vah, color: o.vahColor });
  if (o.showPoc) tags.push({ price: poc, color: o.pocColor });
  if (o.showVal) tags.push({ price: vp.val, color: o.valColor });
  lastLevels.set(d.id, tags);

  /* The PROFILE lives inside the visible part of its range. */
  const vx0 = Math.max(0, x0);
  const vx1 = Math.min(g.plotW, x1);
  if (vx1 - vx0 < 2) { lastLevels.delete(d.id); return; }
  /* Width is a share of the FULL selection, so two profiles stay comparable, clamped to what is
     on screen so one cannot swamp the plot when most of its range is scrolled away. */
  let maxW = Math.max(14, Math.min(vx1 - vx0, boxW * (Math.max(5, Math.min(100, o.widthPct)) / 100)));
  if (o.maxWidthOn) maxW = Math.max(14, Math.min(maxW, o.maxWidthPx));
  const right = o.placement === 'Right';
  const baseX = right ? vx1 : vx0;
  const dir = right ? -1 : 1;

  /* Extend Right runs the levels to the plot edge; without it they stop at the range. */
  const lineEnd = o.extendRight ? g.plotW : vx1;

  /* ---- the box, behind everything the profile draws ---- */
  /* THE TINT IS THE RANGE ITSELF: the full span between the anchors, over the candles' extent -
     the rectangle the reference draws, the thing that says "this is the range" while the handles
     are hidden, and the surface the row gaps show. */
  if (under && o.showProfile && isVisible(o.histogramBox)) {
    ctx.globalAlpha = dim;
    ctx.fillStyle = rgba(o.histogramBox);
    const yA = sn(g.yOf(phi));
    const yB = sn(g.yOf(plo));
    ctx.fillRect(vx0, yA, Math.max(1, vx1 - vx0), Math.max(1, yB - yA));
  }

  /* ---- rows ---- */
  /* THE SURFACE THE GAPS SHOW: the box's own composite over the chart ground, opaque, so a
     cluster cell's hue can never leak through the one place the eye reads as "between the
     bars". */
  let gapCol = PALETTE.bg;
  if (isVisible(o.histogramBox)) {
    const hs = String(o.histogramBox).replace('#', '');
    const hn = parseInt(hs.slice(0, 6), 16);
    const ha = hs.length >= 8 ? parseInt(hs.slice(6, 8), 16) / 255 : 1;
    const bg = parseInt(String(PALETTE.bg || '#131722').replace('#', '').slice(0, 6), 16);
    const ch = (sh) => Math.round((((hn >> sh) & 255) * ha) + (((bg >> sh) & 255) * (1 - ha)));
    gapCol = '#' + [16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, '0')).join('');
  }
  let pocRow = null;
  if (o.showProfile) {
    ctx.font = `10px ${PALETTE.uiNum || PALETTE.ui}`;
    ctx.textBaseline = 'middle';
    for (let ri = 0; ri < vp.rows.length; ri++) {
      const r = vp.rows[ri];
      let yT = sn(g.yOf(r.price + step));
      let yB = sn(g.yOf(r.price));
      if (yB - yT < hair) continue;
      if (yB < -2 || yT > g.priceH + 2) continue;
      /* THE GAP BETWEEN TWO ROWS breathes with them: about a fifth of the row's height, capped
         at two device pixels; below six pixels it is dropped and fine profiles come out solid.
         The gap is QUANTISED to the device grid while the frame is crisp, because the row height
         under it is the difference of two on-grid edges - a fractional gap would put the next
         row's ink a third of a pixel off the lattice, which is the softness this whole pass
         removed (and which the fine Number-of-Rows grid, unlike the old coarse one, always has
         an 18%-of-six-pixels gap to get wrong). */
      const h = Math.max(hair, yB - yT);
      let gapH = !o.removeMargin && h >= 4 ? Math.min(hair * 2, h * 0.18) : 0;
      if (gapH > 0 && crisp) gapH = Math.max(hair, Math.round(gapH * dpr) / dpr);
      const rh = Math.max(hair, h - gapH);
      const inVa = !o.showVa || (r.price + step / 2 <= vp.vah && r.price + step / 2 >= vp.val);
      const isPoc = poc >= r.price && poc < r.price + step;
      if (isPoc) pocRow = { yT, rh, price: r.price };

      /* FOUR COLOURS, the reference's: up and down volume, each with its own shade inside the
         value area. Which quantity is split into which pair is the Volume setting's whole job. */
      const upCol = inVa ? o.vaUpColor : o.upColor;
      const downCol = inVa ? o.vaDownColor : o.downColor;
      if (!under) continue;
      ctx.globalAlpha = dim;

      /* THE RULE BETWEEN TWO ROWS spans the wider of the two rows it separates, painted in the
         box's own surface colour - see the gapCol note. Only against the row DIRECTLY below in
         price; where the next entry is not the next price, the space between them is genuinely
         outside the profile and stays a window onto the chart. */
      const nextRow = vp.rows[ri + 1];
      const adjacent = nextRow && Math.abs((r.price - step) - nextRow.price) < step * 0.01;
      const runFor = (rr, which) => (
        which === 'bid' ? (rr.bidVol / vp.maxSide) * (maxW / 2)
          : which === 'ask' ? (rr.askVol / vp.maxSide) * (maxW / 2)
            : o.volume === 'Delta' ? (Math.abs(rr.delta) / vp.maxDelta) * maxW
              : o.volume === 'Total' ? (rr.total / vp.maxTotal) * maxW
                : (Math.max(rr.upVol, rr.downVol) / vp.maxUD) * maxW
      );
      const rule = (px, which) => {
        if (gapH <= 0 || behind) return;
        const own = runFor(r, which);
        const pw = adjacent ? Math.max(own, runFor(nextRow, which)) : own;
        if (pw < 1) return;
        const a = ctx.globalAlpha;
        ctx.globalAlpha = dim;
        ctx.fillStyle = gapCol;
        bar(px, (which === 'ask' ? -dir : dir) * pw, yT + rh, gapH);
        ctx.globalAlpha = a;
      };
      /* ONE PLACE THAT FILLS A BAR: both x edges snapped, the width what lies between them. */
      const bar = (bx, bw, by, bh) => {
        const xa = sn(bx);
        const xb = sn(bx + bw);
        const w0 = xb - xa;
        ctx.fillRect(w0 < 0 ? xb : xa, by, Math.max(hair, Math.abs(w0)), bh);
      };

      if (o.volume === 'Total') {
        const w = (r.total / vp.maxTotal) * maxW;
        ctx.fillStyle = barPaint(ctx, upCol, baseX, baseX + dir * w, yT, yT + rh, o);
        bar(baseX, dir * w, yT, rh);
        rule(baseX, 'main');
      } else if (o.volume === 'Delta') {
        /* DELTA KEEPS ITS HUE OUTSIDE THE VALUE AREA: the sign IS the reading, and a tail painted
           the same grey either way would stop saying delta exactly where the interesting tails
           are. The value area is carried in TONE (mixed toward the ground, never by alpha). */
        const w = (Math.abs(r.delta) / vp.maxDelta) * maxW;
        const signed = r.delta >= 0 ? o.vaUpColor : o.vaDownColor;
        const dCol = inVa ? signed : mixHex(signed, 0.34);
        ctx.fillStyle = barPaint(ctx, dCol, baseX, baseX + dir * w, yT, yT + rh, o);
        bar(baseX, dir * w, yT, rh);
        rule(baseX, 'main');
      } else if (o.volume === 'Bid-Ask Ladder') {
        /* TWO COLUMNS, the desktop app's own words: bids from the origin, asks back from the far
           edge, each against the same scale. */
        const half = maxW / 2;
        const wB = (r.bidVol / vp.maxSide) * half;
        const wA = (r.askVol / vp.maxSide) * half;
        const far = baseX + dir * maxW;
        ctx.fillStyle = barPaint(ctx, downCol, baseX, baseX + dir * wB, yT, yT + rh, o);
        bar(baseX, dir * wB, yT, rh);
        ctx.fillStyle = barPaint(ctx, upCol, far, far - dir * wA, yT, yT + rh, o);
        bar(far, -dir * wA, yT, rh);
        rule(baseX, 'bid');
        rule(far, 'ask');
      } else {
        /* Up/Down and Bid-Ask are the same picture over different numbers, and the picture is
           THE REFERENCE'S OVERLAP: both sides measured from the row's ORIGIN against one shared
           side scale, the down side laid first and the up side over it. A row reads as the up
           colour out to the shorter side with the down colour carrying on past it wherever down
           won - the exact mix the owner's TradingView draws. */
        const a = o.volume === 'Bid-Ask' ? r.askVol : r.upVol;
        const b = o.volume === 'Bid-Ask' ? r.bidVol : r.downVol;
        const wA = (a / vp.maxUD) * maxW;
        const wB = (b / vp.maxUD) * maxW;
        ctx.fillStyle = barPaint(ctx, downCol, baseX, baseX + dir * wB, yT, yT + rh, o);
        bar(baseX, dir * wB, yT, rh);
        ctx.fillStyle = barPaint(ctx, upCol, baseX, baseX + dir * wA, yT, yT + rh, o);
        bar(baseX, dir * wA, yT, rh);
        rule(baseX, 'main');
      }

      /* The optional number on the row sits in ONE COLUMN past the widest bar - off by default
         (the tooltip is where numbers live), on for whoever turns Values on. */
      if (o.showValues && rh >= 9) {
        const vTxt = rowText(r, o.textType);
        if (vTxt) {
          const vx = baseX + dir * (maxW + 5);
          const vw = ctx.measureText(vTxt).width;
          const vy = sn(yT + rh / 2);
          ctx.globalAlpha = dim;
          ctx.fillStyle = PALETTE.bg;
          ctx.fillRect(sn(right ? vx - vw - 3 : vx - 3), sn(vy - 7), Math.ceil(vw + 6), sn(14));
          ctx.globalAlpha = dim;
          ctx.fillStyle = rgba(o.valuesColor);
          ctx.textAlign = right ? 'right' : 'left';
          ctx.fillText(vTxt, sn(vx), vy);
        }
      }
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.globalAlpha = dim;

  if (!over) return;

  /* ---- the levels ---- */
  const level = (price, col, style, width = 1, name = '') => {
    if (!Number.isFinite(price)) return;
    const ln = crispStroke(g.yOf(price), dpr, width);
    ctx.strokeStyle = rgba(col);
    ctx.lineWidth = ln.width;
    ctx.setLineDash(dashFor(style));
    ctx.beginPath();
    ctx.moveTo(vx0, ln.pos);
    ctx.lineTo(lineEnd, ln.pos);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    if (name && o.levelNames) {
      ctx.save();
      ctx.font = `9px ${PALETTE.uiNum || PALETTE.ui}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = rgba(col);
      ctx.fillText(name, lineEnd - 4, ln.pos - 2);
      ctx.restore();
    }
  };
  if (o.showVah) level(vp.vah, o.vahColor, o.vahStyle, o.vahWidth, 'VAH');
  if (o.showVal) level(vp.val, o.valColor, o.valStyle, o.valWidth, 'VAL');
  if (o.showPoc) {
    if (o.pocBorder && pocRow) {
      const px1 = o.pocFullSpan ? lineEnd : baseX + dir * maxW;
      const yA = Math.round(pocRow.yT) + 0.5;
      const yB = Math.round(pocRow.yT + pocRow.rh) - 0.5;
      ctx.strokeStyle = rgba(o.pocColor);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (o.pocFullSpan) {
        ctx.moveTo(baseX, yA);
        ctx.lineTo(px1, yA);
        ctx.moveTo(baseX, yB);
        ctx.lineTo(px1, yB);
      } else {
        const xA = Math.round(baseX) + 0.5 * dir;
        const xB = Math.round(px1) - 0.5 * dir;
        ctx.moveTo(xA, yA);
        ctx.lineTo(xB, yA);
        ctx.lineTo(xB, yB);
        ctx.lineTo(xA, yB);
        ctx.closePath();
      }
      ctx.stroke();
    } else {
      level(poc, o.pocColor, o.pocStyle, o.pocWidth, 'POC');
    }
  }

  /* ---- the developing pair ---- */
  if ((o.showDevPoc || o.showDevVa) && bars.length > 1) {
    const dev = developingSeries(bars, step, o.vaPct,
      `dev|${d.id}|${t0}|${t1}|${step}|${o.vaPct}`);
    const xAt = (i) => vx0 + ((i + 0.5) / bars.length) * (vx1 - vx0);
    const walk = (pick, col, style) => {
      ctx.strokeStyle = rgba(col);
      ctx.lineWidth = 1;
      ctx.setLineDash(dashFor(style));
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < dev.length; i++) {
        const p = pick(dev[i]);
        if (!Number.isFinite(p)) continue;
        const y = Math.round(g.yOf(p)) + 0.5;
        const xa = xAt(i - 0.5);
        const xb = xAt(i + 0.5);
        if (!started) { ctx.moveTo(xa, y); started = true; } else ctx.lineTo(xa, y);
        ctx.lineTo(xb, y);   // stepped, because the value holds for the whole bar
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };
    if (o.showDevPoc) walk((v) => v.poc, o.devPocColor, o.devPocStyle);
    if (o.showDevVa) {
      walk((v) => v.vah, o.devVaColor, o.devVaStyle);
      walk((v) => v.val, o.devVaColor, o.devVaStyle);
    }
  }

  /* ---- the profile's frame ---- */
  if (isVisible(o.borderColor)) {
    const yA = Math.round(g.yOf(vp.hi)) + 0.5;
    const yB = Math.round(g.yOf(vp.lo)) - 0.5;
    ctx.strokeStyle = rgba(o.borderColor);
    ctx.lineWidth = 1;
    ctx.setLineDash(o.dashCustom ? dashFor(o.dashDefined) : []);
    ctx.strokeRect(Math.round(Math.min(baseX, baseX + dir * maxW)) + 0.5, yA,
      Math.round(maxW), Math.max(1, yB - yA));
    ctx.setLineDash([]);
  }

  /* ---- the range's own candle ---- */
  if (o.candleType !== 'None') {
    const open = bars[0].open;
    const close = bars[bars.length - 1].close;
    const up = close >= open;
    const col = up ? PALETTE.candleUp : PALETTE.candleDown;
    const stem = crispStroke(baseX + dir * (maxW + 6), dpr, 1);
    const cx = stem.pos;
    const yo = g.yOf(open);
    const yc = g.yOf(close);
    const bodyY = sn(Math.min(yo, yc));
    const bodyH = Math.max(hair, sn(Math.max(yo, yc)) - bodyY);
    const bodyW = Math.max(hair, sn(5));
    const bodyX = sn(cx - bodyW / 2);
    const t = o.candleType;
    ctx.globalAlpha = dim * 0.85;
    ctx.strokeStyle = col;
    ctx.fillStyle = rgba(col + 'd9');
    ctx.lineWidth = stem.width;

    if (t === 'Color Candle' || t === 'Bordered Candle' || t === 'OHLC') {
      ctx.beginPath();
      ctx.moveTo(cx, Math.round(g.yOf(phi)) + 0.5);
      ctx.lineTo(cx, Math.round(g.yOf(plo)) + 0.5);
      ctx.stroke();
    }
    if (t === 'OHLC' || t === 'OC') {
      ctx.beginPath();
      ctx.moveTo(cx - 4, Math.round(yo) + 0.5);
      ctx.lineTo(cx, Math.round(yo) + 0.5);
      ctx.moveTo(cx, Math.round(yc) + 0.5);
      ctx.lineTo(cx + 4, Math.round(yc) + 0.5);
      if (t === 'OC') {
        ctx.moveTo(cx, Math.round(yo) + 0.5);
        ctx.lineTo(cx, Math.round(yc) + 0.5);
      }
      ctx.stroke();
    } else {
      ctx.fillRect(bodyX, bodyY, bodyW, bodyH);
      if (t === 'Bordered Candle') {
        ctx.strokeStyle = PALETTE.ink;
        const bs = crispStroke(bodyX, dpr, 1);
        ctx.lineWidth = bs.width;
        ctx.strokeRect(bs.pos, sn(bodyY) + bs.width / 2, bodyW, Math.max(bs.width, bodyH - bs.width));
      }
    }
    ctx.globalAlpha = dim;
  }

  /* Diagnostic: cheap, read-only, and the only way to answer "why is this profile shaped like
     that" from the field without a debugger - the grid it chose, the volume check's two numbers,
     and where the anchors actually sit. */
  if (typeof window !== 'undefined') {
    window.__frvpDiag = {
      tick: g.tickSize, step, rows: vp.rows.length, bars: bars.length, i0, i1,
      boundLo: plo, boundHi: phi,
      /* THE VOLUME CHECK, always on: the two sums the profile has to answer to. */
      candleVolume: vp.candleVolume, rowVolume: vp.totalVolume,
      crispFrame: crisp, dpr,
      lo: vp.lo, hi: vp.hi, poc, vah: vp.vah, val: vp.val, volume: o.volume,
      chrome: !!(hovered || selected), selected: !!selected, hovered: !!hovered,
      maxW, baseX, dir, x0: Math.min(baseX, baseX + dir * maxW),
      vx0, vx1,
      y0: Math.min(g.yOf(vp.hi), g.yOf(vp.lo)), y1: Math.max(g.yOf(vp.hi), g.yOf(vp.lo)),
      widthPct: o.widthPct,
    };
  }

  /* THE READING, when the label is on: painted in the over-pass and to nothing else. */
  if (over && o.showInfo) {
    const cols = infoRows(vp, bars, {
      dec: Number.isFinite(g.priceDecimals) ? g.priceDecimals : 1,
      oiSeries: g.oiSeries, i0, i1, rekt: g.rekt, rektFrom: g.rektFrom, t0, t1,
    });
    const box = drawInfo(ctx, cols, right ? vx1 - 2 : vx0 + 2, right,
      g.yOf(vp.hi), g.yOf(vp.lo), g.plotW, g.priceH, o, dim, dpr, crisp);
    if (typeof window !== 'undefined' && window.__frvpDiag) {
      window.__frvpDiag.label = box;
      window.__frvpDiag.labelRows = cols.flat().map((r2) => `${r2[0]}=${r2[1]}`);
    }
    ctx.globalAlpha = dim;
  }
}
