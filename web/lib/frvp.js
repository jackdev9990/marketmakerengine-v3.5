/* THE FIXED-RANGE PROFILE: where volume traded between two moments.
 *
 * This is the engine and the painter. The drawing layer owns two anchors and a settings window;
 * everything about what the profile IS lives here, so there is one implementation and the tool,
 * the dialog and any future session profile all read the same maths.
 *
 * WHOSE TOOL THIS IS.  The fixed-range profile lives in the drawing toolbar, so its settings are
 * TradingView's, name for name and tab for tab: Rows Layout / Row Size / Volume / Value Area
 * Volume / Extend Right on Inputs; the profile toggle, Values, Width, Placement, the four volume
 * colours, VAH / VAL / POC / Developing POC / Developing VA and the Histogram Box on Style;
 * anchors in BAR INDEX on Coordinates. What it READS is Exocharts': the info label carries the
 * measure tool's own ten fields - From, To, Range Vol, Range CVD, OI Delta, High, Low, Range,
 * Long Rekts, Short Rekts - because that is the reading the owner knows.
 *
 * WHAT A PROFILE HAS TO GET RIGHT, AND WHAT THE FIRST BUILD GOT WRONG
 *
 *   1. THE ROW HEIGHT IS THE INSTRUMENT'S, NOT THE SCREEN'S.  The first build chose its row count
 *      from pixels - one row per seven pixels of range - so the same range over the same data
 *      drew a different profile at every zoom, and on a tall range it drew two hundred and thirty
 *      buckets over forty-five bars. Forty-five bars cannot fill two hundred and thirty rows
 *      evenly, so what came out was a sawtooth: noise with a value area drawn on it. Rows here
 *      are whole multiples of the chart's tick, aligned to the tick grid, and the only thing
 *      pixels decide is when to COARSEN by another whole tick so a row is never drawn thinner
 *      than it can be read.
 *
 *   2. THE PROFILE IS A SHAPE, SO IT MUST NOT COMPETE WITH PRICE.  Four colours rather than one
 *      dimmed four ways: up and down volume outside the value area, up and down volume inside it.
 *      Two states in two hues read as two states; one hue at two alphas reads as a mistake.
 *
 *   3. POC AND THE VALUE AREA ARE THE READING.  Not decoration on it. And the DEVELOPING pair -
 *      where the POC and the value area stood at each bar as the range built - is the part no
 *      free tool draws and the part that says whether the level was accepted or defended.
 *
 *   4. THE RANGE IS FIXED, SO THE ANSWER MUST NOT MOVE.  The anchors are two TIMESTAMPS. Their
 *      prices are deliberately ignored - the question is "where did volume trade between these
 *      two moments", and letting a sloppy vertical drag crop the profile silently answers a
 *      different one. The bars come from the whole loaded window, not the visible slice, so
 *      scrolling half the range off screen cannot halve the profile.
 *
 * WHAT THE VALUE AREA IS, once, because the two references disagree and both are right: the price
 * range containing N% of the profile's volume, grown from the POC by taking the larger neighbour
 * at each step. Exocharts defaults to 68% because it approximates one standard deviation;
 * TradingView defaults to 70%. Ours is 68, and it is a setting.
 */

import { PALETTE, short, full as fullNum, DASH_PATTERNS } from './draw.js';
import { aggregateCells, valueAreaOf } from './profile.js';
import { stamp, displayZone } from './timefmt.js';
import { maxOf } from './extent.js';

/* TradingView's own words, so the dropdown reads the way the reference's does. The fourth volume
   mode is ours: the reference cannot split a row by AGGRESSOR because it has no footprint under
   it, and that split is the whole reason this product exists. */
export const ROW_LAYOUTS = ['Number Of Rows', 'Ticks Per Row'];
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

/* A row thinner than this cannot be read, and a stack of them is the sawtooth described above:
   the gap that separates rows is a whole pixel, so under about four the gaps eat the bars and
   what is left alternates light and heavy for no reason in the market. When the chosen layout
   would draw finer, rows coarsen by whole ticks until they clear it. */
const MIN_ROW_PX = 4;
/* A hard ceiling on buckets, so a pathological tick on a long range cannot spend a frame. */
const MAX_ROWS = 300;
/* The plot's top band, owned by the chart legend. */
const LEGEND_H = 50;

