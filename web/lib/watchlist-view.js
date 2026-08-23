/* WATCHLIST: the instruments someone is actually watching, priced, in one cell.
 *
 * The split grid makes this worth building. A watchlist inside a chart would be a sidebar nobody
 * has room for; a watchlist that IS a panel is the thing you put in the corner cell and glance at
 * while the other three cells do the work - and clicking a row turns the chart panel to that
 * instrument, which is the only reason a watchlist exists.
 *
 * WHAT THE FIRST VERSION GOT WRONG, because the fixes below are all the same fix.
 *
 *   1. IT REBUILT ITSELF EVERY POLL.  `body.innerHTML = ''` every five seconds: the hover state
 *      died mid-hover, keyboard focus was thrown away, a half-finished scroll jumped back, and any
 *      row the pointer was over flickered. A list that reconstructs itself cannot hold anything -
 *      not a selection, not a drag, not a flash. Rows are built ONCE now and their cells are
 *      written in place, so the only thing that changes when a price changes is that price.
 *   2. IT SHOWED STATE, NOT CHANGE.  A price that ticks with no mark on it makes the reader diff
 *      two numbers in their head. Every price that moves flashes its direction for 420ms - the
 *      same span the ladder flashes a level - through the animation API, so no repaint of the list
 *      can leave a flash stuck on.
 *   3. IT HAD NO SHAPE.  -1.63% is the size of a move and says nothing about how it happened: a
 *      straight bleed and a spike that came all the way back print identically. Every row draws
 *      its own 24-hour line from hourly closes (/api/spark).
 *   4. ITS COLUMNS DID NOT LINE UP.  Not a layout mistake - a COLLISION: the web directory owns
 *      `.wl-row` too, later in the same stylesheet, and its flex rule beat this table's grid. The
 *      classes here are `wl-` and the directory's are `wd-`, so neither can reach the other.
 *
 * The list is per browser, not per tab: a watchlist that reset when you opened a second one would
 * be a list of nothing. It seeds from the majors this install already has data for, because an
 * empty watchlist is a worse first impression than a wrong one.
 *
 * Prices come from one server call that returns whole venues at once. A watchlist is read at a
 * glance and a number that changes ten times a second is harder to read, not easier; the tape and
 * the book are where live belongs.
 */
import { lucide } from './icons.js';
import { showMenuAt } from './menu.js';
import { askText, askConfirm } from './ask.js';
import { full, short } from './draw.js';
import { setTicker } from './ticker.js';

const LISTS_KEY = 'orderflow.watchlists.v1';
/* The single list this feature shipped with. Read once, wrapped as the first named list, and then
   left alone - deleting it would take somebody's list with it if they ever open an older build. */
const LEGACY_KEY = 'orderflow.watchlist.v1';
const PREF_KEY = 'orderflow.watchlistPrefs.v1';
const POLL_MS = 3000;
const SPARK_MS = 5 * 60_000;
const FLASH_MS = 420;

/* What a new install starts with. Instruments this project ships data for, in the order anyone
   would actually look at them. */
