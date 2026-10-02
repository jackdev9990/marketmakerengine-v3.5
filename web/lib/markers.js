/* Auto-Markers renderer.
 *
 * Six period panels - developing and previous day, week and month - each with nine levels, each
 * level carrying its own line colour, its own label colour, and a shared set of line, label and
 * price switches. Plus the last-price marker, which is its own panel.
 *
 * Three things make this readable rather than a wall of horizontal lines:
 *
 *  - Labels are collision-aware, and BOUNDED. Two levels a few dollars apart would print on top of
 *    each other, so the second sits one row over with a leader back to its own line. Only one row:
 *    past that a tag stops being a name for a line and becomes a box claiming a price it is not
 *    at, so the extra names drop instead - the line and the scale still say where the level is.
 *  - Each period rounds to its own tick multiple. A weekly VAH quoted to the dollar is noise;
 *    quoted to the nearest $4 it is a level.
 *  - Rendering order is a setting, because a marker drawn over the clusters hides the data on a
 *    busy chart and a marker drawn behind them disappears on a quiet one.
 */

import { PALETTE, full, DASH_PATTERNS, crispFont } from './draw.js';
import { maxOf, minOf } from './extent.js';
import { withAlpha } from './tpo-render.js';

/* The fallback pattern, for a config that predates the Line style control. */
const DASH = [4, 4];

/* How far across the plot the tag column stands when a line is not spanning the whole chart.
 * Fifty-five per cent leaves the lines long enough to follow to the axis and short enough to
 * keep the left half of the chart clear. */
const COLUMN_AT = 0.55;

/* HOW FAR ALONG ITS LINE THE TIP PLATE SITS.
 *
 * ZERO (21z.64, owner: the labels "sit like center of the dash line when they should sit more
 * to the left, so it covers the end of the left horizontal ray"). 21z.31 shipped eighteen
 * pixels - his own "a small step right of where it was", picking from concrete options after
 * the axis docking read "too far" - and eighteen pixels left a stub of dash poking out LEFT of
 * every plate: the label floated inside its own line with the ray's end showing beside it,
 * which is the same not-quite-attached look he rejected at 21m ("isnt on the utter left edge
 * of the dashed line... it looks glitched"). So the step is gone, as it was for the 'Left end'
 * plate: the plate's left edge is the dash's left edge, and the line - cut at the box - ends
 * UNDER the label rather than beside it. */
const PLATE_STEP_X = 0;

/* HOW FAR A TAG MAY TRAVEL OFF ITS OWN LINE, in rows, before it is dropped instead.
 *
 * One. Two levels a few dollars apart is the common case and both names are worth having, so the
 * second sits one row over with a leader back to its line - a shape the eye reads as attached.
 * Three rows is not that shape: it is a box claiming a price it is not at, a long way from the
 * line it means, and the line and the number on the scale are both still there to say where the
 * level really is. Crowd them harder than one row and the extra names drop out rather than
 * stacking into a column of near-misses. */
/* How far a plate looks for a row of its own before it settles for overlapping.
 *
 * Three was not enough. Switch every period and every level on and squash the axis and a dozen
 * levels want the same handful of rows; the search ran out and the last few landed on top of each
 * other, half-hidden - which is the thing overlapping was supposed to be the LAST resort for. Six
 * rows either way is twelve candidates, and a plate that far out is still plainly attached to its
 * own price by its leader line. Past that it really is a pile, and a pile is honest. */
const MAX_NUDGE_ROWS = 6;

/**
 * How a level's price is spelled, in one place, because the axis compares against it.
 *
 * AND THE DECIMAL COUNT IS THE AXIS'S, NOT THIS FILE'S OWN.
 *
 * This printed `price >= 1000 ? 0 : 2`, which is the exact rule the price axis threw out and
 * documented throwing out: a count taken from the VALUE rather than from the axis step. So a
 * level tag on the chart read 77,357 while the tag on the axis for that same level - two inches
 * to the right, same colour, same line - read 77,357.2. Two spellings of one number on one screen
 * is what "the numbers feel sloppy" is, and it had a second effect nobody could see: the
 * de-duplication below compares the two strings, so they never matched and a chart with prices
 * switched on printed every level's number twice.
 *
 * `dp` comes from the chart, which derives it once a frame from the axis step.
 */
const priceText = (price, dp) => full(price, Number.isFinite(dp) ? dp : (price >= 1000 ? 0 : 2));

/* ONE CORNER RADIUS, SHARED WITH THE AXIS.
 *
 * A level's name tag was drawn with rounded corners and the tag on the price axis carrying that
 * same level was drawn square, an inch apart, in the same colour - so the pair read as two
 * unrelated objects and the softer one read as the mistake. They are one object seen at two ends
 * of the same line, and app.js draws the axis half from this constant for exactly that reason. */
export const TAG_RADIUS = 3;

/* Below this, the period is missing enough of itself that its high, low and value area are not
 * the period's - they are the high, low and value area of whatever survived. Half a percent of a
 * day is seven minutes: quiet enough to be a genuinely empty stretch on a thin instrument, and
 * nowhere near enough to move a level. */
const WHOLE = 0.995;

/* NOTHING ON THE CHART SAYS THIS.
 *
 * An earlier version drew an incomplete period's levels faintly and prefixed them with a tilde.
 * That was invented, not transcribed - the reference has no such mark - and the whole point of
 * this feature is to be the same lines in the same places as the terminal beside it. Coverage is
 * still measured, and the quick menu still says when a period has holes, because a wrong number
 * nobody can find out about is worse than a plain one. But the chart draws levels, not opinions
 * about levels. */
/** A level standing on a period with holes in it. Levels from before coverage existed are whole. */
const isPartial = (l) => Number.isFinite(l.coverage) && l.coverage < WHOLE;

/**
 * How many levels the chart has actually been asked to draw.
 *
 * Zero is a state somebody can reach in one click - "Clear every level" is a button - and it
 * looks exactly like the feature being broken: markers on, nothing on the chart, no reason given.
 * The legend says so instead.
 */
export function chosenLevels(cfg) {
  if (!cfg || !cfg.periods) return 0;
  let n = 0;
  for (const P of Object.values(cfg.periods)) {
    if (!P || !P.enable) continue;
    for (const on of Object.values(P.levels || {})) if (on) n++;
  }
  return n;
}

/** Which of the six periods are incomplete, so a menu can say so in words. */
export function partialPeriods(levels) {
  const out = new Set();
  for (const l of levels || []) if (isPartial(l)) out.add(l.prefix);
  return out;
}

