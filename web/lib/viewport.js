import { hhmmss, mmdd, isMidnight } from './timefmt.js';
/* Viewport model.
 *
 * The chart is driven by "how many bars are visible", not by "how wide is a bar". Bar width is
 * then derived: barW = plotWidth / visibleCount. That is how professional charts behave - the
 * plot always fills its pane exactly, at every zoom level and every window size, and there is no
 * way to end up with empty space on the right or bars running off the edge.
 *
 * Zooming changes visibleCount. Panning changes the right edge index. NEITHER edge is clamped
 * to the data (owner, 2026-10-03: free roam like TradingView - the view may sit entirely in
 * blank space past either end of the tape; only zoom has limits).
 */

export const ZOOM = {
  min: 2,        // fewest bars on screen; was 8 - he asked to zoom into a single ladder, and the
                 // bar math holds at 2 (1 leaves no left neighbour for the open chain)
  max: 1500,     // most bars on screen
  step: 1.28,    // per wheel notch; matches the wheel handler's feel in app.js
};

export function createViewport(defaults = {}) {
  return {
    count: defaults.count ?? 55,   // bars visible; default chosen so clusters stay readable
    right: null,                   // index of the RIGHTMOST visible bar; null = pin to latest
    priceLo: 0,
    priceHi: 0,
    manualScale: false,
    slack: 0,        // bars of rubber-band overshoot a gesture is currently holding
  };
}

/* How far PAST the newest bar the view may be scrolled, as a fraction of the visible count.
 *
 * Without this the newest bar is welded to the right edge and the chart cannot be centred: there
 * is nowhere to push price to, so the thing feels locked even though panning "works". Every real
 * charting tool lets the last bar be dragged left into empty space, because that empty space is
 * where you look when you are asking what happens next. */
/* How far past the newest bar the view may be pushed, as a fraction of the visible count.
 *
 * Half a screen was too mean; one screen was its own wall; ten screens still was one - the owner
 * planning levels ahead hit it twice and asked for the real thing: "unlimited". So the allowance
 * is now unbounded. Nothing downstream needs a bound: the renderer only ever draws bars that
 * exist (the blank is background plus the extrapolated time axis, and timeTicks labels only what
 * is on screen), the automarker peel saturates at the frame, and the Now button and the live
 * lock always walk the view home. The blank past the wall was never protecting anything. */
export const OVERSCROLL = Infinity;

/* HOW FAR OUT THIS PARTICULAR CHART MAY ZOOM.
 *
 * ZOOM.max is 1,500 bars, which is generous for a footprint and mean for a market profile: a
 * profile tab opens on twenty sessions, and at 30m that is 960 bars - so two wheel notches hit
 * the ceiling and the third did nothing at all, which reads as the chart jamming. A mode that
 * draws one shape per SESSION is not bound by the same cost the cluster grid is, so it can say
 * so: `vp.maxCount` raises the ceiling for that viewport and nothing else. */
export function maxCount(vp) {
  if (vp && vp.deepZoom) return DEEP_ZOOM_MAX;
  return Math.max(ZOOM.min, vp && vp.maxCount > 0 ? vp.maxCount : ZOOM.max);
}

/* DEEP ZOOM - the nav strip's latch lifts the ceiling for this viewport. On, the count may grow
 * until every bar the window has actually loaded is one hairline column: the reference's
 * far-out view, where a week of tape shrinks into a candle outline and the price axis stretches
 * to hold all of it. Nothing downstream needs to know - range() clamps the count to the bars
 * that exist, and the footprint leaves honestly on its own (cells stop drawing below their
 * pixel floors and the chart degrades to plain candles), so a huge ceiling costs nothing but
 * the arithmetic. */
export const DEEP_ZOOM_MAX = 500000;

/**
 * Index range currently on screen.
 *
 * `right` may sit beyond the last bar; `to` is then clamped to the data while `count` is not, so
 * the missing bars simply leave blank space at the right edge. Nothing downstream has to know:
 * the slice is shorter, and bars are still drawn from x=0 at one bar-width apart.
 */
