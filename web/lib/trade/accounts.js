/* THE TRADING ACCOUNTS PANEL, along the bottom - Exocharts' own, wearing our data.
 *
 * The owner's ask, verbatim: "the trading account thing at the bottom, but it's a representation
 * of the hyperliquid account because you executed from this side... one to one, the looks visual
 * pixel by pixel."
 *
 * So this is a PORT, and every number in it was read off the running application with a pixel
 * probe rather than remembered. The panel had to be OPENED to do that - collapsed, it is a strip,
 * and a strip cannot settle a single one of the numbers that matter. tools/exo-open-accounts.ps1
 * is how it was opened, photographed and put back.
 *
 * WHAT THE CAPTURE CORRECTED, because these were all wrong on the first pass, guessed from a
 * screenshot of the ORDERS tab:
 *
 *   THE TWO TABS HAVE DIFFERENT COLUMNS. Positions is Exchange, Account, Symbol, Entry, Size,
 *   Size USD, PnL, Liq. Price, TP,SL, Leverage, Time. Orders is Exchange, Account, Symbol, Status,
 *   Type, Price, Size, Size USD, TP Trigger, TP, SL Trigger, SL, Time. One column set for both is
 *   a table that is wrong half the time.
 *
 *   THE COLUMNS ARE FIXED AND EQUAL - 118 pixels each, with a one pixel #303030 rule between
 *   them - not proportional tracks that stretch to the pane. The table is as wide as its columns
 *   and the space to its right is simply empty, which is a look no proportional grid produces.
 *
 *   THE GROUNDS ARE TWO, not one. #1e1e1e for the panel's own chrome - the group strip, the rail's
 *   header, the space beside the table - and #282828 for the surfaces that carry data, the account
 *   list and the table. Major dividers are #343434, the column rules #303030, and the splitter
 *   along the top is #2b2b2b at rest.
 *
 * Measured geometry, all client pixels off a 1936x1056 window:
 *
 *   splitter 1  |  group strip 28 (tab 21 tall, inset 8)  |  divider 1
 *   left icon rail 67  |  divider 1  |  accounts rail 218  |  divider 1  |  gutter 8  |  divider 1
 *   table: header 24, then rows; columns 118 wide; divider 1; then empty panel
 *   divider 1  |  foot tabs 25, the selected one a #4b4b4b plate
 *
 * The columns map onto a Hyperliquid account without stretching, which is the whole reason this
 * port is worth doing rather than inventing a table of our own: a POSITION already has an entry, a
 * size, a notional, a profit, a liquidation price, a bracket and a leverage. It reads from the
 * same broker the ticket writes to, so it says the same thing in paper as in live - and in paper
 * the Exchange column says Paper, because a table that claims an exchange it never sent an order
 * to is the one lie this panel must not tell.
 */
import { fmtUsd, fmtSize, fmtPx } from './format.js';
import { lucide } from '../icons.js';
import { pulse } from '../haptics.js';
import { PHONE } from '../device.js';

const KEY_H = 'orderflow.trade.accountsHeight.v1';
const KEY_C = 'orderflow.trade.accountsCollapsed.v1';
const MIN_H = 96;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* The reference's own column sets, one per tab, in the reference's own order. Every column is the
   same fixed width - see the header above - so there is no track sizing here at all. */
const COL_W = 118;

const POSITION_COLUMNS = [
  { key: 'exchange', label: 'Exchange' },
  { key: 'account', label: 'Account' },
  { key: 'symbol', label: 'Symbol' },
  { key: 'entry', label: 'Entry' },
  { key: 'size', label: 'Size' },
  { key: 'sizeUsd', label: 'Size (USD)' },
  { key: 'pnl', label: 'PnL' },
  { key: 'liq', label: 'Liq. price' },
  { key: 'tpsl', label: 'TP/SL' },
  { key: 'leverage', label: 'Leverage' },
  { key: 'time', label: 'Time', sortable: true },
];