const SEED = [
  { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse' },
  { venue: 'bybit', symbol: 'ETHUSDT', market: 'linear' },
  { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear' },
  { venue: 'hyperliquid', symbol: 'HYPE-USD', market: 'perp' },
];

/* The columns that can be turned off, and what they are called in the menu. Instrument and Last
   are not in here: a watchlist without a name or a price is not a watchlist. */
const OPTIONAL = [
  ['chg', '24h change'],
  ['spark', '24h line'],
  ['turnover', 'Turnover'],
];

/** The base asset, for the row's mark. BTCUSD, BTCUSDT and BTC-USD are all BTC. */
const baseOf = (symbol) => String(symbol)
  .replace(/[-_/]?(USDT|USDC|USDE|USDH|PERP|USD)$/i, '')
  .replace(/[-_/].*$/, '') || String(symbol);

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* SEVERAL LISTS, because one is not how anyone watches a market.
 *
 * A single list ends up holding the majors, the three alts someone is actually trading and
 * whatever they were looking at last week, all in the same column - and the answer everywhere
 * else in this trade is named lists you switch between. The record is an ARRAY rather than an
 * object keyed by name: the order they appear in the menu is a choice too, and object key order
 * is not something to build a menu on.
 *
 * Shape: { active: <index>, lists: [{ name, rows: [...] }] }
 */
function normaliseRows(rows) {
  return Array.isArray(rows) ? rows.filter((r) => r && r.venue && r.symbol) : [];
}

export function loadLists() {
  try {
    const raw = JSON.parse(localStorage.getItem(LISTS_KEY) || 'null');
    if (raw && Array.isArray(raw.lists) && raw.lists.length) {
      const lists = raw.lists
        .filter((l) => l && typeof l.name === 'string')
        .map((l) => ({ name: l.name, rows: normaliseRows(l.rows) }));
      if (lists.length) {
        const active = Number.isInteger(raw.active) ? Math.min(Math.max(0, raw.active), lists.length - 1) : 0;
        return { active, lists };
      }
    }
  } catch { /* corrupt record falls through to the migration, then to the seed */ }

  /* The single-list build's key, carried over once - including an EMPTY one, because emptying the
     list was a decision and re-seeding it here would put the rows back. */
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
    if (Array.isArray(legacy)) return { active: 0, lists: [{ name: 'Main', rows: normaliseRows(legacy) }] };
  } catch { /* not there, or unreadable */ }

  return { active: 0, lists: [{ name: 'Main', rows: SEED.slice() }] };
}

function saveLists(rec) {
  try { localStorage.setItem(LISTS_KEY, JSON.stringify(rec)); } catch { /* private mode: session only */ }
}

/** The rows of the list being shown. */
export function loadWatchlist() {
  const rec = loadLists();
  return (rec.lists[rec.active] || rec.lists[0]).rows.slice();
}

function saveWatchlist(rows) {
  const rec = state ? state.lists : loadLists();
  const list = rec.lists[rec.active] || rec.lists[0];
  list.rows = rows.slice();
  saveLists(rec);
}

/* Sort, and which columns are on, survive the session the same way the list does: a preference
   someone set once and had reset on every reload would read as a bug in the list. */
function loadPrefs() {
  const base = { sort: null, dir: 1, cols: { chg: true, spark: true, turnover: true } };
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return { ...base, ...raw, cols: { ...base.cols, ...(raw.cols || {}) } };
    }
  } catch { /* corrupt prefs are the defaults */ }
  return base;
}

function savePrefs(p) {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch { /* session only */ }
}

/* A SYMBOL IS NOT UNIQUE WITHIN A VENUE: Bybit lists BTCUSD as an inverse perpetual and as a spot
   pair, and reading the price by name alone gave whichever the server happened to index last -
   the perp's row wearing spot's turnover, $21k against $248M. The market qualifies the lookup,
   and the alias only answers for a row that never recorded one. */
const rowKey = (r) => `${r.venue}:${r.market || '?'}:${r.symbol}`;

/* Decimals from the price itself. A watchlist holding BTC at 77,000 and a token at 0.00042 cannot
   use one format, and rounding the token to two places would print 0.00 for a live market. */
function decimalsFor(p) {
  const a = Math.abs(p);
  if (!Number.isFinite(a) || a === 0) return 2;
  if (a >= 1000) return 1;
  if (a >= 1) return 2;
  if (a >= 0.01) return 4;
  return 6;
}

/* THE LINE. Hourly closes, drawn to fill its box with a little breathing space so the extremes are
 * not clipped by the row's edge. It is deliberately not an area chart with a gradient: this is a
 * 62-pixel box inside a table row, and a fill at that size is a smear that hides the very shape it
 * is drawn for. Colour comes from the move it describes, so the line and the percentage beside it
 * can never disagree.
 *
 * Drawn at device resolution. A canvas scaled by CSS is the sort of soft, half-pixel line that
 * makes a desk tool look like a screenshot of one. */
function drawSpark(cv, pts) {
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (!w || !h) return;                       // a folded column has no box to draw in
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!pts || pts.length < 2) return;

  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pts) { if (p < lo) lo = p; if (p > hi) hi = p; }
  /* A flat band would divide by zero and draw along the top edge; centring it is what a market
     that did not move actually looks like. */
  const span = hi - lo || Math.abs(hi) * 0.001 || 1;
  const pad = 2.5;
  const xAt = (i) => (i / (pts.length - 1)) * (w - 1) + 0.5;
  const yAt = (v) => h - pad - ((v - lo) / span) * (h - pad * 2);

  const up = pts[pts.length - 1] >= pts[0];
  const css = getComputedStyle(cv);
  ctx.strokeStyle = css.getPropertyValue(up ? '--buy-hi' : '--sell-hi').trim() || (up ? '#35c46f' : '#e85449');
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const px = xAt(i);
    const py = yAt(pts[i]);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

