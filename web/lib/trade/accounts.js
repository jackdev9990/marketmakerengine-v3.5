/* THE TRADING ACCOUNTS PANEL, along the bottom - Exocharts' own, wearing our data.
 *
 * The owner's ask, verbatim: "the trading account thing at the bottom, but it's a representation
 * of the hyperliquid account because you executed from this side... one to one, the looks visual
 * pixel by pixel."
 *
 * So this is a PORT, not an interpretation. The chrome - the group tab strip, the "Trading
 * accounts:" rail, the column set, the Positions / Orders tabs at the foot - is the reference's,
 * measured off a capture of the running application rather than guessed at:
 *
 *   panel ground      #1e1e1e
 *   top divider       #686868, one pixel
 *   group tab         #353535 ground, 21px tall, first tab inset 8px from the left
 *   group tab ink     #b7b7b7, and the overflow dots one step down at #949494
 *
 * The columns are the reference's, in the reference's order:
 *
 *   Exchange | Account | Symbol | Status | Type | Price | Size | Size USD |
 *   TP Trigger | TP | SL Trigger | SL | Time
 *
 * They map onto a Hyperliquid account without stretching: a POSITION is a row whose type is Long
 * or Short and whose price is the entry, and its TP and SL columns are filled from the reduce-only
 * trigger orders resting against it - which is exactly what those columns mean on a platform that
 * brackets its positions. An ORDER is a row whose type is its order type and whose status says
 * whether it is resting or triggered.
 *
 * It reads from the same broker the ticket writes to, so it says the same thing in paper as it
 * does in live - and in paper the Exchange column says Paper, because a table that claims an
 * exchange it never sent an order to is the one lie this panel must not tell.
 */
import { fmtUsd, fmtSize, fmtPx } from './format.js';
import { lucide } from '../icons.js';

const KEY_H = 'orderflow.trade.accountsHeight.v1';
const MIN_H = 96;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* The reference's own column set, in its own order. `w` is a grid track: the reference sizes its
   columns to the header words, with the numeric ones tighter than the labels. */
const COLUMNS = [
  { key: 'exchange', label: 'Exchange', w: '1fr' },
  { key: 'account', label: 'Account', w: '1fr' },
  { key: 'symbol', label: 'Symbol', w: '.8fr' },
  { key: 'status', label: 'Status', w: '.8fr' },
  { key: 'type', label: 'Type', w: '.8fr' },
  { key: 'price', label: 'Price', w: '1fr', num: true },
  { key: 'size', label: 'Size', w: '.9fr', num: true },
  { key: 'sizeUsd', label: 'Size USD', w: '1fr', num: true },
  { key: 'tpTrigger', label: 'TP Trigger', w: '1fr', num: true },
  { key: 'tp', label: 'TP', w: '.8fr', num: true },
  { key: 'slTrigger', label: 'SL Trigger', w: '1fr', num: true },
  { key: 'sl', label: 'SL', w: '.8fr', num: true },
  { key: 'time', label: 'Time', w: '1fr', sortable: true },
];