export function range(vp, total) {
  const count = Math.max(1, Math.min(Math.round(vp.count), total));
  const maxRight = total - 1 + Math.floor(count * OVERSCROLL);
  const right = vp.right == null
    ? total - 1
    : Math.min(Math.round(vp.right), maxRight);
  /* `from` wants to go negative when the view is scrolled past the OLDEST bar - the same free
     roam the future side already has. `from` itself stays >= 0 (it is the global index of the
     first real bar on screen, which every consumer assumes); the leading blank travels as
     `lead`, in slots, and the draw offsets its x map by it. */
  const rawFrom = right - count + 1;
  return { from: Math.max(0, rawFrom), to: Math.min(total - 1, right), count, lead: Math.max(0, -rawFrom) };
}

export function slice(vp, bars) {
  if (!bars.length) return { bars: [], from: 0, to: -1, count: 0 };
  const r = range(vp, bars.length);
  return { bars: bars.slice(r.from, r.to + 1), ...r };
}

/* A RESIZE CHANGES HOW MANY BARS FIT, NOT HOW WIDE THEY ARE.
 *
 * The model above is right about zooming and wrong about resizing, and the difference is the
 * "it feels weird when I stretch it" report. Bar width is derived - plotW / count - so with the
 * count held, widening the window from 900 to 1800 pixels drew the SAME four bars at twice the
 * width. The picture is a rubber sheet: every candle, every cluster row and every gap between
 * them doubles, nothing new comes into view, and a chart you had set up to read is a different
 * chart because you dragged its edge.
 *
 * Every desk tool holds the SPACING instead. Widen the window and the bars stay the size they
 * were; the extra room is filled with more history. That is the behaviour a person means when
 * they say a window got bigger, and it is the one thing that makes a chart survive being docked,
 * split, undocked and maximised without being re-read each time.
 *
 * So: on a plot-width change that no gesture asked for, count moves with the width and bar width
 * stays put. Zooming still owns count - this only ever runs when the PANE changed size, which is
 * a window resize, a split divider, a side column opening, or a phone turning over.
 *
 * The RIGHT edge is the anchor, because that is the edge the newest bar lives on: extra room
 * reveals older bars to the left, and the bar you were looking at does not move.
 *
 * Returns true when it moved the count, so a caller can persist the new view.
 */
export function holdBarWidth(vp, prevPlotW, plotW, total) {
  /* No previous width is the FIRST frame, where the count is whatever the fit or the saved tab
     chose. There is nothing to hold it against, and inventing one would re-zoom every load. */
  if (!(prevPlotW > 0) || !(plotW > 0) || !(total > 0)) return false;
  /* Half a pixel is a rounding artefact of the layout, not a resize. Without this the count
     creeps every frame that a gutter recomputes a hair differently. */
  if (Math.abs(plotW - prevPlotW) < 0.5) return false;
  const want = vp.count * (plotW / prevPlotW);
  /* The zoom limits, WIDENED to whatever is already on screen. A resize must never drag a view
     back inside a range it was deliberately outside of: the cluster fit picks four bars on a
     volatile session on purpose - "four to eight bars of ladder is a normal working view" - and
     clamping that to the zoom floor of eight doubled the visible bars the first time the window
     moved a pixel. A limit is for gestures that ask to cross it, not for one that did not. */
  /* Widened in BOTH directions, and the second is not symmetry for its own sake: taking the
     floor as min(limit, count) alone PINNED a four-bar view at four, so the pane could be halved
     and the bars would simply grow again - the stretch, back on the shrinking side only, which is
     exactly how it measured on the live site. One bar is the real floor. */
  const lo = Math.max(1, Math.min(ZOOM.min, vp.count, want));
  const hi = Math.max(maxCount(vp), vp.count);
  const next = Math.max(lo, Math.min(hi, want));
  if (Math.abs(next - vp.count) < 1e-6) return false;
  /* The right edge is an INDEX and count is a width in bars, so holding `right` is all it takes
     for the reveal to happen on the left - range() derives `from` from the two. */
  vp.count = next;
  return true;
}

export function barWidth(vp, plotW, total) {
  const r = range(vp, Math.max(1, total));
  return plotW / r.count;
}

/** Zoom keeping `anchorFrac` (0..1 across the plot) pinned to the same bar.
 *  vp.right stays FLOAT here - rounding per wheel event makes the anchor wobble under the
 *  cursor, which is exactly the cheap-feeling jitter a chart must not have. range() rounds. */
