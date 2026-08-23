/* The liquidation heatmap - the archive drawn as one continuous field of time x price.
 *
 * WHY THIS IS ITS OWN FILE. The first version of this lived inside the map view as forty lines
 * that painted one opaque rectangle per snapshot-bucket onto a black canvas and blitted it with
 * smoothing off. Every failing of it came from that shape: a $500 bucket over a $25,000 band is
 * two per cent of the height, so the cells were eighteen pixels tall and the field read as
 * masonry; a five-minute cadence over a nine-hundred-pixel plot leaves black between the columns,
 * so it also read as masonry with gaps; and a two-stop ramp that jumps to amber past one threshold
 * has no midtones at all, so everything was either invisible or shouting. That is what "looks AI
 * generated and can barely be used" was looking at.
 *
 * The reference for this instrument is CoinGlass's liquidation heatmap, which is what the whole
 * market means by the words. Its grammar, which this follows: the plot is FILLED - the coldest
 * colour of the ramp is the background, so the surface is continuous and a hole in it means
 * something; levels read as thin horizontal streaks running forward through time; the ramp is
 * perceptual and monotonic (deep violet, indigo, teal, green, yellow) so brightness alone says
 * size; candles sit on top; and a colour bar names what the brightest end is worth in dollars.
 *
 * Where we are not copying them: their field is MODELLED. They infer where liquidations must be
 * from volume and an assumed leverage. Ours is measured - every streak is the real liquidationPx
 * of a real Hyperliquid account that the sweep read that minute, which is why a level here can be
 * clicked through to the wallet behind it. The picture is the same instrument; the data underneath
 * is the thing nobody else has.
 *
 * Everything here is pure apart from the offscreen canvas it fills, so tools/verify-liqheat.mjs
 * can drive it without a browser.
 */

import { cfont } from './draw.js';

/* ------------------------------------------------------------------ colour */

/* Ramps are given as evenly-spaced stops and expanded to a 256-entry lookup once. Stop zero is
   the FLOOR - what an empty cell is painted - which is why none of these begins at black: a field
   whose background is the page has no surface, and every gap in it looks like data. */
export const RAMPS = {
  viridis: {
    label: 'Viridis',
    stops: ['#3b0f52', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725'],
  },
  inferno: {
    label: 'Inferno',
    stops: ['#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4446', '#ed6925', '#fb9b06', '#f7d13d', '#fcffa4'],
  },
  ice: {
    label: 'Ice',
    stops: ['#08132b', '#102a54', '#14487c', '#1a6ea3', '#2b95c0', '#57bcd4', '#93d9e3', '#c9edf1', '#ffffff'],
  },
  ember: {
    label: 'Ember',
    stops: ['#180c14', '#3a1020', '#5f142a', '#8a1c30', '#b52f2c', '#d75524', '#ee8420', '#f8b53a', '#ffe08a'],
  },
};

const LUTS = new Map();

const hexRgb = (h) => {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};

/** 256 x RGB for a named ramp, built once. */
export function rampLut(name) {
  const key = RAMPS[name] ? name : 'viridis';
  let lut = LUTS.get(key);
  if (lut) return lut;
  const stops = RAMPS[key].stops.map(hexRgb);
  lut = new Uint8Array(256 * 3);
  const segs = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * segs;
    const s = Math.min(segs - 1, Math.floor(t));
    const f = t - s;
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = Math.round(stops[s][c] + (stops[s + 1][c] - stops[s][c]) * f);
  }
  LUTS.set(key, lut);
  return lut;
}

/** The ramp's floor colour as a CSS string - what the plot is cleared to. */
export const rampFloor = (name) => (RAMPS[name] ? RAMPS[name] : RAMPS.viridis).stops[0];

/* ---------------------------------------------------------------- hygiene */

