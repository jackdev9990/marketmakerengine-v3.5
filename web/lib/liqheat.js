/* THE PLOT'S OWN MATHS: candles against a window, zoom and pan, and the ticks on both axes.
 *
 * It began as the liquidation heatmap's module - a field of time by price, built from the recorded
 * sweep - and outlived it. The field went on 2026-08-23 with the tab it drew: the archive behind it
 * is sampled every few minutes, so every level arrived as a row of dashes with holes in it, and the
 * holes were not quiet minutes but minutes nobody wrote. What is left here is what both remaining
 * tabs use, and it is the part that was never about heat: where a candle sits in a window, how wide
 * it should be, what happens to that window when somebody scrolls, and where the labelled lines go.
 *
 * Pure, so tools/verify-liqheat.mjs can drive it in node.
 */

import { cfont } from './draw.js';

/* ------------------------------------------------------------------ colour */

const LUTS = new Map();

const hexRgb = (h) => {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};

/* ---------------------------------------------------------------- hygiene */

/* ------------------------------------------------------------------- band */

/* A liquidation price this far from the mark is not a liquidation price. Hyperliquid reports some
   at 163 billion against a 77,000 mark, and one of those sets the top of the axis and draws
   everything else into the bottom fortieth of the canvas. */
const SANE_MULT = 20;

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

/* ----------------------------------------------------------------- hits */

/* --------------------------------------------------------------- candles */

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