export function zoom(vp, total, factor, anchorFrac = 1) {
  /* THE LIVE EDGE AND THE WHEEL, split by direction.
   *
   * ZOOM-OUT at the live edge magnifies in place: the wall is the anchor. Anchoring a zoom-out
   * at a mid-screen cursor walked the right edge into future overscroll on every notch - the
   * bars slid left and the report read "I zoom out and it scrolls to the right" - so the wall
   * kept that job.
   *
   * ZOOM-IN anchors at the CURSOR, pinned or not - owner, 2026-10-01: "the mouse zoom in should
   * also act if I ... hold my mouse to the left side, it should go left and zoom in at the same
   * time ... right now when I zoom in, it zooms in to the last candle for some reason ... it's
   * like zigzagging left to right when I zoom in". The old pinned branch ignored the anchor for
   * BOTH directions, so zooming in at the live edge magnified around the newest bar no matter
   * where the hand was, and the wheel fought the pointer for the anchor. With the hand ON the
   * newest bar the anchored answer IS the live edge (within half a bar) and the pin survives;
   * anywhere left of it the view un-pins and the next notch steers from the cursor, the way
   * every history zoom already does. */
  if (vp.right == null && factor < 1) {
    const before = range(vp, total);
    const anchorIdx = before.from + anchorFrac * (before.count - 1);
    vp.count = Math.max(ZOOM.min, Math.min(maxCount(vp), vp.count * factor));
    const after = Math.max(1, Math.min(vp.count, total));
    const newFrom = anchorIdx - anchorFrac * (after - 1);
    vp.right = newFrom + after - 1;
    /* Re-pin by INTENT: the hand is ON the live bar - within HALF of its column, not the whole
       column. The full-column rule made the lock's zone grow as the count fell: at a four-bar
       view the last bar is an eighth of the screen, so a cursor anywhere near the right side
       re-pinned every notch and the zoom read as "locked into targets" - the chart snapping back
       onto the last candle instead of steering. Half the column still reads as "on the candle"
       and keeps the live pin for the ordinary edge watch; anywhere else steers from the cursor
       and carries the right edge into the future blank. */
    if (anchorFrac >= 1 - 0.5 / Math.max(1, before.count)) vp.right = null;
    clamp(vp, total);
    return;
  }
  if (vp.right == null) {
    vp.count = Math.max(ZOOM.min, Math.min(maxCount(vp), vp.count * factor));
    clamp(vp, total);
    return;
  }
  const before = range(vp, total);
  const anchorIdx = before.from + anchorFrac * (before.count - 1);
  /* Empty space past the last bar is measured in SCREENS, and a zoom preserves that measure.
   *
   * It used to be measured in bars, and the allowance was count * OVERSCROLL - so zooming in
   * shrank the allowance and clamp() hauled the view back toward the newest bar. Parked half a
   * screen into the future and reaching for the wheel, every notch dragged the chart closer to
   * now. That is the "it moves back to present on its own" - it was not following live, it was
   * the wall moving in behind it.
   *
   * Screens are also the right unit on the face of it: a third of a screen of blank space looks
   * like a third of a screen of blank space at every zoom level, which is what makes zooming feel
   * like changing magnification rather than changing position. */
  const over = (vp.right - (total - 1)) / Math.max(1, before.count);

  vp.count = Math.max(ZOOM.min, Math.min(maxCount(vp), vp.count * factor));
  const after = Math.max(1, Math.min(vp.count, total));

  /* The screens-measure of future blank space is a ZOOM-OUT rule: shrinking around the wall
     keeps the blank a third of a screen or whatever it was. Zooming IN from parked-in-the-
     future belongs to the cursor like every other zoom-in - the parked view steers with the
     hand, it does not slide toward now on its own. */
  if (over > 0 && factor > 1) {
    vp.right = total - 1 + over * after;
  } else {
    const newFrom = anchorIdx - anchorFrac * (after - 1);
    vp.right = newFrom + after - 1;
  }
  clamp(vp, total);
}