export const DEFAULTS = {
  /* ---- Inputs ---- */
  rowsLayout: 'Number Of Rows',
  rowSize: 24,
  volume: 'Up/Down',
  vaPct: 68,
  extendRight: false,

  /* ---- Style ---- */
  showProfile: true,
  showValues: false,
  valuesColor: '#9598a1',
  widthPct: 30,
  placement: 'Left',
  upColor: '#26a69a59',
  downColor: '#ef535059',
  vaUpColor: '#26a69ac4',
  vaDownColor: '#ef5350c4',
  showVah: true,
  vahColor: '#4a90d9',
  vahStyle: 'Solid',
  showVal: true,
  valColor: '#4a90d9',
  valStyle: 'Solid',
  showPoc: true,
  pocColor: '#e3b341',
  pocStyle: 'Solid',
  showDevPoc: false,
  devPocColor: '#9598a1',
  devPocStyle: 'Dashed',
  showDevVa: false,
  devVaColor: '#5fc4c0',
  devVaStyle: 'Dashed',
  histogramBox: '#00000000',

  /* ---- Info label (the reference's "Show Info, Background") ---- */
  showInfo: true,
  infoBackground: true,
  /* A shade LIGHTER than the plot, not darker: the label has to lift off the chart to be read at a
     glance, and a panel the colour of the background is a panel nobody can see the edge of. */
  infoColor: '#222634f2',

  /* ---- The desktop app's rows ---- */
  /* Its frame: "Border color" and "Dash custom, defined" - a checkbox that turns a custom dash on
     and the dash it turns on, which is how that dialog words it. Transparent by default, because
     a box round every profile is scaffolding. */
  borderColor: '#00000000',
  dashCustom: false,
  dashDefined: 'Dashed',
  textType: 'Volume',
  candleType: 'None',
  /* The one-pixel gap that makes a histogram read as rows. The desktop app lets you take it away,
     and on a very fine grid taking it away is right - the gaps start eating the bars. */
  removeMargin: false,
  /* A CEILING IN PIXELS, on top of the percentage. The two are not the same control: the share of
     the box keeps two profiles comparable, the pixel cap stops a wide selection from painting a
     histogram half the plot across. The reference ships the cap; we ship both. */
  maxWidthOn: false,
  maxWidthPx: 250,

  /* ---- Ours, beyond either reference ---- */
  gradient: false,
  rotateGradient: false,
  tipGradient: false,
  pocBorder: false,
  pocFullSpan: false,
  rawPoc: false,
  showVa: true,
};

/* The first build's names, so a profile drawn before this one does not silently reset. */
const RENAMED = {
  frvpBarType: (v, out) => {
    out.volume = v === 'Volume' ? 'Total' : v === 'Delta' ? 'Delta' : 'Bid-Ask';
  },
  frvpRows: (v, out) => { out.rowSize = v; },
  frvpTicksPerRow: (v, out) => { out.rowSize = v; },
  frvpShowStats: (v, out) => { out.showInfo = v; },
  frvpVaLine: (v, out) => { out.showVah = v; out.showVal = v; },
  /* The range candle was a switch before it was a TYPE. On means the plain OHLC bar, which is
     what that switch used to draw. */
  frvpShowOhlc: (v, out) => { out.candleType = v ? 'OHLC' : 'None'; },
};

/* The first build wrote the row layout in sentence case. The KEY did not change, only the words,
   so this is a value normalisation rather than a rename - and it has to run before the stored
   value is returned, or a profile drawn an hour ago reads back a layout that is not in the list. */
const LEGACY_VALUES = {
  rowsLayout: { 'Number of rows': 'Number Of Rows', 'Ticks per row': 'Ticks Per Row' },
};

