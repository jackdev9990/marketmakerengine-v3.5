/* WHAT YOU ALREADY HAVE ON: the position in this market, then every position, order and fill.
 *
 * The panel is a column, so this is a column's answer rather than a terminal's bottom strip. The
 * position in the coin the CHART is showing sits at the top and is always visible, because it is
 * the one the person is looking at a chart of. Everything else is behind three tabs, which is
 * where a list belongs when it is a reference rather than a readout.
 *
 * Every row that can act carries its verb: a position closes, an order cancels. No context menus,
 * no long-press, no confirmation for a cancel - cancelling a resting order is not destructive and
 * a dialog in front of it is the reason people miss the fill.
 */
import { fmtUsd, fmtSize, fmtPx, fmtPct } from './format.js';import { listState } from '../list-states.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const timeOf = (ms) => {
  const d = new Date(Number(ms) || 0);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
};

/**
 * @param {HTMLElement} host
 * @param {object} ctx  coin(), account(), broker(), canTrade(), asset(), status(), onPickPrice(px)
 */
export function createLedger(host, ctx, opts = {}) {
  /* TABLES OPTIONAL. When the accounts panel is docked along the bottom, the tables live THERE -
     the reference's own place for them - and this column keeps only the position strip, which is
     a readout about the market on screen rather than a list. Two copies of the same table in one
     window is how a workspace stops being read. */
  const withTables = opts.tables !== false;
  const root = el('div', 'tp-ledger');
  const strip = el('div', 'tp-posstrip');
  const tabs = el('div', 'tp-tabs');
  const body = el('div', 'tp-tabbody');
  root.append(strip);
  if (withTables) root.append(tabs, body);
  host.appendChild(root);

  let tab = 'positions';
  const tabBtns = {};
  for (const [key, label] of [['positions', 'Positions'], ['orders', 'Orders'], ['fills', 'Fills']]) {
    const b = el('button', 'tab tp-tab', label);
    b.addEventListener('click', () => { tab = key; render(); });
    tabBtns[key] = b;
    tabs.appendChild(b);
  }

  /* --------------------------------------------------------------- actions */
  async function doClose(pos, fraction) {
    if (!ctx.canTrade()) return;
    ctx.status(`Closing ${fraction === 1 ? 'all of' : `${Math.round(fraction * 100)}% of`} ${pos.coin}...`, 'pending');
    try {
      const res = await ctx.broker().close({ coin: pos.coin, positionSize: pos.szi, fraction });
      const bad = (res?.response?.data?.statuses || []).find((s) => s?.error);
      ctx.status(bad ? bad.error : `Closed ${pos.coin}`, bad ? 'error' : 'ok');
    } catch (err) {
      ctx.status(err?.message || 'Close failed', 'error');
    }
  }

  async function doCancel(order) {
    if (!ctx.canTrade()) return;
    try {
      const res = await ctx.broker().cancel({ coin: order.coin, oid: order.oid });
      const bad = (res?.response?.data?.statuses || []).find((s) => typeof s === 'object' && s?.error);
      ctx.status(bad ? bad.error : 'Order cancelled', bad ? 'error' : 'ok');
    } catch (err) {
      ctx.status(err?.message || 'Cancel failed', 'error');
    }
  }

  async function doCancelAll(orders) {
    if (!ctx.canTrade() || !orders.length) return;
    try {
      await ctx.broker().cancelMany({ orders });
      ctx.status(`Cancelled ${orders.length} order${orders.length === 1 ? '' : 's'}`, 'ok');
    } catch (err) {
      ctx.status(err?.message || 'Cancel failed', 'error');
    }
  }

  /* ----------------------------------------------------------- the strip */
  function renderStrip() {
    strip.textContent = '';
    const coin = ctx.coin();
    const acct = ctx.account();
    const pos = coin ? (acct?.positions || []).find((p) => p.coin === coin) : null;
    if (!pos) { strip.hidden = true; return; }
    strip.hidden = false;

    const dp = ctx.asset()?.szDecimals ?? 2;
    const long = pos.szi > 0;
    strip.classList.toggle('is-long', long);
    strip.classList.toggle('is-short', !long);

    const head = el('div', 'tp-posline');
    head.append(
      el('span', `tp-poside ${long ? 'long' : 'short'}`, long ? 'LONG' : 'SHORT'),
      el('span', 'tp-possz', `${fmtSize(Math.abs(pos.szi), dp)} ${coin}`),
      el('span', 'tp-poslev', pos.leverage ? `${pos.leverage.value}x ${pos.leverage.type === 'isolated' ? 'iso' : 'cross'}` : ''),
    );

    const pnl = el('div', 'tp-pospnl');
    pnl.classList.toggle('up', pos.unrealizedPnl >= 0);
    pnl.classList.toggle('down', pos.unrealizedPnl < 0);
    pnl.append(
      el('span', 'tp-pnlval', fmtUsd(pos.unrealizedPnl, { sign: true })),
      el('span', 'tp-pnlroe', fmtPct(pos.roe)),
    );

    const facts = el('div', 'tp-posfacts');
    facts.append(
      fact('Entry', fmtPx(pos.entryPx, dp)),
      fact('Liq', pos.liquidationPx ? fmtPx(pos.liquidationPx, dp) : 'none'),
      fact('Margin', fmtUsd(pos.marginUsed)),
    );

    const acts = el('div', 'tp-posacts');
    for (const f of [0.25, 0.5, 1]) {
      const b = el('button', 'btn tp-close' + (f === 1 ? ' tp-closeall' : ''), f === 1 ? 'Close' : `${f * 100}%`);
      b.addEventListener('click', () => doClose(pos, f));
      acts.appendChild(b);
    }

    strip.append(head, pnl, facts, acts);
  }

  function fact(label, value) {
    const f = el('span', 'tp-fact');
    f.append(el('span', 'tp-factlab', label), el('span', 'tp-factval', value));
    return f;
  }

  /* ------------------------------------------------------------- the tabs */
  function renderPositions() {
    const acct = ctx.account();
    const list = acct?.positions || [];
    if (!list.length) return empty('No open positions.');
    const t = table(['Market', 'Size', 'Entry', 'PnL']);
    for (const p of list) {
      const dp = 2;
      const r = el('div', 'tp-row-r' + (p.coin === ctx.coin() ? ' is-current' : ''));
      r.append(
        cell(`${p.coin}`, p.szi > 0 ? 'up' : 'down'),
        cell(`${p.szi < 0 ? '-' : ''}${fmtSize(Math.abs(p.szi), dp)}`),
        cell(fmtPx(p.entryPx, dp)),
        cell(fmtUsd(p.unrealizedPnl, { sign: true }), p.unrealizedPnl >= 0 ? 'up' : 'down'),
      );
      const close = el('button', 'ctl tp-rowact', 'Close');
      close.addEventListener('click', () => doClose(p, 1));
      r.appendChild(close);
      t.appendChild(r);
    }
    return t;
  }

  function renderOrders() {
    const acct = ctx.account();
    const list = (acct?.openOrders || []).slice().sort((a, b) => b.timestamp - a.timestamp);
    if (!list.length) return empty('No resting orders.');
    const wrap = el('div', 'tp-list');
    const bar = el('div', 'tp-listbar');
    const all = el('button', 'ctl', `Cancel all (${list.length})`);
    all.addEventListener('click', () => doCancelAll(list));
    bar.append(el('span', 'tp-listcount', `${list.length} resting`), all);
    wrap.appendChild(bar);
    const t = table(['Market', 'Side', 'Size', 'Price']);
    for (const o of list) {
      const dp = 2;
      const r = el('div', 'tp-row-r' + (o.coin === ctx.coin() ? ' is-current' : ''));
      const kind = o.isTrigger ? (o.orderType || 'Trigger') : (o.reduceOnly ? 'Limit · reduce' : 'Limit');
      r.append(
        cell(o.coin),
        cell(o.side === 'buy' ? 'Buy' : 'Sell', o.side === 'buy' ? 'up' : 'down'),
        cell(fmtSize(o.sz, dp)),
        cell(fmtPx(o.triggerPx ?? o.limitPx, dp)),
      );
      r.title = kind;
      const px = o.triggerPx ?? o.limitPx;
      const go = el('button', 'ctl tp-rowact', 'Price');
      go.title = 'Put this price into the ticket';
      go.addEventListener('click', () => ctx.onPickPrice?.(px));
      const cancel = el('button', 'ctl tp-rowact', 'Cancel');
      cancel.addEventListener('click', () => doCancel(o));
      r.append(go, cancel);
      t.appendChild(r);
    }
    wrap.appendChild(t);
    return wrap;
  }

  function renderFills() {
    const acct = ctx.account();
    const list = acct?.fills || [];
    if (!list.length) return empty('No fills yet on this account.');
    const t = table(['Time', 'Market', 'Size', 'Price']);
    for (const f of list.slice(0, 60)) {
      const dp = 2;
      const r = el('div', 'tp-row-r' + (f.coin === ctx.coin() ? ' is-current' : ''));
      r.append(
        cell(timeOf(f.time), 'dim'),
        cell(f.coin),
        cell(fmtSize(f.sz, dp), f.side === 'buy' ? 'up' : 'down'),
        cell(fmtPx(f.px, dp)),
      );
      if (f.closedPnl) r.append(cell(fmtUsd(f.closedPnl, { sign: true }), f.closedPnl >= 0 ? 'up' : 'down'));
      t.appendChild(r);
    }
    return t;
  }

  function table(heads) {
    const t = el('div', 'tp-table');
    const h = el('div', 'tp-row-h');
    for (const s of heads) h.appendChild(el('span', null, s));
    t.appendChild(h);
    return t;
  }

  const cell = (text, cls) => el('span', cls ? `tp-c ${cls}` : 'tp-c', text);
  const empty = (text) => listState({ icon: 'search', message: text });

  /* ------------------------------------------------------------------ render */
  function render() {
    renderStrip();
    if (!withTables) return;
    for (const [key, btn] of Object.entries(tabBtns)) btn.classList.toggle('on', key === tab);
    const counts = {
      positions: (ctx.account()?.positions || []).length,
      orders: (ctx.account()?.openOrders || []).length,
      fills: 0,
    };
    tabBtns.positions.textContent = counts.positions ? `Positions ${counts.positions}` : 'Positions';
    tabBtns.orders.textContent = counts.orders ? `Orders ${counts.orders}` : 'Orders';

    body.textContent = '';
    if (!ctx.account()?.ready) { body.appendChild(empty('Waiting for the account...')); return; }
    body.appendChild(tab === 'positions' ? renderPositions() : tab === 'orders' ? renderOrders() : renderFills());
  }

  render();
  return { root, render, destroy() { root.remove(); } };
}