/**
 * Drop the snapshots that are a measurement of OUR sweep rather than of the market.
 *
 * The poller rebuilds its whale set on every restart, and for a few minutes afterwards it is
 * holding a third of the accounts it normally does. Those snapshots are real files with real
 * numbers in them, and drawn as-is they print a vertical seam straight down the field - every
 * level dimmer, several missing - at whatever minute the service happened to bounce. On a
 * liquidation map that is not a cosmetic problem: a column where the whole book thinned at once
 * is exactly what a cascade looks like, so the artefact tells the reader something that did not
 * happen.
 *
 * A snapshot carrying well under the window's usual account count is not a thin market, it is a
 * half-warmed sweep, so it is left out and the column before it holds. The threshold is generous
 * because a genuinely quieter hour still samples nearly every whale.
 */
export function usableSnaps(snaps) {
  if (snaps.length < 8) return snaps;
  const whales = snaps.map((s) => Number(s.whales) || 0).sort((a, b) => a - b);
  const med = whales[whales.length >> 1];
  if (!med) return snaps;
  const floor = med * 0.72;
  const kept = snaps.filter((s) => (Number(s.whales) || 0) >= floor);
  /* Never hand back so little that the picture changes character - if most of the window was
     swept thin, that IS the window, and saying so is better than showing an hour of it. */
  return kept.length >= snaps.length * 0.5 ? kept : snaps;
}

/* ------------------------------------------------------------------- band */

/* A liquidation price this far from the mark is not a liquidation price. Hyperliquid reports some
   at 163 billion against a 77,000 mark, and one of those sets the top of the axis and draws
   everything else into the bottom fortieth of the canvas. */
const SANE_MULT = 20;

/**
 * The price band the field is drawn over.
 *
 * The price PATH is the spine of the picture, so it is always inside the band with room to
 * breathe; the levels are the reason to look, so the band opens out to cover the dense part of
 * the ladder; and a cap keeps one far-out whale from flattening the rest. That order matters -
 * fitting to the levels first is how the earlier version ended up with the candles as a white
 * thread across the middle.
 *
 * @param {Array} snaps    archived snapshots, oldest first
 * @param {Array} candles  optional OHLC over the same window
 * @param {number} awayCap how far past the last mark the band may reach, as a fraction. The wall
 *   view settled on fifteen per cent for the same reason: the ladder genuinely runs to minus sixty
 *   and plus eighty, and showing all of it turns the candles into a thread across the middle.
 */
export function fitHeatBand(snaps, candles = [], awayCap = 0.14) {
  let mark = null;
  for (let i = snaps.length - 1; i >= 0 && mark == null; i--) {
    if (Number.isFinite(snaps[i].mark) && snaps[i].mark > 0) mark = snaps[i].mark;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const sn of snaps) {
    if (Number.isFinite(sn.mark) && sn.mark > 0) { lo = Math.min(lo, sn.mark); hi = Math.max(hi, sn.mark); }
  }
  for (const c of candles) {
    if (Number.isFinite(c.l)) lo = Math.min(lo, c.l);
    if (Number.isFinite(c.h)) hi = Math.max(hi, c.h);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi) return null;

  /* Where the notional actually is: walk in from both ends by weight and stop once a tenth of it
     has been trimmed off each tail. That is a much steadier reading than min/max, which one
     account with a 4,000-dollar liquidation price can own outright. */
  const rows = [];
  let total = 0;
  for (const sn of snaps) {
    for (const b of sn.buckets) {
      const p = b[0];
      if (!Number.isFinite(p) || p <= 0) continue;
      if (mark && (p < mark / SANE_MULT || p > mark * SANE_MULT)) continue;
      const v = (b[1] || 0) + (b[2] || 0);
      if (v <= 0) continue;
      rows.push([p, v]);
      total += v;
    }
  }
  if (rows.length) {
    rows.sort((a, b) => a[0] - b[0]);
    const cut = total * 0.10;
    let acc = 0;
    let bLo = rows[0][0];
    for (const r of rows) { acc += r[1]; if (acc >= cut) { bLo = r[0]; break; } }
    acc = 0;
    let bHi = rows[rows.length - 1][0];
    for (let i = rows.length - 1; i >= 0; i--) { acc += rows[i][1]; if (acc >= cut) { bHi = rows[i][0]; break; } }
    lo = Math.min(lo, bLo);
    hi = Math.max(hi, bHi);
  }

  /* The cap, measured from the last mark, but it may never crop the price path - a heatmap whose
     candles run off the top is broken in a way no amount of pretty field makes up for. */
  if (mark) {
    let pLo = Infinity;
    let pHi = -Infinity;
    for (const sn of snaps) {
      if (Number.isFinite(sn.mark) && sn.mark > 0) { pLo = Math.min(pLo, sn.mark); pHi = Math.max(pHi, sn.mark); }
    }
    for (const c of candles) {
      if (Number.isFinite(c.l)) pLo = Math.min(pLo, c.l);
      if (Number.isFinite(c.h)) pHi = Math.max(pHi, c.h);
    }
    if (Number.isFinite(pLo)) {
      lo = Math.max(lo, Math.min(pLo, mark * (1 - awayCap)));
      hi = Math.min(hi, Math.max(pHi, mark * (1 + awayCap)));
    }
  }
  const pad = (hi - lo) * 0.03;
  lo -= pad;
  hi += pad;
  if (!(hi > lo)) return null;
  return [lo, hi];
}

