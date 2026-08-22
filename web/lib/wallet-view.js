/* The wallet tracker, ported from HyperDiscipline's WatchedWalletPage.
 *
 * What stood here was a 295-line floating window with three tabs. The reference is a full PAGE -
 * six and a half thousand lines - with a header, four KPI tiles, a segmented tab bar and an
 * eleven-column positions table. Those are not the same object at two sizes; restyling the window
 * was never going to reach it, which is the honest reason it kept reading as wrong.
 *
 * So this is a view, the way the map and the feed are views, and every value below is the
 * reference's own literal: its type scale (27/600 hero, 17/500 value, 10.5/500 uppercase label),
 * its palette, its column template, its 16px row inset. Where our data cannot reach a column the
 * column still stands and says nothing, because a table that silently drops a column is a table
 * you cannot compare against the thing it was copied from.
 *
 * DELIBERATELY ITS COLOURS, not ours. The reference's greens and reds are lighter than this
 * application's, and matching the surrounding chart would make this a different page that merely
 * resembles it. One-to-one was the instruction.
 */

import { lucide } from './icons.js';

/* ---- the reference's own constants, copied rather than approximated ---- */
const HD_GREEN = '#4ade80';
const HD_RED = '#ff7a8a';
const HD_TEXT = '#e4e1e9';
const HD_MUTED = '#8f8e8e';
const HD_DIM = '#86868d';
const HD_BORDER = 'rgba(255,255,255,0.06)';
const HD_SEG_TRACK = '#02141B';
const HD_SEG_ACTIVE = 'rgba(255,255,255,0.09)';

/* Eleven columns, including the empty spacer at index three that opens the gap between Position
   Value and the PnL group. The reference's comment is worth keeping: Asset is capped rather than
   1fr so it does not stretch on a wide monitor and shove Type and Value away from the coin name. */
const COL_TMPL = 'minmax(150px, 190px) 68px 156px 1fr 138px 104px 104px 124px 116px 104px 104px';
const COLS = ['Asset', 'Type', 'Position Value / Size', '', 'Unrealized PnL', 'Entry Price',
  'Mark Price', 'Liq. Price', 'Margin Used', 'Funding', 'TP / SL'];
const RIGHT_FROM = 5;   // Entry Price onward is right-aligned

/* SEVEN ROOMS, and each of them is also a widget.
 *
 * The page answers "show me everything about this account". A cell in the grid answers something
 * narrower - "did money move", "what is resting" - and those are different questions someone
 * wants beside a chart rather than two clicks into a page. Same tables either way: a widget is
 * this view opened on one tab with the tab bar and the tiles put away, not a second
 * implementation of a positions table that will drift from this one.
 *
 * Copytrade is deliberately absent. It is a product of the tool this borrows its shape from, not
 * a thing the venue publishes, and a tab that cannot be filled is worse than one that is not
 * offered. */
const TABS = [
  ['positions', 'Positions'],
  ['balances', 'Balances'],
  ['orders', 'Open Orders'],
  ['twaps', 'TWAP'],
  ['fills', 'Fills'],
  ['history', 'History'],
  ['transfers', 'Transfers'],
];

/** Where each room's rows come from. Positions ride on the account read the tiles already need. */
const SOURCE = {
  balances: '/api/hl/balances',
  orders: '/api/hl/orders',
  twaps: '/api/hl/twaps',
  fills: '/api/hl/fills',
  history: '/api/hl/orderhistory',
  transfers: '/api/hl/transfers',
};