const hhmmss = (ms) => {
  const d = new Date(Number(ms) || 0);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

let dock = null;

/**
 * @param {object} ctx
 *   account()   the broker's state
 *   broker()    for the row verbs - close a position, cancel an order
 *   canTrade()
 *   coin()      the market the chart is on, so its rows read first
 *   mode()      'paper' | 'testnet' | 'mainnet'
 *   accountName() what to print in the Account column
 *   status(text, kind)
 *   closed()    the user dismissed the panel
 *   resized()   the height changed and the chart must re-measure
 */
export function openAccounts(ctx) {
  if (dock) { dock.ctx = ctx; render(); return; }

  const stage = document.querySelector('.stage');
  if (!stage || !stage.parentElement) return;

  const root = el('section', 'exacc');
  root.id = 'exacc';

  /* The grip is on the TOP edge here, because the panel grows upward into the chart. */
  const grip = el('div', 'exacc-grip');
  grip.title = 'Drag to resize the accounts panel';

  /* The group strip. One group today - the reference lets you file accounts into several, and
     the affordances for that are drawn because their absence is what makes a port look like a
     screenshot of a port. They are inert until there is a second account to file. */
  const groups = el('div', 'exacc-groups');
  const g1 = el('button', 'exacc-group on');
  g1.append(lucide('folder', 12), el('span', null, 'Group 1'));
  const add = el('button', 'exacc-add');
  add.append(lucide('plus', 12));
  add.title = 'Groups arrive with the second account';
  const more = el('button', 'exacc-more');
  more.append(lucide('ellipsisV', 12));
  more.title = 'Groups arrive with the second account';
  groups.append(g1, add, more);

  const main = el('div', 'exacc-main');

  const side = el('aside', 'exacc-side');
  const sideHead = el('div', 'exacc-sidehead');
  sideHead.append(el('span', null, 'Trading accounts:'));
  const x = el('button', 'exacc-x');
  x.append(lucide('x', 11));
  x.title = 'Close the accounts panel';
  x.addEventListener('click', () => dock.ctx.closed?.());
  sideHead.appendChild(x);
  const sideList = el('div', 'exacc-list');
  side.append(sideHead, sideList);

  const table = el('div', 'exacc-table');
  const head = el('div', 'exacc-head');
  const rows = el('div', 'exacc-rows');
  table.append(head, rows);
  main.append(side, table);

  const tabs = el('div', 'exacc-tabs');
  const tabBtns = {};
  for (const [key, label] of [['positions', 'Positions'], ['orders', 'Orders']]) {
    const b = el('button', 'exacc-tab', label);
    b.addEventListener('click', () => { dock.tab = key; render(); });
    tabBtns[key] = b;
    tabs.appendChild(b);
  }

  root.append(grip, groups, main, tabs);
  stage.parentElement.insertBefore(root, stage.nextSibling);

  dock = { root, ctx, head, rows, sideList, tabs, tabBtns, tab: 'positions', sort: 'time-desc', height: 0 };

  let stored = NaN;
  try { stored = Number(localStorage.getItem(KEY_H)); } catch { /* private mode: the default */ }
  applyHeight(Number.isFinite(stored) && stored > 0 ? stored : 190);

  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startH = root.getBoundingClientRect().height;
    document.body.classList.add('resizing-row');
    const move = (ev) => applyHeight(startH + (startY - ev.clientY));
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing-row');
      try { localStorage.setItem(KEY_H, String(dock.height)); } catch { /* session only */ }
      dock.ctx.resized?.();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });

  /* The header is built once - the columns do not change - and the grid template is shared with
     every row so a column cannot drift between the head and the body. */
  const template = COLUMNS.map((c) => c.w).join(' ') + ' auto';
  head.style.gridTemplateColumns = template;
  root.style.setProperty('--exacc-cols', template);
  for (const c of COLUMNS) {
    const h = el('span', `exacc-h${c.num ? ' num' : ''}`, c.label);
    if (c.sortable) {
      h.classList.add('sortable');
      h.appendChild(lucide('chevronDown', 10));
      h.addEventListener('click', () => {
        dock.sort = dock.sort === 'time-desc' ? 'time-asc' : 'time-desc';
        h.classList.toggle('asc', dock.sort === 'time-asc');
        render();
      });
    }
    head.appendChild(h);
  }
  head.appendChild(el('span', 'exacc-h'));   // the verb column has no title, as in the reference

  render();
  dock.ctx.resized?.();
}

export function closeAccounts() {
  if (!dock) return;
  dock.root.remove();
  dock = null;
}

export const accountsOpen = () => !!dock;

/** Re-read the broker and repaint. Cheap enough to call on every account update. */
export function syncAccounts() { if (dock) render(); }

function applyHeight(h) {
  const max = Math.max(MIN_H, Math.round(innerHeight * 0.6));
  const height = Math.min(max, Math.max(MIN_H, Math.round(h)));
  dock.root.style.height = `${height}px`;
  dock.height = height;
  return height;
}

/* ------------------------------------------------------------------ rows */

/**
 * A position, as the reference's table sees it: its type is its direction, its price is the entry,
 * and its TP and SL columns come from the reduce-only triggers resting against it.
 */
