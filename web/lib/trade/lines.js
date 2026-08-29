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
 * AND THEY ARE DRAGGABLE, which is the half that makes a chart a trading surface rather than a
 * picture of one. Two kinds of line move:
 *
 *   A DRAFT - the limit, take profit or stop loss being typed into the ticket right now - follows
 *   the cursor and writes back into the ticket field as it goes. No order exists yet, so there is
 *   nothing to be careful about and everything to be immediate about.
 *
 *   A RESTING ORDER follows the cursor too, but the exchange is NOT told until the pointer comes
 *   up. HD learned that one the hard way: modifying on every pointermove fired "order modified"
 *   over and over while the button was still held down. The line is glued to the cursor by the
 *   renderer; the commit happens once.
 *
 * The position's own entry and its liquidation price are NOT draggable - neither is a decision you
 * can move, and a handle on them would only ever be a mis-grab. Cancelling is a small x at the end
 * of a resting order's label, which is the one click this layer takes.
 */
const state = {
  symbol: null,
  coin: null,
  position: null,   // { szi, entryPx, liquidationPx, unrealizedPnl }
  orders: [],       // [{ oid, side, sz, limitPx, triggerPx, isTrigger, orderType, reduceOnly }]
  draft: null,      // { side, type, limitPx, tpPx, slPx, reduceOnly } - what the ticket is building
  dp: 1,
};

/* Where every line landed on the LAST frame, so the pointer can be asked what it is over without
   the hit test having to re-derive the geometry the renderer already worked out. Rebuilt each
   frame; a stale entry can only mean the layer has not drawn yet, and then there is nothing to
   grab. */
let hits = [];        // [{ id, kind, y, price, oid, closeX, closeY }]
let drag = null;      // { id, price } while a line is being moved
let hover = null;     // the id under the pointer, for the cursor and the emphasis

/** The handles the chart offers, by id. */
export const DRAFT_KINDS = { 'draft:limit': 'limit', 'draft:tp': 'tp', 'draft:sl': 'sl' };

/** The panel pushes what it knows. Passing null for `symbol` clears the layer. */
export function setLines(next) {
  if (!next || !next.symbol) {
    state.symbol = null;
    state.position = null;
    state.orders = [];
    state.draft = null;
    hits = [];
    drag = null;
    return;
  }
  state.symbol = next.symbol;
  state.coin = next.coin || null;
  state.position = next.position || null;
  state.orders = next.orders || [];
  state.draft = next.draft || null;
  state.dp = Number.isFinite(next.dp) ? next.dp : 1;
}

/** True when there is anything to draw for this symbol - the caller skips the work otherwise. */
export const hasLines = (symbol) => state.symbol === symbol
  && !!(state.position || state.orders.length || draftLevels().length);

/* The draft levels worth drawing: a price the ticket holds that is a real number. */
export function draftLevels() {
  const d = state.draft;
  if (!d) return [];
  const out = [];
  const buy = d.side === 'buy';
  if (d.type === 'limit' && d.limitPx > 0) {
    out.push({
      id: 'draft:limit', price: d.limitPx, kind: 'limit',
      label: buy ? 'BUY' : 'SELL', color: buy ? 'buy' : 'sell',
    });
  }
  /* The brackets belong to the position this order would OPEN, so they wear its side rather than
     a colour of their own - see the colour rule in lines-draw.js. */
  if (d.tpPx > 0) out.push({ id: 'draft:tp', price: d.tpPx, kind: 'tp', label: 'TP', color: buy ? 'buy' : 'sell' });
  if (d.slPx > 0) out.push({ id: 'draft:sl', price: d.slPx, kind: 'sl', label: 'SL', color: buy ? 'buy' : 'sell' });
  return out;
}

/* ------------------------------------------------------- what the renderer needs */

export const lineState = () => state;
export const dragState = () => drag;
export const setHits = (next) => { hits = next; };

/* ------------------------------------------------------------------ the pointer
 *
 * The chart owns the pointer, so this exposes the same shape the alert layer does: ask what is
 * under the cursor, begin, move, end. Nothing here draws or commits - the caller redraws, and the
 * caller decides what a finished drag means.
 */

/** The draggable line under y, or null. Within four pixels, which is a line's worth of tolerance. */
export function hitLine(x, y) {
  let best = null;
  for (const h of hits) {
    if (!h.draggable) continue;
    const d = Math.abs(y - h.y);
    if (d > 4) continue;
    if (!best || d < best.d) best = { d, h };
  }
  return best ? best.h.id : null;
}

/** The cancel cross under (x, y), if any - returns the order id it belongs to. */
export function hitClose(x, y) {
  for (const h of hits) {
    const c = h.box && h.box.close;
    if (!c || h.kind !== 'order') continue;
    if (Math.abs(x - c.x) <= 6 && Math.abs(y - c.y) <= 6) return h.oid;
  }
  return null;
}

/** Light a line without grabbing it, so the pointer can show what is grabbable. */
export function setHover(id) {
  const changed = hover !== id;
  hover = id;
  return changed;
}

export const hoveredLine = () => hover;

export function beginDrag(id) {
  const h = hits.find((x) => x.id === id);
  if (!h) return false;
  drag = { id, kind: h.kind, oid: h.oid, price: h.price, from: h.price };
  return true;
}

/** Move the held line. Returns the kind and price so the caller can mirror it into the ticket. */
export function dragTo(price) {
  if (!drag || !(price > 0)) return null;
  drag.price = price;
  return { id: drag.id, kind: drag.kind, oid: drag.oid, price };
}

export const dragging = () => (drag ? drag.id : null);

/**
 * Let go. Returns what was moved and where to, or null if nothing was - so the caller commits
 * once, on the way up, rather than on every frame of the drag. That is HD's rule and it was
 * learned the expensive way: modifying on every pointermove fired "order modified" over and over
 * while the button was still held down.
 */
export function endDrag() {
  if (!drag) return null;
  const out = drag.price > 0 && drag.price !== drag.from
    ? { id: drag.id, kind: drag.kind, oid: drag.oid, price: drag.price }
    : null;
  drag = null;
  return out;
}

export function cancelDrag() { drag = null; }