let state = null;   // one mount at a time; the view owns the panel

/**
 * @param {HTMLElement} host
 * @param {object} opts { onBack, onOpen(row), onOpenInTab(row), onAdd(cb) }
 *        onAdd opens the instrument picker; onOpenInTab is optional and falls back to onOpen.
 */
export function renderWatchlist(host, opts) {
  closeWatchlist();
  const wrap = el('div', 'wl');
  const lists = loadLists();
  state = {
    wrap,
    lists,
    rows: (lists.lists[lists.active] || lists.lists[0]).rows.slice(),
    prefs: loadPrefs(),
    opts,
    prices: {},
    alias: {},
    spark: {},
    last: new Map(),      // key -> the price the row is currently showing, for the flash
    cells: new Map(),     // key -> the row's nodes, so a poll writes instead of rebuilding
    filter: '',
    sel: null,
    misses: 0,
    fetchedAt: 0,
    timer: null,
    sparkTimer: null,
    dead: false,
  };

  /* ------------------------------------------------------------------ head */
  const head = el('div', 'wl-head');
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => opts.onBack && opts.onBack());
  head.appendChild(back);

  /* The name of the list IS the title. "Watchlist" over a list called Majors is a label naming
     the furniture instead of the thing in it. */
  const listBtn = el('button', 'wl-listname');
  listBtn.type = 'button';
  listBtn.title = 'Switch, rename or add a list';
  state.listLabel = el('span', null, '');
  listBtn.appendChild(state.listLabel);
  listBtn.appendChild(lucide('chevronDown', 12));
  listBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = listBtn.getBoundingClientRect();
    openListMenu(r.left, r.bottom + 4);
  });
  head.appendChild(listBtn);
  state.count = el('span', 'wl-count');
  head.appendChild(state.count);

  /* The search is a FILTER, not a lookup: it narrows the list someone already keeps. Adding an
     instrument is the button beside it, which opens the same picker the rest of the app uses. */
  const search = el('input', 'wl-search');
  search.type = 'search';
  search.placeholder = 'Filter';
  search.spellcheck = false;
  search.setAttribute('aria-label', 'Filter the watchlist');
  search.addEventListener('input', () => {
    state.filter = search.value.trim().toLowerCase();
    order();
  });
  /* The chart's shortcut layer listens on the document, so a key typed in here would also arm a
     drawing tool. It stops at the field. */
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { search.value = ''; state.filter = ''; order(); search.blur(); }
    e.stopPropagation();
  });
  head.appendChild(search);
  state.search = search;

  const add = el('button', 'ctl');
  add.type = 'button';
  add.appendChild(lucide('plus', 14));
  add.appendChild(el('span', null, 'Add'));
  add.title = 'Add an instrument to the list';
  add.addEventListener('click', () => addInstrument());
  head.appendChild(add);

  const more = el('button', 'wl-more');
  more.type = 'button';
  more.title = 'Columns and order';
  more.appendChild(lucide('ellipsis', 15));
  more.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = more.getBoundingClientRect();
    openMenu(r.right, r.bottom + 4);
  });
  head.appendChild(more);
  wrap.appendChild(head);

  /* --------------------------------------------------------------- columns */
  const colhead = el('div', 'wl-row wl-colhead');
  wrap.appendChild(colhead);
  state.colhead = colhead;

  const body = el('div', 'wl-body');
  body.tabIndex = 0;
  wrap.appendChild(body);
  state.body = body;

  /* The foot says when the numbers are FROM. A list that has silently stopped updating looks
     exactly like a quiet market, and that is the one thing a watchlist must not be ambiguous
     about. */
  const foot = el('div', 'wl-foot');
  state.dot = el('i', 'wl-dot');
  foot.appendChild(state.dot);
  state.footText = el('span', null, 'Connecting');
  foot.appendChild(state.footText);
  wrap.appendChild(foot);

  host.appendChild(wrap);

  /* NARROW CELLS FOLD, they do not squeeze. A quarter-width cell cannot hold five columns, and
     five columns crushed to fit is the state this list was in - names cut mid-word beside a
     turnover nobody can read. The line goes first, then turnover; the price never goes. */
  state.ro = new ResizeObserver(() => {
    const w = wrap.clientWidth;
    wrap.classList.toggle('narrow', w < 430);
    wrap.classList.toggle('tiny', w < 330);
    redrawSparks();
  });
  state.ro.observe(wrap);

  body.addEventListener('keydown', onKey);

  applyCols();
  paintListName();
  paintColhead();
  build();
  void refresh();
  void loadSparks();
  state.timer = setInterval(refresh, POLL_MS);
  state.sparkTimer = setInterval(() => void loadSparks(), SPARK_MS);
}