/** Read one setting off a drawing, falling back to the default. Stored keys are `frvp`-prefixed. */
export function optOf(d, k) {
  const v = d['frvp' + k[0].toUpperCase() + k.slice(1)];
  if (v !== undefined && v !== null) return (LEGACY_VALUES[k] && LEGACY_VALUES[k][v]) || v;
  /* An older drawing may carry the same decision under an older name. Reading it here rather than
     rewriting the stored object keeps this a pure function - the migration happens on the next
     save, when the dialog writes the new key. */
  for (const [oldKey, map] of Object.entries(RENAMED)) {
    if (d[oldKey] === undefined || d[oldKey] === null) continue;
    const out = {};
    map(d[oldKey], out);
    if (out[k] !== undefined) {
      if (k === 'rowSize' && oldKey === 'frvpRows' && d.frvpRowsLayout === 'Ticks per row') continue;
      return out[k];
    }
  }
  return DEFAULTS[k];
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
 * The row fill. Flat by default, because that is what the reference draws and because a wall of
 * gradients is the first thing that reads as decoration; the Exocharts gradient triple is still
 * here for anyone who wants their profile to look like their desktop app.
 *
 * `tip` pushes the whole ramp into the last third so the colour concentrates where the bar ends,
 * which is where the eye reads the shape from; `rotate` runs it down the row instead of along it.
 */
function barPaint(ctx, col, x0, x1, y0, y1, o) {
  if (!o.gradient) return rgba(col);
  const g = o.rotateGradient
    ? ctx.createLinearGradient(0, y0, 0, y1)
    : ctx.createLinearGradient(x0, 0, x1, 0);
  if (o.tipGradient) {
    g.addColorStop(0, rgba(col, 0.12));
    g.addColorStop(0.6, rgba(col, 0.3));
    g.addColorStop(1, rgba(col, 1));
  } else {
    g.addColorStop(0, rgba(col, 0.22));
    g.addColorStop(1, rgba(col, 1));
  }
  return g;
}

/**
 * What a row's label says, per the desktop app's Text type.
 *
 * Imbalance is the ratio of the heavier side to the lighter one, printed with the side that won -
 * "3.2x" on its own would leave the reader to work out which way, which is the one thing the
 * number exists to say. A row with nothing on one side is unbounded rather than infinite, so it
 * prints the side alone.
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

function dashFor(style) {
  return style === 'Dashed' ? DASH_PATTERNS.Dashed || [6, 5]
    : style === 'Dotted' ? DASH_PATTERNS.Dotted || [1, 3]
      : [];
}

/* ------------------------------------------------------------- the row grid */

/**
 * The row grid, in PRICE.
 *
 * TWO LAYOUTS, because the two references disagree and the manual spells the disagreement out:
 * TradingView cuts the range into a fixed NUMBER OF ROWS, Exocharts takes the row height straight
 * from the chart's tick and the manual's own advice for matching the two is "make sure that the
 * rows layout setting is set on 'ticks per row'". Both are here and both are honest.
 *
 * Whichever layout is chosen, ONE governor sits after it: a row is never drawn thinner than it
 * can be read. It can only ever make rows COARSER, so it cannot turn a legible profile into the
 * sawtooth it exists to prevent. It is also why the grid is returned as a STEP rather than a row
 * count - the same range over the same data gives the same rows at every zoom until the zoom
 * makes them unreadable, and then it gives a whole multiple of them, never a re-cut into
 * unrelated buckets.
 */
export function rowStepFor(g, d, lo, hi) {
  const span = Math.max(1e-9, hi - lo);
  const tick = Number(d.frvpTick) > 0 ? Number(d.frvpTick) : (g.tickSize > 0 ? g.tickSize : 1);
  const size = Math.max(1, Math.round(optOf(d, 'rowSize')));
  /* The tick is the quantum in both layouts: a row that is not a whole number of ticks straddles
     the grid the data itself sits on, which shows up as rows that alternate light and heavy for
     no reason in the market. */
  const want = optOf(d, 'rowsLayout') === 'Ticks Per Row'
    ? tick * size
    : span / Math.max(4, Math.min(2000, size));
  let step = Math.max(tick, Math.round(want / tick) * tick);

  const pxPerPrice = Math.abs(g.yOf(lo) - g.yOf(hi)) / span;
  if (pxPerPrice > 0) {
    const minStep = MIN_ROW_PX / pxPerPrice;
    if (step < minStep) step = tick * Math.ceil(minStep / tick);
  }
  if (span / step > MAX_ROWS) step = tick * Math.ceil(span / MAX_ROWS / tick);
  return step;
}

/* --------------------------------------------------------------- the maths */

/**
 * Build the profile over `bars` on a price grid of `step`.
 *
 * `rows` runs HIGH to LOW, like every other profile in this codebase, so index 0 is the top of the
 * range. Each row carries the price of its LOW edge and four splits of the same volume:
 *
 *   up / down    which DIRECTION the bar that traded it closed - TradingView's split, and the only
 *                one a tool without a footprint can compute
 *   bid / ask    which side of the book the AGGRESSOR took - the real one, and ours
 *
 * They answer different questions and both are worth having: up/down says "this level filled while
 * the market was rising", bid/ask says "this level filled because someone lifted the offer".
 */
export function buildProfile(bars, step, vaPct) {
  const cells = aggregateCells(bars);
  if (!cells.length) return null;

  let lo = Infinity;
  let hi = -Infinity;
  for (const c of cells) {
    if (c.price < lo) lo = c.price;
    if (c.price > hi) hi = c.price;
  }
  const base = Math.floor(lo / step) * step;
  const n = Math.max(1, Math.floor((hi - base) / step) + 1);
  const idx = (price) => Math.min(n - 1, Math.max(0, Math.floor((price - base) / step)));

  const buckets = Array.from({ length: n }, (_, i) => ({
    price: base + i * step,
    bidVol: 0, askVol: 0, upVol: 0, downVol: 0, trades: 0, delta: 0, total: 0,
  }));
  for (const c of cells) {
    const b = buckets[idx(c.price)];
    b.bidVol += c.bidVol;
    b.askVol += c.askVol;
    b.trades += c.trades || 0;
  }
  /* Up/down needs the BAR the cell came from, which the merged cell map has thrown away - so it
     is walked separately rather than inferred, because inferring it from the cell's own delta
     would be a different number wearing the same name. */
  for (const bar of bars) {
    const up = (bar.close ?? 0) >= (bar.open ?? 0);
    for (const c of bar.cells) {
      const b = buckets[idx(c.price)];
      const v = c.bidVol + c.askVol;
      if (up) b.upVol += v;
      else b.downVol += v;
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
     busiest row - the reference exposes both because they answer different questions: the row is
     where the market spent its time, the tick is where one price did the work. */
  const rawPoc = valueAreaOf(cells, 0.68).poc;

  let totalVolume = 0;
  let totalDelta = 0;
  let totalTrades = 0;
  let maxTotal = 0;
  let maxDelta = 0;
  let maxSide = 0;
  for (const r of rows) {
    totalVolume += r.total;
    totalDelta += r.delta;
    totalTrades += r.trades;
    if (r.total > maxTotal) maxTotal = r.total;
    if (Math.abs(r.delta) > maxDelta) maxDelta = Math.abs(r.delta);
    /* ONE scale for both columns of the ladder. Scaling each side to its own maximum would draw
       two pictures that cannot be compared to each other, which is the only thing that view is
       for. */
    if (r.bidVol > maxSide) maxSide = r.bidVol;
    if (r.askVol > maxSide) maxSide = r.askVol;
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
    totalVolume,
    totalDelta,
    totalTrades,
  };
}

/**
 * Where the POC and the value area STOOD at each bar of the range.
 *
 * This is the reading a static profile cannot give: a POC that walked steadily up says the level
 * was accepted, one that snapped back to the same price every time says it was defended. It is
 * O(bars x rows) and the range can be long, so the answer is cached against the exact question -
 * a new frame with nothing changed re-uses it rather than recomputing a thousand value areas.
 */
const devCache = new Map();
export function developingSeries(bars, step, vaPct, key) {
  const hit = devCache.get(key);
  if (hit) return hit;

  const acc = new Map();
  const out = [];
  for (const bar of bars) {
    for (const c of bar.cells) {
      const p = Math.floor(c.price / step) * step;
      acc.set(p, (acc.get(p) || 0) + c.bidVol + c.askVol);
    }
    const rows = [...acc.entries()].sort((a, b) => b[0] - a[0])
      .map(([price, total]) => ({ price, total }));
    const va = valueAreaOf(rows, Math.max(0.05, Math.min(0.999, vaPct / 100)));
    out.push({ poc: va.poc, vah: va.vah + step, val: va.val });
  }

  /* A handful of entries is enough: a chart carries a few profiles, each asking one question. */
  if (devCache.size > 24) devCache.clear();
  devCache.set(key, out);
  return out;
}

/* ---------------------------------------------------------------- the info */

/**
 * The reference measure tool's own ten fields, in its own two columns and its own order.
 *
 * Returned as rows of [label, value, tone] rather than painted here, because the same numbers
 * belong in a tooltip and in the object tree eventually, and a function that returns a picture can
 * only ever be used to draw one.
 */
export function infoRows(vp, bars, ctx2) {
  const { dec = 1, oiSeries = null, i0 = -1, i1 = -1, rekt = null, t0, t1 } = ctx2 || {};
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

  /* OI DELTA is the change across the range, not the total: open interest is a level, and the
     only honest thing to say about a level over a window is how much of it appeared or left. A
     range with no OI series behind it prints a dash rather than a zero. */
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
     is printed negative: the sign is the direction of the pressure, not a minus sign someone has
     to remember to invert in their head. */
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

  const sgn = (n) => (n >= 0 ? '+' : '');
  return [
    [
      ['From', stamp(zone, t0, 'tv'), null],
      ['To', stamp(zone, t1, 'tv'), null],
      ['Vol', short(vp.totalVolume), null],
      ['CVD', `${sgn(vp.totalDelta)}${short(vp.totalDelta)}`, vp.totalDelta >= 0 ? 'buy' : 'sell'],
      ['ΔOI', dOi === null ? '-' : `${sgn(dOi)}${short(dOi)}`,
        dOi === null ? null : dOi >= 0 ? 'buy' : 'sell'],
    ],
    [
      ['H', fullNum(hi, dec), null],
      ['L', fullNum(lo, dec), null],
      ['ΔRng', `${sgn(rng)}${fullNum(rng, dec)} (${sgn(rngPct)}${rngPct.toFixed(3)}%)`,
        rng >= 0 ? 'buy' : 'sell'],
      ['LRekt', lN ? `-${short(lUsd)} (${lN})` : '-', lN ? 'sell' : null],
      ['SRekt', sN ? `${short(sUsd)} (${sN})` : '-', sN ? 'buy' : null],
    ],
  ];
}

const toneInk = (tone) => (tone === 'buy' ? PALETTE.buyHi || PALETTE.buy
  : tone === 'sell' ? PALETTE.sellHi || PALETTE.sell : PALETTE.ink);

/**
 * The info label: two columns, `label: value`, on its own background.
 *
 * It was once a nine-row bordered card of my own invention, which is a dashboard panel pasted on
 * a chart and read exactly like one. The fix was never to delete the panel - the reference has a
 * panel - it was to carry the reference's fields in the reference's shape. Background and label
 * are separate switches because the reference makes them separate switches: over a quiet stretch
 * of chart the plain text is enough, and over the candles it is not.
 */
function drawInfo(ctx, cols, anchorX, alignRight, yTop, plotW, o, dim) {
  const PAD = 7;
  const LH = 14;
  const GAP = 18;
  ctx.font = `11px ${PALETTE.uiNum || PALETTE.ui}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  /* Measure both columns before painting anything, so the background is sized to the text rather
     than to a guess and the two columns share one baseline grid. */
  const widths = cols.map((col) => col.reduce((m, [k, v]) => {
    const w = ctx.measureText(k + ': ').width + ctx.measureText(v).width;
    return w > m ? w : m;
  }, 0));
  const rows = maxOf(cols, (c) => c.length);
  const w = Math.ceil(widths.reduce((s, x) => s + x, 0) + GAP * (cols.length - 1) + PAD * 2);
  const h = rows * LH + PAD * 2 - 3;

  /* Placed after measuring, never before: hanging a right-aligned label off a guessed width is
     how a label ends up half off the plot on exactly the ranges that need it most. */
  const x = Math.round(Math.max(2, Math.min(alignRight ? anchorX - w : anchorX, plotW - w - 2)));
  const y = Math.round(Math.max(LEGEND_H, yTop - h - 6));

  if (o.infoBackground && isVisible(o.infoColor)) {
    ctx.globalAlpha = dim;
    ctx.fillStyle = rgba(o.infoColor);
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = dim;

  let cx = x + PAD;
  cols.forEach((col, ci) => {
    col.forEach(([k, v, tone], ri) => {
      const yy = y + PAD + 10 + ri * LH;
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.fillText(k + ': ', cx, yy);
      ctx.fillStyle = toneInk(tone);
      ctx.fillText(v, cx + ctx.measureText(k + ': ').width, yy);
    });
    cx += widths[ci] + GAP;
  });
  return { x, y, w, h };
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
export function drawFrvp(ctx, d, pts, g, { hovered, selected } = {}) {
  const o = optionsOf(d);
  const dim = d.locked ? 0.65 : 1;

  const t0 = Math.min(d.points[0].t, d.points[1].t);
  const t1 = Math.max(d.points[0].t, d.points[1].t);
  const all = g.allBars || g.bars || [];
  /* The bar INDEX span, not just the bars: the open-interest series runs parallel to the loaded
     bars, so the info label can only reach it by index. */
  let i0 = -1;
  let i1 = -1;
  for (let i = 0; i < all.length; i++) {
    const ts = all[i].timeStart;
    if (ts < t0 || ts > t1) continue;
    if (i0 < 0) i0 = i;
    i1 = i;
  }
  const bars = i0 < 0 ? [] : all.slice(i0, i1 + 1);

  const x0 = Math.min(pts[0].x, pts[1].x);
  const x1 = Math.max(pts[0].x, pts[1].x);
  const boxW = Math.max(2, x1 - x0);

  /* The range chrome shows only while the drawing is being WORKED ON - hovered, selected, or
     still empty. The reference leaves a finished profile standing alone on the chart, and it is
     right: permanent scaffolding around every profile is most of what reads as cheap. */
  if (hovered || selected || !bars.length) {
    ctx.globalAlpha = dim * 0.05;
    ctx.fillStyle = d.color || PALETTE.inkDim;
    ctx.fillRect(x0, 0, boxW, g.priceH);
    ctx.globalAlpha = dim * 0.7;
    ctx.strokeStyle = d.color || PALETTE.inkDim;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(Math.round(x0) + 0.5, 0);
    ctx.lineTo(Math.round(x0) + 0.5, g.priceH);
    ctx.moveTo(Math.round(x1) + 0.5, 0);
    ctx.lineTo(Math.round(x1) + 0.5, g.priceH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = dim;
  }
  if (!bars.length) return;

  let plo = Infinity;
  let phi = -Infinity;
  for (const b of bars) {
    if (b.low < plo) plo = b.low;
    if (b.high > phi) phi = b.high;
  }
  if (!Number.isFinite(plo) || !Number.isFinite(phi)) return;

  const step = rowStepFor(g, d, plo, phi);
  const vp = buildProfile(bars, step, o.vaPct);
  if (!vp) return;
  const poc = o.rawPoc && Number.isFinite(vp.rawPoc) ? vp.rawPoc : vp.poc;

  /* The PROFILE lives inside the visible part of its range: anchored at the raw boundary it was
     painted at negative x the moment that boundary scrolled off, so a fixed-range profile vanished
     exactly when you zoomed into its range. The dashed boundaries still mark the true range. */
  const vx0 = Math.max(0, x0);
  const vx1 = Math.min(g.plotW, x1);
  if (vx1 - vx0 < 2) return;
  /* Width is a share of the FULL selection, so two profiles stay comparable, clamped to what is
     on screen so one cannot swamp the plot when most of its range is scrolled away. */
  let maxW = Math.max(14, Math.min(vx1 - vx0, boxW * (Math.max(5, Math.min(100, o.widthPct)) / 100)));
  /* ...and then the desktop app's ceiling, applied AFTER the share, because that is the order the
     two controls mean: take this much of the box, but never more than this many pixels. */
  if (o.maxWidthOn) maxW = Math.max(14, Math.min(maxW, o.maxWidthPx));
  const right = o.placement === 'Right';
  const baseX = right ? vx1 : vx0;
  const dir = right ? -1 : 1;
  /* Extend Right runs the levels to the plot edge; without it they stop at the range, which is
     what makes a fixed-range profile a statement about a window rather than about the future. */
  const lineEnd = o.extendRight ? g.plotW : vx1;

  /* ---- the histogram box, behind everything the profile draws ---- */
  if (o.showProfile && isVisible(o.histogramBox)) {
    ctx.globalAlpha = dim;
    ctx.fillStyle = rgba(o.histogramBox);
    const yA = Math.round(g.yOf(vp.hi));
    const yB = Math.round(g.yOf(vp.lo));
    ctx.fillRect(Math.min(baseX, baseX + dir * maxW), yA, maxW, Math.max(1, yB - yA));
  }

  /* ---- rows ---- */
  let pocRow = null;
  if (o.showProfile) {
    ctx.font = `10px ${PALETTE.uiNum || PALETTE.ui}`;
    ctx.textBaseline = 'middle';
    for (const r of vp.rows) {
      const yT = Math.round(g.yOf(r.price + step));
      const yB = Math.round(g.yOf(r.price));
      if (yB < -2 || yT > g.priceH + 2) continue;
      /* A one-pixel gap is what makes a histogram read as ROWS rather than as a smeared area. It
         is skipped when the row cannot afford one - and, per the desktop app's "Remove cluster
         margin", when the reader would rather have the solid silhouette. */
      const h = yB - yT;
      const rh = Math.max(1, h - (!o.removeMargin && h >= 4 ? 1 : 0));
      const inVa = !o.showVa || (r.price + step / 2 <= vp.vah && r.price + step / 2 >= vp.val);
      const isPoc = poc >= r.price && poc < r.price + step;
      if (isPoc) pocRow = { yT, rh };

      /* FOUR COLOURS, the reference's: up and down volume, each with its own shade inside the
         value area. Which quantity is split into which pair is the Volume setting's whole job. */
      const upCol = inVa ? o.vaUpColor : o.upColor;
      const downCol = inVa ? o.vaDownColor : o.downColor;
      ctx.globalAlpha = dim;

      let tipX = baseX;
      if (o.volume === 'Total') {
        const w = (r.total / vp.maxTotal) * maxW;
        ctx.fillStyle = barPaint(ctx, upCol, baseX, baseX + dir * w, yT, yT + rh, o);
        ctx.fillRect(baseX, yT, dir * w, rh);
        tipX = baseX + dir * w;
      } else if (o.volume === 'Delta') {
        const w = (Math.abs(r.delta) / vp.maxDelta) * maxW;
        ctx.fillStyle = barPaint(ctx, r.delta >= 0 ? upCol : downCol, baseX, baseX + dir * w, yT, yT + rh, o);
        ctx.fillRect(baseX, yT, dir * w, rh);
        tipX = baseX + dir * w;
      } else if (o.volume === 'Bid-Ask Ladder') {
        /* TWO COLUMNS, the desktop app's own words for its bid-ask profile: bids measured from
           the origin, asks measured back from the far edge, each against the same scale. The
           stacked split says which side won the level; the ladder says how big each side was,
           and on a level that both sides hit hard those are different readings. */
        const half = maxW / 2;
        const wB = (r.bidVol / vp.maxSide) * half;
        const wA = (r.askVol / vp.maxSide) * half;
        const far = baseX + dir * maxW;
        ctx.fillStyle = barPaint(ctx, downCol, baseX, baseX + dir * wB, yT, yT + rh, o);
        ctx.fillRect(baseX, yT, dir * wB, rh);
        ctx.fillStyle = barPaint(ctx, upCol, far, far - dir * wA, yT, yT + rh, o);
        ctx.fillRect(far, yT, -dir * wA, rh);
        tipX = far;
      } else {
        /* Up/Down and Bid-Ask are the same picture over different numbers: the row's full length
           is total volume and the split inside it is the balance. EACH SIDE RAMPS OVER ITS OWN
           LENGTH when a gradient is on - one gradient stretched across both segments puts its
           bright end inside whichever side happens to sit at the tip, so one half would read
           bright and the other dark on every row regardless of what traded. */
        const a = o.volume === 'Bid-Ask' ? r.askVol : r.upVol;
        const b = o.volume === 'Bid-Ask' ? r.bidVol : r.downVol;
        const tot = a + b;
        const wTot = (r.total / vp.maxTotal) * maxW;
        const wA = tot ? (a / tot) * wTot : 0;
        const wB = wTot - wA;
        const mid = baseX + dir * wA;
        ctx.fillStyle = barPaint(ctx, upCol, baseX, mid, yT, yT + rh, o);
        ctx.fillRect(baseX, yT, dir * wA, rh);
        ctx.fillStyle = barPaint(ctx, downCol, mid, baseX + dir * wTot, yT, yT + rh, o);
        ctx.fillRect(mid, yT, dir * wB, rh);
        tipX = baseX + dir * wTot;
      }

      /* The number on the row, past its own tip. WHETHER there is one is the drawing reference's
         "Values" switch; WHAT it says is the desktop app's "Text type". Only when the row is tall
         enough to hold a line of text, because two labels sharing eight pixels is one unreadable
         smear rather than two readings. */
      if (o.showValues && rh >= 9) {
        ctx.fillStyle = rgba(o.valuesColor);
        ctx.textAlign = right ? 'right' : 'left';
        ctx.fillText(rowText(r, o.textType), tipX + dir * 4, yT + rh / 2);
      }
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.globalAlpha = dim;

  /* ---- the levels ---- */
  const level = (price, col, style, width = 1) => {
    if (!Number.isFinite(price)) return;
    ctx.strokeStyle = rgba(col);
    ctx.lineWidth = width;
    ctx.setLineDash(dashFor(style));
    ctx.beginPath();
    ctx.moveTo(vx0, Math.round(g.yOf(price)) + 0.5);
    ctx.lineTo(lineEnd, Math.round(g.yOf(price)) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
  };
  if (o.showVah) level(vp.vah, o.vahColor, o.vahStyle);
  if (o.showVal) level(vp.val, o.valColor, o.valStyle);
  if (o.showPoc) {
    if (o.pocBorder && pocRow) {
      /* Exocharts' POC BORDER: the row outlined rather than a line through it, optionally run
         across the whole range. Two marks for the same price would be one too many, so this
         replaces the line rather than joining it. */
      const px1 = o.pocFullSpan ? lineEnd : baseX + dir * maxW;
      ctx.strokeStyle = rgba(o.pocColor);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(baseX, Math.round(pocRow.yT) + 0.5);
      ctx.lineTo(px1, Math.round(pocRow.yT) + 0.5);
      ctx.moveTo(baseX, Math.round(pocRow.yT + pocRow.rh) - 0.5);
      ctx.lineTo(px1, Math.round(pocRow.yT + pocRow.rh) - 0.5);
      ctx.stroke();
    } else {
      level(poc, o.pocColor, o.pocStyle);
    }
  }

  /* ---- the developing pair ---- */
  if ((o.showDevPoc || o.showDevVa) && bars.length > 1) {
    const key = `${t0}|${t1}|${step}|${o.vaPct}|${bars.length}|${bars[bars.length - 1].volume}`;
    const dev = developingSeries(bars, step, o.vaPct, key);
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
    /* "Dash custom, defined": the switch decides whether the frame uses a dash at all, the pick
       decides which. Off is a solid frame, which is what the box would draw with no dash set. */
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
    const cx = Math.round(baseX + dir * (maxW + 9)) + 0.5;
    const yo = g.yOf(open);
    const yc = g.yOf(close);
    const bodyY = Math.round(Math.min(yo, yc));
    const bodyH = Math.max(1, Math.abs(yc - yo));
    const t = o.candleType;
    ctx.globalAlpha = dim * 0.85;
    ctx.strokeStyle = col;
    ctx.fillStyle = rgba(col + 'd9');
    ctx.lineWidth = 1;

    /* The wick belongs to the types that claim to show the range's HIGH and LOW; Color Box and OC
       say in their own names that they do not, so drawing one there would be a fourth type
       wearing a third type's label. */
    if (t === 'Color Candle' || t === 'Bordered Candle' || t === 'OHLC') {
      ctx.beginPath();
      ctx.moveTo(cx, Math.round(g.yOf(phi)) + 0.5);
      ctx.lineTo(cx, Math.round(g.yOf(plo)) + 0.5);
      ctx.stroke();
    }
    if (t === 'OHLC' || t === 'OC') {
      /* The bar form: open ticks left, close ticks right, no body at all. */
      ctx.beginPath();
      ctx.moveTo(cx - 5, Math.round(yo) + 0.5);
      ctx.lineTo(cx, Math.round(yo) + 0.5);
      ctx.moveTo(cx, Math.round(yc) + 0.5);
      ctx.lineTo(cx + 5, Math.round(yc) + 0.5);
      if (t === 'OC') {
        ctx.moveTo(cx, Math.round(yo) + 0.5);
        ctx.lineTo(cx, Math.round(yc) + 0.5);
      }
      ctx.stroke();
    } else {
      ctx.fillRect(cx - 3, bodyY, 7, bodyH);
      if (t === 'Bordered Candle') {
        ctx.strokeStyle = PALETTE.ink;
        ctx.strokeRect(cx - 3.5, bodyY + 0.5, 7, bodyH);
      }
    }
    ctx.globalAlpha = dim;
  }

  /* Diagnostic: cheap, read-only, and the only way to answer "why is this profile shaped like
     that" from the field without a debugger. The grid it chose is the answer nine times in ten. */
  if (typeof window !== 'undefined') {
    window.__frvpDiag = {
      tick: g.tickSize, step, rows: vp.rows.length, bars: bars.length, i0, i1,
      lo: vp.lo, hi: vp.hi, poc, vah: vp.vah, val: vp.val, maxW, volume: o.volume,
    };
  }

  if (o.showInfo) {
    const cols = infoRows(vp, bars, {
      dec: Number.isFinite(g.priceDecimals) ? g.priceDecimals : 1,
      oiSeries: g.oiSeries, i0, i1, rekt: g.rekt, t0, t1,
    });
    /* Seated on the side the profile is drawn from, so the reading and the shape it describes are
       the same object rather than two things that happen to share a range. */
    drawInfo(ctx, cols, right ? vx1 - 2 : vx0 + 2, right, Math.max(LEGEND_H, g.yOf(vp.hi)),
      g.plotW, o, dim);
    ctx.globalAlpha = dim;
  }
}