/* Pan by a possibly-fractional number of bars.
 *
 * This must accumulate on the FLOAT `vp.right`, never on the rounded `range().to`. Reading back
 * the rounded edge each call throws away everything smaller than one bar, so at high zoom - where
 * a bar is 60px wide and a 20px drag is a third of a bar - the chart simply refuses to move, and
 * a slow drag anywhere feels notched instead of continuous. That is the whole of "I cannot look
 * around properly". range() rounds for drawing; the model stays continuous. */
export function pan(vp, total, deltaBars) {
  if (!total) return;
  const current = vp.right == null ? total - 1 : vp.right;
  vp.right = current + deltaBars;
  clamp(vp, total);
}

/** The hard limits on the right edge, in bars. Exported because the rubber band needs to know
 *  where the edge IS before it can resist past it. */
export function limits(vp, total) {
  const count = Math.max(1, Math.min(Math.round(vp.count), total || 1));
  return { lo: -Infinity, hi: (total || 1) - 1 + Math.floor(count * OVERSCROLL) }; // no floor: the past roams as freely as the future
}

export function clamp(vp, total) {
  if (!total) return;
  const count = Math.max(1, Math.min(Math.round(vp.count), total));
  if (vp.right != null) {
    /* SLACK is how far past the limit a gesture is currently allowed to hold the view.
     *
     * clamp() runs on every live message, several times a second. Without this the rubber band
     * would be undone by the next tick - a finger pulling past the end, and the chart snapping
     * back under it before the finger has even lifted, which is worse than no band at all. The
     * gesture sets it, the spring returns it to zero, and at rest it IS zero, so nothing about the
     * ordinary path changes. */
    const slack = vp.slack || 0;
    const maxRight = total - 1 + Math.floor(count * OVERSCROLL) + slack;
    /* No lower bound: the floor at count-1 pinned the oldest bar to the left edge - the mirror
       of the wall the future side already lost. */
    vp.right = Math.min(vp.right, maxRight);
    // Re-pin to the live edge only once genuinely there. The old half-bar tolerance meant a small
    // rightward nudge near the edge snapped to live and stopped tracking the drag.
    /* NO auto-pinning here. Following the live edge is a DECISION - the lock control, the Now
     * button, a reset - never a side effect of a number happening to land near the end.
     *
     * clamp() runs on every live message, several times a second. While it re-pinned on proximity,
     * panning to within a hair of the newest bar meant the next tick silently set right to null,
     * welding the view to the live edge; every further drag was undone by the next message a
     * fraction of a second later. That is the chart resetting on release and refusing to move.
     *
     * The cost of removing it is that scrolling away stops following live until you ask for it
     * again, which is what every charting tool does and is the behaviour people expect. */
  }
}

export function resetZoom(vp, defaults = {}) {
  vp.count = defaults.count ?? 55;
  vp.right = null;
  vp.manualScale = false;
}

/** Fit the price axis to the visible bars, with headroom. */
export function fitPrice(vp, visibleBars, fallbackTick = 10, padPercent = 4, maxSpan = 0, tfMs = 0) {
  if (vp.manualScale || !visibleBars.length) return;
  /* A bar that follows a DATA GAP does not own the axis.
   *
   * When the recorder resumes after a hole, the first stitched bar spans the whole unrecorded
   * move - thousands of dollars in one synthetic candle. Fitting the scale to it crushed every
   * real row below the height a digit needs, so a gap day rendered as coloured bands with no
   * numbers: the axis was owned by the one bar that describes data we do not have. Such a bar
   * still draws - its wick simply runs off-scale - but the fit reads the bars around it. Only
   * bars AFTER a time gap are excluded, never a merely large candle, and never the only bars
   * there are. */
  let skip = null;
  if (tfMs > 0 && visibleBars.length > 2) {
    for (let i = 1; i < visibleBars.length; i++) {
      if (visibleBars[i].timeStart - visibleBars[i - 1].timeStart > tfMs * 1.5) {
        (skip ??= new Set()).add(i);
      }
    }
    if (skip && skip.size >= visibleBars.length - 1) skip = null;
  }
  let lo = Infinity;
  let hi = -Infinity;
  visibleBars.forEach((b, i) => {
    if (skip && skip.has(i)) return;
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
  });
  if (!Number.isFinite(lo)) return;
  const span = hi - lo || fallbackTick * 6;
  const pad = span * (Math.max(0, padPercent) / 100);
  vp.priceLo = lo - pad;
  vp.priceHi = hi + pad;

  /* The cap. A footprint has a minimum readable row height, so a range wider than the one that
   * keeps rows legible is not a view of the data - it is a view of nothing, and the chart drops
   * to plain candles rather than draw quarter-pixel cells. Anchor on the LAST close rather than
   * the middle of the range: what is happening now is the reason the chart is open. */
  if (maxSpan > 0 && vp.priceHi - vp.priceLo > maxSpan) {
    const last = visibleBars[visibleBars.length - 1].close;
    vp.priceLo = last - maxSpan / 2;
    vp.priceHi = last + maxSpan / 2;
  }
}