/* ------------------------------------------------------------------- rows */

function tickerFor(r) {
  const { prices, alias } = state;
  const exact = r.market ? prices[`${r.venue}:${r.market}:${r.symbol}`] : null;
  if (exact) return exact;
  const a = alias[`${r.venue}:${r.symbol}`];
  return a ? prices[a] : null;
}

/** The list as it is shown: the filter applied, then the chosen sort. */
function visible() {
  const { rows, filter, prefs } = state;
  let out = rows;
  if (filter) out = out.filter((r) => `${r.symbol} ${r.venue}`.toLowerCase().includes(filter));
  if (!prefs.sort) return out;

  const dir = prefs.dir;
  const val = (r) => {
    if (prefs.sort === 'symbol') return r.symbol.toLowerCase();
    const t = tickerFor(r);
    if (!t) return null;
    if (prefs.sort === 'last') return t.last;
    if (prefs.sort === 'chg') return t.changePct;
    if (prefs.sort === 'turnover') return t.turnover;
    return null;
  };
  /* A row with no price sorts to the BOTTOM in either direction rather than counting as zero,
     which would put an instrument that is not answering above one that is trading. */
  return out.slice().sort((a, b) => {
    const x = val(a);
    const y = val(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir;
  });
}

const COLUMNS = [
  ['symbol', 'Instrument', 'wl-sym'],
  ['last', 'Last', 'wl-last'],
  ['chg', '24h', 'wl-chg'],
  [null, '', 'wl-spark'],
  ['turnover', 'Turnover', 'wl-vol'],
  [null, '', 'wl-del'],
];

function paintColhead() {
  const { colhead, prefs } = state;
  colhead.innerHTML = '';
  for (const [id, label, cls] of COLUMNS) {
    const c = el('span', cls + (id ? ' wl-sortable' : ''));
    c.appendChild(el('span', null, label));
    if (id && prefs.sort === id) {
      const caret = lucide(prefs.dir > 0 ? 'chevronUp' : 'chevronDown', 11);
      caret.classList.add('wl-caret');
      c.appendChild(caret);
    }
    if (id) {
      c.title = `Sort by ${label.toLowerCase()}`;
      c.addEventListener('click', () => sortBy(id));
    }
    colhead.appendChild(c);
  }
}

/* Click cycles ascending, descending, then back to the order the list is kept in. The third state
   matters: a hand-ordered watchlist is the common case, and a sort you cannot leave is a sort that
   has taken the list away from its owner. */
function sortBy(id) {
  const p = state.prefs;
  const first = id === 'symbol' ? 1 : -1;      // names read A-Z, numbers read biggest first
  if (p.sort !== id) { p.sort = id; p.dir = first; }
  else if (p.dir === first) p.dir = -first;
  else p.sort = null;
  savePrefs(p);
  paintColhead();
  order();
}

/** Build every row once. Data lands in these nodes; nothing here runs on a poll. */
function build() {
  const { body } = state;
  body.innerHTML = '';
  state.cells.clear();

  for (const r of state.rows) {
    const key = rowKey(r);
    const row = el('div', 'wl-row');
    row.dataset.key = key;
    row.tabIndex = -1;
    row.title = `Open ${r.symbol} on ${r.venue}`;

    /* A MARK BEFORE THE NAME, the way every trading table does it. Not a logo - this app ships no
       coin artwork and inventing some is exactly the tell to avoid - but the base ticker's own
       first letters set in a small square. It gives the column a left edge to line up against,
       which is most of what makes a list of instruments read as a table rather than as text. */
    const sym = el('span', 'wl-sym');
    sym.appendChild(el('span', 'wl-mark', baseOf(r.symbol).slice(0, 4)));
    const names = el('span', 'wl-names');
    /* The same instrument name the toolbar and the picker say, set the same way - see
       lib/ticker.js. The list already knows the base for the mark beside it, so this is the
       venue's own answer rather than a tail guessed from the string. */
    names.appendChild(setTicker(el('b'), r.symbol, baseOf(r.symbol)));
    names.appendChild(el('i', null, r.venue));
    sym.appendChild(names);
    row.appendChild(sym);

    const last = el('span', 'wl-last', '–');
    row.appendChild(last);
    const chg = el('span', 'wl-chg', '–');
    row.appendChild(chg);

    const sparkCell = el('span', 'wl-spark');
    const cv = document.createElement('canvas');
    sparkCell.appendChild(cv);
    row.appendChild(sparkCell);

    const vol = el('span', 'wl-vol', '–');
    row.appendChild(vol);

    const del = el('button', 'wl-del');
    del.type = 'button';
    del.title = 'Remove from the list';
    del.setAttribute('aria-label', `Remove ${r.symbol}`);
    del.appendChild(lucide('x', 12));
    del.addEventListener('click', (e) => {
      e.stopPropagation();      // removing a row must not also open it
      remove(key);
    });
    row.appendChild(del);

    row.addEventListener('click', () => open(r));
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      select(key);
      rowMenu(e.clientX, e.clientY, r, key);
    });
    row.addEventListener('pointerdown', (e) => startDrag(e, key));

    body.appendChild(row);
    state.cells.set(key, { key, row, last, chg, vol, spark: cv });
  }
  order();
  paint();
  redrawSparks();
}

