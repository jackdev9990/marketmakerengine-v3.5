/* THE WALLET TRACKER: a list of accounts someone follows, and any one of them in full.
 *
 * The page half is ported from HyperDiscipline's WatchedWalletPage, and every value in it is the
 * reference's own literal: its type scale (27/600 hero, 17/500 value, 10.5/500 uppercase label),
 * its palette, its column template, its 16px row inset. DELIBERATELY ITS COLOURS, not ours - the
 * reference's greens and reds are lighter than this application's, and matching the surrounding
 * chart would make this a page that merely resembles it. One-to-one was the instruction.
 *
 * WHAT WAS MISSING, and why each of these is not a nicety.
 *
 *   1. IT DID NOT TRACK ANYTHING.  It inspected one address, handed to it, and forgot it the
 *      moment the tab closed. A tracker is a LIST: the accounts are kept, they carry names people
 *      chose, and the board prices all of them in one server call. That board is the first thing
 *      the view shows when it is opened without an address.
 *   2. THREE COLUMNS PRINTED A DASH ON EVERY ROW.  Mark Price, Funding and TP / SL were shown
 *      because the reference shows them, and nothing was ever read for them. The account read
 *      never carried a mark; funding was in the clearinghouse reply the whole time under
 *      cumFunding; the exits are reduce-only trigger orders. All three are read now
 *      (/api/hl/marks, /api/hl/tpsl), so the columns say something or the row says nothing.
 *   3. IT WAS DEAD BETWEEN POLLS.  The venue is polled every fifteen seconds - polite for a
 *      clearinghouse read, and an eternity for a screen showing an unrealized PnL. Marks refresh
 *      every five and the PnL is recomputed from them, so the number moves with the market
 *      instead of stepping three times a minute.
 *   4. IT REBUILT ITS TABLES ON EVERY POLL.  innerHTML on a timer throws away hover, focus and
 *      scroll position - on a table someone is reading down, that is the list jumping under them.
 *      Rows are keyed and written in place; a table only rebuilds when its rows actually change.
 *
 * SEVEN ROOMS, and each of them is also a widget. The page answers "show me everything about this
 * account". A cell in the grid answers something narrower - "did money move", "what is resting" -
 * and those are different questions someone wants beside a chart rather than two clicks into a
 * page. Same tables either way: a widget is this view opened on one tab with the tab bar and the
 * tiles put away, not a second implementation that will drift from this one.
 */

import { lucide, starGlyphs } from './icons.js';
import { showMenuAt } from './menu.js';
import { askText } from './ask.js';
/* The account's own curve, ported from HyperDiscipline - see wallet-chart.js. */
import { createWalletChart } from './wallet-chart.js';
/* The same art the flows feed and the watchlist wear, remembered across reloads. */
import { hasArt, wantArt, artUrl, forgetArt, onArt } from './logo-cache.js';
/* The same art the flows feed and the watchlist wear, remembered across reloads. */

/* ---- the reference's own constants, copied rather than approximated ---- */
const COL_TMPL = 'minmax(150px, 190px) 68px 156px 1fr 138px 104px 104px 124px 116px 104px 124px';
const COLS = ['Asset', 'Type', 'Position Value / Size', '', 'Unrealized PnL', 'Entry Price',
  'Mark Price', 'Liq. Price', 'Margin Used', 'Funding', 'TP / SL'];
const RIGHT_FROM = 5;   // Entry Price onward is right-aligned

/* Which column each sort key reads, for the positions table. The empty spacer and the two-line
   cells that carry no single number are not sortable, which is why this is a map rather than an
   index into COLS. */
const SORTABLE = {
  0: 'coin', 1: 'side', 2: 'value', 4: 'pnl', 5: 'entry', 6: 'mark', 7: 'liq', 8: 'margin', 9: 'funding',
};

const TRACK_KEY = 'orderflow.trackedWallets.v1';
const ACCOUNT_MS = 15_000;
/* Marks were on a five second clock, and each read is a weight-20 metaAndAssetCtxs - 240 of the
   box's 900 weight a minute for one open wallet page, paid again for every page open beside it.
   The server now serves one read to every wallet on screen for thirty seconds, so fifteen here
   is fresher than the shared cache can actually be - and the budget is left for the reads only
   this page can make. */
const MARK_MS = 15_000;
const BOARD_MS = 20_000;
const FLASH_MS = 420;

/* Copytrade is deliberately absent. It is a product of the tool this borrows its shape from, not
   a thing the venue publishes, and a tab that cannot be filled is worse than one not offered. */
/* HIS BUILD'S OWN NAMES. `Fills` and `History` are what a developer calls the two endpoints;
   `Trade History` and `Order History` are what the page they were ported from calls them, and the
   difference matters on a tab strip somebody reads rather than greps. `Transfers` keeps its name -
   his `Account Activity` covers the same ledger and two things we do not carry, and a tab that
   promises more than it holds is worse than one named plainly. */
const TABS = [
  ['positions', 'Positions'],
  ['balances', 'Balances'],
  ['orders', 'Open Orders'],
  ['twaps', 'TWAP'],
  ['fills', 'Trade History'],
  ['funding', 'Funding History'],
  ['history', 'Order History'],
  ['interest', 'Interest History'],
  ['activity', 'Account Activity'],
];

/** Where each room's rows come from. Positions ride on the account read the tiles already need. */
const SOURCE = {
  balances: '/api/hl/balances',
  orders: '/api/hl/orders',
  twaps: '/api/hl/twaps',
  fills: '/api/hl/fills',
  history: '/api/hl/orderhistory',
  funding: '/api/hl/funding',
  /* The activity room reads the same non-funding ledger the transfers room did - it is the venue's
     own account-activity feed, and the server now carries every column his table prints. */
  activity: '/api/hl/transfers',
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

/* THE ASSET'S OWN MARK, at the head of a row - the venue's or the project's art, served from this
   origin and remembered page-wide (see lib/logo-cache.js). An asset with no art keeps its
   initials in the box, which is a real answer rather than a placeholder. */
const initialsOf = (sym) => String(sym || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
function markNode(sym) {
  const m = el('span', 'wv-mark');
  m.appendChild(el('i', 'wv-initials', initialsOf(sym)));
  if (hasArt(sym)) {
    const img = el('img', 'wv-logo');
    img.src = artUrl(sym);
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => { forgetArt(sym); m.classList.remove('art'); }, { once: true });
    m.appendChild(img);
    m.classList.add('art');
  } else {
    wantArt([sym]);
  }
  return m;
}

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

const short0x = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '--');

/* ------------------------------------------------------------- the tracked list

   Kept per browser, like the watchlist, and for the same reason: a list that reset when a second
   panel opened would be a list of nothing. An address is stored lowercase and once - two rows for
   one account is a bug people would blame on the venue. */

export function loadTracked() {
  try {
    const raw = JSON.parse(localStorage.getItem(TRACK_KEY) || 'null');
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    return raw
      .map((r) => ({ address: String(r?.address || '').toLowerCase(), label: String(r?.label || ''), at: num(r?.at) || 0 }))
      .filter((r) => /^0x[0-9a-f]{40}$/.test(r.address) && !seen.has(r.address) && seen.add(r.address));
  } catch { return []; }
}

function saveTracked(rows) {
  try { localStorage.setItem(TRACK_KEY, JSON.stringify(rows)); } catch { /* private mode */ }
}

