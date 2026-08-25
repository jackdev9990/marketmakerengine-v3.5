/* THE RENDERER AND THE POINTER for the trade layer - see lines.js for what it draws and why.
 *
 * Split out for one reason: lines.js was the state and the drawing in one file, and the drawing
 * doubled when the lines became draggable. The state, the hit boxes and the drag are still owned
 * there; this is the half that touches the canvas.
 */
import { DRAFT_KINDS, draftLevels, lineState, setHits, dragState } from './lines.js';

function line(ctx, g, y, color, width, dash) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(g.plotW, y);
  ctx.stroke();
  ctx.setLineDash([]);
}

/* A label at the RIGHT edge, where the price axis is, so it reads as a level rather than as
   something written on the data. Returns the box it drew, so the pointer can find its x. */
function tagBox(ctx, g, y, text, ink, ground, { closeable = false, lit = false } = {}) {
  const padX = 5;
  const closeW = closeable ? 13 : 0;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2 + closeW;
  const h = 14;
  const x = Math.round(g.plotW - w - 3);
  const top = Math.round(y - h / 2);
  ctx.globalAlpha = lit ? 1 : 0.92;
  ctx.fillStyle = ground;
  ctx.fillRect(x, top, w, h);
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, top + h / 2 + 0.5);
  let close = null;
  if (closeable) {
    /* A small x DRAWN rather than typed: a glyph at 10px inside a 14px plate lands wherever the
       font decides to put it, and this one has to be hittable to the pixel. */
    const cx = x + w - closeW / 2 - 3;
    const cy = top + h / 2;
    const r = 3;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = lit ? 1 : 0.8;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r);
    ctx.stroke();
    ctx.globalAlpha = 1;
    close = { x: cx, y: cy };
  }
  return { x, top, w, h, close };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} g       the chart geometry: yOf(price), plotW, priceH
 * @param {object} palette the app palette
 * @param {string} font    the chart font stack
 * @param {object} opts    { symbol, fmt(price) -> string, showLabels, hover }
 */
export function renderLines(ctx, g, palette, font, opts = {}) {
  const state = lineState();
  const drag = dragState();
  const hover = opts.hover ?? null;
  const hits = [];
  setHits(hits);

  if (state.symbol !== opts.symbol) return;
  const drafts = draftLevels();
  if (!state.position && !state.orders.length && !drafts.length) return;

  const fmt = opts.fmt || ((p) => String(p));
  const showLabels = opts.showLabels !== false;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, g.plotW, g.priceH);
  ctx.clip();
  ctx.font = `10px ${font}`;

  const onScreen = (y) => y > -20 && y < g.priceH + 20;
  /* A line being dragged is glued to the cursor, whatever the account still says it is at. */
  const priceOf = (id, px) => (drag && drag.id === id && drag.price > 0 ? drag.price : px);

  /* Resting orders first, so the position's own lines sit on top of them where they coincide. */
  for (const o of state.orders) {
    const raw = o.isTrigger ? o.triggerPx : o.limitPx;
    if (!Number.isFinite(raw) || raw <= 0) continue;
    const id = `order:${o.oid}`;
    const px = priceOf(id, raw);
    const y = Math.round(g.yOf(px)) + 0.5;
    if (!onScreen(y)) continue;
    /* A stop is drawn in the loss colour whichever side it is on: what it states is "this is
       where the trade is wrong", and that is not a buy or a sell, it is a stop. */
    const isStop = o.isTrigger && /sl|stop/i.test(o.orderType || '');
    const col = isStop ? palette.sell : o.side === 'buy' ? palette.buy : palette.sell;
    const lit = hover === id || drag?.id === id;
    ctx.globalAlpha = lit ? 1 : 0.75;
    line(ctx, g, y, col, lit ? 1.5 : 1, o.isTrigger ? [2, 3] : [8, 5]);
    let box = null;
    if (showLabels) {
      const kind = o.isTrigger ? (isStop ? 'STOP' : 'TARGET') : o.side === 'buy' ? 'BUY' : 'SELL';
      box = tagBox(ctx, g, y, `${kind} ${fmt(px)}`, palette.bg, col, { closeable: true, lit });
    }
    hits.push({ id, kind: 'order', oid: o.oid, y, price: px, box, draggable: true });
  }

  /* THE DRAFT - what the ticket is building right now. Drawn brighter than a resting order and
     dashed shorter, because it is not on the exchange yet and must not read as though it is. */
  for (const d of drafts) {
    const px = priceOf(d.id, d.price);
    const y = Math.round(g.yOf(px)) + 0.5;
    if (!onScreen(y)) continue;
    const col = d.color === 'buy' ? palette.buy : palette.sell;
    const lit = hover === d.id || drag?.id === d.id;
    ctx.globalAlpha = lit ? 1 : 0.85;
    line(ctx, g, y, col, lit ? 1.5 : 1, [4, 4]);
    let box = null;
    if (showLabels) box = tagBox(ctx, g, y, `${d.label} ${fmt(px)}`, palette.bg, col, { lit });
    hits.push({ id: d.id, kind: DRAFT_KINDS[d.id], y, price: px, box, draggable: true });
  }

  const p = state.position;
  if (p && Number.isFinite(p.entryPx) && p.entryPx > 0) {
    const y = Math.round(g.yOf(p.entryPx)) + 0.5;
    if (onScreen(y)) {
      const col = p.szi > 0 ? palette.buy : palette.sell;
      ctx.globalAlpha = 0.9;
      line(ctx, g, y, col, 1.5, []);
      if (showLabels) tagBox(ctx, g, y, `${p.szi > 0 ? 'LONG' : 'SHORT'} ${fmt(p.entryPx)}`, palette.bg, col);
    }
    /* The liquidation price is the one level on this chart that is not a choice. It is drawn in
       the loss colour at full strength and it is the only thing in this layer that is. */
    if (Number.isFinite(p.liquidationPx) && p.liquidationPx > 0) {
      const ly = Math.round(g.yOf(p.liquidationPx)) + 0.5;
      if (onScreen(ly)) {
        ctx.globalAlpha = 1;
        line(ctx, g, ly, palette.sellHi || palette.sell, 1, [1, 3]);
        if (showLabels) tagBox(ctx, g, ly, `LIQ ${fmt(p.liquidationPx)}`, palette.bg, palette.sellHi || palette.sell);
      }
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}