/* ------------------------------------------------------------- axis ticks
 * Round, human price steps rather than an even division of the range - the difference between a
 * chart that reads like a product and one that reads like a plot. */

export function niceTicks(lo, hi, target = 8) {
  const span = hi - lo;
  if (!(span > 0)) return [];
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const first = Math.ceil(lo / step) * step;
  const out = [];
  for (let p = first; p <= hi + 1e-9; p += step) out.push(Number(p.toFixed(8)));
  return out;
}

/** Time-axis marks: prefer round clock boundaries over every-Nth-bar.
 *
 *  `future` extends the axis PAST the newest bar, into the blank space an overscrolled view is
 *  looking at: `{ tfMs, baseIdx, spanMs }`. Without it the axis dates the candles and then stops
 *  dead at the frame while half the plot is still future - the space reads as broken rather than
 *  as empty. Slots are tf-spaced by construction (one bar slot per timeframe step), so the chart's
 *  NOMINAL tf is the extrapolation interval - not the median bar delta, which session gaps bend.
 *  `baseIdx` is the slot index of that newest bar (`bars.length - 1`, except in the kept-last-bar
 *  view, where the stand-in bar sits at slot 0), and `spanMs` lets a mostly-future view pick its
 *  step from the span it is LOOKING at rather than the sliver of real bars left in it. */
export function timeTicks(bars, maxLabels = 12, futureBars = 0, future = null) {
  if (!bars.length) return [];
  const spanMs = (future && future.spanMs)
    || bars[bars.length - 1].timeStart - bars[0].timeStart || 1;
  const STEPS = [
    60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000, 60 * 60_000, 2 * 3_600_000,
    4 * 3_600_000, 6 * 3_600_000, 12 * 3_600_000, 86_400_000, 7 * 86_400_000,
  ];
  const want = spanMs / maxLabels;
  const step = STEPS.find((s) => s >= want) ?? STEPS[STEPS.length - 1];
  const out = [];
  let lastLabel = -1;
  for (let i = 0; i < bars.length; i++) {
    const t = bars[i].timeStart;
    const bucket = Math.floor(t / step);
    if (bucket !== lastLabel && t % step === 0) {
      out.push({ index: i, ts: t, step });
      lastLabel = bucket;
    }
  }
  // if nothing landed on a boundary (short ranges), fall back to evenly spaced
  if (out.length < 2) {
    const every = Math.max(1, Math.floor(bars.length / maxLabels));
    for (let i = 0; i < bars.length; i += every) out.push({ index: i, ts: bars[i].timeStart, step });
  }
  if (futureBars > 0 && future && future.tfMs > 0) {
    const tf = future.tfMs;
    const t0 = bars[bars.length - 1].timeStart;
    const base = future.baseIdx >= 0 ? future.baseIdx : bars.length - 1;
    for (let b = Math.floor(t0 / step) + 1; ; b++) {
      const tsB = b * step;
      const k = Math.ceil((tsB - t0) / tf);
      if (k > futureBars) break;
      out.push({ index: base + k, ts: tsB, step });
    }
  }
  /* And the PAST side of the same view: `future.pastBars` leading blank slots get ticks too,
     extrapolated backwards from the oldest bar by the same tf, so the axis dates the blank on
     both sides of the data. Slot indexes are negative (before bars[0]) and the caller maps
     them with the same barX the candles use. */
  if (future && future.pastBars > 0 && future.tfMs > 0) {
    const tf = future.tfMs;
    const t0 = bars[0].timeStart;
    for (let b = Math.ceil(t0 / step) - 1; ; b--) {
      const tsB = b * step;
      const k = Math.ceil((tsB - t0) / tf);
      if (k < -future.pastBars) break;
      out.push({ index: k, ts: tsB, step });
    }
  }
  return out;
}