/* Reorder in place. The nodes already exist, so a sort is a move rather than a rebuild - which is
   what keeps the hover, the focus and any flash mid-flight through it. */
function order() {
  const { body, cells } = state;
  const want = visible();
  const shown = new Set();
  let prev = null;
  for (const r of want) {
    const rec = cells.get(rowKey(r));
    if (!rec) continue;
    shown.add(rec.key);
    rec.row.hidden = false;
    const at = prev ? prev.nextSibling : body.firstChild;
    if (at !== rec.row) body.insertBefore(rec.row, at);
    prev = rec.row;
  }
  for (const rec of cells.values()) if (!shown.has(rec.key)) rec.row.hidden = true;

  state.count.textContent = state.rows.length
    ? (state.filter ? `${want.length} of ${state.rows.length}` : String(state.rows.length))
    : '';
  emptyState(want.length);
}

function emptyState(n) {
  const { body } = state;
  const msg = body.querySelector('.wl-empty');
  if (n) { if (msg) msg.remove(); return; }
  const name = (state.lists.lists[state.lists.active] || {}).name || 'this list';
  const text = state.rows.length
    ? `Nothing matches "${state.search.value.trim()}".`
    : `Nothing on ${name}. Add an instrument to start it.`;
  if (msg) { msg.textContent = text; return; }
  body.appendChild(el('div', 'wl-empty', text));
}

/** Write the current prices into the rows that are already on screen. */
function paint() {
  const byKey = new Map(state.rows.map((r) => [rowKey(r), r]));
  for (const rec of state.cells.values()) {
    const r = byKey.get(rec.key);
    if (!r) continue;
    const t = tickerFor(r);

    /* A price that has not arrived prints a dash, never a zero. A watchlist showing 0.00 for an
       instrument that is trading is the one failure mode that is worse than showing nothing. */
    const text = t ? full(t.last, decimalsFor(t.last)) : '–';
    if (rec.last.textContent !== text) {
      const before = state.last.get(rec.key);
      rec.last.textContent = text;
      if (t && before != null && t.last !== before) flash(rec.last, t.last > before);
    }
    if (t) state.last.set(rec.key, t.last);

    const pct = t && t.changePct != null ? t.changePct : null;
    const chgText = pct == null ? '–' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
    if (rec.chg.textContent !== chgText) rec.chg.textContent = chgText;
    rec.chg.classList.toggle('up', pct != null && pct >= 0);
    rec.chg.classList.toggle('down', pct != null && pct < 0);

    const volText = t && t.turnover != null ? short(t.turnover) : '–';
    if (rec.vol.textContent !== volText) rec.vol.textContent = volText;
  }
}