/* WHAT A HOLE IN THE TAPE ACTUALLY BREAKS.
 *
 * Not the extremes. When the recorder misses an hour the venue's own candles fill it, and an
 * open, a high, a low and a close are exactly what a candle knows - measured against the
 * reference terminal on a day missing nine and a half hours, all four still agreed to the cent.
 *
 * The profile is another matter. A candle does not say where inside its range the volume sat, so
 * a point of control and a value area built over a day like that are built over the hours that
 * happened to be recorded. On that same day ours read a thousand dollars away from the reference
 * terminal's, with nothing on the chart to suggest it was anything but a level.
 *
 * So a profile level standing on less than this much recorded tape is NOT DRAWN, and the legend
 * says which period is short and by how much. The floor is high because the failure is quiet: a
 * POC does not degrade gracefully as data goes missing, it simply moves to the busiest row of
 * whatever is left. The alternative is the thing this whole tool exists not to be - a number
 * that looks like every other number and happens to be wrong.
 *
 * This is the same doctrine live/gapFill.ts states on the other side of the wire: a number this
 * tool cannot know is a number it does not print. */
const PROFILE_FLOOR = 0.9;

/** A level the tape cannot support: a distribution measured over a period with holes in it. */
export function isUnsupported(l) {
  return !!l.fromProfile && Number.isFinite(l.profileCoverage) && l.profileCoverage < PROFILE_FLOOR;
}

/**
 * The periods holding back a level, and how much of each was actually recorded, so the legend
 * and the menu can say it in words rather than leaving a gap where a line should be.
 *
 * ONLY LEVELS THAT WOULD OTHERWISE BE DRAWN. Every level of every period is computed whether or
 * not it is switched on, so without the config this counted things nobody had asked to see: a
 * chart with the whole month switched off still announced that the month was short of tape, and
 * a chart with every level cleared announced a withholding for a set of lines that were never
 * going to be drawn.
 *
 * @param {object} [cfg] the flattened marker settings, so the same switches the renderer reads
 *   decide what counts here
 * @returns {Map<string, {coverage: number, levels: string[]}>} keyed by period prefix
 */
export function withheldPeriods(levels, cfg) {
  const out = new Map();
  for (const l of levels || []) {
    if (!isUnsupported(l)) continue;
    if (cfg && cfg.periods) {
      const P = cfg.periods[l.prefix];
      if (!P || !P.enable || !P.levels[l.level]) continue;
    }
    const at = out.get(l.prefix) || { coverage: l.profileCoverage, levels: [] };
    at.coverage = Math.min(at.coverage, l.profileCoverage);
    at.levels.push(l.label);
    out.set(l.prefix, at);
  }
  return out;
}

/**
 * Round a price to a tick multiple, which is how a POC becomes a level rather than a number.
 *
 * ONLY for levels derived from the row grid. A high is a price that traded: rounding it moved the
 * line ABOVE the wick it is meant to touch - dHigh at 77,357.2 drawn at 77,360 on a $20 step, a
 * line sitting three dollars over the highest trade of the day and claiming to be it. levels.js
 * marks which levels are exact and this is not applied to those.
 */
export function roundTo(price, step) {
  if (!Number.isFinite(step) || step <= 0) return price;
  return Math.round(price / step) * step;
}

/* Text padding inside a tag. There is deliberately NO gap between a tag and the line it belongs
   to: the box meets the line, and the line meets the price axis. A few pixels of air at each join
   turned one level into three floating pieces. */
const PAD_X = 5;
const PAD_Y = 3;

/* WHOLE DEVICE PIXELS, WHICH IS WHY THIS LOOKS SHARP.
 *
 * Canvas is scaled by the device pixel ratio, and on Windows at 125% or 150% display scaling that
 * ratio is 1.25 or 1.5 - so a box rounded to a whole CSS pixel lands a quarter of a pixel into the
 * next device pixel, and the renderer resolves that by smearing the edge across two. Every hairline
 * softened and every glyph fringed, with nothing in the code looking wrong: it WAS rounding, just
 * to the wrong grid. The watermark already worked this way and the markers did not, which is why
 * the price tag read as blurry beside an axis tag that did not.
 *
 * snap() puts a coordinate on a whole device pixel. hair is one device pixel expressed in the CSS
 * units the context is scaled to - the width that strokes a true hairline, and, halved, the offset
 * that centres that stroke inside a pixel rather than across the seam between two.
 */
export function pixelGrid(dprIn) {
  const dpr = Number(dprIn) > 0 ? Number(dprIn)
    : Math.min(2, (typeof devicePixelRatio === "number" && devicePixelRatio) || 1);
  return { dpr, snap: (v) => Math.round(v * dpr) / dpr, hair: 1 / dpr };
}

/* A tag is an EVEN number of device pixels tall.
 *
 * Odd put the centre line - where the text sits, where a leader meets the box - on a half pixel,
 * which is a blurred glyph and a soft join that nobody chose. Even heights make every centred
 * thing inside the tag land on the same grid the tag was drawn on. */
export function tagHeight(fontSize, grid) {
  const px = Math.max(2, Math.round((fontSize + PAD_Y * 2) * grid.dpr));
  return (px % 2 ? px + 1 : px) / grid.dpr;
}

/**
 * WHERE A LABEL SITS, worked out once and drawn from.
 *
 * This was three inline calculations that had drifted apart: the bordered box started at
 * `y - h + 2`, the bare knockout behind unboxed text at `y - fontSize + 1`, and the text baseline
 * at `y` - so turning a border off moved the words two pixels and nothing said why. All of it
 * assumed the right-hand edge and a baseline sitting on the line, which is one of six reasonable
 * answers and was never a decision, just where the first version happened to land.
 *
 * One box now, from the side and the alignment, and the border, the knockout, the text and the
 * leader are all positioned off it. Six combinations, one geometry.
 *
 * @param {number} x0     where the level's line starts
 * @param {number} x1     where it ends - the price axis, normally
 * @param {number} y      the label's own vertical anchor, after collision nudging
 * @param {number} w      measured text width
 * @param {object} cfg    { fontSize, labelSide, labelAlign }
 * @returns {{bx,by,bw,bh,tx,ty,side}} box, text origin, and which end it took
 */