/** hh:mm:ss on the day, and the date once it is not today. A ledger without times is a list. */
function when(ts) {
  const n = num(ts);
  if (!n) return '--';
  const d = new Date(n);
  const today = new Date();
  const sameDay = d.getUTCFullYear() === today.getUTCFullYear()
    && d.getUTCMonth() === today.getUTCMonth() && d.getUTCDate() === today.getUTCDate();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  if (sameDay) return `${hh}:${mm}:${ss}`;
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${hh}:${mm}`;
}

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

/** The reference's money grammar: full figures in the tiles, compact in the table. */
function usd(v, compact) {
  const n = num(v);
  if (n == null) return '--';
  const neg = n < 0;
  const a = Math.abs(n);
  let s;
  if (compact) {
    s = a >= 1e9 ? `$${(a / 1e9).toFixed(2)}B`
      : a >= 1e6 ? `$${(a / 1e6).toFixed(2)}M`
        : a >= 1e3 ? `$${(a / 1e3).toFixed(2)}K`
          : `$${a.toFixed(2)}`;
  } else {
    s = `$${a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return neg ? `-${s}` : s;
}

const px = (v) => {
  const n = num(v);
  if (n == null || !Number.isFinite(n)) return '--';
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1) return n.toFixed(3);
  return n.toPrecision(5);
};

const sz = (v) => {
  const n = Math.abs(num(v) ?? 0);
  return n >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : n >= 1 ? n.toFixed(3) : n.toPrecision(4);
};

/** HIP-3 assets arrive namespaced by the dex that lists them; the ticker is the subject. */
const ticker = (c) => (c && String(c).includes(':') ? String(c).split(':').slice(1).join(':') : c || '');
const dexOf = (c) => (c && String(c).includes(':') ? String(c).split(':')[0] : null);

/* One tracker per mount - see the note in flows-view: a module-level singleton is fine while a
   view owns a tab and wrong the moment two can exist side by side. */
const live = new Set();

/** Close every mounted tracker. The per-mount `destroy()` is the precise one. */
export function closeWalletView() {
  for (const inst of [...live]) inst.destroy();
}

/**
 * @param {HTMLElement} host
 * @param {{ address: string, onBack?: () => void, tab?: string, single?: boolean }} opts
 *        `tab` opens on one room; `single` is the widget shape - that room and nothing else.
 */