/* THE FLASH is an animation, not a class with a timer.
 *
 * A class-and-setTimeout flash leaves colour stuck on any row whose timer is cancelled by a
 * re-render, and needs a forced reflow to restart while it is still running. The animation API
 * restarts cleanly, cannot leak into the row's resting style, and is composited off the main
 * thread. */
function flash(node, up) {
  if (!node.animate) return;
  const css = getComputedStyle(node);
  const tint = css.getPropertyValue(up ? '--buy-hi' : '--sell-hi').trim() || (up ? '#35c46f' : '#e85449');
  const ink = css.color;
  node.animate(
    [{ color: tint }, { color: tint, offset: 0.45 }, { color: ink }],
    { duration: FLASH_MS, easing: 'ease-out' },
  );
}

function redrawSparks() {
  for (const rec of state.cells.values()) drawSpark(rec.spark, state.spark[rec.key]);
}

/* --------------------------------------------------------------- commands */

function open(r) {
  if (state.opts.onOpen) state.opts.onOpen(r);
}

function select(key) {
  state.sel = key;
  for (const rec of state.cells.values()) rec.row.classList.toggle('on', rec.key === key);
}

function remove(key) {
  state.rows = state.rows.filter((x) => rowKey(x) !== key);
  saveWatchlist(state.rows);
  const rec = state.cells.get(key);
  if (rec) rec.row.remove();
  state.cells.delete(key);
  state.last.delete(key);
  order();
}

function addInstrument() {
  if (!state.opts.onAdd) return;
  state.opts.onAdd((row) => {
    if (!row || !state || state.dead) return;
    const key = rowKey(row);
    if (state.rows.some((r) => rowKey(r) === key)) { select(key); return; }
    state.rows.push({ venue: row.venue, symbol: row.symbol, market: row.market });
    saveWatchlist(state.rows);
    build();
    void refresh();
    void loadSparks();
  });
}

function moveToTop(key) {
  const i = state.rows.findIndex((r) => rowKey(r) === key);
  if (i <= 0) return;
  const [r] = state.rows.splice(i, 1);
  state.rows.unshift(r);
  saveWatchlist(state.rows);
  /* Moving a row by hand is a statement about the order, so it leaves any column sort - otherwise
     the row springs back and the command looks broken. */
  if (state.prefs.sort) { state.prefs.sort = null; savePrefs(state.prefs); paintColhead(); }
  order();
}

function rowMenu(x, y, r, key) {
  /* showMenuAt hands the callback the entry's `action` string, not the entry. */
  showMenuAt({ x, y }, [
    { label: `Open ${r.symbol}`, action: 'open' },
    /* The list is the thing someone is working from, so opening an instrument OUT of it should be
       able to leave it standing. A plain click still takes this panel, like every other list here;
       this is the second half of that choice. */
    { label: 'Open in a new tab', action: 'newtab' },
    { label: 'Copy symbol', action: 'copy' },
    { sep: true },
    { label: 'Move to top', action: 'top' },
    { label: 'Remove from list', action: 'remove', tone: 'danger' },
  ], (act) => {
    if (act === 'open') open(r);
    else if (act === 'newtab') { if (state.opts.onOpenInTab) state.opts.onOpenInTab(r); else open(r); }
    else if (act === 'copy') navigator.clipboard?.writeText(r.symbol).catch(() => {});
    else if (act === 'top') moveToTop(key);
    else if (act === 'remove') remove(key);
  });
}

/* Switching, naming and adding lists. Rename and New both ask for a name through the app's own
   ask dialog rather than a native prompt - the same rule the rest of the chrome follows. */
