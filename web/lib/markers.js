/* Auto-Markers renderer.
 *
 * Six period panels - developing and previous day, week and month - each with nine levels, each
 * level carrying its own line colour, its own label colour, and a shared set of line, label and
 * price switches. Plus the last-price marker, which is its own panel.
 *
 * Three things make this readable rather than a wall of horizontal lines:
 *
 *  - Labels are collision-aware. Two levels on the same price would otherwise print on top of each
 *    other; the second is nudged down by one line height so both stay legible.
 *  - Each period rounds to its own tick multiple. A weekly VAH quoted to the dollar is noise;
 *    quoted to the nearest $4 it is a level.
 *  - Rendering order is a setting, because a marker drawn over the clusters hides the data on a
 *    busy chart and a marker drawn behind them disappears on a quiet one.
 */

import { PALETTE, full } from './draw.js';
import { withAlpha } from './tpo-render.js';

const DASH = [4, 4];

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

/** Which of the six periods are incomplete, so a menu can say so in words. */
export function partialPeriods(levels) {
  const out = new Set();
  for (const l of levels || []) if (isPartial(l)) out.add(l.prefix);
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
const PAD_X = 3;
const PAD_Y = 2;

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
  const bw = Math.round(w) + PAD_X * 2;
  const bh = cfg.fontSize + PAD_Y * 2;
  const left = cfg.labelSide === 'Left end';
  /* Tagged to the END OF THE LINE, not to the edge of the pane. With "extend left" off the line
     starts halfway across, and a label pinned to x=0 would float in empty space with nothing
     under it - which is the bug this parameterisation exists to make impossible. */
  const bx = left ? x0 : x1 - bw;
  /* Above and below SIT ON the line - the box's edge lands on it, so the tag hangs off the level
     rather than floating near it. Astride is centred on it. */
  const by = cfg.labelAlign === 'On the line' ? y - bh / 2
    : cfg.labelAlign === 'Below the line' ? y
      : y - bh;
  return {
    bx: Math.round(bx),
    by: Math.round(by),
    bw,
    bh,
    tx: Math.round(bx) + PAD_X,
    ty: Math.round(by) + bh / 2,   // drawn with textBaseline 'middle'
    side: left ? 'left' : 'right',
  };
}

/**
 * A level's own position, or the chart-wide default it is following.
 *
 * 'Default' is the shipped value for all one hundred and eight of these, which is what makes the
 * two controls on the Markers page worth having: somebody who wants every tag on the left changes
 * one thing. A level that has been given its own answer keeps it.
 *
 * @param {string} value  the level's stored position
 * @param {string} side   'Left end' | 'Right end' - the chart-wide fallback
 * @param {string} align  'Above the line' | 'On the line' | 'Below the line'
 */