const ORDER_COLUMNS = [
  { key: 'exchange', label: 'Exchange' },
  { key: 'account', label: 'Account' },
  { key: 'symbol', label: 'Symbol' },
  { key: 'status', label: 'Status' },
  { key: 'type', label: 'Type' },
  { key: 'price', label: 'Price' },
  { key: 'size', label: 'Size' },
  { key: 'sizeUsd', label: 'Size (USD)' },
  { key: 'tpTrigger', label: 'TP trigger' },
  { key: 'tp', label: 'TP' },
  { key: 'slTrigger', label: 'SL trigger' },
  { key: 'sl', label: 'SL' },
  { key: 'time', label: 'Time', sortable: true },
];

const columnsFor = (tab) => (tab === 'orders' ? ORDER_COLUMNS : POSITION_COLUMNS);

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

  /* The narrow strip the reference keeps to the left of the rail. It carries one glyph and no
     verb; it is drawn because its absence is what makes a port look like a screenshot of a port. */
  const icons = el('div', 'exacc-icons');
  icons.append(lucide('wallet', 14));

  const side = el('aside', 'exacc-side');
  const sideHead = el('div', 'exacc-sidehead');
  sideHead.append(el('span', null, 'Trading accounts:'));
  const x = el('button', 'exacc-x');
  x.append(lucide('x', 11));
  x.title = 'Close the accounts panel';
  x.addEventListener('pointerdown', () => pulse());
  x.addEventListener('click', () => dock.ctx.closed?.());
  sideHead.appendChild(x);
  const sideList = el('div', 'exacc-list');
  side.append(sideHead, sideList);

  const table = el('div', 'exacc-table');
  const head = el('div', 'exacc-head');
  const rows = el('div', 'exacc-rows');
  table.append(head, rows);
  main.append(icons, side, el('div', 'exacc-gutter'), table);

  /* THE FOOT TABS ARE ALSO THE PANEL'S SWITCH, which is how the reference behaves and how the
     owner asked for it: pressing the tab you are already on COLLAPSES the panel to its strip, and
     pressing either tab while collapsed opens it again on that tab. It is the gesture that opened
     the reference's own panel when it was photographed, so there is no separate close control to
     hunt for - the thing you press to change what you are looking at is the thing you press to
     put it away. */
  const tabs = el('div', 'exacc-tabs');
  const tabBtns = {};
  for (const [key, label] of [['positions', 'Positions'], ['orders', 'Orders']]) {
    const b = el('button', 'exacc-tab', label);
    b.addEventListener('click', () => {
      /* A sheet section has nothing to collapse into: on the phone the foot tabs are pure
         switches, and pressing the one you are on keeps it open. */
      if (PHONE) dock.tab = key;
      else if (dock.collapsed) { dock.collapsed = false; dock.tab = key; }
      else if (dock.tab === key) dock.collapsed = true;
      else dock.tab = key;
      applyCollapsed();
      render();
      dock.ctx.resized?.();
    });
    tabBtns[key] = b;
    tabs.appendChild(b);
  }

  root.append(grip, groups, main, tabs);
  /* ON THE PHONE the tables live INSIDE the trade sheet's Positions tab (see panel.js) - a docked
     strip below the chart is exactly the half-screen slab the sheet exists to remove. The host
     lookup runs here, at mount, which is after the sheet exists. */
  const sheetBook = document.querySelector('.tsheet-book');
  if (sheetBook) sheetBook.appendChild(root);
  else stage.parentElement.insertBefore(root, stage.nextSibling);

  dock = {
    root, ctx, main, head, rows, sideList, tabs, tabBtns,
    tab: 'positions', sort: 'time-desc', height: 0, collapsed: false,
  };

  let stored = NaN;
  try { stored = Number(localStorage.getItem(KEY_H)); } catch { /* private mode: the default */ }
  dock.openHeight = Number.isFinite(stored) && stored > 0 ? stored : 190;
  /* Collapsed or not survives a reload the way the height does: it is a workspace decision, not a
     per-session one. It opens on the first press of Trade, which is what he asked for. */
  try { dock.collapsed = localStorage.getItem(KEY_C) === '1'; } catch { dock.collapsed = false; }
  applyCollapsed();

  grip.addEventListener('pointerdown', (e) => {
    if (dock.collapsed) return;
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
  /* The sheet section's height is its content's; no stored dock height applies on a phone. */
  if (PHONE) return 0;
  const max = Math.max(MIN_H, Math.round(innerHeight * 0.6));
  const height = Math.min(max, Math.max(MIN_H, Math.round(h)));
  dock.root.style.height = `${height}px`;
  dock.height = height;
  dock.openHeight = height;
  return height;
}

/* Collapsed, the panel is its own strip: the group tabs and the foot tabs, and nothing between
   them. It keeps the height it had, so re-opening puts it back where it was rather than at a
   default somebody has to drag out again. */
function applyCollapsed() {
  /* On the phone there is no collapsed state at all: the tables are a sheet tab's content, always
     open, and no desktop collapse decision follows the user into the sheet. */
  if (PHONE) {
    dock.collapsed = false;
    dock.main.hidden = false;
    dock.root.classList.remove('is-collapsed');
    dock.root.style.height = '';
    return;
  }
  dock.main.hidden = dock.collapsed;
  dock.root.classList.toggle('is-collapsed', dock.collapsed);
  if (dock.collapsed) {
    dock.root.style.height = 'auto';
  } else {
    applyHeight(dock.openHeight);
  }
  try { localStorage.setItem(KEY_C, dock.collapsed ? '1' : '0'); } catch { /* session only */ }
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
    /* WHEN THE POSITION STARTED. The paper book records it; Hyperliquid's account feed carries no
       open time at all, so it is recovered from the oldest OPENING fill still in the window. An
       empty column reads as a broken column, and a wrong time reads as a lie, so this falls back
       to nothing only when the fills genuinely do not reach back that far. */
    const openedAt = p.openedAt || (state.fills || [])
      .filter((f) => f.coin === p.coin && /open/i.test(f.dir || ''))
      .reduce((oldest, f) => (oldest === 0 || f.time < oldest ? f.time : oldest), 0);
    /* The reference puts the whole bracket in ONE column - "TP,SL" - which is the right call for a
       table this dense: what a person checks at a glance is whether there IS an exit, and only
       then what it is. A dash for each half that is missing says both at once. */
    const bracket = `${tp ? fmtPx(tp.triggerPx, 2) : '-'}, ${sl ? fmtPx(sl.triggerPx, 2) : '-'}`;
    return {
      kind: 'position',
      ref: p,
      time: openedAt,
      cells: {
        exchange: ctx.exchangeName(),
        account: ctx.accountName(),
        symbol: p.coin,
        entry: fmtPx(p.entryPx, 2),
        size: `${p.szi > 0 ? '' : '-'}${fmtSize(Math.abs(p.szi), 6)}`,
        sizeUsd: fmtUsd(Math.abs(p.szi) * px),
        pnl: fmtUsd(p.unrealizedPnl, { sign: true }),
        liq: p.liquidationPx ? fmtPx(p.liquidationPx, 2) : '-',
        tpsl: bracket,
        leverage: p.leverage ? `${p.leverage.value}x ${p.leverage.type === 'isolated' ? 'iso' : 'cross'}` : '',
        time: openedAt ? hhmmss(openedAt) : '',
      },
      tone: { size: p.szi > 0 ? 'up' : 'down', pnl: p.unrealizedPnl >= 0 ? 'up' : 'down' },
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
    tone: { type: o.side === 'buy' ? 'up' : 'down' },
    verb: { label: 'Cancel', run: () => ctx.cancel(o) },
  }));
}