function openListMenu(x, y) {
  const rec = state.lists;
  showMenuAt({ x, y }, [
    { head: 'Lists' },
    ...rec.lists.map((l, i) => ({
      label: `${l.name}  (${l.rows.length})`,
      checked: i === rec.active,
      action: `go:${i}`,
    })),
    { sep: true },
    { label: 'New list…', action: 'new' },
    { label: 'Rename…', action: 'rename' },
    { label: 'Duplicate', action: 'copy' },
    { label: 'Delete this list', action: 'drop', tone: 'danger' },
  ], (picked) => {
    const act = String(picked || '');
    if (act.startsWith('go:')) showList(Number(act.slice(3)));
    else if (act === 'new') {
      askText('New list', 'A name for it', '').then((name) => {
        const n = String(name || '').trim();
        if (!n) return;
        rec.lists.push({ name: n, rows: [] });
        saveLists(rec);
        showList(rec.lists.length - 1);
      });
    } else if (act === 'rename') {
      const cur = rec.lists[rec.active];
      askText('Rename list', 'A name for it', cur.name).then((name) => {
        const n = String(name || '').trim();
        if (!n) return;
        cur.name = n;
        saveLists(rec);
        paintListName();
      });
    } else if (act === 'copy') {
      const cur = rec.lists[rec.active];
      rec.lists.push({ name: `${cur.name} copy`, rows: cur.rows.slice() });
      saveLists(rec);
      showList(rec.lists.length - 1);
    } else if (act === 'drop') {
      const cur = rec.lists[rec.active];
      /* An empty list is nothing to lose, so it goes without a question; one with rows in it is
         somebody's work. And the last list is emptied rather than removed - a watchlist panel
         with no list at all is a state with no way back out of it. */
      const go = () => {
        if (rec.lists.length === 1) rec.lists[0].rows = [];
        else rec.lists.splice(rec.active, 1);
        saveLists(rec);
        showList(Math.min(rec.active, rec.lists.length - 1));
      };
      if (!cur.rows.length) go();
      else askConfirm('Delete list', `Delete "${cur.name}" and its ${cur.rows.length} rows?`)
        .then((yes) => { if (yes) go(); });
    }
  });
}

function paintListName() {
  const rec = state.lists;
  state.listLabel.textContent = (rec.lists[rec.active] || rec.lists[0]).name;
}

/** Show list `i`: the rows change, everything about the panel's own state stays. */
function showList(i) {
  const rec = state.lists;
  rec.active = Math.max(0, Math.min(i, rec.lists.length - 1));
  saveLists(rec);
  state.rows = rec.lists[rec.active].rows.slice();
  state.last.clear();
  state.sel = null;
  paintListName();
  build();
  void loadSparks();
}

function openMenu(x, y) {
  const cols = state.prefs.cols;
  showMenuAt({ x, y }, [
    { head: 'Columns' },
    ...OPTIONAL.map(([id, label]) => ({ label, checked: cols[id] !== false, action: `col:${id}` })),
    { sep: true },
    { label: 'Manual order', checked: !state.prefs.sort, action: 'manual' },
    { sep: true },
    { label: 'Remove every row', action: 'clear', tone: 'danger' },
  ], (act) => {
    if (typeof act === 'string' && act.startsWith('col:')) {
      const id = act.slice(4);
      cols[id] = cols[id] === false;
      savePrefs(state.prefs);
      applyCols();
    } else if (act === 'manual') {
      state.prefs.sort = null;
      savePrefs(state.prefs);
      paintColhead();
      order();
    } else if (act === 'clear') {
      state.rows = [];
      saveWatchlist(state.rows);
      build();
    }
  });
}

/* A column that is off is off in the ROW TEMPLATE, not display:none on its cells: a hidden grid
   cell still holds its track, so the remaining columns would keep the gap where it used to be. */
function applyCols() {
  const c = state.prefs.cols;
  for (const [id] of OPTIONAL) state.wrap.classList.toggle(`no-${id}`, c[id] === false);
  redrawSparks();
}

/* ---------------------------------------------------------------- keyboard */

function onKey(e) {
  const rows = visible();
  if (!rows.length) return;
  const at = rows.findIndex((r) => rowKey(r) === state.sel);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const next = e.key === 'ArrowDown'
      ? Math.min(rows.length - 1, at + 1)
      : Math.max(0, at <= 0 ? 0 : at - 1);
    const key = rowKey(rows[next]);
    select(key);
    state.cells.get(key)?.row.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && at >= 0) {
    e.preventDefault();
    open(rows[at]);
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && at >= 0) {
    e.preventDefault();
    remove(rowKey(rows[at]));
  } else if (e.key === '/') {
    e.preventDefault();
    state.search.focus();
  }
}

/* ------------------------------------------------------------------ drag */