export function renderWalletView(host, opts = {}) {
  const address = String(opts.address || '').toLowerCase();
  const single = !!opts.single;
  const startTab = TABS.some(([id]) => id === opts.tab) ? opts.tab : 'positions';
  /* Declared before the chrome so the Back button can release exactly this mount. */
  let inst = null;
  const root = el('div', 'wv-root');

  /* ---- header: back, the address as the title, and the off-site link ---- */
  const head = el('div', 'wv-head');
  if (opts.onBack) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    /* THIS mount, not every mount. Back used to call the module-wide close, which was the
       same thing while only one could exist and would shut every other cell's view in a
       grid. */
    back.addEventListener('click', () => { inst?.destroy(); opts.onBack(); });
    head.appendChild(back);
  }
  const title = el('div', 'wv-title');
  title.appendChild(el('h1', 'wv-addr', `${address.slice(0, 6)}…${address.slice(-4)}`));
  const copy = el('button', 'wv-copy', 'Copy');
  copy.type = 'button';
  copy.addEventListener('click', () => {
    navigator.clipboard?.writeText(address).then(() => {
      copy.textContent = 'Copied';
      setTimeout(() => { copy.textContent = 'Copy'; }, 1200);
    }).catch(() => {});
  });
  title.appendChild(copy);
  const ark = el('a', 'wv-ext', 'Arkham');
  ark.href = `https://intel.arkm.com/explorer/address/${address}`;
  ark.target = '_blank';
  ark.rel = 'noopener noreferrer';
  title.appendChild(ark);
  head.appendChild(title);
  const status = el('span', 'wv-status', 'Loading');
  head.appendChild(status);
  root.appendChild(head);

  /* ---- the four tiles ---- */
  const kpis = el('div', 'wv-kpis');
  root.appendChild(kpis);

  /* ---- segmented tabs ---- */
  const tabbar = el('div', 'wv-tabs');
  root.appendChild(tabbar);

  const body = el('div', 'wv-body');
  root.appendChild(body);
  host.appendChild(root);

  /* One bag of rows keyed by room, rather than a field per room. Adding a room used to mean
     adding a field, a fetch and a branch; it is a table entry now. */
  const state = {
    address,
    view: startTab,
    account: null,
    rows: { balances: [], orders: [], twaps: [], fills: [], history: [], transfers: [] },
    timer: null,
    dead: false,
  };
  /* A widget cell is ONE table. The tiles and the segmented bar are the page's furniture and in a
     200px-tall cell they would leave no room for the thing the cell is for. */
  /* The class does the hiding - see the note in panel.css. Setting `hidden` here as well would
     be a second mechanism that does nothing, and the next person would have to prove that. */
  if (single) root.classList.add('wv-single');

  const kpi = (label, value, sub, o = {}) => {
    const cell = el('div', `wv-kpi${o.right ? ' right' : ''}`);
    const lab = el('div', 'wv-klabel');
    lab.appendChild(el('span', null, label));
    if (o.badge) lab.appendChild(el('span', `wv-badge${o.red ? ' red' : ''}`, o.badge));
    cell.appendChild(lab);
    cell.appendChild(el('div', `wv-kvalue${o.hero ? ' hero' : ''}`, value));
    if (sub) cell.appendChild(el('div', 'wv-ksub', sub));
    return cell;
  };

  const paintKpis = () => {
    const a = state.account;
    kpis.innerHTML = '';
    const value = a ? a.accountValue : 0;
    const wd = a ? a.withdrawable : 0;
    const ntl = a ? a.totalNtlPos : 0;
    const lev = value > 0 ? ntl / value : 0;
    const n = a ? a.positions.length : 0;
    kpis.appendChild(kpi('Total Value', usd(value), `Perp ${usd(value)} · Spot --`, { hero: true }));
    kpis.appendChild(kpi('Withdrawable', usd(wd), 'Free margin available',
      { badge: `${value > 0 ? ((wd / value) * 100).toFixed(2) : '0.00'}%` }));
    /* The red badge above ten times is the reference's own threshold, sampled from Hyperdash. */
    kpis.appendChild(kpi('Leverage', usd(ntl), 'Total position value',
      { badge: `${lev.toFixed(2)}x`, red: lev >= 10 }));
    kpis.appendChild(kpi('Positions', String(n), n === 1 ? 'open position' : 'open positions',
      { right: true }));
  };

  const paintTabs = () => {
    tabbar.innerHTML = '';
    for (const [id, label] of TABS) {
      const b = el('button', `wv-tab${state.view === id ? ' on' : ''}`, label);
      b.type = 'button';
      b.addEventListener('click', () => {
        state.view = id;
        paintTabs();
        paintBody();
        /* A room's rows are fetched when it is opened, not up front - so switching to a tab that
           has never been shown has to ask for them rather than render an empty table and wait
           fifteen seconds for the timer. */
        void load();
      });
      tabbar.appendChild(b);
    }
  };

  const headerRow = () => {
    const row = el('div', 'wv-hrow');
    row.style.gridTemplateColumns = COL_TMPL;
    COLS.forEach((label, i) => {
      const c = el('span', `wv-h${i >= RIGHT_FROM ? ' right' : ''}`, label);
      row.appendChild(c);
    });
    return row;
  };

  const positionsTable = () => {
    const a = state.account;
    const wrap = el('div', 'wv-table');
    if (!a) { wrap.appendChild(el('div', 'wv-msg', 'Loading positions…')); return wrap; }
    if (!a.positions.length) {
      wrap.appendChild(el('div', 'wv-msg', 'No open positions.'));
      return wrap;
    }
    const scroller = el('div', 'wv-scroll');
    const inner = el('div', 'wv-inner');
    inner.appendChild(headerRow());
    for (const p of [...a.positions].sort((x, y) => Math.abs(y.positionValue) - Math.abs(x.positionValue))) {
      const row = el('div', 'wv-row');
      row.style.gridTemplateColumns = COL_TMPL;
      const isLong = p.szi > 0;

      const asset = el('span', 'wv-asset');
      asset.appendChild(el('span', 'wv-coin', ticker(p.coin)));
      const dex = dexOf(p.coin);
      if (dex) asset.appendChild(el('span', 'wv-dex', dex));
      row.appendChild(asset);

      row.appendChild(el('span', `wv-side ${isLong ? 'long' : 'short'}`, isLong ? 'Long' : 'Short'));

      const val = el('span', 'wv-val');
      val.appendChild(el('span', 'wv-val-usd', usd(p.positionValue, true)));
      val.appendChild(el('span', 'wv-val-sz', `${sz(p.szi)} ${ticker(p.coin)}`));
      row.appendChild(val);

      row.appendChild(el('span'));   // the spacer column

      const pnl = num(p.unrealizedPnl) ?? 0;
      const pnlCell = el('span', `wv-pnl ${pnl >= 0 ? 'up' : 'down'}`);
      pnlCell.appendChild(el('span', null, usd(pnl, true)));
      const roe = num(p.returnOnEquity);
      if (roe != null) pnlCell.appendChild(el('span', 'wv-roe', `${(roe * 100).toFixed(2)}%`));
      row.appendChild(pnlCell);

      row.appendChild(el('span', 'wv-n right', px(p.entryPx)));
      row.appendChild(el('span', 'wv-n right', state.marks && state.marks[p.coin] != null ? px(state.marks[p.coin]) : '--'));
      row.appendChild(el('span', 'wv-n right liq', Number.isFinite(p.liquidationPx) && p.liquidationPx > 0 ? px(p.liquidationPx) : '--'));
      row.appendChild(el('span', 'wv-n right', usd(p.marginUsed, true)));
      /* Funding and TP/SL keep their columns and say nothing: the reference shows them, our read
         does not carry them yet, and a silently missing column cannot be compared against it. */
      row.appendChild(el('span', 'wv-n right dim', '--'));
      row.appendChild(el('span', 'wv-n right dim', '--'));
      inner.appendChild(row);
    }
    scroller.appendChild(inner);
    wrap.appendChild(scroller);
    return wrap;
  };

  const simpleTable = (rows, cols, cells, empty) => {
    const wrap = el('div', 'wv-table');
    if (!rows.length) { wrap.appendChild(el('div', 'wv-msg', empty)); return wrap; }
    const tmpl = cols.map(() => '1fr').join(' ');
    const scroller = el('div', 'wv-scroll');
    const inner = el('div', 'wv-inner');
    const h = el('div', 'wv-hrow');
    h.style.gridTemplateColumns = tmpl;
    cols.forEach((c, i) => h.appendChild(el('span', `wv-h${i ? ' right' : ''}`, c)));
    inner.appendChild(h);
    for (const r of rows.slice(0, 200)) {
      const row = el('div', 'wv-row');
      row.style.gridTemplateColumns = tmpl;
      cells(r).forEach((v, i) => {
        const c = el('span', `wv-n${i ? ' right' : ''}`);
        if (v && typeof v === 'object') { c.className += ` ${v.cls || ''}`; c.textContent = v.text; }
        else c.textContent = v;
        row.appendChild(c);
      });
      inner.appendChild(row);
    }
    scroller.appendChild(inner);
    wrap.appendChild(scroller);
    return wrap;
  };

  /* Side is the venue's own letter on one route and a word on another, because the routes were
     built at different times against different endpoints. Read both rather than picking one and
     printing "undefined" on the other. */
  const sideCell = (v) => {
    const buy = v === 'B' || v === 'buy';
    return { text: buy ? 'Buy' : 'Sell', cls: buy ? 'long' : 'short' };
  };

  const short0x = (a) => (a ? a.slice(0, 6) + '\u2026' + a.slice(-4) : '--');

  const ROOMS = {
    orders: {
      cols: ['Asset', 'Side', 'Size', 'Price', 'Value'],
      cell: (o) => [ticker(o.coin), sideCell(o.side), sz(o.sz), px(o.px ?? o.limitPx),
        usd(Number(o.sz) * Number(o.px ?? o.limitPx), true)],
      empty: 'No open orders.',
    },
    twaps: {
      cols: ['Asset', 'Side', 'Size', 'Filled', 'Over', 'Status'],
      /* Progress as a percentage rather than two raw numbers: a TWAP is read as "how far through
         is it", and the pair of figures makes that a subtraction the reader has to do. */
      cell: (t) => [ticker(t.coin), sideCell(t.side), sz(t.sz),
        (t.sz > 0 ? Math.round((t.executedSz / t.sz) * 100) : 0) + '%',
        t.minutes + 'm', t.status || '--'],
      empty: 'No TWAP orders.',
    },
    fills: {
      cols: ['Asset', 'Direction', 'Size', 'Price', 'Closed PnL'],
      cell: (f) => [ticker(f.coin), f.dir || '--', sz(f.sz), px(f.px),
        { text: usd(f.closedPnl, true), cls: Number(f.closedPnl) >= 0 ? 'up' : 'down' }],
      empty: 'No recent fills.',
    },
    history: {
      cols: ['Asset', 'Side', 'Size', 'Price', 'Status', 'When'],
      cell: (o) => [ticker(o.coin), sideCell(o.side), sz(o.origSz || o.sz), px(o.px),
        o.status || '--', when(o.statusTime || o.time)],
      empty: 'No order history.',
    },
    balances: {
      cols: ['Asset', 'Where', 'Total', 'Available', 'Value'],
      cell: (b) => [ticker(b.coin), b.kind, sz(b.total), sz(b.available),
        b.usd == null ? '--' : usd(b.usd, true)],
      empty: 'No balances.',
    },
    transfers: {
      cols: ['When', 'Type', 'Asset', 'Amount', 'Counterparty'],
      /* The sign is the point of this table and the record states it only indirectly, so the
         mark and the colour come from the direction the server worked out. A movement the venue
         does not take a side on - perp to spot - gets neither. */
      cell: (t) => [when(t.time), t.kind, ticker(t.coin),
        { text: (t.dir > 0 ? '+' : t.dir < 0 ? '-' : '') + sz(t.amount),
          cls: t.dir > 0 ? 'up' : t.dir < 0 ? 'down' : '' },
        short0x(t.who)],
      empty: 'No transfers.',
    },
  };

  const paintBody = () => {
    body.innerHTML = '';
    if (state.view === 'positions') { body.appendChild(positionsTable()); return; }
    const room = ROOMS[state.view];
    if (!room) { body.appendChild(el('div', 'wv-msg', 'Nothing here.')); return; }
    body.appendChild(simpleTable(state.rows[state.view] || [], room.cols, room.cell, room.empty));
  };

  /* FETCH WHAT IS ON SCREEN, not everything.
   *
   * This used to pull the account, the orders and the fills every fifteen seconds whichever tab
   * was open - two of the three thrown away every time. With seven rooms that arithmetic stops
   * being merely wasteful: it would be seven public-API calls per wallet per refresh, times a
   * grid of cells. The account read is kept unconditional only while the tiles are on screen,
   * because they are what it is for. */
  async function load() {
    try {
      const want = [];
      const wantAccount = !single || state.view === 'positions';
      if (wantAccount) {
        want.push(fetch(`/api/hl/account?address=${address}`).then((r) => r.json())
          .then((acc) => { if (acc && !acc.error) state.account = acc; }).catch(() => {}));
      }
      const url = SOURCE[state.view];
      const room = state.view;
      if (url) {
        want.push(fetch(`${url}?address=${address}`).then((r) => r.json()).then((rows) => {
          /* A route can answer with a bare array or with the array under its own name, and one
             that answers with an ERROR object must not be spread into the table as rows. */
          state.rows[room] = Array.isArray(rows) ? rows
            : (rows && Array.isArray(rows[room]) ? rows[room] : []);
        }).catch(() => {}));
      }
      await Promise.all(want);
      if (state.dead) return;
      status.textContent = (state.account || !wantAccount)
        ? 'Hyperliquid · refreshes every 15s' : 'Could not read this wallet';
      paintKpis();
      paintBody();
    } catch {
      status.textContent = 'Could not read this wallet';
    }
  }

  paintKpis();
  paintTabs();
  paintBody();
  void load();
  /* The reference's own cadence, named in its footer: "Wallet data refreshes every 15 seconds". */
  state.timer = setInterval(load, 15_000);

  /* A fetch in flight outlives a destroy, so the mount is marked dead as well as unhooked - a
     late response painting into a detached tree is a memory leak that also throws. */
  inst = {
    destroy() {
      if (!live.has(inst)) return;
      live.delete(inst);
      state.dead = true;
      clearInterval(state.timer);
      root.remove();
    },
  };
  live.add(inst);
  return inst;
}
