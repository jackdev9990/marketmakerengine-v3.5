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

const TABS = [
  ['positions', 'Positions'],
  ['orders', 'Open Orders'],
  ['fills', 'Recent Fills'],
];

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
 * @param {{ address: string, onBack?: () => void }} opts
 */
export function renderWalletView(host, opts = {}) {
  const address = String(opts.address || '').toLowerCase();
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

  const state = { address, view: 'positions', account: null, orders: [], fills: [], timer: null, dead: false };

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
      b.addEventListener('click', () => { state.view = id; paintTabs(); paintBody(); });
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

  const paintBody = () => {
    body.innerHTML = '';
    if (state.view === 'positions') { body.appendChild(positionsTable()); return; }
    if (state.view === 'orders') {
      body.appendChild(simpleTable(state.orders,
        ['Asset', 'Side', 'Size', 'Price', 'Value'],
        (o) => [ticker(o.coin), { text: o.side === 'B' ? 'Buy' : 'Sell', cls: o.side === 'B' ? 'long' : 'short' },
          sz(o.sz), px(o.limitPx), usd(Number(o.sz) * Number(o.limitPx), true)],
        'No open orders.'));
      return;
    }
    body.appendChild(simpleTable(state.fills,
      ['Asset', 'Direction', 'Size', 'Price', 'Closed PnL'],
      (f) => [ticker(f.coin), f.dir || '--', sz(f.sz), px(f.px),
        { text: usd(f.closedPnl, true), cls: Number(f.closedPnl) >= 0 ? 'up' : 'down' }],
      'No recent fills.'));
  };

  async function load() {
    try {
      const [acc, ord, fil] = await Promise.all([
        fetch(`/api/hl/account?address=${address}`).then((r) => r.json()).catch(() => null),
        fetch(`/api/hl/orders?address=${address}`).then((r) => r.json()).catch(() => null),
        fetch(`/api/hl/fills?address=${address}`).then((r) => r.json()).catch(() => null),
      ]);
      if (state.dead) return;
      if (acc && !acc.error) state.account = acc;
      state.orders = Array.isArray(ord) ? ord : (ord && Array.isArray(ord.orders) ? ord.orders : []);
      state.fills = Array.isArray(fil) ? fil : (fil && Array.isArray(fil.fills) ? fil.fills : []);
      status.textContent = state.account ? 'Hyperliquid · refreshes every 15s' : 'Could not read this wallet';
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