/* ------------------------------------------------------------------ field */

const nearestBelow = (arr, t) => {
  let lo = 0;
  let hi = arr.length - 1;
  let out = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] <= t) { out = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return out;
};

/** Median gap between snapshots - the cadence, used to tell an ordinary interval from an outage. */
export function cadenceMs(snaps) {
  if (snaps.length < 3) return 5 * 60_000;
  const gaps = [];
  for (let i = 1; i < snaps.length; i++) {
    const g = snaps[i].t - snaps[i - 1].t;
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return 5 * 60_000;
  gaps.sort((a, b) => a - b);
  return gaps[gaps.length >> 1];
}

/**
 * Turn the snapshots into a coloured raster.
 *
 * Each snapshot becomes one column of intensities. A bucket does not fill its cell edge to edge -
 * it is splatted with a raised-cosine kernel about its own price, spanning the bucket's height,
 * which is honest (the bucket IS a rounding of real prices to that step) and is what makes the
 * result read as streaks rather than as bricks. Columns are then sampled onto the pixel grid by
 * TIME, holding the last snapshot forward, so the ordinary five-minute cadence draws a continuous
 * surface while a real outage - a gap several cadences wide - stays visibly empty.
 *
 * @returns {{canvas:HTMLCanvasElement|null, vmax:number, cols:number, rows:number, gaps:number}}
 */
export function buildField(snaps, opts) {
  const {
    lo, hi, t0, t1,
    cols = 900, rows = 480,
    quantile = 0.985, gamma = 0.62, gain = 1,
    /* 'both' | 'long' | 'short' - which side of the book the field is a picture of. */
    side = 'both',
    ramp = 'viridis',
    makeCanvas,
  } = opts;
  const out = { canvas: null, vmax: 0, cols, rows, gaps: 0 };
  if (!snaps.length || !(hi > lo) || !(t1 > t0)) return out;

  const span = hi - lo;
  const n = snaps.length;
  const acc = new Float32Array(n * rows);
  const times = new Float64Array(n);

  /* ONE STREAK HEIGHT FOR THE WHOLE FIELD, taken from the MEDIAN bucket step.
   *
   * The server picks the step per sweep, and it wobbles - BTC's day carries 312 snapshots at $500
   * and three at $1,000. Sizing each column's kernel from its own snapshot made those three twice
   * as tall at the same brightness, and they printed as a bright vertical seam straight down the
   * plot at whatever minute the sweep happened to widen. A seam like that is indistinguishable
   * from a real market event, which makes it worse than ugly. The step is a property of the coin,
   * not of the minute, so the median across the window is the honest one to draw with. */
  const steps = snaps.map((sn) => (sn.bucketSize > 0 ? sn.bucketSize : span / 200)).sort((a, b) => a - b);
  const step = steps[steps.length >> 1] || span / 200;
  /* Half the streak's height in rows, floored so a very fine bucket still lights a pixel and its
     neighbours rather than aliasing in and out as the band is stretched, and capped so a coarse
     one cannot wash the plot. */
  const hs = Math.min(rows / 24, Math.max(0.9, (step / span) * rows * 0.55));
  const ihs = Math.ceil(hs);

  for (let i = 0; i < n; i++) {
    const sn = snaps[i];
    times[i] = sn.t;
    const base = i * rows;
    for (const b of sn.buckets) {
      const p = b[0];
      if (!Number.isFinite(p) || p < lo || p > hi) continue;
      const v = side === 'long' ? (b[1] || 0) : side === 'short' ? (b[2] || 0) : (b[1] || 0) + (b[2] || 0);
      if (v <= 0) continue;
      const rc = (1 - (p - lo) / span) * (rows - 1);
      const r0 = Math.max(0, Math.floor(rc - ihs));
      const r1 = Math.min(rows - 1, Math.ceil(rc + ihs));
      for (let r = r0; r <= r1; r++) {
        const d = Math.abs(r - rc) / hs;
        if (d >= 1) continue;
        acc[base + r] += v * 0.5 * (1 + Math.cos(Math.PI * d));
      }
    }
  }

  /* The brightest end. A straight maximum hands the whole ramp to one whale and leaves the rest of
     the field in the floor colour, so the top is a high quantile of what is actually lit. */
  const lit = [];
  const stride = Math.max(1, Math.floor((n * rows) / 240_000));
  for (let k = 0; k < acc.length; k += stride) if (acc[k] > 0) lit.push(acc[k]);
  if (!lit.length) return out;
  lit.sort((a, b) => a - b);
  /* GAIN is the reader's control, and it moves the top of the ramp rather than the colours: turn
     it up and less notional is needed to reach the bright end, so the faint ladder either side of
     price comes out of the floor. Dividing here means the colour bar keeps telling the truth -
     what it prints is what the brightest pixel is actually worth. */
  const vmax = (lit[Math.min(lit.length - 1, Math.floor(lit.length * quantile))] || lit[lit.length - 1])
    / Math.max(0.05, gain);
  out.vmax = vmax;

  const cv = makeCanvas ? makeCanvas(cols, rows) : (typeof document !== 'undefined' ? document.createElement('canvas') : null);
  if (!cv) return out;
  cv.width = cols;
  cv.height = rows;
  const octx = cv.getContext('2d');
  const img = octx.createImageData(cols, rows);
  const px = img.data;
  const lut = rampLut(ramp);
  const cad = cadenceMs(snaps);
  /* HOW LONG A COLUMN MAY HOLD THE READING BEFORE IT.
   *
   * A liquidation level is an account's position, not a print - it is there for hours, and the
   * sweep sampling it every five minutes is a convenience, not the resolution of the thing being
   * measured. So a column with no snapshot of its own carries the last one forward, and only a
   * real outage - three quarters of an hour with nothing behind it - shows through as empty.
   * Without the generous floor here, filtering out a fifteen-minute run of half-warmed sweeps
   * simply moved the seam rather than removing it. */
  const holdMs = Math.max(cad * 2.5, 45 * 60_000);
  const inv = 1 / vmax;

  /* Column -> snapshot, by time. */
  const src = new Int32Array(cols);
  for (let x = 0; x < cols; x++) {
    const tx = t0 + ((x + 0.5) / cols) * (t1 - t0);
    const i = nearestBelow(times, tx);
    src[x] = i >= 0 && tx - times[i] <= holdMs ? i : -1;
    if (src[x] < 0) out.gaps++;
  }

  for (let y = 0; y < rows; y++) {
    const rowOff = y * cols * 4;
    for (let x = 0; x < cols; x++) {
      const i = src[x];
      let t = 0;
      if (i >= 0) {
        const v = acc[i * rows + y] * inv;
        t = v <= 0 ? 0 : v >= 1 ? 1 : Math.pow(v, gamma);
      }
      const li = (t * 255) | 0;
      const o = rowOff + x * 4;
      px[o] = lut[li * 3];
      px[o + 1] = lut[li * 3 + 1];
      px[o + 2] = lut[li * 3 + 2];
      px[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  out.canvas = cv;
  return out;
}

/* ----------------------------------------------------------------- hits */

/**
 * Merge liquidations that land on the same spot of the plot into one mark.
 *
 * A cascade is not twelve events a reader wants to count, it is one event - and drawn as twelve
 * overlapping discs it is a blob whose size says nothing, because the twelfth circle covers the
 * first eleven and the ink stops accumulating. Merging by PIXEL rather than by price or by minute
 * is the honest rule here: two liquidations are the same mark exactly when a reader could not have
 * told them apart anyway, which depends on the zoom, which is the thing that changes.
 *
 * The merged mark carries the summed notional, the count, and the largest single hit inside it -
 * so the disc is sized by what the cascade was worth, and clicking it goes to the biggest wallet
 * in it rather than to whichever one happened to be last.
 *
 * @param hits  rows with { ts, price, usd, side, address }
 * @param toXY  (hit) => [x, y] in plot pixels, or null if it is off the plot
 * @param cell  how many pixels apart two marks must be to stay separate
 */
export function clusterHits(hits, toXY, cell = 7) {
  const out = [];
  const byCell = new Map();
  for (const h of hits) {
    const xy = toXY(h);
    if (!xy) continue;
    const usd = Number(h.usd) || 0;
    /* Sides never merge. A long being force-sold and a short being force-bought at the same price
       in the same minute is two markets meeting, not one event, and averaging their colours would
       say something that did not happen. */
    const key = `${h.side}|${Math.round(xy[0] / cell)}|${Math.round(xy[1] / cell)}`;
    let m = byCell.get(key);
    if (!m) {
      m = { x: xy[0], y: xy[1], usd: 0, n: 0, side: h.side, top: h, ts: h.ts, price: h.price };
      byCell.set(key, m);
      out.push(m);
    }
    m.usd += usd;
    m.n += 1;
    if (usd > (Number(m.top.usd) || 0)) m.top = h;
    /* The mark sits where the WEIGHT is, so a big liquidation with a small one beside it does not
       drag the disc off the price that mattered. */
    if (m.usd > 0) {
      const w = usd / m.usd;
      m.x += (xy[0] - m.x) * w;
      m.y += (xy[1] - m.y) * w;
    }
    if (h.ts < m.ts) m.ts = h.ts;
  }
  /* Biggest last, so the loudest mark is the one on top and the one a click finds first. */
  out.sort((a, b) => a.usd - b.usd);
  return out;
}

/* --------------------------------------------------------------- candles */

/**
 * The interval one candle covers, taken as the median gap.
 *
 * Needed because a candle's WIDTH has to come from time, not from a count. Both views sized their
 * bars as plotWidth / howManyCandles, which is right only while the whole series is on screen: zoom
 * in and the picture magnifies but the candles stay the same width, which is the single clearest
 * tell that a pane is not really a chart. Worse, once the view can be pushed past the newest data
 * the count includes bars that are off-screen, so the bodies shrink as you scroll into empty space.
 *
 * Median rather than first-minus-second: a series that spans a venue outage has one enormous gap
 * in it, and a mean would let that one hole set the width of every bar.
 */
export function candleStepMs(candles) {
  if (!candles || candles.length < 3) return 0;
  const gaps = [];
  for (let i = 1; i < candles.length; i++) {
    const g = candles[i].t - candles[i - 1].t;
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return 0;
  gaps.sort((a, b) => a - b);
  return gaps[gaps.length >> 1];
}

/** How wide one candle is, in pixels, for a plot showing `spanMs` across `plotW`. */
export function candleWidth(candles, spanMs, plotW, fill = 0.62) {
  const step = candleStepMs(candles);
  if (!(step > 0) || !(spanMs > 0)) return Math.max(1, plotW / Math.max(1, (candles || []).length));
  return Math.max(1, (step / spanMs) * plotW * fill);
}

/**
 * The candle under a timestamp, if the pointer is actually within one.
 *
 * A chart's legend follows the crosshair - you read the bar you are pointing at, not the last one
 * on the tape - and neither of these views did that, so the numbers in the corner were a constant
 * whatever you were looking at. Half a step either side, so the answer changes at the boundary
 * between two bars rather than at their centres.
 */
export function candleAt(candles, ms, step) {
  if (!candles || !candles.length) return null;
  const w = (step || candleStepMs(candles)) || 0;
  if (!(w > 0)) return null;
  let lo = 0;
  let hi = candles.length - 1;
  let at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].t <= ms) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  /* Before the first bar, the first bar is still the candidate - its own span may reach back. */
  const c = candles[at >= 0 ? at : 0];
  return ms >= c.t - w * 0.5 && ms < c.t + w * 1.5 ? c : null;
}

/* -------------------------------------------------------------- viewport */

/* HOW FAR PAST THE NEWEST DATA THE VIEW MAY BE PUSHED, as a fraction of the visible span.
 *
 * This is the whole of "I cannot even scroll to the right". Without it the newest point is welded
 * to the right edge: panning "works" in the sense that the code runs, and the chart still feels
 * locked, because there is nowhere to push price TO. Every real charting tool lets the last bar be
 * dragged left into empty space, and that empty space is where you look when you are asking what
 * happens next - which on a liquidation map is the entire question.
 *
 * One whole screen, which is what the chart next door settled on (lib/viewport.js OVERSCROLL) after
 * half a screen turned out to be mean enough that people hit the wall mid-drag - and hitting an
 * invisible wall while still dragging is indistinguishable from the thing resetting.
 */
export const OVERSCROLL = 1;

/** The narrowest window a gesture may zoom to, so it cannot be zoomed into a single instant. */
export const MIN_SPAN_MS = 5 * 60_000;

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Put a proposed window back inside what the data and the overscroll allow.
 *
 * The rules, in the order they are applied and for the reason each exists:
 *  - the span is never narrower than MIN_SPAN_MS and never wider than the whole record plus its
 *    overscroll, because both ends of that produce a plot with nothing legible on it;
 *  - the LEFT edge may not go before the oldest point, because there is no data there and empty
 *    space on the left reads as missing history rather than as room;
 *  - the RIGHT edge may go past the newest by a whole span, because that space is the point.
 *
 * Returns null when the window it was handed is the whole record - the caller stores null for
 * "following", which is what keeps the view pinned to the live edge as new data arrives.
 */
export function clampWindow(t0, t1, dataT0, dataT1, minSpan = MIN_SPAN_MS) {
  const full = Math.max(1, dataT1 - dataT0);
  let span = clampN(t1 - t0, minSpan, full * (1 + OVERSCROLL));
  let a = t0;
  const maxRight = dataT1 + span * OVERSCROLL;
  if (a + span > maxRight) a = maxRight - span;
  if (a < dataT0) a = dataT0;
  /* Re-check the span against what is left after the left edge was pinned, or a window wider than
     the record ends up hanging off the right with the data crushed into a corner. */
  span = Math.min(span, maxRight - a);
  return { t0: a, t1: a + span };
}

/** true when this window is the whole record and the caller should go back to following. */
export const isFullWindow = (w, dataT0, dataT1) =>
  !w || (w.t0 <= dataT0 + 1 && w.t1 >= dataT1 - 1);

/**
 * Zoom about a point, given as a fraction across the plot.
 *
 * The anchor is what makes a wheel feel like a chart rather than like a slider: the timestamp
 * under the cursor stays under the cursor. Kept in floats - rounding per event makes the anchor
 * wobble under the pointer, which is exactly the cheap-feeling jitter a chart must not have.
 */
export function zoomWindow(vt0, vt1, dataT0, dataT1, factor, anchorFrac = 1, minSpan = MIN_SPAN_MS) {
  const span = Math.max(1, vt1 - vt0);
  const at = vt0 + span * clampN(anchorFrac, 0, 1);
  const want = span * factor;
  const t0 = at - (at - vt0) * (want / span);
  return clampWindow(t0, t0 + want, dataT0, dataT1, minSpan);
}

/** Slide the window by a number of milliseconds, keeping its span. */
export function panWindow(vt0, vt1, dataT0, dataT1, deltaMs, minSpan = MIN_SPAN_MS) {
  const span = Math.max(1, vt1 - vt0);
  return clampWindow(vt0 + deltaMs, vt0 + deltaMs + span, dataT0, dataT1, minSpan);
}

/* ------------------------------------------------------------------- axes */

const NICE = [1, 2, 2.5, 5, 10];

/** Round price rungs across a band - the numbers somebody would say out loud. */
export function priceTicks(lo, hi, target = 7) {
  const raw = (hi - lo) / Math.max(2, target);
  if (!(raw > 0)) return [];
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pow;
  const step = (NICE.find((k) => f <= k) ?? 10) * pow;
  const out = [];
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) out.push(p);
  return out;
}

/* Time steps a clock would use, aligned to their own boundary in UTC. Anything below a day divides
   the day evenly, so the rungs land on :00 and :30 rather than wherever the window started. */
const MIN = 60_000;
const TIME_STEPS = [
  MIN, 2 * MIN, 5 * MIN, 10 * MIN, 15 * MIN, 30 * MIN,
  60 * MIN, 2 * 60 * MIN, 3 * 60 * MIN, 6 * 60 * MIN, 12 * 60 * MIN,
  86_400_000, 2 * 86_400_000, 7 * 86_400_000,
];

/**
 * Round time rungs, each labelled for its own resolution, with the ones that open a new UTC day
 * marked major so the axis can print the date there and only there.
 */
export function timeTicks(t0, t1, target = 6) {
  const span = t1 - t0;
  if (!(span > 0)) return [];
  const want = span / Math.max(2, target);
  const step = TIME_STEPS.find((s) => s >= want) ?? TIME_STEPS[TIME_STEPS.length - 1];
  const out = [];
  const first = Math.ceil(t0 / step) * step;
  for (let ms = first; ms <= t1; ms += step) {
    const d = new Date(ms);
    const midnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0;
    const major = step >= 86_400_000 || midnight;
    out.push({
      ms,
      major,
      label: major
        ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
        : `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`,
    });
  }
  return out;
}

/* --------------------------------------------------------------- colourbar */

/**
 * The scale, drawn small in a corner of the plot: what the ramp's two ends are worth. Without it
 * the field is a picture; with it the field is a reading.
 */
export function drawColorbar(ctx, x, y, w, h, ramp, vmax, fmtUsd) {
  const lut = rampLut(ramp);
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  for (let i = 0; i <= 8; i++) {
    const li = Math.round((i / 8) * 255);
    g.addColorStop(i / 8, `rgb(${lut[li * 3]},${lut[li * 3 + 1]},${lut[li * 3 + 2]})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.font = cfont(10);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(226,229,238,0.72)';
  ctx.textAlign = 'right';
  /* NAME THE QUANTITY. A bar reading "less ... $69.2M" says which end is bigger and not what the
     number counts, which on a map with three plausible units - accounts, coins, dollars - is the
     one thing the reader has to guess. */
  ctx.fillText('Notional at a level', x - 6, y + h / 2);
  ctx.textAlign = 'left';
  ctx.fillText(fmtUsd(vmax), x + w + 6, y + h / 2);
}