function positionRows(state, ctx) {
  const orders = state.openOrders || [];
  return (state.positions || []).map((p) => {
    const mine = orders.filter((o) => o.coin === p.coin && o.isTrigger && o.reduceOnly);
    const tp = mine.find((o) => /tp|take/i.test(o.orderType || ''))
      || mine.find((o) => (p.szi > 0 ? o.triggerPx > p.entryPx : o.triggerPx < p.entryPx));
    const sl = mine.find((o) => /sl|stop/i.test(o.orderType || ''))
      || mine.find((o) => (p.szi > 0 ? o.triggerPx < p.entryPx : o.triggerPx > p.entryPx));
    const px = state.marks?.[p.coin] ?? p.entryPx;
    /* WHEN THE POSITION STARTED. The paper book records it; Hyperliquid's account feed does not
       carry an open time at all, so it is recovered from the oldest OPENING fill still in the
       window. An empty column reads as a broken column, and a wrong time reads as a lie, so this
       falls back to nothing only when the fills genuinely do not reach back that far. */
    const openedAt = p.openedAt || (state.fills || [])
      .filter((f) => f.coin === p.coin && /open/i.test(f.dir || ''))
      .reduce((oldest, f) => (oldest === 0 || f.time < oldest ? f.time : oldest), 0);
    return {
      kind: 'position',
      ref: p,
      time: openedAt,
      cells: {
        exchange: ctx.exchangeName(),
        account: ctx.accountName(),
        symbol: p.coin,
        status: 'Open',
        type: p.szi > 0 ? 'Long' : 'Short',
        price: fmtPx(p.entryPx, 2),
        size: fmtSize(Math.abs(p.szi), 6),
        sizeUsd: fmtUsd(Math.abs(p.szi) * px),
        tpTrigger: tp ? fmtPx(tp.triggerPx, 2) : '',
        tp: tp ? fmtSize(tp.sz, 6) : '',
        slTrigger: sl ? fmtPx(sl.triggerPx, 2) : '',
        sl: sl ? fmtSize(sl.sz, 6) : '',
        time: openedAt ? hhmmss(openedAt) : '',
      },
      tone: p.szi > 0 ? 'long' : 'short',
      verb: { label: 'Close', run: () => ctx.close(p) },
    };
  });
}

function orderRows(state, ctx) {
  return (state.openOrders || []).map((o) => ({
    kind: 'order',
    ref: o,
    time: o.timestamp || 0,
    cells: {
      exchange: ctx.exchangeName(),
      account: ctx.accountName(),
      symbol: o.coin,
      status: o.isTrigger ? 'Untriggered' : 'Resting',
      type: o.isTrigger ? (o.orderType || 'Trigger') : (o.reduceOnly ? 'Limit (reduce)' : 'Limit'),
      price: fmtPx(o.triggerPx ?? o.limitPx, 2),
      size: fmtSize(o.sz, 6),
      sizeUsd: fmtUsd(o.sz * (o.triggerPx ?? o.limitPx)),
      tpTrigger: '',
      tp: '',
      slTrigger: '',
      sl: '',
      time: hhmmss(o.timestamp),
    },
    tone: o.side === 'buy' ? 'long' : 'short',
    verb: { label: 'Cancel', run: () => ctx.cancel(o) },
  }));
}

function render() {
  if (!dock) return;
  const ctx = dock.ctx;
  const state = ctx.account() || {};

  for (const [key, btn] of Object.entries(dock.tabBtns)) btn.classList.toggle('on', key === dock.tab);
  const counts = {
    positions: (state.positions || []).length,
    orders: (state.openOrders || []).length,
  };
  dock.tabBtns.positions.textContent = counts.positions ? `Positions (${counts.positions})` : 'Positions';
  dock.tabBtns.orders.textContent = counts.orders ? `Orders (${counts.orders})` : 'Orders';

  /* The left rail lists the accounts this panel is showing. There is one, and it is named for
     what it actually is rather than for what a multi-exchange terminal would call it. */
  dock.sideList.textContent = '';
  const acct = el('div', 'exacc-acct on');
  acct.append(
    el('span', 'exacc-acctname', ctx.exchangeName()),
    el('span', 'exacc-acctid', ctx.accountName()),
  );
  const eq = el('span', 'exacc-accteq', state.ready ? fmtUsd(state.equity) : '-');
  acct.appendChild(eq);
  dock.sideList.appendChild(acct);

  const list = dock.tab === 'positions' ? positionRows(state, ctx) : orderRows(state, ctx);
  list.sort((a, b) => (dock.sort === 'time-asc' ? a.time - b.time : b.time - a.time));

  dock.rows.textContent = '';
  if (!list.length) {
    dock.rows.appendChild(el('div', 'exacc-empty',
      dock.tab === 'positions' ? 'No open positions.' : 'No resting orders.'));
    return;
  }

  const template = dock.root.style.getPropertyValue('--exacc-cols');
  for (const r of list) {
    const row = el('div', `exacc-row ${r.tone}${r.cells.symbol === ctx.coin() ? ' is-current' : ''}`);
    row.style.gridTemplateColumns = template;
    for (const c of COLUMNS) {
      row.appendChild(el('span', `exacc-c${c.num ? ' num' : ''}`, r.cells[c.key] ?? ''));
    }
    const verb = el('button', 'exacc-verb', r.verb.label);
    verb.disabled = !ctx.canTrade();
    verb.addEventListener('click', () => r.verb.run());
    row.appendChild(verb);
    dock.rows.appendChild(row);
  }
}
