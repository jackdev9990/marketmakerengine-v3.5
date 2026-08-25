/* YOUR POSITION, ON THE CHART.
 *
 * An entry, a liquidation price and every resting order, drawn across the plot the panel is
 * pointed at. This is the whole reason a ticket belongs in a charting tool rather than in another
 * tab: a stop is a price, and a price means something next to the cluster it sits in.
 *
 * WHOSE PRICE IS BEING DRAWN. The numbers are Hyperliquid's; the chart underneath may be Bybit's
 * or Binance's tape. Those agree to a handful of dollars on a liquid perpetual and they are not
 * the same series, so an entry drawn here is an entry at the level Hyperliquid filled it, not a
 * claim about where this venue traded. That is the honest reading and it is the useful one - the
 * level is what matters, and a level is a level on any tape.
 *
 * IT DRAWS ONLY FOR THE MARKET ON SCREEN. The panel hands over the symbol it resolved the account
 * against, and a frame drawn for any other symbol renders nothing. A position line left over from
 * the last instrument, sitting at a price that means nothing on this one, is worse than no line.
 *
 * Read-only. Nothing here is clickable: cancelling and closing are verbs, they live on the rows
 * that name them, and a chart where a stray click cancels an order is a chart people stop
 * clicking on.
 */
const state = {
  symbol: null,
  coin: null,
  position: null,   // { szi, entryPx, liquidationPx, unrealizedPnl }
  orders: [],       // [{ side, sz, limitPx, triggerPx, isTrigger, orderType, reduceOnly }]
  dp: 1,
};

/** The panel pushes what it knows. Passing null for `symbol` clears the layer. */
export function setLines(next) {
  if (!next || !next.symbol) {
    state.symbol = null;
    state.position = null;
    state.orders = [];
    return;
  }
  state.symbol = next.symbol;
  state.coin = next.coin || null;
  state.position = next.position || null;
  state.orders = next.orders || [];
  state.dp = Number.isFinite(next.dp) ? next.dp : 1;
}

/** True when there is anything to draw for this symbol - the caller skips the work otherwise. */
export const hasLines = (symbol) => state.symbol === symbol && !!(state.position || state.orders.length);

/* A label at the RIGHT edge, where the price axis is, so it reads as a level rather than as
   something written on the data. Right-aligned against the plot edge and clipped with it. */
function tag(ctx, g, y, text, ink, ground) {
  const padX = 5;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  const h = 14;
  const x = Math.round(g.plotW - w - 3);
  const top = Math.round(y - h / 2);
  ctx.fillStyle = ground;
  ctx.fillRect(x, top, w, h);
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, top + h / 2 + 0.5);
}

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

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} g       the chart geometry: yOf(price), plotW, priceH
 * @param {object} palette the app palette
 * @param {string} font    the chart font stack
 * @param {object} opts    { symbol, fmt(price) -> string, showLabels }
 */
export function render(ctx, g, palette, font, opts = {}) {
  if (state.symbol !== opts.symbol) return;
  if (!state.position && !state.orders.length) return;

  const fmt = opts.fmt || ((p) => String(p));
  const showLabels = opts.showLabels !== false;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, g.plotW, g.priceH);
  ctx.clip();
  ctx.font = `10px ${font}`;

  const onScreen = (y) => y > -20 && y < g.priceH + 20;

  /* Resting orders first, so the position's own lines sit on top of them where they coincide. */
  for (const o of state.orders) {
    const px = o.isTrigger ? o.triggerPx : o.limitPx;
    if (!Number.isFinite(px) || px <= 0) continue;
    const y = Math.round(g.yOf(px)) + 0.5;
    if (!onScreen(y)) continue;
    /* A stop is drawn in the loss colour whichever side it is on: what it states is "this is
       where the trade is wrong", and that is not a buy or a sell, it is a stop. */
    const isStop = o.isTrigger && /sl|stop/i.test(o.orderType || '');
    const col = isStop ? palette.sell : o.side === 'buy' ? palette.buy : palette.sell;
    ctx.globalAlpha = 0.75;
    line(ctx, g, y, col, 1, o.isTrigger ? [2, 3] : [8, 5]);
    if (showLabels) {
      const kind = o.isTrigger ? (isStop ? 'STOP' : 'TARGET') : o.side === 'buy' ? 'BUY' : 'SELL';
      ctx.globalAlpha = 1;
      tag(ctx, g, y, `${kind} ${fmt(px)}`, palette.bg, col);
    }
  }

  const p = state.position;
  if (p && Number.isFinite(p.entryPx) && p.entryPx > 0) {
    const y = Math.round(g.yOf(p.entryPx)) + 0.5;
    if (onScreen(y)) {
      const col = p.szi > 0 ? palette.buy : palette.sell;
      ctx.globalAlpha = 0.9;
      line(ctx, g, y, col, 1.5, []);
      if (showLabels) {
        ctx.globalAlpha = 1;
        tag(ctx, g, y, `${p.szi > 0 ? 'LONG' : 'SHORT'} ${fmt(p.entryPx)}`, palette.bg, col);
      }
    }
    /* The liquidation price is the one level on this chart that is not a choice. It is drawn in
       the loss colour at full strength and it is the only thing in this layer that is. */
    if (Number.isFinite(p.liquidationPx) && p.liquidationPx > 0) {
      const ly = Math.round(g.yOf(p.liquidationPx)) + 0.5;
      if (onScreen(ly)) {
        ctx.globalAlpha = 1;
        line(ctx, g, ly, palette.sellHi || palette.sell, 1, [1, 3]);
        if (showLabels) tag(ctx, g, ly, `LIQ ${fmt(p.liquidationPx)}`, palette.bg, palette.sellHi || palette.sell);
      }
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}