export function labelBox(x0, x1, y, w, cfg) {
  const grid = cfg.grid || pixelGrid();
  const bw = grid.snap(w + PAD_X * 2);
  const bh = tagHeight(cfg.fontSize, grid);
  const left = cfg.labelSide === 'Left end';
  const center = cfg.labelSide === 'Center';
  /* Tagged to the END OF THE LINE, not to the edge of the pane. With "extend left" off the line
     starts halfway across, and a label pinned to x=0 would float in empty space with nothing
     under it - which is the bug this parameterisation exists to make impossible. */
  /* AND IT NEVER LEAVES THE PLOT.
   *
   * A left-end tag is placed where its line BEGINS, which for a period that started recently is
   * near the right edge - so `dHigh` on a chart mostly showing yesterday was laid out at x=303 on
   * a 331-point plot and ran 16 points into the price axis, where the axis tag for the same level
   * is drawn afterwards and painted over it. On screen: a box reading "dHi", every time, on the
   * one level that is hardest to place. Clamped rather than dropped, because the tag is still the
   * name of a line that is on screen; it slides left until it fits, and only a tag wider than the
   * whole plot starts at zero. */
  /* AND IT SITS ON THE TIP (21m, owner: the label "isnt on the utter left edge of the dashed
     line... it looks glitched"). 21i rested the plate a 12px step along the dash, off the start
     cap - and a plate hovering a step away from the line's first pixel is exactly the
     not-quite-attached look he was describing, so the step is gone: the plate's left edge is
     the dash's left edge, whatever that edge is (wall, column, riding tip), clamped so it can
     never run past the frame. */
  const PLATE_NUDGE_X = 0;
  /* LAST CANDLE (21y, owner: the labels "should stay glued to the last candle positions so they
     don't move with me"), RE-ANCHORED (21z.3, owner: the labels "detach from the left end of
     the dashlines when i scroll left"). The plate's RIGHT edge sits on the line's own left end -
     cfg.tipX now carries the DASH's tip (s.x0), not the candle's x. 21y glued it to the candle,
     but 20x parks the dash's tip at the column until the candle crosses it - so the moment the
     chart scrolled, the plate floated off its line while the dash never moved. On the line's own
     end the two move as one: parked at the column at live and in the column's home zone, riding
     once the candle passes the column, riding the peel into history, docking at the frame when
     the dash folds flat. A caller that sends no tip (drawLastPrice) falls back to the line's end. */
  const tip = cfg.labelSide === 'Last candle';
  const anchor = tip && Number.isFinite(cfg.tipX) ? Math.min(cfg.tipX, x1) : x1;
  const bx = left ? Math.min(x1 - bw, Math.max(0, Math.min(x0, x1 - bw)) + PLATE_NUDGE_X)
    : tip ? Math.min(x1 - bw, Math.max(0, anchor + PLATE_STEP_X))
    : center ? Math.max(0, Math.min(x1 - bw, (x0 + x1) / 2 - bw / 2))
    : x1 - bw;
  /* Above and below SIT ON the line - the box's edge lands on it, so the tag hangs off the level
     rather than floating near it. Astride is centred on it. */
  const by = cfg.labelAlign === 'On the line' ? y - bh / 2
    : cfg.labelAlign === 'Below the line' ? y
      : y - bh;
  const sx = grid.snap(bx);
  const sy = grid.snap(by);
  return {
    bx: sx,
    by: sy,
    bw,
    bh,
    tx: sx + PAD_X,
    ty: sy + bh / 2,   // the box's centre line; the drawn baseline is set off it - see capBaseline
    side: left ? 'left' : center ? 'center' : 'right',
  };
}

/**
 * THE BASELINE, from the face's own cap height rather than from textBaseline 'middle'.
 *
 * 'middle' centres the EM BOX, which includes the descender space under a row of digits that has
 * no descenders - so a price tag drew its number a pixel low in its own box, and the fraction left
 * over landed the glyphs off the pixel grid. Measuring the run and centring its cap height puts
 * the digits where the eye expects them and on a whole device pixel, which is the difference
 * between a crisp number and a soft one. The watermark has done this since it was written.
 *
 * @param {number} cap  actualBoundingBoxAscent for this run, when the browser gave one
 */
export function capBaseline(box, cap, fontSize, grid) {
  const rise = Number(cap) > 0 ? Number(cap) : fontSize * 0.72;
  return grid.snap(box.by + (box.bh + rise) / 2);
}

/**
 * A level's own position, or the chart-wide default it is following.
 *
 * 'Default' is the shipped value for all one hundred and eight of these, which is what makes the
 * two controls on the Markers page worth having: somebody who wants every tag on the left changes
 * one thing. A level that has been given its own answer keeps it.
 *
 * @param {string} value  the level's stored position
 * @param {string} side   'Left end' | 'Last candle' | 'Right end' - the chart-wide fallback
 * @param {string} align  'Above the line' | 'On the line' | 'Below the line'
 */
export function resolvePos(value, side, align) {
  const m = /^(Left|Center|Right) (above|on|below)$/.exec(String(value ?? ''));
  if (m) return { side: m[1].toLowerCase(), align: m[2] };
  return {
    side: side === 'Left end' ? 'left' : side === 'Last candle' ? 'tip'
      : side === 'Center' ? 'center' : 'right',
    align: align === 'On the line' ? 'on' : align === 'Below the line' ? 'below' : 'above',
  };
}

/**
 * @param {object[]} levels  from levels.js periodLevels()
 * @param {object} geom      { yOf, barsW, clipTop, clipBottom }
 * @param {object} cfg       flattened marker settings from buildMarkerConfig()
 */