/* A tick that lands on midnight IN THE DISPLAYED ZONE gets the date rather than "00:00".
 *
 * That test used to read getUTCHours, which is right only while the chart is in UTC: in any other
 * zone the date label appeared at whatever local time UTC midnight happened to be, and the actual
 * local midnight was labelled with a bare time. The axis has to agree with the clock printed
 * above it. */
export function formatTick(ts, step, zone = 'UTC') {
  if (step >= 86_400_000) return mmdd(zone, ts);
  if (isMidnight(zone, ts)) return mmdd(zone, ts);
  /* SECONDS ON THE COORDINATES (owner, 2026-10-02: "15:15:00 - the 00 included in there yk on
     the coordinates"). Every intraday tick reads HH:MM:SS; on a minute-and-coarser chart the
     seconds are always :00 and that is the point - a coordinate that says 15:15 reads truncated
     next to every other tool's 15:15:00. The 110px-per-label budget timeTicks picks steps by
     holds an eight-character label with room to spare, and midnight stays a date. */
  return hhmmss(zone, ts);
}

/**
 * Pick the widest zoom at which footprint cells are still readable.
 *
 * A footprint chart is useless if the price levels are two pixels tall, and the right zoom depends
 * on the day's volatility, the tick size and the pane height - so it cannot be a fixed constant.
 * This walks candidate bar counts from tight to wide and takes the widest one whose cell height
 * still clears `minCellPx`.
 */
export function autoFitClusters(bars, priceH, tick, minCellPx = 11, plotW = 0, minBarPx = 0) {
  // a missing array is not the same as an empty one, and only one of them used to crash the boot
  if (!bars || !bars.length || !priceH) return 40;
  /* Reaches into the hundreds now. The reference tool's normal working view is 200-300 bars of
     thin ladder, not 26 fat ones - and half of what makes a chart feel foreign is simply the
     number of bars on it: at 26 bars a CVD line is an angular polyline, at 300 it is a curve. */
  /* The small end matters as much as the large one.
   *
   * This list started at TWELVE, and the loop keeps the largest count that still clears the floor
   * - so when twelve bars already failed, `best` stayed twelve and the fit gave up while claiming
   * to have succeeded. On a volatile BTC session twelve bars can span fifteen hundred points, and
   * no tick makes those rows readable; the answer is fewer bars, which is exactly what a footprint
   * reader does by hand. Four to eight bars of ladder is a normal working view in the reference
   * tool, not a degenerate case.
   *
   * They cost nothing when the wider counts fit, because the loop only falls back to them when
   * the ones above have already failed. */
  const CANDIDATES = [4, 6, 8, 12, 16, 20, 26, 34, 44, 58, 76, 100, 140, 190, 250, 320, 420];
  let best = CANDIDATES[0];
  for (const n of CANDIDATES) {
    const window = bars.slice(Math.max(0, bars.length - n));
    let lo = Infinity;
    let hi = -Infinity;
    for (const b of window) {
      if (b.low < lo) lo = b.low;
      if (b.high > hi) hi = b.high;
    }
    const span = (hi - lo) * 1.12 || tick * 6;
    const cellH = (tick / span) * priceH;
    if (cellH >= minCellPx) best = n;
    else break;
  }
  /* Never ask for more bars than exist. Asking for 420 when 192 are loaded leaves the view wanting
     history on every interaction, and the load-more path answers by DOUBLING the window each time
     - which walks up to hundreds of days of bars and takes the tab out with it. The dense default
     made that reachable; this makes it unreachable. */
  /* And a floor on bar WIDTH, which this only ever considered in terms of height.
   *
   * A cell can be tall enough to read and four pixels wide, and then there is nothing to read: the
   * numbers inside a cluster need width, the footprint statistics strip needs about forty pixels
   * per bar before it prints anything, and below five or so pixels the cells stop being cells and
   * become a texture. On a 1600px desktop this rarely bit, because three hundred bars still leaves
   * five pixels each. On a 400pt phone the same choice gives four, and the answer to "why can I
   * not see the numbers" is that there was never room for them.
   *
   * Zero means no constraint, which is what every existing caller that has not been told the plot
   * width gets - so this cannot change a chart that did not ask. */
  if (plotW > 0 && minBarPx > 0) {
    const widest = Math.max(1, Math.floor(plotW / minBarPx));
    best = Math.min(best, widest);
  }
  /* Clamped to what EXISTS, not to twelve. The old floor put twelve back on top of a fit that
     had deliberately chosen four, undoing it. */
  return Math.max(1, Math.min(best, bars.length));
}

