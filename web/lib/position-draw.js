/* The long / short position instrument, drawn.
 *
 * Their tool - TradingView's Long / Short Position - is three horizontal lines, two washed zones
 * and three labels, and every part of that was measured off the shipping renderer rather than
 * remembered:
 *
 *   ZONES      entry->stop in the risk colour, entry->target in the reward colour, both at 20%
 *              and neither of them outlined. Ours drew a full rectangle around each, which is
 *              two vertical rules the instrument does not have and the first thing that made it
 *              read as a box rather than as a trade.
 *   LINES      one hairline per level, spanning the tool's width: entry in the neutral ink, stop
 *              in the risk colour, target in the reward colour.
 *   LABELS     centred on the tool, 12px, white on the level's own colour, 4px corner, 4px pad.
 *              Stop and target hang OUTWARD - away from the entry - so neither ever covers the
 *              zone it measures. The middle label straddles the entry line and is the only one
 *              with a border, because it sits on the seam between two colours.
 *
 * What goes IN the labels is position.js. This file is geometry and paint.
 */

import { PALETTE, snapTo, full, cfont } from './draw.js';
import { calcPosition, positionLabels, POSITION_DEFAULTS } from './position.js';

/* What the chart knows and the drawing cannot work out for itself: the base asset a quantity is
 * counted in, the venue's leverage ceiling, and the account the trader is actually sizing
 * against. Set from app.js each frame; every field is optional and the defaults are their
 * tool's own, so a chart that never sets it draws exactly what theirs draws. */
let ctxInfo = { unit: '', maxLeverage: 0, accountSize: 0 };
/* MERGED, not replaced: two things know two halves of this - the chart knows which asset is on
   screen, the trade panel knows the account and the venue's ceiling - and neither may erase the
   other's half by being the last to speak. */
export function setPositionContext(info) {
  ctxInfo = { ...ctxInfo, ...(info || {}) };
}
export const positionContext = () => ctxInfo;

/** One stored option, or their default. Stored keys are `pos`-prefixed on the drawing. */
export function optOf(d, k) {
  const v = d ? d['pos' + k[0].toUpperCase() + k.slice(1)] : undefined;
  return v === undefined || v === null ? POSITION_DEFAULTS[k] : v;
}

/** Everything the labels say, for one drawing - shared by the painter and the settings window. */
export function readPosition(d, g) {
  const entry = d.points[0].price;
  const target = d.points[1].price;
  const stop = d.points[2] ? d.points[2].price
    : (d.side === 'short' ? entry + (entry - target) / 2 : entry - (target - entry) / 2);
  const stored = optOf(d, 'accountSize');
  return calcPosition({
    entry,
    stop,
    target,
    /* An account size nobody has typed follows the connected one, so the sizes on the chart are
       the sizes this trader can actually take. Their tool cannot do this - it has no account -
       and its 1,000 stands in when ours has none either. */
    accountSize: d.posAccountSize == null && ctxInfo.accountSize > 0 ? ctxInfo.accountSize : stored,
    risk: optOf(d, 'risk'),
    riskMode: optOf(d, 'riskMode'),
    lotSize: optOf(d, 'lotSize'),
    leverage: optOf(d, 'leverage'),
    maxLeverage: ctxInfo.maxLeverage,
    pointValue: 1,
  });
}

const money = (v) => {
  const a = Math.abs(v);
  return '$' + full(v, a >= 1000 ? 0 : 2);
};

/* A quantity is printed to the precision the SIZE has, not to a fixed count: 12 BTC and 0.0004
 * BTC are the same field and one rule cannot serve both without either lying or shouting. */
const coin = (v) => {
  const a = Math.abs(v);
  if (!Number.isFinite(v)) return '-';
  return full(v, a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 3 : a >= 0.01 ? 4 : 6);
};

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} d      the drawing
 * @param {object} g      the chart's geometry
 * @param {object} o      { alpha, dpr, selected, hovered }
 */