function render() {
  if (!dock) return;
  const ctx = dock.ctx;
  const state = ctx.account() || {};
  const cols = columnsFor(dock.tab);

  for (const [key, btn] of Object.entries(dock.tabBtns)) btn.classList.toggle('on', key === dock.tab);
  const counts = {
    positions: (state.positions || []).length,
    orders: (state.openOrders || []).length,
  };
  dock.tabBtns.positions.textContent = counts.positions ? `Positions (${counts.positions})` : 'Positions';
  dock.tabBtns.orders.textContent = counts.orders ? `Orders (${counts.orders})` : 'Orders';
  for (const b of Object.values(dock.tabBtns)) {
    b.title = dock.collapsed ? 'Open the accounts panel' : 'Press again to put the panel away';
  }
  /* Nothing below this line has anywhere to draw while the panel is a strip. */
  if (dock.collapsed) return;

  /* The left rail lists the accounts this panel is showing. There is one, and it is named for
     what it actually is rather than for what a multi-exchange terminal would call it. */
  dock.sideList.textContent = '';
  const acct = el('div', 'exacc-acct on');
  acct.append(
    el('span', 'exacc-acctname', ctx.exchangeName()),
    el('span', 'exacc-acctid', ctx.accountName()),
    el('span', 'exacc-accteq', state.ready ? fmtUsd(state.equity) : '-'),
  );
  dock.sideList.appendChild(acct);

  /* THE HEADER IS REBUILT WITH THE TAB, because the two tabs do not share a column set. The width
     is the column count times the reference's fixed 118, so the table ends where its columns end
     and the panel beside it stays empty - which is what the reference does and what no
     proportional grid can be talked into doing. */
  /* max-content, not a computed pixel width: the tracks are fixed at the reference's 118 and the
     verb column is whatever it needs, so the row is exactly as wide as its contents and the table
     scrolls rather than squeezing a fixed track - which is what an explicit width let it do. */
  const width = 'max-content';
  const template = `repeat(${cols.length}, ${COL_W}px) auto`;
  dock.head.style.gridTemplateColumns = template;
  dock.head.style.width = width;
  dock.head.textContent = '';
  for (const c of cols) {
    const h = el('span', 'exacc-h', c.label);
    if (c.sortable) {
      h.classList.add('sortable');
      h.appendChild(lucide('chevronDown', 10));
      h.classList.toggle('asc', dock.sort === 'time-asc');
      h.addEventListener('click', () => {
        dock.sort = dock.sort === 'time-desc' ? 'time-asc' : 'time-desc';
        render();
      });
    }
    dock.head.appendChild(h);
  }
  dock.head.appendChild(el('span', 'exacc-h exacc-hverb'));

  const list = dock.tab === 'positions' ? positionRows(state, ctx) : orderRows(state, ctx);
  list.sort((a, b) => (dock.sort === 'time-asc' ? a.time - b.time : b.time - a.time));

  dock.rows.textContent = '';
  if (!list.length) {
    /* QUIET, NOT DECORATIVE. The empty state used to be the shared list-state card - a big dim
       clock icon with a caption under it, dead centre of the table - which read as filler on a
       surface the reference keeps austere. The dock is chrome: an empty tab is one dim line of
       type where the first row would be, and nothing else. */
    dock.rows.appendChild(el('div', 'exacc-empty',
      dock.tab === 'positions' ? 'No open positions.' : 'No resting orders.'));
    return;
  }

  for (const r of list) {
    const row = el('div', `exacc-row${r.cells.symbol === ctx.coin() ? ' is-current' : ''}`);
    row.style.gridTemplateColumns = template;
    row.style.width = width;
    for (const c of cols) {
      const tone = r.tone?.[c.key];
      row.appendChild(el('span', `exacc-c${tone ? ` ${tone}` : ''}`, r.cells[c.key] ?? ''));
    }
    const verb = el('button', 'exacc-verb', r.verb.label);
    verb.disabled = !ctx.canTrade();
    verb.addEventListener('click', () => r.verb.run());
    const cell = el('span', 'exacc-c exacc-cverb');
    cell.appendChild(verb);
    row.appendChild(cell);
    dock.rows.appendChild(row);
  }
}