export function isTracked(address) {
  const a = String(address || '').toLowerCase();
  return loadTracked().some((r) => r.address === a);
}

export function trackWallet(address, label = '') {
  const a = String(address || '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(a)) return false;
  const rows = loadTracked();
  if (rows.some((r) => r.address === a)) return false;
  rows.push({ address: a, label, at: Date.now() });
  saveTracked(rows);
  return true;
}

export function untrackWallet(address) {
  const a = String(address || '').toLowerCase();
  saveTracked(loadTracked().filter((r) => r.address !== a));
}

function labelFor(address) {
  const a = String(address || '').toLowerCase();
  return loadTracked().find((r) => r.address === a)?.label || '';
}

function relabel(address, label) {
  const rows = loadTracked();
  const rec = rows.find((r) => r.address === String(address).toLowerCase());
  if (!rec) return;
  rec.label = label;
  saveTracked(rows);
}

/* One tracker per mount - a module-level singleton is fine while a view owns a tab and wrong the
   moment two can exist side by side. */
const live = new Set();

/** Close every mounted tracker. The per-mount `destroy()` is the precise one. */
export function closeWalletView() {
  for (const inst of [...live]) inst.destroy();
}

/* A flash on a number that moved, on the animation API - see the note in watchlist-view: a class
   with a timer leaves colour behind when the node is replaced mid-flight. */
function flash(node, up) {
  if (!node || !node.animate) return;
  const tint = up ? '#4ade80' : '#ff7a8a';
  const ink = getComputedStyle(node).color;
  node.animate([{ color: tint }, { color: tint, offset: 0.45 }, { color: ink }],
    { duration: FLASH_MS, easing: 'ease-out' });
}

/**
 * @param {HTMLElement} host
 * @param {{ address?: string, onBack?: () => void, tab?: string, single?: boolean,
 *           onCoin?: (coin: string) => void }} opts
 *        No address opens the tracked board. `tab` opens on one room; `single` is the widget
 *        shape - that room and nothing else.
 */
export function renderWalletView(host, opts = {}) {
  const startTab = TABS.some(([id]) => id === opts.tab) ? opts.tab : 'positions';
  const single = !!opts.single;
  let inst = null;

  const root = el('div', 'wv-root');
  if (single) root.classList.add('wv-single');
  host.appendChild(root);

  const state = {
    address: String(opts.address || '').toLowerCase(),
    view: startTab,
    account: null,
    marks: {},
    tpsl: {},
    board: [],
    spot: null,
    spotAt: 0,
    rows: { balances: [], orders: [], twaps: [], fills: [], funding: [], history: [], activity: [] },
    /* Which of the activity ledger's nine sub-tabs is open. */
    sub: 'all',
    /* Rooms whose first read the server is still working on: they show a skeleton and re-poll. */
    roomPending: {},
    pendingTimer: 0,
    sort: { key: 'value', dir: -1 },
    boardSort: { key: null, dir: -1 },
    sig: '',            // what the current table was built from
    posCells: new Map(),
    boardCells: new Map(),
    lastPnl: new Map(),
    boardPnl: new Map(),
    error: '',
    timer: null,
    markTimer: null,
    dead: false,
  };

  /* ---------------------------------------------------------------- chrome */

  /* `panel-head` marks this as the panel's title bar: when the view is a cell in the shell's
     grid it boots bare, with no tab strip, so its header is the handle someone drags to move
     it. One class, so the page arms whichever view it mounted - see armPanelHandle. */
  const head = el('div', 'wv-head panel-head');
  root.appendChild(head);
  const kpis = el('div', 'wv-kpis');
  root.appendChild(kpis);
  /* THE CURVE SITS WHERE HD PUTS IT: under the tiles, over the tables. The tiles say what the
     account is worth right now and the tables say what it holds; between them is the only place
     that answers how it got here. Built once and handed an address, so switching wallets does not
     rebuild a canvas. Only the account view has one - the watchlist is many wallets and none of
     them is "the" account. */
  /* HIS PAGE'S OWN SPLIT: a stats column of fixed width, the curve taking the rest. Ours had the
     chart full width and the four numbers that column carries were nowhere - see WatchedWalletPage
     in the HyperDiscipline build, which is the page this is a port of. */
  const mid = el('div', 'wv-mid');
  root.appendChild(mid);
  const side = el('div', 'wv-side-card');
  mid.appendChild(side);
  const chartHost = el('div', 'wv-chart');
  mid.appendChild(chartHost);
  const chart = createWalletChart(chartHost);
  const tabbar = el('div', 'wv-tabs');
  root.appendChild(tabbar);
  const body = el('div', 'wv-body');
  root.appendChild(body);

  const backButton = () => {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    /* THIS mount, not every mount: the module-wide close would shut every other cell's view. */
    back.addEventListener('click', () => { inst?.destroy(); opts.onBack(); });
    return back;
  };

  /* ------------------------------------------------------------ the board */

  const paintBoardHead = () => {
    head.innerHTML = '';
    if (opts.onBack) head.appendChild(backButton());
    const title = el('div', 'wv-title');
    title.appendChild(el('h1', 'wv-addr', 'Tracked wallets'));
    head.appendChild(title);
    const add = el('button', 'wv-copy', 'Track a wallet');
    add.type = 'button';
    add.addEventListener('click', () => addWallet());
    head.appendChild(add);
    const status = el('span', 'wv-status', state.tracked?.length ? '' : '');
    state.status = status;
    head.appendChild(status);
  };

  const addWallet = () => {
    askText('Track a wallet', 'Hyperliquid address (0x…)', '').then((addr) => {
      const a = String(addr || '').trim().toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(a)) return;
      trackWallet(a);
      mountBoard();
      void loadBoard();
    });
  };

  /* The board's own columns. Fewer than the page's, because a board answers "how are they doing"
     and the page answers "what exactly are they in". */
  const BOARD_COLS = ['Wallet', 'Account Value', 'Unrealized PnL', 'Positions', 'Leverage', 'Largest Position'];
  /* The last column is text and reads left; everything between the name and it is a number and
     reads right, which is why it gets its own track wide enough for "SOL short $12.34M" rather
     than sharing the leverage column's edge.
     THREE WIDTHS, because this board is also a cell in a grid. Six columns need about nine hundred
     pixels; a quarter-width cell has seven hundred, and a table that overflows into a horizontal
     scrollbar in a cell that small is a table nobody reads the right-hand half of. So the columns
     that answer "how big" go first and the two that answer "how are they doing" always stay. */
  const BOARD_TMPLS = {
    full: 'minmax(180px, 1fr) 160px 170px 90px 100px minmax(190px, 240px)',
    mid: 'minmax(150px, 1fr) 150px 160px 80px 90px',
    tight: 'minmax(120px, 1fr) 130px 140px',
  };

  /* The board's own sort. Its rows are accounts rather than positions, so it keeps its own key
     rather than borrowing the positions table's. */
  const BOARD_SORT = { 1: 'value', 2: 'pnl', 3: 'n', 4: 'lev' };

  function boardRowValues(acc) {
    const positions = acc.positions || [];
    const pnl = positions.reduce((t, p) => t + (livePnl(p) ?? 0), 0);
    const biggest = positions.slice().sort((a, b) => Math.abs(b.positionValue) - Math.abs(a.positionValue))[0];
    const lev = acc.accountValue > 0 ? acc.totalNtlPos / acc.accountValue : 0;
    return { pnl, biggest, lev, n: positions.length };
  }

  function mountBoard() {
    state.mode = 'board';
    /* The watchlist is many wallets and none of them is "the" account, so the curve has nothing to
       be a curve OF. Hidden rather than emptied - an empty plot above a list of wallets reads as a
       chart that failed to load.
       THE WHOLE ROW GOES, not just the plot. Hiding the chart alone left the row it sits in: its
       own padding, its bottom rule, and a stats card that is a background and a one-pixel ring
       around nothing - nineteen pixels of card-shaped nothing under the heading, which is the same
       "failed to load" read this line was written to avoid, one element over. */
    mid.hidden = true;
    chartHost.hidden = true;
    state.tracked = loadTracked();
    paintBoardHead();
    kpis.innerHTML = '';
    tabbar.innerHTML = '';
    body.innerHTML = '';
    state.boardCells.clear();

    if (!state.tracked.length) {
      body.appendChild(el('div', 'wv-msg',
        'No wallets tracked yet. Track one by address, or open one from a liquidation level.'));
      return;
    }

    const wrap = el('div', 'wv-table');
    const scroller = el('div', 'wv-scroll');
    const inner = el('div', 'wv-inner');
    const h = el('div', 'wv-hrow wv-brow-h');
    BOARD_COLS.forEach((c, i) => {
      const cell = el('span', `wv-h${i >= 1 && i < 5 ? ' right' : ''}`);
      cell.appendChild(el('span', null, c));
      const key = BOARD_SORT[i];
      if (key) {
        cell.classList.add('wv-sortable');
        cell.title = `Sort by ${c.toLowerCase()}`;
        if (state.boardSort.key === key) {
          const caret = lucide(state.boardSort.dir > 0 ? 'chevronUp' : 'chevronDown', 11);
          caret.classList.add('wv-caret');
          cell.appendChild(caret);
        }
        cell.addEventListener('click', () => {
          if (state.boardSort.key === key) state.boardSort.dir = -state.boardSort.dir;
          else state.boardSort = { key, dir: -1 };
          mountBoard();
          paintBoard();
        });
      }
      h.appendChild(cell);
    });
    inner.appendChild(h);

    for (const t of sortedTracked()) {
      const row = el('div', 'wv-row wv-brow');
      const who = el('span', 'wv-asset');
      const name = el('span', 'wv-coin', t.label || short0x(t.address));
      who.appendChild(name);
      if (t.label) who.appendChild(el('span', 'wv-dex wv-addrchip', short0x(t.address)));
      row.appendChild(who);

      const value = el('span', 'wv-n right');
      const pnl = el('span', 'wv-n right');
      const n = el('span', 'wv-n right');
      const lev = el('span', 'wv-n right');
      const big = el('span', 'wv-n wv-big');
      for (const c of [value, pnl, n, lev, big]) { c.textContent = '--'; row.appendChild(c); }

      row.addEventListener('click', () => mountAccount(t.address));
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        /* showMenuAt hands the callback the entry's `action` string, not the entry. */
        showMenuAt({ x: e.clientX, y: e.clientY }, [
          { label: 'Open', action: 'open' },
          { label: t.label ? 'Rename' : 'Give it a name', action: 'name' },
          { label: 'Copy address', action: 'copy' },
          { sep: true },
          { label: 'Stop tracking', action: 'drop', tone: 'danger' },
        ], (act) => {
          if (act === 'open') mountAccount(t.address);
          else if (act === 'copy') navigator.clipboard?.writeText(t.address).catch(() => {});
          else if (act === 'name') {
            askText('Name this wallet', 'A name you will recognise', t.label).then((label) => {
              if (label == null) return;
              relabel(t.address, String(label).trim());
              mountBoard();
              void loadBoard();
            });
          } else if (act === 'drop') {
            untrackWallet(t.address);
            mountBoard();
            void loadBoard();
          }
        });
      });

      inner.appendChild(row);
      state.boardCells.set(t.address, { row, value, pnl, n, lev, big });
    }
    scroller.appendChild(inner);
    wrap.appendChild(scroller);
    body.appendChild(wrap);
    fitBoard();
    paintBoard();
  }

  /* Which of the three the room can hold. Measured, not guessed from a media query: this view is
     a CELL as often as it is a page, and the window's width says nothing about the cell's. */
  function fitBoard() {
    if (state.mode !== 'board') return;
    const w = body.clientWidth || root.clientWidth;
    const size = w < 620 ? 'tight' : w < 880 ? 'mid' : 'full';
    root.dataset.board = size;
    root.style.setProperty('--wv-board', BOARD_TMPLS[size]);
  }

  /* The tracked list in the order the board is showing it. Sorting reads the LAST NUMBERS SEEN
     rather than re-reading the venue: a board that reorders itself only after a refresh answers a
     click three seconds late, and by then nobody believes it did anything. */
  function sortedTracked() {
    const { key, dir } = state.boardSort;
    if (!key) return state.tracked;
    const seen = new Map(state.board.map((a) => [String(a.address || '').toLowerCase(), a]));
    const val = (t) => {
      const acc = seen.get(t.address);
      if (!acc || acc.unread) return null;
      const { pnl, lev, n } = boardRowValues(acc);
      return { value: acc.accountValue, pnl, n, lev }[key];
    };
    return state.tracked.slice().sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;              // an account that has not answered sorts last
      if (y == null) return -1;
      return (x - y) * dir;
    });
  }

  function paintBoard() {
    for (const acc of state.board) {
      const rec = state.boardCells.get(String(acc.address || '').toLowerCase());
      if (!rec) continue;
      /* NOT ANSWERING is only said about a wallet that has never answered. One rate-limit burst
         used to put it on every row of the board at once, which reads as an outage. */
      if (acc.unread) {
        if (rec.value.textContent === '--') {
          rec.pnl.textContent = 'not answering';
          rec.pnl.className = 'wv-n right dim';
        } else {
          rec.row.classList.add('wv-stale');
          rec.row.title = 'The venue is busy - these are the last numbers it gave';
        }
        continue;
      }
      rec.row.classList.toggle('wv-stale', !!acc.stale);
      rec.row.title = acc.stale ? 'The venue is busy - these are the last numbers it gave' : '';
      const { pnl, biggest, lev, n } = boardRowValues(acc);
      rec.value.textContent = usd(acc.accountValue, true);
      const was = state.boardPnl.get(acc.address);
      rec.pnl.textContent = usd(pnl, true);
      /* Zero is not a gain. A wallet with nothing open printed a green $0.00, which reads as a
         position that happens to be flat rather than as no position at all. */
      rec.pnl.className = `wv-n right ${pnl > 0 ? 'up' : pnl < 0 ? 'down' : 'dim'}`;
      if (was != null && Math.abs(was - pnl) > 0.01) flash(rec.pnl, pnl > was);
      state.boardPnl.set(acc.address, pnl);
      rec.n.textContent = String(n);
      rec.lev.textContent = `${lev.toFixed(2)}x`;
      rec.big.textContent = biggest
        ? `${ticker(biggest.coin)} ${biggest.szi > 0 ? 'long' : 'short'} ${usd(Math.abs(biggest.positionValue), true)}`
        : '--';
    }
    if (state.status) {
      state.status.textContent = state.board.length
        ? `Hyperliquid, ${state.board.length} wallet${state.board.length === 1 ? '' : 's'}, refreshing`
        : '';
    }
  }

  async function loadBoard() {
    const rows = loadTracked();
    if (!rows.length) return;
    try {
      const r = await fetch(`/api/hl/accounts?addresses=${rows.map((x) => x.address).join(',')}`)
        .then((x) => x.json());
      if (state.dead || state.mode !== 'board') return;
      state.board = Array.isArray(r?.accounts) ? r.accounts : [];
      paintBoard();
    } catch {
      if (state.status) state.status.textContent = 'Could not reach the venue';
    }
  }

  /* --------------------------------------------------------- the account page */

  function paintAccountHead() {
    head.innerHTML = '';
    if (opts.onBack) head.appendChild(backButton());
    const title = el('div', 'wv-title');
    const label = labelFor(state.address);
    const h1 = el('h1', 'wv-addr', label || short0x(state.address));
    title.appendChild(h1);
    if (label) title.appendChild(el('span', 'wv-dex wv-addrchip', short0x(state.address)));

    /* The star is the whole tracker in one control: it is either on this list or it is not. */
    const star = el('button', 'wv-star');
    star.type = 'button';
    const paintStar = () => {
      const on = isTracked(state.address);
      star.classList.toggle('on', on);
      star.title = on ? 'Tracked - click to stop' : 'Track this wallet';
      star.innerHTML = '';
      star.appendChild(starGlyphs(14));
    };
    star.addEventListener('click', () => {
      if (isTracked(state.address)) untrackWallet(state.address);
      else trackWallet(state.address);
      paintStar();
      paintAccountHead();
    });
    paintStar();
    title.appendChild(star);

    /* And a door back to the list, which is where someone with more than one wallet lives. */
    const switcher = el('button', 'wv-copy', 'Wallets');
    switcher.type = 'button';
    switcher.addEventListener('click', (e) => {
      const r = switcher.getBoundingClientRect();
      const tracked = loadTracked();
      showMenuAt({ x: r.left, y: r.bottom + 4 }, [
        { label: 'Tracked wallets', action: 'board' },
        { label: 'Track a wallet…', action: 'add' },
        ...(tracked.length ? [{ sep: true }] : []),
        ...tracked.map((t) => ({
          label: t.label || short0x(t.address),
          checked: t.address === state.address,
          action: `go:${t.address}`,
        })),
      ], (act) => {
        if (act === 'board') { mountBoard(); void loadBoard(); }
        else if (act === 'add') addWallet();
        else if (typeof act === 'string' && act.startsWith('go:')) mountAccount(act.slice(3));
      });
      e.stopPropagation();
    });
    title.appendChild(switcher);

    const copy = el('button', 'wv-copy', 'Copy');
    copy.type = 'button';
    copy.addEventListener('click', () => {
      navigator.clipboard?.writeText(state.address).then(() => {
        copy.textContent = 'Copied';
        setTimeout(() => { copy.textContent = 'Copy'; }, 1200);
      }).catch(() => {});
    });
    title.appendChild(copy);

    const ark = el('a', 'wv-ext', 'Arkham');
    ark.href = `https://intel.arkm.com/explorer/address/${state.address}`;
    ark.target = '_blank';
    ark.rel = 'noopener noreferrer';
    title.appendChild(ark);
    head.appendChild(title);

    state.status = el('span', 'wv-status', 'Loading');
    head.appendChild(state.status);
  }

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
    /* THE HERO TILE IS THE WHOLE ACCOUNT, not just the perp clearinghouse: a wallet can hold
       most of its worth in spot tokens while its perp account value reads zero, and a hero that
       printed $0.00 over "Spot $91,151.61" was lying by omission. Leverage and the withdrawable
       share stay perp-side - both are margin concepts, and spot is not margin. */
    const perp = a ? a.accountValue : 0;
    const spot = state.spot;
    const value = perp + (spot != null ? spot : 0);
    const wd = a ? a.withdrawable : 0;
    const ntl = a ? a.totalNtlPos : 0;
    const lev = perp > 0 ? ntl / perp : 0;
    const positions = a ? a.positions : [];
    const upnl = positions.reduce((t, p) => t + (livePnl(p) ?? 0), 0);
    kpis.appendChild(kpi('Total Value', usd(value),
      `Perp ${usd(perp)} · Spot ${spot == null ? '--' : usd(spot)}`, { hero: true }));
    kpis.appendChild(kpi('Withdrawable', usd(wd), 'Free margin available',
      { badge: `${perp > 0 ? ((wd / perp) * 100).toFixed(2) : '0.00'}%` }));
    /* The red badge above ten times is the reference's own threshold, sampled from Hyperdash. */
    kpis.appendChild(kpi('Leverage', usd(ntl), 'Total position value',
      { badge: `${lev.toFixed(2)}x`, red: lev >= 10 }));
    /* THE FOURTH TILE IS THE POSITION COUNT, not the unrealised PnL. His build puts the count
       here and the PnL in the stats column beside the curve; ours had the PnL in the tile and no
       column at all, which is one number in the wrong place and three missing. */
    kpis.appendChild(kpi('Positions', String(positions.length),
      positions.length === 1 ? 'open position' : 'open positions', { right: true }));
    paintSide(a, positions, upnl);
  };

  /* ---- the stats column, section for section from his build ----
   *
   *   Perp Equity        the account, then Margin Usage as a row and a bar
   *   Direction Bias     LONG or SHORT, then Long Exposure as a row and a bar
   *   Position Distribution   the two shares as dots, then a filled box with the notional on it
   *   Unrealized PnL     the ROE as a row, then the money
   */
  const statRow = (label, value, cls) => {
    const row = el('div', 'wv-srow');
    row.append(el('span', 'wv-slabel', label), el('span', `wv-sval ${cls || ''}`, value));
    return row;
  };
  const statBar = (pct, cls) => {
    const track = el('div', 'wv-sbar');
    const fill = el('i', cls);
    fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    track.appendChild(fill);
    return track;
  };

  const paintSide = (a, positions, upnl) => {
    side.innerHTML = '';
    const value = a ? a.accountValue : 0;
    const margin = positions.reduce((t, p) => t + (num(p.marginUsed) ?? 0), 0);
    const marginPct = value > 0 ? (margin / value) * 100 : 0;
    let longNtl = 0;
    let shortNtl = 0;
    for (const p of positions) {
      const v = Math.abs(num(p.positionValue) ?? 0);
      if (p.szi > 0) longNtl += v; else shortNtl += v;
    }
    const ntl = longNtl + shortNtl;
    const longPct = ntl > 0 ? (longNtl / ntl) * 100 : 0;
    const shortPct = ntl > 0 ? (shortNtl / ntl) * 100 : 0;
    const none = !positions.length;

    const equity = el('div', 'wv-sect');
    equity.append(el('div', 'wv-slab', 'Perp Equity'), el('div', 'wv-sbig', usd(value)));
    equity.append(statRow('Margin Usage', `${marginPct.toFixed(2)}%`), statBar(marginPct, 'long'));
    side.appendChild(equity);

    const bias = el('div', 'wv-sect');
    const shortLed = shortPct > longPct;
    bias.appendChild(statRow('Direction Bias', none ? '—' : (shortLed ? 'SHORT' : 'LONG'),
      none ? 'mute' : (shortLed ? 'short' : 'long')));
    bias.appendChild(statRow('Long Exposure', none ? '—' : `${longPct.toFixed(2)}%`));
    if (!none) bias.appendChild(statBar(longPct, shortLed ? 'short' : 'long'));
    side.appendChild(bias);

    const dist = el('div', 'wv-sect');
    const shares = el('span', 'wv-shares');
    if (none) shares.textContent = '—';
    else {
      const l = el('span', 'wv-share long');
      l.append(el('i', null), document.createTextNode(`${longPct.toFixed(2)}%`));
      shares.appendChild(l);
      if (shortPct > 0) {
        const sh = el('span', 'wv-share short');
        sh.append(el('i', null), document.createTextNode(`${shortPct.toFixed(2)}%`));
        shares.appendChild(sh);
      }
    }
    const drow = el('div', 'wv-srow');
    drow.append(el('span', 'wv-slabel', 'Position Distribution'), shares);
    dist.appendChild(drow);
    const box = el('div', 'wv-dist');
    if (!none) {
      const lf = el('i', 'long');
      lf.style.width = `${longPct}%`;
      box.appendChild(lf);
      if (shortPct > 0) {
        const sf = el('i', 'short');
        sf.style.width = `${shortPct}%`;
        box.appendChild(sf);
      }
    }
    box.appendChild(el('span', `wv-distv ${longNtl >= shortNtl ? 'long' : 'short'}`,
      none ? '—' : usd(ntl, true)));
    dist.appendChild(box);
    side.appendChild(dist);

    const pnl = el('div', 'wv-sect');
    const up = upnl >= 0;
    /* The ROE reads as an arrow and a magnitude, the way his does - an unsigned percentage in red
       beside a negative number is the reader doing the arithmetic twice. */
    pnl.appendChild(statRow('Unrealized PnL',
      value ? `${up ? '↑' : '↓'}${Math.abs((upnl / value) * 100).toFixed(2)}% ROE` : '—',
      up ? 'long' : 'short'));
    pnl.appendChild(el('div', `wv-sbig ${up ? 'long' : 'short'}`,
      `${up ? '+' : '-'}${usd(Math.abs(upnl))}`));
    side.appendChild(pnl);
  };

  const paintTabs = () => {
    tabbar.innerHTML = '';
    for (const [id, label] of TABS) {
      /* The count rides in the label - "Positions (2)" - which is his strip's own grammar and the
         one thing that tells a reader which rooms have anything in them before they open one. */
      const n = id === 'positions'
        ? (state.account?.positions || []).length
        : (state.rows[id] || []).length;
      const b = el('button', `wv-tab${state.view === id ? ' on' : ''}`, n ? `${label} (${n})` : label);
      b.type = 'button';
      b.addEventListener('click', () => {
        state.view = id;
        state.sig = '';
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

  /* THE PnL THE MARKET IS MAKING RIGHT NOW.
   *
   * The venue's unrealizedPnl is correct at the instant of the clearinghouse read and stale for
   * the fourteen seconds after it. For a perp it is exactly size x (mark - entry), so a fresh mark
   * gives a fresh number by the venue's own definition rather than by an invented one - and when
   * no mark has arrived the venue's figure stands. */
  function livePnl(p) {
    const mark = num(state.marks[p.coin]);
    const entry = num(p.entryPx);
    if (mark != null && entry != null && Number.isFinite(p.szi)) return p.szi * (mark - entry);
    return num(p.unrealizedPnl);
  }

  function liveRoe(p) {
    const base = num(p.returnOnEquity);
    const book = num(p.unrealizedPnl);
    const now = livePnl(p);
    if (base == null || book == null || now == null || book === 0) return base;
    /* Scaled from the venue's own pair rather than recomputed from a margin figure whose basis
       this end cannot see. */
    return base * (now / book);
  }

  const sortedPositions = () => {
    const rows = (state.account?.positions || []).slice();
    const key = state.sort.key;
    const dir = state.sort.dir;
    const val = (p) => ({
      coin: ticker(p.coin).toLowerCase(),
      side: p.szi > 0 ? 1 : 0,
      value: Math.abs(p.positionValue),
      pnl: livePnl(p) ?? 0,
      entry: num(p.entryPx) ?? 0,
      mark: num(state.marks[p.coin]) ?? 0,
      liq: Number.isFinite(p.liquidationPx) ? p.liquidationPx : 0,
      margin: num(p.marginUsed) ?? 0,
      funding: num(p.funding) ?? 0,
    }[key]);
    return rows.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (typeof x === 'string') return x.localeCompare(y) * dir;
      return (x - y) * dir;
    });
  };

  const headerRow = (cols, tmpl, rightFrom, sortable) => {
    const row = el('div', 'wv-hrow');
    row.style.gridTemplateColumns = tmpl;
    cols.forEach((label, i) => {
      const c = el('span', `wv-h${i >= rightFrom ? ' right' : ''}`);
      c.appendChild(el('span', null, label));
      const key = sortable && sortable[i];
      if (key) {
        c.classList.add('wv-sortable');
        c.title = `Sort by ${label.toLowerCase()}`;
        if (state.sort.key === key) {
          const caret = lucide(state.sort.dir > 0 ? 'chevronUp' : 'chevronDown', 11);
          caret.classList.add('wv-caret');
          c.appendChild(caret);
        }
        c.addEventListener('click', () => {
          if (state.sort.key === key) state.sort.dir = -state.sort.dir;
          else state.sort = { key, dir: key === 'coin' ? 1 : -1 };
          state.sig = '';
          paintBody();
        });
      }
      row.appendChild(c);
    });
    return row;
  };

  /* A row is built once per SET of positions. The set changes when a position is opened or closed,
     which is rare; the numbers change every five seconds, which is why they are written in place. */
  function buildPositions() {
    const wrap = el('div', 'wv-table');
    const scroller = el('div', 'wv-scroll');
    const inner = el('div', 'wv-inner');
    inner.appendChild(headerRow(COLS, COL_TMPL, RIGHT_FROM, SORTABLE));
    state.posCells.clear();

    for (const p of sortedPositions()) {
      const row = el('div', 'wv-row');
      row.style.gridTemplateColumns = COL_TMPL;
      const isLong = p.szi > 0;

      const asset = el('span', 'wv-asset');
      asset.appendChild(markNode(ticker(p.coin)));
      const coin = el('span', 'wv-coin', ticker(p.coin));
      asset.appendChild(coin);
      const dex = dexOf(p.coin);
      if (dex) asset.appendChild(el('span', 'wv-dex', dex));
      /* The coin is a door: this is a charting application, and the obvious question about a
         position someone is looking at is what its chart looks like. */
      if (opts.onCoin) {
        asset.classList.add('wv-link');
        asset.title = `Open ${ticker(p.coin)}`;
        asset.addEventListener('click', () => opts.onCoin(ticker(p.coin)));
      }
      row.appendChild(asset);

      row.appendChild(el('span', `wv-side ${isLong ? 'long' : 'short'}`, isLong ? 'Long' : 'Short'));

      const val = el('span', 'wv-val');
      const valUsd = el('span', 'wv-val-usd', usd(p.positionValue, true));
      val.appendChild(valUsd);
      val.appendChild(el('span', 'wv-val-sz', `${sz(p.szi)} ${ticker(p.coin)}`));
      row.appendChild(val);

      row.appendChild(el('span'));   // the spacer column

      const pnlCell = el('span', 'wv-pnl');
      const pnlText = el('span');
      const roeText = el('span', 'wv-roe');
      pnlCell.appendChild(pnlText);
      pnlCell.appendChild(roeText);
      row.appendChild(pnlCell);

      row.appendChild(el('span', 'wv-n right', px(p.entryPx)));
      const mark = el('span', 'wv-n right');
      row.appendChild(mark);
      /* HOW FAR, not just where. A liquidation price on its own is a number to compare against
         another number in the next column; the distance is the thing anyone reading a tracked
         whale actually wants, and it is the whole subject of this site's own map. */
      const liq = el('span', 'wv-n right liq wv-liq');
      const liqPx = el('span');
      const liqAway = el('span', 'wv-away');
      liq.appendChild(liqPx);
      liq.appendChild(liqAway);
      row.appendChild(liq);
      row.appendChild(el('span', 'wv-n right', usd(p.marginUsed, true)));
      const funding = el('span', 'wv-n right');
      row.appendChild(funding);
      const exits = el('span', 'wv-n right wv-exits');
      row.appendChild(exits);

      inner.appendChild(row);
      state.posCells.set(p.coin, { row, valUsd, pnlCell, pnlText, roeText, mark, funding, exits, liq, liqPx, liqAway });
    }
    scroller.appendChild(inner);
    wrap.appendChild(scroller);
    return wrap;
  }

  /** Write the live numbers into the position rows that already exist. */
  function paintPositions() {
    for (const p of state.account?.positions || []) {
      const rec = state.posCells.get(p.coin);
      if (!rec) continue;

      const pnl = livePnl(p);
      const was = state.lastPnl.get(p.coin);
      const text = usd(pnl, true);
      if (rec.pnlText.textContent !== text) {
        rec.pnlText.textContent = text;
        if (was != null && pnl != null && Math.abs(pnl - was) > 0.005) flash(rec.pnlCell, pnl > was);
      }
      state.lastPnl.set(p.coin, pnl);
      rec.pnlCell.className = `wv-pnl ${(pnl ?? 0) >= 0 ? 'up' : 'down'}`;
      const roe = liveRoe(p);
      rec.roeText.textContent = roe == null ? '' : `${(roe * 100).toFixed(2)}%`;

      const mark = num(state.marks[p.coin]);
      rec.mark.textContent = mark == null ? '--' : px(mark);
      rec.mark.classList.toggle('dim', mark == null);

      /* The level, and how far price has to travel to reach it. No mark means no distance - a
         percentage against an entry price would be answering a different question quietly. */
      const lq = Number.isFinite(p.liquidationPx) && p.liquidationPx > 0 ? p.liquidationPx : null;
      rec.liqPx.textContent = lq == null ? '--' : px(lq);
      const away = lq != null && mark != null && mark > 0 ? Math.abs(mark - lq) / mark : null;
      rec.liqAway.textContent = away == null ? '' : `${(away * 100).toFixed(away < 0.1 ? 2 : 1)}% away`;
      /* Under a tenth of the way there is close enough to say so in red: that is a position the
         market can reach inside a normal day. */
      rec.liqAway.classList.toggle('near', away != null && away < 0.1);

      /* Funding: what this position has PAID to stay open. The venue's sign is flipped on the
         server so a payer reads positive here, which is the way the column is read. */
      const f = num(p.funding);
      rec.funding.textContent = f == null ? '--' : usd(f, true);
      rec.funding.className = `wv-n right${f == null ? ' dim' : f > 0 ? ' down' : ' up'}`;

      const ex = state.tpsl[p.coin];
      rec.exits.innerHTML = '';
      if (!ex || (ex.tp == null && ex.sl == null)) {
        rec.exits.textContent = '--';
        rec.exits.className = 'wv-n right wv-exits dim';
      } else {
        rec.exits.className = 'wv-n right wv-exits';
        rec.exits.appendChild(el('span', ex.tp == null ? 'dim' : 'up', ex.tp == null ? '--' : px(ex.tp)));
        rec.exits.appendChild(el('span', 'wv-slash', ' / '));
        rec.exits.appendChild(el('span', ex.sl == null ? 'dim' : 'down', ex.sl == null ? '--' : px(ex.sl)));
      }

      rec.valUsd.textContent = usd(p.positionValue, true);
    }
  }

  const positionsTable = () => {
    const a = state.account;
    if (!a) return skeleton(6);
    if (!a.positions.length) {
      const wrap = el('div', 'wv-table');
      wrap.appendChild(el('div', 'wv-msg', 'No open positions.'));
      return wrap;
    }
    const table = buildPositions();
    return table;
  };

  /* A skeleton, not the word "Loading". A table that appears row by row where its rows will be
     tells the reader the shape of what is coming; a centred word tells them to wait and then
     moves everything. */
  function skeleton(rows) {
    const wrap = el('div', 'wv-table');
    const inner = el('div', 'wv-inner');
    for (let i = 0; i < rows; i++) {
      const r = el('div', 'wv-row wv-skel');
      r.style.gridTemplateColumns = COL_TMPL;
      for (let c = 0; c < COLS.length; c++) {
        const cell = el('span');
        if (c !== 3) cell.appendChild(el('i', 'wv-bar'));
        r.appendChild(cell);
      }
      inner.appendChild(r);
    }
    wrap.appendChild(inner);
    return wrap;
  }

  const simpleTable = (rows, cols, cells, empty, room) => {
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
      const sym = room && room.sym ? room.sym(r) : null;
      cells(r).forEach((v, i) => {
        /* THE FIRST COLUMN OF AN ASSET ROOM carries the mark: the art when this install has it,
           the initials when it does not - the same grammar as the flows feed and the watchlist. */
        if (i === 0 && sym) {
          const c = el('span', 'wv-asset');
          c.appendChild(markNode(sym));
          c.appendChild(el('span', 'wv-coin', typeof v === 'object' ? String(v.text) : String(v ?? '')));
          row.appendChild(c);
          return;
        }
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

  const ROOMS = {
    orders: {
      cols: ['Asset', 'Side', 'Size', 'Price', 'Value'],
      sym: (o) => ticker(o.coin),
      cell: (o) => [ticker(o.coin), sideCell(o.side), sz(o.sz), px(o.px ?? o.limitPx),
        usd(Number(o.sz) * Number(o.px ?? o.limitPx), true)],
      empty: 'No open orders.',
    },
    twaps: {
      cols: ['Asset', 'Side', 'Size', 'Filled', 'Over', 'Status'],
      sym: (t) => ticker(t.coin),
      /* Progress as a percentage rather than two raw numbers: a TWAP is read as "how far through
         is it", and the pair of figures makes that a subtraction the reader has to do. */
      cell: (t) => [ticker(t.coin), sideCell(t.side), sz(t.sz),
        (t.sz > 0 ? Math.round((t.executedSz / t.sz) * 100) : 0) + '%',
        t.minutes + 'm', t.status || '--'],
      empty: 'No TWAP orders.',
    },
    fills: {
      cols: ['Asset', 'Direction', 'Size', 'Price', 'Closed PnL'],
      sym: (f) => ticker(f.coin),
      cell: (f) => [ticker(f.coin), f.dir || '--', sz(f.sz), px(f.px),
        { text: usd(f.closedPnl, true), cls: Number(f.closedPnl) >= 0 ? 'up' : 'down' }],
      empty: 'No recent fills.',
    },
    history: {
      cols: ['Asset', 'Side', 'Size', 'Price', 'Status', 'When'],
      sym: (o) => ticker(o.coin),
      cell: (o) => [ticker(o.coin), sideCell(o.side), sz(o.origSz || o.sz), px(o.px),
        o.status || '--', when(o.statusTime || o.time)],
      empty: 'No order history.',
    },
    balances: {
      cols: ['Asset', 'Where', 'Total', 'Available', 'Value'],
      sym: (b) => ticker(b.coin),
      cell: (b) => [ticker(b.coin), b.kind, sz(b.total), sz(b.available),
        b.usd == null ? '--' : usd(b.usd, true)],
      empty: 'No balances.',
    },
    funding: {
      cols: ['Time', 'Asset', 'Size', 'Direction', 'Payment', 'Rate'],
      /* Payment is the venue's own sign: money RECEIVED for carrying the position is positive.
         Both halves are in his build's own order - the size and its direction before the money -
         because "what was I carrying" is what makes the payment mean anything. */
      cell: (f) => {
        const long = (Number(f.szi) || 0) >= 0;
        return [when(f.time), ticker(f.coin), sz(Math.abs(Number(f.szi) || 0)),
          { text: long ? 'Long' : 'Short', cls: long ? 'up' : 'down' },
          { text: usd(f.usdc, true), cls: Number(f.usdc) >= 0 ? 'up' : 'down' },
          `${((Number(f.fundingRate) || 0) * 100).toFixed(4)}%`];
      },
      empty: 'No funding payments in the last 30 days.',
    },
    /* AN HONEST EMPTY ROOM, under its real heading. Hyperliquid pays no margin interest to a
       perpetuals account, so this table is empty for every wallet - and his build ships it anyway,
       under the venue's own four columns, because the venue does. A tab that is missing reads as
       something we failed to build; a tab that is empty under real headings reads as the truth. */
    interest: {
      cols: ['Time', 'Token', 'Earned', 'Paid'],
      cell: () => [],
      empty: 'No interest payments.',
      rows: () => [],
    },
    activity: {
      cols: ['Time', 'Status', 'Asset', 'Action', 'From', 'To', 'Destination',
        'Account Change', 'USD Value', 'Fee'],
      /* The sign is the point of this table and the record states it only indirectly, so the mark
         and the colour come from the direction the server worked out. A movement the venue does
         not take a side on - perp to spot - gets neither. */
      cell: (t) => [when(t.time), t.status || 'Complete', ticker(t.coin), t.action || t.kind,
        short0x(t.from), short0x(t.to), short0x(t.destination),
        { text: (t.dir > 0 ? '+' : t.dir < 0 ? '-' : '') + sz(t.amount),
          cls: t.dir > 0 ? 'up' : t.dir < 0 ? 'down' : '' },
        t.usdValue == null ? '--' : usd(t.usdValue, true),
        t.fee ? usd(t.fee, true) : '--'],
      empty: 'No account activity.',
      /* The venue's own sub-tabs, and his build carries all nine. */
      subs: [
        ['all', 'All'], ['transfers', 'Account Transfers'], ['deposits', 'Deposits and Withdrawals'],
        ['spot', 'Spot Transfers'], ['internal', 'Internal Transfers'], ['earn', 'Earn'],
        ['vaults', 'Vaults'], ['staking', 'Staking'], ['auctions', 'Auctions'],
      ],
      sub: (rows, id) => (id === 'all' ? rows : rows.filter((r) => r.category === id)),
    },
  };

  /* A SIGNATURE, so a table is rebuilt when its rows change and left alone when they do not. The
     old code rebuilt on every poll, which is what threw away the reader's scroll position. */
  function signatureOf() {
    if (state.view === 'positions') {
      return 'p|' + state.sort.key + state.sort.dir + '|'
        + (state.account?.positions || []).map((p) => `${p.coin}:${p.szi}`).join(',');
    }
    const rows = state.rows[state.view] || [];
    return `${state.view}|${state.sub || ''}|${rows.length}|${state.roomPending[state.view] ? 'P' : 'p'}|${JSON.stringify(rows[0] ?? null).slice(0, 120)}`;
  }

  const paintBody = () => {
    if (state.error && !state.account && state.view === 'positions') {
      body.innerHTML = '';
      const box = el('div', 'wv-table');
      box.appendChild(el('div', 'wv-msg', state.error));
      const retry = el('button', 'wv-copy', 'Try again');
      retry.type = 'button';
      retry.addEventListener('click', () => { state.error = ''; paintBody(); void load(); });
      box.appendChild(retry);
      body.appendChild(box);
      state.sig = '';
      return;
    }
    const sig = signatureOf();
    if (sig === state.sig) {                 // same rows: write into them, do not rebuild
      if (state.view === 'positions') paintPositions();
      return;
    }
    state.sig = sig;
    body.innerHTML = '';
    if (state.view === 'positions') {
      body.appendChild(positionsTable());
      paintPositions();
      return;
    }
    const room = ROOMS[state.view];
    if (!room) { body.appendChild(el('div', 'wv-msg', 'Nothing here.')); return; }
    /* The room's first read is still running on the server: a skeleton says "coming", where the
       empty message would claim "nothing" - a claim the feed is not entitled to make yet. */
    if (state.roomPending[state.view]) { body.appendChild(skeleton(5)); return; }
    let rows = room.rows ? room.rows() : (state.rows[state.view] || []);
    /* THE VENUE'S OWN SUB-TABS, on the one room that has them. A strip above the table rather than
       a filter control beside it, because that is what it is: nine views of one ledger, and the
       count belongs in the tab so a reader can see which ones hold anything. */
    if (room.subs) {
      const strip = el('div', 'wv-subs');
      for (const [id, label] of room.subs) {
        const n = room.sub(rows, id).length;
        const b = el('button', `wv-sub${state.sub === id ? ' on' : ''}`, n ? `${label} (${n})` : label);
        b.type = 'button';
        b.addEventListener('click', () => { state.sub = id; state.sig = ''; paintBody(); });
        strip.appendChild(b);
      }
      body.appendChild(strip);
      rows = room.sub(rows, state.sub || 'all');
    }
    body.appendChild(simpleTable(rows, room.cols, room.cell, room.empty, room));
  };

  /* FETCH WHAT IS ON SCREEN, not everything.
   *
   * This used to pull the account, the orders and the fills every fifteen seconds whichever tab
   * was open - two of the three thrown away every time. With seven rooms that arithmetic stops
   * being merely wasteful: it would be seven public-API calls per wallet per refresh, times a grid
   * of cells. The account read is kept unconditional only while the tiles are on screen, because
   * they are what it is for. */
  /* A room the server is still fetching answers {pending:true} at once; re-poll on a short clock
     rather than the fifteen-second one, so the table fills the moment the venue answers. */
  function schedulePendingRetry() {
    if (state.pendingTimer || state.dead) return;
    state.pendingTimer = setTimeout(() => {
      state.pendingTimer = 0;
      if (!state.dead && state.mode === 'account') void load();
    }, 3_000);
  }

  async function load() {
    if (state.dead || state.mode !== 'account') return;
    try {
      const want = [];
      const wantAccount = !single || state.view === 'positions';
      if (wantAccount) {
        /* ONE retry, once, after a beat, and only while nothing is on screen yet.
         *
         * The venue refuses this box in three-second bursts, and a page that opens inside one used
         * to show "could not read this wallet" until the next fifteen-second poll - a quarter of a
         * minute of nothing for a request that would have worked on the second try. Once the page
         * HAS an account, a refusal is silent: what is on screen stays. */
        const read = async () => {
          const acc = await fetch(`/api/hl/account?address=${state.address}`).then((r) => r.json());
          if (acc && !acc.error) return acc;
          if (state.account || state.dead) return null;
          await new Promise((r) => setTimeout(r, 1500));
          if (state.dead) return null;
          const again = await fetch(`/api/hl/account?address=${state.address}`).then((r) => r.json());
          return again && !again.error ? again : null;
        };
        want.push(read().then((acc) => { if (acc) state.account = acc; }).catch(() => {}));
      }
      /* The exits belong to the positions table and are read only while it is open. A reply
         that is not an array is the venue being busy, which leaves the column saying nothing
         rather than saying there are no exits. */
      if (state.view === 'positions') {
        want.push(fetch(`/api/hl/tpsl?address=${state.address}`).then((r) => r.json())
          .then((rows) => {
            if (!Array.isArray(rows)) return;
            state.tpsl = Object.fromEntries(rows.map((r) => [r.coin, r]));
          }).catch(() => {}));
      }

      /* SPOT, for the Total Value tile's own sub-line. It said "Spot --" on every wallet because
         nothing read the balances unless someone opened that tab. Once a minute is plenty: spot
         balances move when money moves. */
      if (!single && Date.now() - state.spotAt > 60_000) {
        state.spotAt = Date.now();
        want.push(fetch(`/api/hl/balances?address=${state.address}`).then((r) => r.json())
          .then((rows) => {
            /* Unknown, so the tile keeps saying nothing rather than saying zero. */
            if (!Array.isArray(rows)) { state.spotAt = 0; return; }
            state.rows.balances = rows;
            state.spot = spotValue(rows);
          }).catch(() => {}));
      }
      const url = SOURCE[state.view];
      const room = state.view;
      if (url) {
        want.push(fetch(`${url}?address=${state.address}`).then((r) => r.json()).then((rows) => {
          /* A route can answer with a bare array or with the array under its own name, and one
             that answers with an ERROR object must not be spread into the table as rows.
             A REFUSAL IS NOT AN EMPTY TABLE: when the venue is busy the room keeps whatever it
             was showing, because "No open orders." is a claim, and we would not know it. */
          if (rows && rows.pending) {
            state.roomPending[room] = true;
            schedulePendingRetry();
            return;
          }
          delete state.roomPending[room];
          if (rows && rows.unavailable) return;
          state.rows[room] = Array.isArray(rows) ? rows
            : (rows && Array.isArray(rows[room]) ? rows[room] : []);
          if (room === 'balances') state.spot = spotValue(state.rows.balances);
        }).catch(() => {}));
      }
      /* PAINT AS EACH ANSWER LANDS, not when the slowest one does. The room reads run through a
         weight-budget queue that can hold a request for tens of seconds in a busy minute, and
         holding the whole page's paint hostage to the slowest fetch is what turned that into a
         skeleton that sat for half a minute while its tiles' numbers were already home. */
      let pending = want.length;
      const landed = () => {
        if (state.dead || !pending) return;
        pending -= 1;
        if (!pending) {
          if (state.account || !wantAccount) {
            state.error = '';
            state.status.textContent = 'Hyperliquid · positions every 15s, marks every 15s';
          } else if (!state.account) {
            state.error = 'Could not read this wallet. The venue may be rate limiting this address.';
            state.status.textContent = 'Could not read this wallet';
          }
        }
        paintKpis();
        paintBody();
      };
      await Promise.all(want.map((p) => p.finally(landed)));
      if (state.dead) return;
    } catch {
      state.error = 'Could not read this wallet.';
      state.status.textContent = 'Could not read this wallet';
      paintBody();
    }
  }

  /* WHAT THE SPOT SIDE IS WORTH.
   *
   * Only the rows the venue calls spot: the balances list also carries a `perp` row holding the
   * account value, and summing the list adds the account to itself - the tile read "Perp $23.2M ·
   * Spot $23.2M" for an account with a few thousand dollars of tokens in it.
   *
   * A stable prices itself. Anything else is valued at the perp mark for the same ticker, which is
   * a live price rather than the `entryNtl` the venue offers - see the note in fetchBalances on why
   * quoting what a holding COST as what it is worth is the kind of wrong that looks right. A coin
   * with neither is left out rather than counted as zero. */
  function spotValue(rows) {
    let total = 0;
    for (const b of rows) {
      if (b.kind !== 'spot') continue;
      if (b.usd != null) { total += Number(b.usd); continue; }
      const mark = num(state.marks[b.coin]);
      if (mark != null) total += mark * Number(b.total || 0);
    }
    return total;
  }

  /** Marks are cheap, shared and the same for every wallet, so they run on their own clock. */
  async function loadMarks() {
    if (state.dead) return;
    try {
      const r = await fetch('/api/hl/marks').then((x) => x.json());
      if (state.dead || !r || !r.marks) return;
      state.marks = r.marks;
      if (state.mode === 'account') {
        if (state.view === 'positions') paintPositions();
        paintKpis();
      } else {
        paintBoard();
      }
    } catch { /* the mark column keeps the last one it had */ }
  }

  function mountAccount(address) {
    state.mode = 'account';
    state.address = String(address || '').toLowerCase();
    mid.hidden = false;
    chartHost.hidden = false;
    chart.setAddress(state.address);
    state.account = null;
    state.sig = '';
    state.error = '';
    state.posCells.clear();
    state.roomPending = {};
    paintAccountHead();
    paintKpis();
    paintTabs();
    paintBody();
    void load();
  }

  /* ------------------------------------------------------------------ boot */

  state.ro = new ResizeObserver(() => fitBoard());
  state.ro.observe(root);

  if (state.address) mountAccount(state.address);
  else { mountBoard(); void loadBoard(); }

  /* The reference's own cadence, named in its footer: "Wallet data refreshes every 15 seconds" -
     kept for the clearinghouse read. The board is slower still, because it is several accounts. */
  state.timer = setInterval(() => {
    if (state.mode === 'account') void load();
  }, ACCOUNT_MS);
  state.boardTimer = setInterval(() => {
    if (state.mode === 'board') void loadBoard();
  }, BOARD_MS);
  state.markTimer = setInterval(loadMarks, MARK_MS);
  void loadMarks();
  /* New art arrives while the page is open - the server downloads what it lacks on a slow queue -
     so when it does, the tables rebuild once and every mark fills in place. */
  state.offArt = onArt(() => { state.sig = ''; if (!state.dead) paintBody(); });

  /* A fetch in flight outlives a destroy, so the mount is marked dead as well as unhooked - a late
     response painting into a detached tree is a memory leak that also throws. */
  inst = {
    destroy() {
      if (!live.has(inst)) return;
      live.delete(inst);
      state.dead = true;
      clearInterval(state.timer);
      clearInterval(state.boardTimer);
      clearInterval(state.markTimer);
      clearTimeout(state.pendingTimer);
      if (state.offArt) state.offArt();
      if (state.ro) state.ro.disconnect();
      chart.destroy();
      root.remove();
    },
  };
  live.add(inst);
  return inst;
}