/* DRAG TO REORDER, on pointer events rather than HTML5 drag-and-drop - which paints its own ghost
 * image, cannot be styled, and behaves differently in every browser. A press that never travels
 * four pixels stays a click, so dragging does not steal the row's own job.
 *
 * Only in manual order, and only unfiltered: dragging inside a sorted or filtered list would be
 * asking someone to arrange rows they cannot all see, into an order the next sort discards. */
function startDrag(e, key) {
  if (e.button !== 0 || state.prefs.sort || state.filter) return;
  if (e.target.closest('.wl-del')) return;
  const rec = state.cells.get(key);
  if (!rec) return;
  const from = { x: e.clientX, y: e.clientY };
  let armed = false;

  const move = (ev) => {
    if (!armed) {
      if (Math.abs(ev.clientY - from.y) < 4 && Math.abs(ev.clientX - from.x) < 4) return;
      armed = true;
      rec.row.classList.add('dragging');
      state.wrap.classList.add('wl-dragging');
    }
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    const over = under && under.closest('.wl-row');
    if (!over || over === rec.row || over.classList.contains('wl-colhead')) return;
    const r = over.getBoundingClientRect();
    const after = ev.clientY > r.top + r.height / 2;
    state.body.insertBefore(rec.row, after ? over.nextSibling : over);
  };

  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (!armed) return;
    rec.row.classList.remove('dragging');
    state.wrap.classList.remove('wl-dragging');
    /* The DOM is the order now, so the stored list is read back off it rather than tracked in
       parallel - two records of one order is how they end up disagreeing. */
    const seq = [...state.body.querySelectorAll('.wl-row')].map((n) => n.dataset.key);
    state.rows.sort((a, b) => seq.indexOf(rowKey(a)) - seq.indexOf(rowKey(b)));
    saveWatchlist(state.rows);
    /* A drag is a click that travelled: swallow the click it would otherwise fire. */
    rec.row.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true });
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

/* ------------------------------------------------------------------ data */

async function refresh() {
  if (!state || state.dead) return;
  const mine = state;
  try {
    const r = await fetch('/api/tickers').then((x) => x.json());
    if (mine.dead || state !== mine) return;
    if (!r || !r.tickers) throw new Error('no tickers');
    state.prices = r.tickers;
    state.alias = r.alias || {};
    state.misses = 0;
    state.fetchedAt = Date.now();
    paint();
    /* A sort ON A LIVE COLUMN has to be re-applied when the numbers move, or the list is sorted by
       what the prices were when it was clicked. The name sort never moves, so it never re-runs. */
    if (state.prefs.sort && state.prefs.sort !== 'symbol') order();
    status();
  } catch {
    /* One failed poll keeps the last prices rather than blanking the list - but it SAYS so, which
       is the part that was missing: a frozen watchlist that still looks live is a lie the reader
       cannot see through. */
    if (mine.dead || state !== mine) return;
    state.misses++;
    status();
  }
}

function status() {
  const { dot, footText, misses, fetchedAt } = state;
  const stale = misses >= 2;
  dot.classList.toggle('stale', stale);
  if (!fetchedAt) {
    footText.textContent = misses ? 'Cannot reach the price feed' : 'Connecting';
    return;
  }
  /* UTC, like the status bar and the feed: two clocks on one screen disagreeing by an hour reads
     as a stopped panel rather than as a timezone. */
  const t = new Date(fetchedAt);
  const two = (n) => String(n).padStart(2, '0');
  const hhmmss = `${two(t.getUTCHours())}:${two(t.getUTCMinutes())}:${two(t.getUTCSeconds())}`;
  footText.textContent = stale ? `Stale, last update ${hhmmss} UTC` : `Live, updated ${hhmmss} UTC`;
}

async function loadSparks() {
  if (!state || state.dead || !state.rows.length) return;
  const mine = state;
  const keys = state.rows.map(rowKey).join(',');
  try {
    const r = await fetch(`/api/spark?keys=${encodeURIComponent(keys)}`).then((x) => x.json());
    if (mine.dead || state !== mine || !r || !r.spark) return;
    state.spark = r.spark;
    redrawSparks();
  } catch { /* the column simply stays empty until the next attempt */ }
}

export function closeWatchlist() {
  if (!state) return;
  state.dead = true;
  clearInterval(state.timer);
  clearInterval(state.sparkTimer);
  if (state.ro) state.ro.disconnect();
  state.wrap.remove();
  state = null;
}
