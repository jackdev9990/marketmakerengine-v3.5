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

/** Round a price to a tick multiple, which is how a level becomes a level rather than a number. */
export function roundTo(price, step) {
  if (!Number.isFinite(step) || step <= 0) return price;
  return Math.round(price / step) * step;
}

/**
 * @param {object[]} levels  from levels.js periodLevels()
 * @param {object} geom      { yOf, barsW, clipTop, clipBottom }
 * @param {object} cfg       flattened marker settings from buildMarkerConfig()
 */
export function drawMarkers(ctx, levels, geom, cfg) {
  if (!levels || !levels.length) return;
  const font = cfg.font || PALETTE.mono;
  const taken = [];

  /* Draw order: lines for every period first, then labels, so no label sits under a later line. */
  const shown = [];
  for (const l of levels) {
    const P = cfg.periods[l.prefix];
    if (!P || !P.enable || !P.levels[l.level]) continue;
    const price = roundTo(l.price, P.tickStep);
    const y = geom.yOf(price);
    if (!Number.isFinite(y) || y < geom.clipTop - 2 || y > geom.clipBottom + 2) continue;
    shown.push({ ...l, price, y, P });
  }

  for (const s of shown) {
    if (!s.P.lines) continue;
    ctx.strokeStyle = s.P.lineColors[s.level] || s.P.color;
    ctx.lineWidth = 1;
    if (s.P.dashed) ctx.setLineDash(DASH);
    ctx.beginPath();
    const x0 = s.P.extendLeft ? 0 : Math.max(0, geom.barsW * 0.55);
    ctx.moveTo(x0, Math.round(s.y) + 0.5);
    ctx.lineTo(geom.barsW, Math.round(s.y) + 0.5);
    ctx.stroke();
    if (s.P.dashed) ctx.setLineDash([]);
  }

  ctx.font = `${cfg.fontSize}px ${font}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';   // the box is positioned off the baseline; do not inherit
  const tagged = [];
  for (const s of shown) {
    if (!s.P.labels && !s.P.prices) continue;
    const parts = [];
    if (s.P.labels) parts.push(s.label);
    if (s.P.prices) parts.push(full(s.price, s.price >= 1000 ? 0 : 2));
    const label = parts.join(' ');
    if (!label) continue;

    // nudge off anything already printed within a line height at the same x
    let y = s.y;
    while (taken.some((t) => Math.abs(t - y) < cfg.fontSize + 1)) y += cfg.fontSize + 1;
    taken.push(y);

    const w = ctx.measureText(label).width;
    const x = geom.barsW - w - 8;
    const colour = s.P.labelColors[s.level] || s.P.color;
    const bordered = s.P.labels ? s.P.labelsBordered : s.P.pricesBordered;

    if (bordered) {
      /* A hairline box the height of its own text, on the pixel grid, filled opaque. The
         reference's markers are chart furniture: 1px border in the line's colour, three pixels of
         padding, and a fill solid enough that a candle behind the label never shows through it.
         The previous version was a rounded, translucent, thickly padded badge - which is what
         made a row of them read as decoration rather than as levels. */
      const h = cfg.fontSize + 3;
      const r = cfg.rounded ? 3 : 0;
      const bx = Math.round(x - 3) + 0.5;
      const by = Math.round(y - h + 2) + 0.5;
      ctx.fillStyle = PALETTE.bg;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1;
      roundRect(ctx, bx, by, Math.round(w) + 6, h, r);
      ctx.fill();
      ctx.stroke();
    } else {
      /* Bare text still needs GROUND: a label crossing a candle body is unreadable without it.
         A translucent knockout of the chart's own background, not a box - the glyphs read as
         printed on the chart rather than pinned to it. */
      ctx.fillStyle = withAlpha(PALETTE.bg, 0.72);
      ctx.fillRect(x - 2, y - cfg.fontSize + 1, w + 4, cfg.fontSize + 3);
    }
    /* White text in a bordered box, coloured text in a bare one. The reference only colours the
       glyphs when there is no border to carry the colour. */
    ctx.fillStyle = bordered ? PALETTE.ink : colour;
    ctx.fillText(label, x, y);
    tagged.push({ price: s.price, y: s.y, colour });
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
    const w = ctx.measureText(label).width;
    const x = geom.barsW - w - 10;
    if (cfg.lastPriceChartLabelBordered) {
      ctx.fillStyle = withAlpha(PALETTE.bg, 0.85);
      ctx.strokeStyle = cfg.lastPriceColor;
      ctx.lineWidth = 1;
      roundRect(ctx, x - 4, y - cfg.fontSize + 1, w + 8, cfg.fontSize + 4, cfg.rounded ? 3 : 0);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = cfg.lastPriceColor;
    ctx.textAlign = 'left';
    ctx.fillText(label, x, y + 3);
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
export function buildMarkerConfig(cfg, chartTick, font) {
  const periods = {};
  for (const [prefix, g] of Object.entries(GROUP_OF)) {
    const which = TICK_OF[prefix];
    const synced = cfg(`mrk.${which}TickSync`);
    const step = synced ? chartTick : chartTick * Math.max(1, cfg(`mrk.${which}Tick`));
    const levels = {};
    const lineColors = {};
    const labelColors = {};
    for (const lv of LEVELS) {
      levels[lv] = cfg(`${g}.${lv}`);
      lineColors[lv] = cfg(`${g}.${lv}Line`);
      labelColors[lv] = cfg(`${g}.${lv}Label`);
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
    };
  }
  return {
    font,
    fontSize: cfg('mrk.fontSize'),
    rounded: cfg('mrk.roundedBorders'),
    rendering: cfg('mrk.rendering'),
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