export function drawMarkers(ctx, levels, geom, cfg) {
  if (!levels || !levels.length) return;
  const font = cfg.font || PALETTE.mono;
  /* Everything below measures in CSS units and lands on device pixels - see pixelGrid. */
  const grid = pixelGrid(geom.dpr);
  const radius = cfg.rounded ? grid.snap(TAG_RADIUS) : 0;
  /* One pattern for every period: six periods drawing six different dashes would read as six
     kinds of object rather than as one set of levels. Which pattern is the chart s to say. */
  const dash = (cfg.lineStyle && DASH_PATTERNS[cfg.lineStyle]) || DASH;
  /* ONE COLUMN, and this is where it stands.
   *
   * Not a fact about any period - every tag lands on the same vertical whatever period it
   * belongs to, and the lines stay short enough to read as furniture rather than as six rules
   * drawn across the window. It is a share of the plot rather than a pixel count, so the look
   * holds on a phone and on a wide monitor.
   *
   * 21z.70: THE COLUMN RIDES THE LAST CANDLE (owner: "they should stay at last candle -
   * they're moving with me too much"). It used to be a place on the SCREEN - 0.55 of the plot,
   * nailed there while the tape slid under it, so every pan dragged the dashes across different
   * candles: the mark moved with the HAND, not with the market. The span is the same share of
   * the plot; the vertical it sits on is the newest candle's, so panning carries the dashes
   * with the tape and the left half of the chart stays clear exactly as before. Zooming keeps
   * the span, which keeps the look. */
  const columnSpan = (geom.plotW || geom.barsW) * COLUMN_AT;
  const columnX = grid.snap(columnSpan);
  /* THE BARS' RIGHT EDGE (21k.13, 21y). lastX is the newest candle's canvas x and frameX is
     where the bars stop - the fold's own reference, loop-invariant, hoisted here. The 20x fold
     below keys the dash's tip on it; the 'Last candle' plate keys on the dash's tip (s.x0), so
     plate and line share one anchor in every pan state. */
  const frameX = (Number.isFinite(geom.left) ? geom.left : 0) + geom.barsW;
  /* One lane of taken heights per END of the line: see the collision note below. */
  const taken = { left: [], right: [] };

  /* Draw order: lines for every period first, then labels, so no label sits under a later line. */
  const shown = [];
  for (const l of levels) {
    const P = cfg.periods[l.prefix];
    if (!P || !P.enable || !P.levels[l.level]) continue;
    /* A distribution measured over a period with holes in it - see PROFILE_FLOOR. The legend
       says which period and how much of it was recorded; the chart draws no line, because a
       line here is a claim about where volume sat during hours nobody recorded. */
    if (isUnsupported(l)) continue;
    /* Exact prices stay exact. See roundTo: only the row-grid levels may be quantised, and a
       level from before this flag existed is treated as grid-derived, which is what it was. */
    const price = l.exact ? l.price : roundTo(l.price, P.tickStep);
    const y = geom.yOf(price);
    if (!Number.isFinite(y) || y < geom.clipTop - 2 || y > geom.clipBottom + 2) continue;
    shown.push({ ...l, price, y, P });
  }

  /* TWO TAGS, NOT ONE STRING.
   *
   * The name and the price used to be joined with a space and printed as a single run of text, so
   * "Show Prices" could only ever mean "and also, on the end of the name". They are two different
   * facts about a level - what it IS and what it costs - and the reference places them
   * independently, which is the whole point of having a position for each. `dVAH` above the line
   * and 76,609.3 below it is legible; `dVAH 76,609.3` crammed against the price axis is not.
   */
  ctx.font = `600 ${crispFont(cfg.fontSize, geom.dpr)}px ${font}`;
  ctx.textAlign = 'left';
  /* Alphabetic, and the baseline is computed per run - see capBaseline. 'middle' is the reason a
     row of digits sat low in its own box. */
  ctx.textBaseline = 'alphabetic';

  for (const s of shown) {
    s.tags = [];
      /* NAME PLATES DRAW ON A PHONE TOO. They were once dropped here - "the line, its colour and
       its price on the axis are enough at 390 points" - but the price on the axis is opt-in, so
       the gate could leave a phone level as a bare dash with NOTHING saying what it is. (App.js
       briefly docked the plates against the axis on a phone - cfg.labelSide 'Right end' - and
       has sent them back: the setting rules on every screen now.) A level's name belongs to its
       line on every screen. */
    if (s.P.labels) {
      s.tags.push({
        kind: 'label',
        text: s.label,
        pos: resolvePos(s.P.labelPos[s.level], cfg.labelSide, cfg.labelAlign),
        bordered: s.P.labelsBordered,
        colour: s.P.labelColors[s.level] || s.P.color,
      });
    }
    if (s.P.prices) {
      s.tags.push({
        kind: 'price',
        text: priceText(s.price, cfg.priceDp),
        pos: resolvePos(s.P.pricePos[s.level], cfg.priceSide, cfg.priceAlign),
        bordered: s.P.pricesBordered,
        colour: s.P.lineColors[s.level] || s.P.color,
      });
    }
    for (const t of s.tags) {
      const m = ctx.measureText(t.text);
      t.w = m.width;
      t.cap = m.actualBoundingBoxAscent;
    }
  }

  /* ONLY A TAG THAT SITS ON THE LINE INTERRUPTS IT.
   *
   * This had it backwards: a tag above or below the line - which does not touch it - made the line
   * stop short, while an astride tag was drawn over an unbroken one. So the default look was a
   * dashed line that gave up before the axis, a gap, then a label, then another gap: one level in
   * three floating pieces. Above and below now run the full width, and astride stops flush at the
   * box, which is the reference's own look. */
  for (const s of shown) {
    /* WHERE A LEVEL'S LINE BEGINS. Three answers, and the owner has now seen all three.
     *
     * Where its period began is the truest and is not uniform: today starts at this morning s open
     * and last month starts off the left of the window, so six periods draw six left edges and the
     * tags step down the screen in a staircase - "the daily is one size and the previous day is
     * further out to the left".
     *
     * The whole chart is uniform and too much - "a dash is a horizontal ray and it goes through my
     * whole left side". A level is furniture; it does not have to cross everything to be read.
     *
     * One column part of the way across is both: every line starts on the same vertical, and the
     * left half of the chart stays clear. It is a place on the SCREEN rather than a fact about a
     * period, which is the point - the tags line up whatever periods happen to be on. That is the
     * shipped answer; the other two are one button away on the Markers page, and a period may
     * still be given the whole width on its own. */
    const periodAnchored = cfg.lineStart === 'Where each period began' && typeof geom.startX === 'function';
    /* THE COLUMN IS THE NEWEST CANDLE'S vertical minus the span (21z.70): x0 is locked to the
       candle one-to-one, so a pan moves the dash with the tape instead of holding it on the
       screen. Without geom.lastX (a caller that paints markers without geometry) the old
       screen column is the only honest fallback. */
    s.x0 = s.P.extendLeft ? 0
      : (periodAnchored ? geom.startX(s.period)
      : (Number.isFinite(geom.lastX) ? grid.snap(geom.lastX) - columnSpan : columnX));
    /* 20x: THE TIP LEAVES THE COLUMN WHEN THE CANDLE DOES. The 20o column is the dash's HOME -
     * pinned live it spans column -> axis, visible, name plate clear of the axis's own price
     * chips. But the owner lived with the candle-anchored dash for a year and wants it back:
     * pan into the FUTURE and the newest candle slides left of the column - the dash's left tip
     * rides it, the line stretching from the candle to the axis the further he goes (his
     * "deextend and extend", the plates riding the tip the whole way, never detached). Pan into
     * HISTORY and the candle is past the frame - the dash folds flat at the frame, name and
     * price landing together there, exactly as the pre-20o behaviour folded. Back at live it
     * reopens to the column. geom.lastX is the newest candle's x, supplied by app.js (negative
     * overshoot = future, positive = history), and the fold/blend below is continuous at both
     * ends, so nothing jumps under the hand. */
    const plotRight = geom.plotW || geom.barsW;
    if (Number.isFinite(geom.lastX)) {
      /* THE FOLD KEYS ON THE BARS' RIGHT EDGE - where candles actually stop - not on the axis.
         lastX is the newest candle's canvas x (gutter included, 21m), and the frame it can pass
         or fall short of is gutter + barsW. Keying on plotW instead made every reading short by
         exactly the width of the columns that happen to be switched on: the peel began a gutter
         late in history, and a live chart sat permanently inside the future branch. frameX is
         loop-invariant, so it is computed once above (with the tip plate's anchor). */
      const overshoot = geom.lastX - frameX;
      /* THE FOLD FIRES AT THE FRAME, not half a bar into the pan (21z.76b, owner: "a twitch,
         slight jump... when my right side of the screen touches the last candle"). An earlier
         cut of this threshold waited out half a bar - and moved the pop to MID-PAN: the candle
         half-out of the frame, the markers stepping while the hand is mid-drag, CPR or no CPR.
         The pre-20o fold he lived with for a year popped at the TOUCH moment, when the candle
         is still visually on the frame, and that is where the threshold sits again: two pixels.
         Two pixels are still a thousand times the float residue a released drag leaves near the
         live edge - the tombstone this threshold exists to swallow - so the residue state reads
         as live, and the fold lands where it always did. */
      const foldAt = 2;
      /* THE TIP RAY FADES INSTEAD OF POPPING (21z.76g, owner: "there is a small jumpy feel
         exactly when... the price label meets and magnet connects with the label text... trying
         to make it smooth"). For a tip-labelled level the plate docks at the frame and the ray
         [label -> axis] sits beside the axis price chip exactly when the fold fires - so the
         fold's instant cut landed on the one line whose disappearance he was looking straight
         at. Its INK now ramps out over the first twenty-four pixels of history pan (position
         never moves - this is ink, not the glide he rejected): the ray is transparent before
         the fold cuts it, and it fades back in as the candle returns, so the touch moment
         reads as the ray handing over to the axis chip, not as something switching off. */
      const isTip = s.tags.some((t) => t.pos.side === 'tip');
      const foldHere = isTip ? 24 : foldAt;
      s.rayFade = isTip && overshoot > 0 ? Math.max(0, 1 - Math.max(0, overshoot) / 24) : 1;
      if (overshoot < 0) {
        /* into the future: the tip follows the candle, but never RIGHT of its column */
        s.x0 = Math.max(0, Math.min(s.x0, geom.lastX));
      } else if (overshoot > foldHere && !periodAnchored) {
        /* INTO HISTORY, THE DASH FOLDS FLAT AT THE FRAME - the pre-20o behaviour he lived with
           for a year, back again (21z.57). 21z.50 held the dash at its column start instead,
           and a line pinned to the SCREEN while the candles slide under it floats mid-chart
           over tape the level says nothing about - his "dashed lines sit in the wrong place,
           floating mid-chart, at a wrong price". The peel before that was rejected for
           GLIDING (a plate halfway along a retracting line is at neither end; the glide was
           the fifth round of "it moves when I scroll"). The fold is instant and honest: no
           line, and name and price dock together at the frame (labelBox clamps them there);
           back at live the dash reopens to its column, continuous at the boundary, so nothing
           jumps under the hand. A period-anchored start ('Where each period began') already
           rides the bars it spans, so it is left alone. */
        s.x0 = plotRight;
      }
    }
    s.x1 = plotRight;
  }

  /* WHERE THE TIP PLATE STANDS: AT THE NEWEST CANDLE (21z.64b, owner, live on the chart:
     "Auto markers should be sitting at last candle right now... Glued to the last candle.
     Right side of the last candle."). The 21z.3 anchor put the plate on the dash's own left
     tip - and once 21z.70 made the column ride the candle, that tip stood the column span to
     the LEFT of the candle, so the plate read as parked mid-chart, far from the tape it
     names. The candle is the anchor he has described every time: on it, just right of it,
     while it is on screen; clamped to the frame once it sinks past - the same x the fold
     docks the line at, so plate and line still land together in history. A caller without
     lastX (the headless gates, drawLastPrice) keeps the line's own end. */
  const candleX = Number.isFinite(geom.lastX) ? Math.min(geom.lastX, frameX) : NaN;

  /* ------------------------------------------------------------------ layout

   ONE LEVEL, ONE PLATE. THEY DO NOT MERGE, THEY DO NOT VANISH, AND THEY LEAVE NO HOLE BEHIND.

   Three things have been wrong here. Each fix is still load-bearing, and the third undoes the
   second one's overreach:

     - A tag that could not find a clear row was DROPPED. The line stayed, the number stayed on
       the axis, and the name was simply gone: a dashed line across the chart with nothing saying
       what it was. That is indistinguishable from a bug, because from the chart's side it IS one.
     - The gap a tag cuts in its own line was measured BEFORE the tag was placed, from the tag's
       own width. So a tag that was then nudged a row away - or dropped outright - left its gap
       behind: a dashed line with a bite taken out of the middle and no label in it. That is the
       "the dash line gets detached" report, and it was the same bug seen from the other end.

     - And then crowded names were MERGED into one box - pdVAH · dPOC under a single border. That
       kept the information and lost the thing the information is for. Two levels are two prices,
       two lines and two facts; one plate reading both is a claim that they are one, and the zoom
       where they sit four pixels apart is exactly the zoom at which you need to know which is
       which. His words: do not merge them so they become a single label - let them be over each
       other if they have to.

   So a group is ONE LEVEL. Its own name and its own price may share a plate, because those are
   two ways of saying the same level; nothing else ever joins them. Where two levels want the same
   row, the second looks for a free one - a row below, then a row above, out to three - and if
   there is none it keeps its own height and OVERLAPS. One over another, never one instead of
   another, and never two inside one label.

   And a line is broken only by a box that WAS ACTUALLY DRAWN, from that box's real rectangle
   after layout, so a gap in a line always has a name sitting in it. */

  /* One tag height plus a hairline of air, snapped once so every comparison below lands on the
     same lattice. tagHeight is a whole even number of device pixels and hair is one. */
  const step = tagHeight(cfg.fontSize, grid) + grid.hair;

  /* A plate spells at most a level's name and its own price, so there is nothing to count past.
     The `+N` counter existed only for the merge, and the merge is what was wrong. */
  const SEP = ' · ';
  const sepW = ctx.measureText(SEP).width;
  const muted = withAlpha(PALETTE.ink, 0.5);

  /* Collision is resolved PER COLUMN and per alignment: two tags at the same height at opposite
     ends of the chart do not overlap, and one above the line does not overlap one below it. */
  const lanes = new Map();
  for (const s of shown) {
    for (const t of s.tags) {
      if (!t.text) continue;
      const key = `${t.pos.side}|${t.pos.align}`;
      const lane = lanes.get(key) || [];
      lane.push({ s, t });
      lanes.set(key, lane);
    }
  }

  const groups = [];
  for (const lane of lanes.values()) {
    /* By height, and a level's name before its price, so a plate reads dVAH · 76,609.3 rather
       than the other way round. */
    lane.sort((a, b) => (a.s.y - b.s.y) || ((a.t.kind === 'price') - (b.t.kind === 'price')));
    /* KEYED ON THE LEVEL, not on the row. Whatever else lands at this height belongs to some
       other line and gets a plate of its own. */
    const byLevel = new Map();
    for (const e of lane) {
      let g = byLevel.get(e.s);
      if (!g) {
        const y = grid.snap(e.s.y);
        g = { side: e.t.pos.side, align: e.t.pos.align, members: [], minY: y, maxY: y };
        byLevel.set(e.s, g);
        groups.push(g);
      }
      g.members.push(e);
    }
  }

  /* Boxes are worked out for every group before anything is painted, because the lines are drawn
     first and have to know where the text actually ended up. */
  const boxes = [];
  const placed = new Map();
  for (const g of groups) {
    /* THE SAME TEXT TWICE IS NOT TWO FACTS. Two levels that round to the same price would spell
       76,609.3 · 76,609.3; the duplicate is folded away and still counts as drawn, so the axis
       does not print it a third time. */
    const segs = [];
    for (const e of g.members) {
      const at = segs.find((x) => x.text === e.t.text);
      if (at) { at.tags.push(e.t); continue; }
      segs.push({ text: e.t.text, colour: e.t.colour, w: e.t.w, cap: e.t.cap, tags: [e.t] });
    }
    const w = segs.reduce((a, x) => a + x.w, 0) + sepW * (segs.length - 1);

    const x0In = minOf(g.members, (e) => e.s.x0);
    const x1In = maxOf(g.members, (e) => e.s.x1);
    const anchor = grid.snap((g.minY + g.maxY) / 2);

    /* A ROW IS ALSO TAKEN BY A CAPTION SOMEBODY ELSE ALREADY DREW. These tags paint last, so a
       big-trade or liquidation caption at the same height ended up underneath one - two plates,
       four lines of text, both unreadable. The frame carries what has been claimed. */
    const claimed = (yy) => {
      if (!geom.reserved || !geom.reserved.length) return false;
      const top = yy - step / 2;
      const bottom = yy + step / 2;
      /* A tip plate sits at the LINE's own left end (21z.3) - its claimed strip anchors there,
         not at the candle: the dash's tip is the anchor the plate itself now rides. */
      const rightRef = g.side === 'tip' ? Math.min(x1In, (Number.isFinite(candleX) ? candleX : x0In) + PLATE_STEP_X) : x1In;
      const bx1 = g.side === 'left' ? x0In + w + 12 : rightRef;
      const bx0 = g.side === 'left' ? x0In : rightRef - w - 12;
      return geom.reserved.some((b) => !(bx0 > b.x1 || bx1 < b.x0 || top > b.y1 || bottom < b.y0));
    };
    const lane = placed.get(`${g.side}|${g.align}`) || [];
    placed.set(`${g.side}|${g.align}`, lane);
    const free = (yy) => !lane.some((v) => Math.abs(v - yy) < step);

    /* A ROW BELOW, THEN A ROW ABOVE, AND IF THERE IS NONE, ITS OWN.
     *
     * Below first, because the plate hangs off the line it names and a reader scans down. If every
     * row within reach is taken it stays on its own height and OVERLAPS whatever is there - a
     * name with something behind it is a smaller loss than a name three rows from its own line,
     * and both are far smaller than no name at all, or than two names sharing one plate. */
    /* HIS RULE: a plate is STRAIGHT. It sits on its own level's height, always - no row search,
       no lane, no claimed rows. Two levels a dollar apart get two plates straight on top of each
       other, and that is the honest picture: two prices that ARE a dollar apart. Overlapping is
       not a failure mode, it is the answer. */
    const y = anchor;

    /* Step past the top-left block rather than under it - the legend is painted after this. */
    let x0 = x0In;
    if (g.side === 'left' && geom.legendH && geom.legendW
      && y - cfg.fontSize < geom.legendH && x0 < geom.legendW) {
      x0 = geom.legendW;
    }
    const box = labelBox(x0, x1In, y, w, {
      grid,
      fontSize: cfg.fontSize,
      labelSide: g.side === 'left' ? 'Left end' : g.side === 'tip' ? 'Last candle'
        : g.side === 'center' ? 'Center' : 'Right end',
      /* THE TIP IS THE NEWEST CANDLE (21z.64b) - see candleX above. 21z.3 anchored it to the
         line's own left end (21y had passed min(lastX, frameX), the candle, and the plate could
         sail off its column-parked line when the chart scrolled); 21z.70 then put the line's
         left end itself on the candle minus the column span, which carried the plate mid-chart,
         away from the tape. With the column riding and the fold waiting out half a bar, the
         candle can no longer disagree with the line: on it while it is on screen, docked at the
         frame with the fold once it is gone. drawLastPrice sends no tip and keeps the axis end. */
      tipX: Number.isFinite(candleX) ? candleX : Math.min(x0In, x1In),
      labelAlign: g.align === 'on' ? 'On the line'
        : g.align === 'below' ? 'Below the line' : 'Above the line',
    });
    g.segs = segs;
    g.box = box;
    /* The level's own colour, because a plate belongs to one level now. Muted survives for the
       one case that still can disagree: a level whose name and price carry different colours. */
    const colours = new Set(g.members.map((e) => e.t.colour));
    g.bordered = g.members.some((e) => e.t.bordered);
    g.border = colours.size === 1 ? [...colours][0] : muted;
    g.single = segs.length === 1;
    boxes.push({ x0: box.bx, y0: box.by, x1: box.bx + box.bw, y1: box.by + box.bh });
    /* Claimed, so the overlays drawn after this one do not print through it. */
    if (geom.reserved) {
      geom.reserved.push({ x0: box.bx, y0: box.by, x1: box.bx + box.bw, y1: box.by + box.bh });
    }
    for (const seg of segs) for (const t of seg.tags) t.drawn = box;
    /* THE RAY RUNS THE OTHER WAY (21z.76f, owner, on the leftward ray: "now they're the wrong
       way, should be the other way"). A 'Last candle' plate stands at the newest candle, and
       the level's line now STARTS there - from the label's outer edge rightward to the price
       scale, the reference's own horizontal ray: anchored at the candle, labelled at its
       origin, reaching for the axis. The line the label had on its LEFT (one riding-column
       span of dashes crossing half the chart behind the tape) is gone for tip-labelled
       levels - that leftward run was the stick-out he named an hour before. 'Left end' and
       'Right end' labels keep the full run from the column or period start; their plates sit
       at the ends the line is supposed to reach. */
    if (g.side === 'tip') for (const e of g.members) e.s.lineStart = box.bx + box.bw;
  }

  /* -------------------------------------------------------------------- lines

   A line stops for a box that is actually in its way, and for nothing else. */
  for (const s of shown) {
    if (!s.P.lines) continue;
    ctx.strokeStyle = s.P.lineColors[s.level] || s.P.color;
    /* One device pixel wide, centred inside that pixel. A "1px" line at 125% display scaling is
       1.25 device pixels and cannot be anything but grey mush; this is the same line the price
       grid behind it is drawn with. */
    ctx.lineWidth = grid.hair;
    if (s.P.dashed) ctx.setLineDash(dash);
    const ly = grid.snap(s.y) + grid.hair / 2;
    const cuts = boxes
      .filter((b) => ly > b.y0 && ly < b.y1 && b.x1 > Math.min(s.x0, s.x1) && b.x0 < Math.max(s.x0, s.x1))
      .sort((a, b) => a.x0 - b.x0);
    let at = Math.min(s.x0, s.x1);
    /* A TIP-LABELLED LEVEL'S LINE STARTS AT ITS OWN PLATE (see lineStart above): the ray runs
       from the label's outer edge rightward to the axis and nowhere else - no dashes behind
       the tape it names. Levels labelled at the left or right end keep the full run from the
       column or period start. */
    if (Number.isFinite(s.lineStart)) at = Math.max(at, s.lineStart);
    const end = Math.max(s.x0, s.x1);
    /* THE TIP RAY'S FADE (see rayFade above): the ink carries the approach, so the fold at the
       end of it cuts a line that is already invisible. globalAlpha is reset right after the
       level's run - it must not leak into the next level's ink. */
    const rayA = Number.isFinite(s.rayFade) ? s.rayFade : 1;
    if (rayA < 1) ctx.globalAlpha = rayA;
    /* THE DASH PHASE CONTINUES THROUGH EVERY GAP. One path with restarts - a moveTo per cut - made
       the canvas RESTART the pattern at each piece, so a line with a label in the middle wore two
       halves whose dashes disagreed, and every pan shifted them: the "glitched dash" look. Each
       piece is stroked on its own with the pattern wound back by its distance from the line's
       start, so the dashes read as one continuous run of furniture. */
    const period = dash.reduce((a, b) => a + b, 0) || 1;
    const strokeSeg = (from, to) => {
      ctx.lineDashOffset = -((from - Math.min(s.x0, s.x1)) % period);
      ctx.beginPath();
      ctx.moveTo(grid.snap(from), ly);
      ctx.lineTo(grid.snap(to), ly);
      ctx.stroke();
    };
    /* NO SLIVERS BETWEEN NEIGHBOURS. Two markers a few dollars apart stack their plates two rows
       tall, and the fragments of dash caught between the two boxes - one or two pattern repeats
       long - drew as broken specks: the "glitched line" on close pairs like dLow and its
       neighbour. A fragment shorter than the minimum readable run is simply not drawn; the two
       plates read as sharing one edge instead of wearing confetti between them. */
    const MIN_RUN = period * 1.5;
    for (const c of cuts) {
      const a = grid.snap(Math.max(at, Math.min(c.x0, end)));
      if (a - at >= MIN_RUN) strokeSeg(at, a);
      at = Math.max(at, c.x1);
    }
    if (end - at >= MIN_RUN) strokeSeg(at, end);
    if (rayA < 1) ctx.globalAlpha = 1;
    if (s.P.dashed) { ctx.setLineDash([]); ctx.lineDashOffset = 0; }
  }

  /* --------------------------------------------------------------------- tags */
  for (const g of groups) {
    const box = g.box;

    /* A LEADER BACK TO THE LINES IT NAMES. A tag sitting anywhere other than on its own line is a
       tag pointing at the wrong price; a hairline from the box's OUTER edge - the side facing
       away from the chart, so it never crosses the text - keeps the two attached. One connector
       for the whole group, spanning every line it speaks for. */
    const mid = box.by + box.bh / 2;
    const lo = Math.min(g.minY, mid);
    const hi = Math.max(g.maxY, mid);
    if (hi - lo > 1.5) {
      const lx = grid.snap(g.side === 'left' ? box.bx + box.bw : box.bx - grid.hair) + grid.hair / 2;
      /* FULL STRENGTH, in the level's own colour. At just over half opacity this was a grey thread
         nobody saw, so a nudged tag read as a box that had come loose rather than as one hanging
         off its line. */
      ctx.strokeStyle = g.border;
      ctx.lineWidth = grid.hair;
      ctx.beginPath();
      ctx.moveTo(lx, grid.snap(lo) + grid.hair / 2);
      ctx.lineTo(lx, grid.snap(hi) + grid.hair / 2);
      ctx.stroke();
    }

    if (g.bordered) {
      /* A hairline box the height of its own text, on the pixel grid, filled opaque. The
         reference's markers are chart furniture: one pixel of border in the line's colour, a few
         pixels of padding, and a fill solid enough that a candle behind the tag never shows
         through it. The border is INSET by half a device pixel rather than by half a CSS pixel, so
         the stroke fills one whole pixel instead of half-covering two. */
      const off = grid.hair / 2;
      ctx.fillStyle = PALETTE.bg;
      ctx.strokeStyle = g.border;
      ctx.lineWidth = grid.hair;
      roundRect(ctx, box.bx + off, box.by + off, box.bw - grid.hair, box.bh - grid.hair, radius);
      ctx.fill();
      ctx.stroke();
    } else {
      /* Bare text still needs GROUND: a tag crossing a candle body is unreadable without it. A
         translucent knockout of the chart's own background, not a box - the glyphs read as printed
         on the chart rather than pinned to it. */
      ctx.fillStyle = withAlpha(PALETTE.bg, 0.72);
      ctx.fillRect(grid.snap(box.bx + 1), box.by, grid.snap(box.bw - 2), box.bh);
    }

    let x = box.tx;
    for (let i = 0; i < g.segs.length; i++) {
      const seg = g.segs[i];
      const baseline = capBaseline(box, seg.cap, cfg.fontSize, grid);
      if (i) {
        ctx.fillStyle = muted;
        ctx.fillText(SEP, x, baseline);
        x += sepW;
      }
      /* White text in a bordered box, coloured text in a bare one - the reference only colours the
         glyphs when there is no border to carry the colour. A plate spelling BOTH a name and a
         price colours them either way, so the two halves stay tellable apart. */
      ctx.fillStyle = g.single && g.bordered ? PALETTE.ink : seg.colour;
      ctx.fillText(seg.text, x, baseline);
      x += seg.w;
    }
  }

  const tagged = [];
  for (const s of shown) {
    /* WHAT THE AXIS STILL HAS TO SAY.
     *
     * A level whose price is already printed at the right-hand end of its own line does not need
     * the same number repeated two pixels further right on the axis: that was two boxes, two
     * shapes and one fact, which is the doubling that made a chart with prices switched on look
     * cluttered rather than informative. The axis keeps every level that is NOT already spelled
     * out against it. */
    const spelled = s.tags.some((t) => t.drawn && t.pos.side === 'right' && t.text === priceText(s.price, cfg.priceDp));
    if (!spelled) {
      tagged.push({ price: s.price, y: s.y, colour: s.P.labelColors[s.level] || s.P.color });
    }
  }

  /* The prices belong on the AXIS, in the level's own colour - which is what the reference does,
     and why its label boxes can stay small enough to read as chart furniture. Returned rather than
     drawn here because the axis is not this renderer's to paint. */
  return tagged;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (!r) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The last-price marker: its own panel, and the one line a trader looks at most. */
export function drawLastPrice(ctx, price, geom, cfg) {
  if (!cfg.lastPrice || !Number.isFinite(price)) return;
  const y = geom.yOf(price);
  if (y < geom.clipTop || y > geom.clipBottom) return;
  const grid = pixelGrid(geom.dpr);

  if (cfg.lastPriceLine) {
    ctx.strokeStyle = cfg.lastPriceColor;
    ctx.lineWidth = grid.hair;
    if (cfg.lastPriceDashed) ctx.setLineDash([3, 3]);
    ctx.beginPath();
    const ly = grid.snap(y) + grid.hair / 2;
    ctx.moveTo(grid.snap(cfg.lastPriceExtendLeft ? 0 : geom.barsW * 0.6), ly);
    ctx.lineTo(grid.snap(geom.barsW), ly);
    ctx.stroke();
    if (cfg.lastPriceDashed) ctx.setLineDash([]);
  }

  if (cfg.lastPriceChartLabel) {
    const label = priceText(price, cfg.priceDp);
    ctx.font = `600 ${crispFont(cfg.fontSize, geom.dpr)}px ${cfg.font || PALETTE.mono}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    /* The same box every other tag uses, rather than a fourth set of hand-tuned offsets - this
       one had its own padding and its own baseline nudge and sat two pixels off the level tags
       it shares an edge with. It follows the price-tag position, because that is what it is. */
    const m = ctx.measureText(label);
    const box = labelBox(
      cfg.lastPriceExtendLeft ? 0 : geom.barsW * 0.6,
      geom.barsW,
      y,
      m.width,
      { grid, fontSize: cfg.fontSize, labelSide: cfg.priceSide, labelAlign: cfg.priceAlign },
    );
    if (cfg.lastPriceChartLabelBordered) {
      const off = grid.hair / 2;
      ctx.fillStyle = withAlpha(PALETTE.bg, 0.85);
      ctx.strokeStyle = cfg.lastPriceColor;
      ctx.lineWidth = grid.hair;
      roundRect(ctx, box.bx + off, box.by + off, box.bw - grid.hair, box.bh - grid.hair,
        cfg.rounded ? grid.snap(TAG_RADIUS) : 0);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = cfg.lastPriceColor;
    ctx.fillText(label, box.tx, capBaseline(box, m.actualBoundingBoxAscent, cfg.fontSize, grid));
  }
}

/* -------------------------------------------------------------- settings map */

const GROUP_OF = {
  d: 'mrkDay', pd: 'mrkPrevDay', w: 'mrkWeek', pw: 'mrkPrevWeek', m: 'mrkMonth', pm: 'mrkPrevMonth',
};
const LEVELS = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
/* Day and previous day share one tick control, as do the week pair and the month pair. */
const TICK_OF = { d: 'daily', pd: 'daily', w: 'weekly', pw: 'weekly', m: 'monthly', pm: 'monthly' };

/**
 * Flatten the ten marker panels into one object.
 *
 * @param {(path: string) => any} cfg  settings accessor
 * @param {number} chartTick           the chart's own tick, for the "sync with chart" switches
 * @param {string} font
 */
export function buildMarkerConfig(cfg, chartTick, font, tickOf, priceDp) {
  const periods = {};
  /* The rounding applied when a level is DRAWN has to be the grid it was MEASURED on, or the two
     disagree and a POC gets nudged off its own row on the way to the screen. The caller owns that
     resolution - it needs the instrument's finest grid, which only the data layer knows - so it is
     handed in. Without it, the old behaviour: a multiple of the chart's own row height. */
  const KIND_OF = { daily: 'day', weekly: 'week', monthly: 'month' };
  for (const [prefix, g] of Object.entries(GROUP_OF)) {
    const which = TICK_OF[prefix];
    const synced = cfg(`mrk.${which}TickSync`);
    const step = typeof tickOf === 'function'
      ? tickOf(KIND_OF[which])
      : (synced ? chartTick : chartTick * Math.max(1, cfg(`mrk.${which}Tick`)));
    const levels = {};
    const lineColors = {};
    const labelColors = {};
    const labelPos = {};
    const pricePos = {};
    for (const lv of LEVELS) {
      levels[lv] = cfg(`${g}.${lv}`);
      lineColors[lv] = cfg(`${g}.${lv}Line`);
      labelColors[lv] = cfg(`${g}.${lv}Label`);
      labelPos[lv] = cfg(`${g}.${lv}LabelPos`);
      pricePos[lv] = cfg(`${g}.${lv}PricePos`);
    }
    periods[prefix] = {
      enable: cfg(`${g}.enable`),
      color: cfg(`${g}.color`),
      extendLeft: cfg(`${g}.extendLeft`),
      lines: cfg(`${g}.lines`),
      dashed: cfg(`${g}.dashed`),
      labels: cfg(`${g}.labels`),
      labelsBordered: cfg(`${g}.labelsBordered`),
      prices: cfg(`${g}.prices`),
      pricesBordered: cfg(`${g}.pricesBordered`),
      tickStep: step,
      levels,
      lineColors,
      labelColors,
      labelPos,
      pricePos,
    };
  }
  return {
    font,
    /* The chart's own decimal count for prices - see priceText. */
    priceDp,
    fontSize: cfg('mrk.fontSize'),
    rounded: cfg('mrk.roundedBorders'),
    lineStyle: cfg('mrk.lineStyle'),
    lineStart: cfg('mrk.lineStart'),
    rendering: cfg('mrk.rendering'),
    /* The chart-wide answer every level follows until it is given its own - see resolvePos. */
    labelSide: cfg('mrk.labelSide'),
    labelAlign: cfg('mrk.labelAlign'),
    priceSide: cfg('mrk.priceSide'),
    priceAlign: cfg('mrk.priceAlign'),
    syncDataSource: cfg('mrk.syncDataSource'),
    useChartSession: cfg('mrk.useChartSession'),
    onlySession: cfg('mrk.onlySession'),
    lastPrice: cfg('mrk.lastPrice'),
    lastPriceColor: cfg('mrk.lastPriceColor'),
    lastPriceLine: cfg('mrk.lastPriceLine'),
    lastPriceDashed: cfg('mrk.lastPriceDashed'),
    lastPriceExtendLeft: cfg('mrk.lastPriceExtendLeft'),
    lastPriceChartLabel: cfg('mrk.lastPriceChartLabel'),
    lastPriceChartLabelBordered: cfg('mrk.lastPriceChartLabelBordered'),
    lastPriceAxisLabel: cfg('mrk.lastPriceAxisLabel'),
    lastPriceAxisLabelBordered: cfg('mrk.lastPriceAxisLabelBordered'),
    rawPoc: {
      day: cfg('mrk.dailyRawPoc'),
      week: cfg('mrk.weeklyRawPoc'),
      month: cfg('mrk.monthlyRawPoc'),
    },
    periods,
  };
}