export function resolvePos(value, side, align) {
  const m = /^(Left|Right) (above|on|below)$/.exec(String(value ?? ''));
  if (m) return { side: m[1].toLowerCase(), align: m[2] };
  return {
    side: side === 'Left end' ? 'left' : 'right',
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
  /* One lane of taken heights per END of the line: see the collision note below. */
  const taken = { left: [], right: [] };

  /* Draw order: lines for every period first, then labels, so no label sits under a later line. */
  const shown = [];
  for (const l of levels) {
    const P = cfg.periods[l.prefix];
    if (!P || !P.enable || !P.levels[l.level]) continue;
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
  ctx.font = `${cfg.fontSize}px ${font}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';   // every box is positioned by its centre - see labelBox

  for (const s of shown) {
    s.tags = [];
    if (s.P.labels) {
      s.tags.push({
        text: s.label,
        pos: resolvePos(s.P.labelPos[s.level], cfg.labelSide, cfg.labelAlign),
        bordered: s.P.labelsBordered,
        colour: s.P.labelColors[s.level] || s.P.color,
      });
    }
    if (s.P.prices) {
      s.tags.push({
        text: full(s.price, s.price >= 1000 ? 0 : 2),
        pos: resolvePos(s.P.pricePos[s.level], cfg.priceSide, cfg.priceAlign),
        bordered: s.P.pricesBordered,
        colour: s.P.lineColors[s.level] || s.P.color,
      });
    }
    for (const t of s.tags) t.w = ctx.measureText(t.text).width;
  }

  /* ONLY A TAG THAT SITS ON THE LINE INTERRUPTS IT.
   *
   * This had it backwards: a tag above or below the line - which does not touch it - made the line
   * stop short, while an astride tag was drawn over an unbroken one. So the default look was a
   * dashed line that gave up before the axis, a gap, then a label, then another gap: one level in
   * three floating pieces. Above and below now run the full width, and astride stops flush at the
   * box, which is the reference's own look. */
  for (const s of shown) {
    /* WHERE A LEVEL'S LINE BEGINS is where its period did.
     *
     * It began at 55% of the pane, which is not a fact about anything - a number chosen so the
     * line would be short. So yesterday's high started in the middle of the screen and moved when
     * the pane was resized, and on a view that sits entirely inside today it stopped short of the
     * left edge for no reason a reader could name. A period that started before the loaded window
     * gives x = 0 and the line spans, which is what the reference draws and what puts the tag hard
     * against the left edge. `Extend left` still overrides it, which is the only thing that
     * control could ever have meant. */
    s.x0 = s.P.extendLeft ? 0
      : (typeof geom.startX === 'function' ? geom.startX(s.period) : Math.max(0, geom.barsW * 0.55));
    /* TO THE PRICE AXIS, not to the end of the bars.
     *
     * `barsW` stops short of the axis by the profile gutter, the CPR column and an edge pad, so
     * the dashes died a few pixels before the tag on the axis showing that level's price - the
     * line and the number it belongs to, not quite touching. A level line is furniture that spans
     * the chart and ends at the scale, which is where its own number is. */
    s.x1 = geom.plotW || geom.barsW;
    s.lead = 0;
    s.trail = 0;
    for (const t of s.tags) {
      if (t.pos.align !== 'on') continue;
      const room = t.w + PAD_X * 2;
      if (t.pos.side === 'left') s.lead = Math.max(s.lead, room);
      else s.trail = Math.max(s.trail, room);
    }
  }

  for (const s of shown) {
    if (!s.P.lines) continue;
    ctx.strokeStyle = s.P.lineColors[s.level] || s.P.color;
    ctx.lineWidth = 1;
    if (s.P.dashed) ctx.setLineDash(DASH);
    ctx.beginPath();
    const a = s.x0 + s.lead;
    const b = s.x1 - s.trail;
    ctx.moveTo(Math.min(a, b), Math.round(s.y) + 0.5);
    ctx.lineTo(Math.max(a, b), Math.round(s.y) + 0.5);
    ctx.stroke();
    if (s.P.dashed) ctx.setLineDash([]);
  }

  const tagged = [];
  for (const s of shown) {
    for (const t of s.tags) {
      if (!t.text) continue;

      /* Collision is resolved PER COLUMN. Two tags at the same height at opposite ends of the
         chart do not overlap, and pushing one of them down for the other's sake was an invented
         problem - it was one list of taken heights for the whole pane. */
      const lane = taken[t.pos.side] || (taken[t.pos.side] = []);
      let y = s.y;
      while (lane.some((v) => Math.abs(v - y) < cfg.fontSize + PAD_Y * 2 + 1)) {
        y += cfg.fontSize + PAD_Y * 2 + 1;
      }
      lane.push(y);

      /* Step past the top-left block rather than under it - the legend is painted after this. */
      let x0 = s.x0;
      if (t.pos.side === 'left' && geom.legendH && geom.legendW
        && y - cfg.fontSize < geom.legendH && x0 < geom.legendW) {
        x0 = geom.legendW;
      }
      const box = labelBox(x0, s.x1, y, t.w, {
        fontSize: cfg.fontSize,
        labelSide: t.pos.side === 'left' ? 'Left end' : 'Right end',
        labelAlign: t.pos.align === 'on' ? 'On the line'
          : t.pos.align === 'below' ? 'Below the line' : 'Above the line',
      });

      /* A LEADER BACK TO ITS OWN LINE. Two levels a few dollars apart print at the same height, so
         the second is pushed down a line - and a tag sitting anywhere other than on its own line
         is a tag pointing at the wrong price. A hairline from the box back to where the level
         actually is costs nothing and keeps the two facts attached. It runs from the box's OUTER
         edge, which is the side facing away from the chart, so it never crosses the text. */
      if (Math.abs(y - s.y) > 1.5) {
        const lx = t.pos.side === 'left' ? box.bx + box.bw + 1 : box.bx - 1;
        ctx.strokeStyle = t.colour;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(lx) + 0.5, Math.round(s.y) + 0.5);
        ctx.lineTo(Math.round(lx) + 0.5, Math.round(box.by + box.bh / 2) + 0.5);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (t.bordered) {
        /* A hairline box the height of its own text, on the pixel grid, filled opaque. The
           reference's markers are chart furniture: 1px border in the line's colour, a few pixels
           of padding, and a fill solid enough that a candle behind the tag never shows through
           it. The previous version was a rounded, translucent, thickly padded badge - which is
           what made a row of them read as decoration rather than as levels. */
        ctx.fillStyle = PALETTE.bg;
        ctx.strokeStyle = t.colour;
        ctx.lineWidth = 1;
        roundRect(ctx, box.bx + 0.5, box.by + 0.5, box.bw, box.bh, cfg.rounded ? 3 : 0);
        ctx.fill();
        ctx.stroke();
      } else {
        /* Bare text still needs GROUND: a tag crossing a candle body is unreadable without it.
           A translucent knockout of the chart's own background, not a box - the glyphs read as
           printed on the chart rather than pinned to it. */
        ctx.fillStyle = withAlpha(PALETTE.bg, 0.72);
        ctx.fillRect(box.bx + 1, box.by, box.bw - 2, box.bh);
      }
      /* White text in a bordered box, coloured text in a bare one. The reference only colours the
         glyphs when there is no border to carry the colour. */
      ctx.fillStyle = t.bordered ? PALETTE.ink : t.colour;
      ctx.fillText(t.text, box.tx, box.ty);
    }
    tagged.push({ price: s.price, y: s.y, colour: s.P.labelColors[s.level] || s.P.color });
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

  if (cfg.lastPriceLine) {
    ctx.strokeStyle = cfg.lastPriceColor;
    ctx.lineWidth = 1;
    if (cfg.lastPriceDashed) ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cfg.lastPriceExtendLeft ? 0 : geom.barsW * 0.6, Math.round(y) + 0.5);
    ctx.lineTo(geom.barsW, Math.round(y) + 0.5);
    ctx.stroke();
    if (cfg.lastPriceDashed) ctx.setLineDash([]);
  }

  if (cfg.lastPriceChartLabel) {
    const label = full(price, price >= 1000 ? 0 : 2);
    ctx.font = `${cfg.fontSize}px ${cfg.font || PALETTE.mono}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    /* The same box every other tag uses, rather than a fourth set of hand-tuned offsets - this
       one had its own padding and its own baseline nudge and sat two pixels off the level tags
       it shares an edge with. It follows the price-tag position, because that is what it is. */
    const box = labelBox(
      cfg.lastPriceExtendLeft ? 0 : geom.barsW * 0.6,
      geom.barsW,
      y,
      ctx.measureText(label).width,
      { fontSize: cfg.fontSize, labelSide: cfg.priceSide, labelAlign: cfg.priceAlign },
    );
    if (cfg.lastPriceChartLabelBordered) {
      ctx.fillStyle = withAlpha(PALETTE.bg, 0.85);
      ctx.strokeStyle = cfg.lastPriceColor;
      ctx.lineWidth = 1;
      roundRect(ctx, box.bx + 0.5, box.by + 0.5, box.bw, box.bh, cfg.rounded ? 3 : 0);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = cfg.lastPriceColor;
    ctx.fillText(label, box.tx, box.ty);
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
export function buildMarkerConfig(cfg, chartTick, font, tickOf) {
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
    fontSize: cfg('mrk.fontSize'),
    rounded: cfg('mrk.roundedBorders'),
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