/* ------------------------------------------------------------------ the glide
 *
 * WHY THE VIEW MOVES AND THE DATA DOES NOT.
 *
 * Pressing the scroll arrow moved the chart a fifth of a screen in one frame. So did the zoom
 * buttons, and reset. Every one of them is a JUMP CUT: the eye loses the bar it was reading and
 * has to find it again, and the interface reads as a series of states rather than as a thing you
 * are moving. That is a large part of what "no smooth effects in between" means on a chart, and
 * it is the one place motion earns its keep here.
 *
 * It is the VIEWPORT that eases - where the window sits and how many bars are in it - and never
 * the data. A bar does not slide to a new price, a cell does not fade to a new number; the tape
 * is a measurement and a measurement that animates is a measurement you cannot read while it is
 * moving. Everything this touches is a camera move.
 *
 * ONLY DELIBERATE, DISCRETE MOVES. A drag follows the hand at 1:1 and must not lag it. The live
 * edge advancing on every print must not ease, or the chart would be permanently a frame behind
 * the market. A wheel notch is already continuous. What eases is the four things a person presses
 * ONCE and expects to travel: the two scroll arrows, the two zoom buttons, and reset.
 *
 * Anything the hand does cancels it mid-flight - that is what `cancelGlide` is for. A camera that
 * argues with the hand is worse than one that does not move at all.
 */

const REDUCED = typeof matchMedia !== 'undefined'
  && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Long enough to be a move rather than a flicker, short enough that a second press lands before
   the first has finished and simply retargets. The chart is redrawn on every frame of it, which
   the renderer already does sixty times a second on a live tape. */
const GLIDE_MS = 190;
/* The house curve, as a function rather than a CSS string - the same shape the chrome eases on. */
const ease = (t) => 1 - (1 - t) ** 3;

let token = 0;

/** Stop any glide in flight. Called by every pointer, wheel and key path that moves the view. */
export function cancelGlide() { token++; }

/**
 * Ease the viewport from where it was to where an action has just put it.
 *
 * The caller runs its existing action first - pan(), zoom(), resetZoom() - so the destination is
 * decided by the same code that decided it before, with the same clamping. This only replays the
 * distance between the two, which means the glide can never arrive somewhere the instant version
 * would not have.
 *
 * `right: null` means "pinned to the newest bar". A null cannot be interpolated, so it is read as
 * the last index for the journey and restored at the end - the pin is a STATE, not a position,
 * and losing it would silently stop the chart following the tape.
 */
export function glideViewport(vp, from, total, onFrame) {
  const to = { right: vp.right, count: vp.count };
  const pinned = to.right == null;
  const a = { right: from.right == null ? Math.max(0, total - 1) : from.right, count: from.count };
  const b = { right: pinned ? Math.max(0, total - 1) : to.right, count: to.count };
  const moved = Math.abs(a.right - b.right) > 0.01 || Math.abs(a.count - b.count) > 0.01;
  if (REDUCED || !moved || typeof requestAnimationFrame !== 'function') return false;

  const mine = ++token;
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  vp.right = a.right;
  vp.count = a.count;

  const step = () => {
    if (mine !== token) return;                       // the hand took over
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const t = Math.min(1, (now - t0) / GLIDE_MS);
    const k = ease(t);
    vp.right = a.right + (b.right - a.right) * k;
    vp.count = a.count + (b.count - a.count) * k;
    if (t >= 1) {
      /* Land on the EXACT destination, pin and all, rather than on the last interpolated frame -
         a viewport left at 54.9997 bars is a rounding difference that survives into every
         subsequent zoom. */
      vp.right = to.right;
      vp.count = to.count;
      onFrame();
      return;
    }
    onFrame();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return true;
}