export function drawPosition(ctx, d, g, o) {
  const A = o.alpha || (() => 1);
  const dpr = o.dpr || 0;
  const sn = (v) => (dpr > 0 ? snapTo(v, dpr) : v);
  const c = readPosition(d, g);

  const pts = o.pts;
  const x = Math.min(pts[0].x, pts[1].x);
  const w = Math.max(30, Math.abs(pts[1].x - pts[0].x));
  const right = x + w;
  const yE = g.yOf(c.entry);
  const yT = g.yOf(c.target);
  const yS = g.yOf(c.stop);

  const reward = PALETTE.buy;
  const risk = PALETTE.sell;

  /* The two zones. No outline: theirs has none, and the outline is what turned a wash into a
     drawn rectangle. */
  const zone = (yA, yB, col) => {
    const top = Math.min(yA, yB);
    const h = Math.abs(yB - yA);
    if (h < 0.5) return;
    ctx.globalAlpha = A(0.2);
    ctx.fillStyle = col;
    ctx.fillRect(sn(x), sn(top), sn(w), sn(h));
  };
  zone(yE, yS, risk);
  zone(yE, yT, reward);

  /* Three hairlines, each in its level's own colour. */
  ctx.globalAlpha = A();
  ctx.lineWidth = 1;
  const rule = (y, col) => {
    ctx.strokeStyle = col;
    ctx.beginPath();
    const yy = dpr > 0 ? snapTo(y, dpr) + 0.5 / Math.max(1, dpr) : Math.round(y) + 0.5;
    ctx.moveTo(sn(x), yy);
    ctx.lineTo(sn(right), yy);
    ctx.stroke();
  };
  rule(yS, risk);
  rule(yT, reward);
  /* The Style tab's one channel is the ENTRY line, which is what their `linecolor` is too. The
     two zones keep the market inks: a profit zone that is not the buy colour is a chart telling
     the reader a different thing from every other surface in the product. */
  rule(yE, d.color || PALETTE.inkDim);

  const dp = Number.isFinite(g.priceDecimals) ? g.priceDecimals : 1;
  const f = {
    price: (v) => full(v, dp),
    money,
    coin,
    unit: ctxInfo.unit || '',
  };
  const vis = {
    compact: optOf(d, 'compact'),
    showPrice: optOf(d, 'showPrice'),
    showPercent: optOf(d, 'showPercent'),
    showAmount: optOf(d, 'showAmount'),
    showQty: optOf(d, 'showQty'),
    showRR: optOf(d, 'showRR'),
    showPL: optOf(d, 'showPL'),
  };
  const L = positionLabels(c, f, vis);
  const cx = x + w / 2;
  const fs = 12;

  /* OUTWARD, always: for a long the stop is below the entry and its label hangs below the stop
     line, for a short it stands above. Read off the geometry so a dragged handle that turns the
     trade around turns the labels with it. */
  const stopOutward = c.stop < c.entry ? 'bottom' : 'top';
  const targetOutward = c.target < c.entry ? 'bottom' : 'top';
  labelBox(ctx, cx, yS, L.stop, { bg: risk, fg: '#ffffff', vert: stopOutward, dpr, fontpx: fs });
  labelBox(ctx, cx, yT, L.target, { bg: reward, fg: '#ffffff', vert: targetOutward, dpr, fontpx: fs });
  /* The warning lines wear the risk colour ON the panel ground, which is how a warning is said
     once instead of by painting the whole box red. */
  const mid = L.middle.map((t, i) => (L.warnFrom >= 0 && i >= L.warnFrom
    ? { text: t, color: PALETTE.sellHi || risk } : { text: t, color: PALETTE.ink }));
  labelBox(ctx, cx, yE, mid, {
    bg: PALETTE.panel2, fg: PALETTE.ink, vert: 'middle', dpr, fontpx: fs, border: '#ffffff',
  });
  ctx.globalAlpha = A();
}

/* A label of SEVERAL LINES on their box: 4px corner, 4px of horizontal padding, lines centred on
 * each other and the box centred on x. Kept here rather than beside `pill` in tools.js because
 * this is the only instrument that says more than one thing in one place. */
function labelBox(ctx, cx, y, lines, o) {
  if (!lines || !lines.length) return null;
  const fs = o.fontpx || 12;
  const dpr = o.dpr || 0;
  const sn = (v) => (dpr > 0 ? snapTo(v, dpr) : v);
  ctx.font = cfont(fs, 500);
  const lh = Math.round(fs * 1.3);
  let w = 0;
  for (const ln of lines) w = Math.max(w, ctx.measureText(ln.text ?? ln).width);
  w = Math.ceil(w) + 8;
  const h = lines.length * lh + 6;
  const top = sn(o.vert === 'top' ? y - h : o.vert === 'bottom' ? y : y - h / 2);
  const left = sn(cx - w / 2);
  ctx.fillStyle = o.bg;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(left, top, sn(w), sn(h), 4);
  else ctx.rect(left, top, sn(w), sn(h));
  ctx.fill();
  if (o.border) {
    ctx.strokeStyle = o.border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    ctx.fillStyle = (ln && ln.color) || o.fg;
    ctx.fillText(ln.text ?? ln, sn(left + w / 2), sn(top + 3 + lh * i + lh / 2));
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return { left, top, w, h };
}
