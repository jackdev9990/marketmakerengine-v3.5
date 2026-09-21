/* WATCHLIST: the instruments someone is actually watching, priced, in one cell.
 *
 * The split grid makes this worth building. A watchlist inside a chart would be a sidebar nobody
 * has room for; a watchlist that IS a panel is the thing you put in the corner cell and glance at
 * while the other three cells do the work - and clicking a row turns the chart panel to that
 * instrument, which is the only reason a watchlist exists.
 *
 * WHAT A WATCHLIST IS READ FOR, and why this one is shaped the way it is. It is not read: it is
 * GLANCED at, several times a minute, for one of three answers - what is this at, which way is it
 * going, and how far. Everything here follows from that.
 *
 *   THE MARK BEFORE THE NAME. Ten rows of grey capitals is a wall - BTCUSD, BTCUSDC and BNBUSDT
 *   differ by two characters, so the eye has to READ each one. The asset's own mark is recognised
 *   before the name is, which is the whole job of a first column. The art is the venue's, never
 *   drawn here (server/logos.ts), and an asset with no art keeps its initials in a box - a real
 *   answer, since DXY has no coin logo because it is not a coin.
 *
 *   THE DIGITS THAT MOVED SAY SO. A price that ticks with no mark on it makes the reader diff two
 *   numbers in their head, and a whole cell that flashes says "something changed" without saying
 *   what. So the price is written as two pieces - the digits that did not change, and the ones that
 *   did - and only the second is tinted with the direction, fading back to ink over a second. On a
 *   still screen this reads as a column of prices where the ones that just moved are lit at the
 *   tail, which is what every professional terminal does and what nothing else conveys as fast.
 *
 *   THE PRECISION IS THE VENUE'S. Two places above a dollar and four below is a rule of thumb that
 *   is wrong about nearly everything: Bybit steps BTCUSD in halves and SOLUSDT in thousandths. The
 *   server reads the venue's own published step (`dp` on a ticker), so a column never prints a
 *   digit that cannot move nor rounds away one that moves all day.
 *
 *   SECTIONS, BECAUSE ONE COLUMN OF TWENTY IS NOT HOW ANYONE WATCHES. Majors, the three alts being
 *   traded today, and the pile kept around from last week are three different kinds of attention,
 *   and a flat list makes them one. A section is a row you can fold, and folding is the point: the
 *   rows you are not using this hour go away without leaving the list.
 *
 * FOUR THINGS THE FIRST VERSION GOT WRONG, kept here because they are all the same fix.
 *
 *   1. IT REBUILT ITSELF EVERY POLL.  `body.innerHTML = ''` every five seconds: hover died
 *      mid-hover, keyboard focus was thrown away, a half-finished scroll jumped back. Rows are
 *      built ONCE and their cells written in place, so the only thing that changes when a price
 *      changes is that price.
 *   2. IT SHOWED STATE, NOT CHANGE.  See the digits, above.
 *   3. IT HAD NO SHAPE.  -1.63% is the size of a move and says nothing about how it happened. The
 *      24-hour line is still here, as a column that can be turned on.
 *   4. ITS COLUMNS DID NOT LINE UP.  Not a layout mistake - a COLLISION: the web directory owns
 *      `.wl-row` too, later in the same stylesheet, and its flex rule beat this table's. The
 *      classes here are `wl-` and the directory's are `wd-`, so neither can reach the other. The
 *      rules now live in web/watchlist.css rather than in the middle of the panel sheet.
 *
 * The list is per browser, not per tab: a watchlist that reset when you opened a second one would
 * be a list of nothing. It seeds from the majors this install already has data for, because an
 * empty watchlist is a worse first impression than a wrong one.
 */
import { lucide } from './icons.js';
import { listState } from './list-states.js';
import { showMenuAt } from './menu.js';
import { askText, askConfirm } from './ask.js';
import { full, short, snapTextOn } from './draw.js';
import { setTicker, assetOf } from './ticker.js';
import { hasArt, wantArt, retryArt, artUrl, forgetArt, onArt } from './logo-cache.js';
import { PHONE } from './device.js';
import { pulse, armHapticClose } from './haptics.js';

const LISTS_KEY = 'orderflow.watchlists.v1';
/* The single list this feature shipped with. Read once, wrapped as the first named list, and then
   left alone - deleting it would take somebody's list with it if they ever open an older build. */
const LEGACY_KEY = 'orderflow.watchlist.v1';
/* v2 because the columns changed names and defaults: `chg` is the move in PRICE now and `pct` is
   the percentage, and the line and turnover start folded. Reading a v1 record would have shown
   somebody a column of percentages under a heading that says price. */
const PREF_KEY = 'orderflow.watchlistPrefs.v2';
const POLL_MS = 2000;
const SPARK_MS = 5 * 60_000;
/* How long a moved digit stays lit. Long enough to catch out of the corner of the eye at a glance,
   short enough that a fast market is not a column of permanently coloured numbers. */
const TINT_MS = 1100;
/* The art arrives after the prices do - see server/logos.ts on why that is deliberate - so the
   rows that had none ask again, a few times, and then stop. */
const LOGO_MS = 5000;
const LOGO_TRIES = 12;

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
  ['chg', 'Change'],
  ['pct', 'Change %'],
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
 *
 * A row is an instrument - { venue, symbol, market } - or a SECTION, { sec: <id>, name }. Sections
 * are positional: a section owns the rows between it and the next one, which is why moving one is
 * a move rather than a re-parenting, and why a list with no sections is exactly the list this
 * feature shipped with.
 */
function normaliseRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r) => r && ((r.venue && r.symbol) || (r.sec && typeof r.sec === 'string')));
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
  return (rec.lists[rec.active] || rec.lists[0]).rows.filter((r) => !r.sec).slice();
}

function saveWatchlist(rows) {
  const rec = state ? state.lists : loadLists();
  const list = rec.lists[rec.active] || rec.lists[0];
  list.rows = rows.slice();
  saveLists(rec);
}

/* Sort, which columns are on, and which sections are folded survive the session the same way the
   list does: a preference someone set once and had reset on every reload would read as a bug. */
function loadPrefs() {
  const base = {
    sort: null,
    dir: 1,
    /* The default is the shape of the thing this is modelled on: name, price, move, move percent -
       and the two columns that make a wide panel a desk instead of a price list: the day's line
       and its turnover. In a corner cell they are the first folded (the narrow rules in the
       sheet), which is the arrangement the old default was protecting. */
    cols: { chg: true, pct: true, spark: true, turnover: true },
    folded: [],
  };
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        ...base,
        ...raw,
        cols: { ...base.cols, ...(raw.cols || {}) },
        folded: Array.isArray(raw.folded) ? raw.folded : [],
      };
    }
  } catch { /* corrupt prefs are the defaults */ }
  return base;
}

function savePrefs(p) {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...p, folded: [...state.folded] })); }
  catch { /* session only */ }
}

/* A SYMBOL IS NOT UNIQUE WITHIN A VENUE: Bybit lists BTCUSD as an inverse perpetual and as a spot
   pair, and reading the price by name alone gave whichever the server happened to index last -
   the perp's row wearing spot's turnover, $21k against $248M. The market qualifies the lookup,
   and the alias only answers for a row that never recorded one. */
const rowKey = (r) => (r.sec ? `sec:${r.sec}` : `${r.venue}:${r.market || '?'}:${r.symbol}`);

/** Ids only have to be unique within one browser's stored record. */
const newSecId = () => `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

/* Decimals when the server has not said. It answers `dp` per instrument from the venue's own price
   step; this is the fallback for a row whose price has not arrived from that path yet. */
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
  if (!cv) return;
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (!w || !h) return;                       // a folded column has no box to draw in
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  /* Text on the device grid - see snapTextOn. Every row's price changes on a tick, so this list
     is redrawn constantly and any softness in it is on screen permanently. */
  const ctx = snapTextOn(cv.getContext('2d'));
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
/* The row whose delete plate is showing - one at a time, like every list that does this. A
   second slide closes the first; a tap anywhere else on the row closes its own. */
let swiped = null;
const SWIPE_W = 72;

const shutSwipe = (row) => {
  row.classList.remove('swiped');
  const i = row.querySelector('.wl-in');
  if (i) i.style.transform = '';
  if (swiped === row) swiped = null;
};

/* SWIPE-TO-DELETE, one finger: a horizontal slide pulls the row's contents left over its
 * delete plate; vertical motion means "scroll" and stays the list's own. The gesture is not
 * claimed until the finger has said which way it means. (Reorder moved back to the grip - see
 * wireDrag: the owner found the old grip drag smoother than the 400ms hold, and the hold is
 * gone with it.) */
function attachSwipe(row, inner) {
  let from = null;
  let swiping = false;
  let dx = 0;
  let wasOpen = false;   /* did this gesture begin on an already-open plate? */
  /* ONE GESTURE, TWO MOUTHS. Chrome hands a touch's moves to the scroll machine and stops
     sending pointermove - which used to kill a swipe mid-slide and spring the row back while
     the finger was still down (the glitchy slide). So on a touch the gesture is read from the
     vetoed touchmove listener - the one mouth Chrome cannot silence - and pointermove keeps
     feeding mouse and pen. Both mouths write into the same state, one verdict per gesture. */
  const elect = (ddx, ddy) => {
    if (Math.abs(ddx) < 8 && Math.abs(ddy) < 8) return null;
    if (Math.abs(ddx) <= Math.abs(ddy)) return 'scroll';
    return 'swipe';
  };
  const beginSwipe = () => {
    swiping = true;
    row.classList.add('swiping');
    if (swiped && swiped !== row) shutSwipe(swiped);
  };
  const swipeTo = (x) => {
    const raw = (swiped === row ? -SWIPE_W : 0) + (x - from.x);
    /* iOS RUBBER-BAND: past either edge the row keeps following the finger, with resistance -
       a hard clamp reads as the row hitting a wall (the cheap feel); resistance reads as elastic. */
    dx = raw < -SWIPE_W ? -SWIPE_W + (raw + SWIPE_W) * 0.15
      : raw > 0 ? raw * 0.15
      : raw;
    inner.style.transform = `translateX(${dx}px)`;
  };
  const onMove = (x, y) => {
    if (from == null) return;
    if (!swiping) {
      const verdict = elect(x - from.x, y - from.y);
      if (verdict == null) return;
      if (verdict === 'scroll') { from = null; inner.style.transition = ''; stopTouch(); return; }
      beginSwipe();
    }
    swipeTo(x);
  };
  const stopTouch = () => row.removeEventListener('touchmove', onTouchMove);

  /* Attached at pointerdown, removed when the gesture ends. It runs the swipe on a touch. */
  const onTouchMove = (ev) => {
    if (from == null) return;
    const t = ev.touches[0];
    if (!t) return;
    if (swiping) {
      /* the veto is the point: with it Chrome keeps its hands off the touch mid-slide */
      if (ev.cancelable) ev.preventDefault();
      swipeTo(t.clientX);
    } else {
      onMove(t.clientX, t.clientY);
    }
  };

  row.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.wl-del')) return;
    from = { x: e.clientX, y: e.clientY };
    dx = swiped === row ? -SWIPE_W : 0;
    wasOpen = swiped === row;
    inner.style.transition = 'none';
    row.addEventListener('touchmove', onTouchMove, { passive: false });
  });
  row.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;   /* the touchmove mouth owns touch */
    onMove(e.clientX, e.clientY);
  });
  const finish = () => {
    if (from == null) return;
    from = null;
    stopTouch();
    inner.style.transition = '';
    if (!swiping) return;
    swiping = false;
    row.classList.remove('swiping');
    const open = dx < -SWIPE_W / 2;
    /* THE OPEN TICK: the plate snapping open gets a short buzz (Android; iOS's tab haptics only
       fire from the switch trick, which the trash itself carries) - the finger feels the latch. */
    if (open && !wasOpen) pulse(12);
    inner.style.transform = open ? `translateX(${-SWIPE_W}px)` : '';
    row.classList.toggle('swiped', open);
    swiped = open ? row : null;
  };
  row.addEventListener('pointerup', finish);
  row.addEventListener('pointercancel', finish);
  /* Belt over braces: if the pointer pair is never delivered (a claimed touch on an old webview),
     the touch's own end still snaps the row. finish() is guarded - a plain tap falls through. */
  row.addEventListener('touchend', finish);
  row.addEventListener('touchcancel', finish);
}

/**
 * @param {HTMLElement} host
 * @param {object} opts { onBack, onOpen(row), onOpenInTab(row), onAdd(cb) }
 *        onAdd opens the instrument picker; onOpenInTab is optional and falls back to onOpen.
 */
export function renderWatchlist(host, opts) {
  if (PHONE) return renderWatchlistPhone(host, opts);
  closeWatchlist();
  const wrap = el('div', 'wl');
  const lists = loadLists();
  const prefs = loadPrefs();
  state = {
    wrap,
    lists,
    rows: (lists.lists[lists.active] || lists.lists[0]).rows.slice(),
    prefs,
    opts,
    prices: {},
    alias: {},
    spark: {},
    offArt: null,         // the page-wide art cache's callback, released on close
    logoTries: 0,
    folded: new Set(prefs.folded),
    last: new Map(),      // key -> the price the row is currently showing, for the tint
    cells: new Map(),     // key -> the row's nodes, so a poll writes instead of rebuilding
    filter: '',
    sel: null,
    misses: 0,
    fetchedAt: 0,
    timer: null,
    sparkTimer: null,
    logoTimer: null,
    dead: false,
  };

  /* ------------------------------------------------------------------ head */
  /* `panel-head` marks this as the panel's title bar: when the view is a cell in the shell's
     grid it boots bare, with no tab strip, so its header is the handle someone drags to move
     it. One class, so the page arms whichever view it mounted - see armPanelHandle. */
  const head = el('div', 'wl-head panel-head');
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

  /* Three controls, at the right, in the order every list of this kind puts them: add a row,
     choose the columns, everything else. The head carried a filter field before, permanently, for
     a list that is usually four rows long - see the note on `startFilter`. */
  const tools = el('div', 'wl-tools');
  const add = el('button', 'wl-tool');
  add.type = 'button';
  add.title = 'Add an instrument';
  add.setAttribute('aria-label', 'Add an instrument');
  add.appendChild(lucide('plus', 15));
  add.addEventListener('click', () => addInstrument());
  tools.appendChild(add);

  const colsBtn = el('button', 'wl-tool');
  colsBtn.type = 'button';
  colsBtn.title = 'Columns';
  colsBtn.setAttribute('aria-label', 'Columns');
  colsBtn.appendChild(lucide('sliders', 15));
  colsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = colsBtn.getBoundingClientRect();
    openColumnMenu(r.right, r.bottom + 4);
  });
  tools.appendChild(colsBtn);

  const more = el('button', 'wl-tool');
  more.type = 'button';
  more.title = 'Find, sections and the rest';
  more.setAttribute('aria-label', 'More');
  more.appendChild(lucide('ellipsis', 15));
  more.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = more.getBoundingClientRect();
    openMenu(r.right, r.bottom + 4);
  });
  tools.appendChild(more);
  head.appendChild(tools);
  wrap.appendChild(head);

  /* THE FILTER IS NOT FURNITURE. It was a field standing in the head at all times, on a panel
     whose list is four rows long on a fresh install and twenty at its widest - a control that is
     wrong more often than it is right, taking width from the name of the list. It appears when it
     is wanted: `/`, or a letter typed at the list, or Find in the menu. */
  const finder = el('div', 'wl-find');
  const search = el('input', 'wl-search');
  search.type = 'search';
  search.placeholder = 'Filter this list';
  search.spellcheck = false;
  search.setAttribute('aria-label', 'Filter the watchlist');
  search.addEventListener('input', () => {
    state.filter = search.value.trim().toLowerCase();
    order();
  });
  /* The chart's shortcut layer listens on the document, so a key typed in here would also arm a
     drawing tool. It stops at the field. */
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') endFilter();
    else if (e.key === 'Enter') { e.preventDefault(); state.body.focus(); }
    e.stopPropagation();
  });
  const clear = el('button', 'wl-findx');
  clear.type = 'button';
  clear.title = 'Clear the filter';
  clear.setAttribute('aria-label', 'Clear the filter');
  clear.appendChild(lucide('x', 13));
  clear.addEventListener('click', () => endFilter());
  finder.append(search, clear);
  wrap.appendChild(finder);
  state.finder = finder;
  state.search = search;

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
     turnover nobody can read. The line goes first, then turnover, then the move in price; the
     price and the percentage never go. */
  state.ro = new ResizeObserver(() => {
    const w = wrap.clientWidth;
    wrap.classList.toggle('narrow', w < 430);
    wrap.classList.toggle('tiny', w < 340);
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
  loadLogos();
  state.timer = setInterval(refresh, POLL_MS);
  state.sparkTimer = setInterval(() => void loadSparks(), SPARK_MS);
  state.logoTimer = setInterval(() => loadLogos(true), LOGO_MS);
  /* Art confirmed by any other view on this page - a feed printing a market this list holds -
     is this list's news too. */
  state.offArt = onArt(paintLogos);
}

/* ------------------------------------------------------------------- rows */

function tickerFor(r) {
  const { prices, alias } = state;
  const exact = r.market ? prices[`${r.venue}:${r.market}:${r.symbol}`] : null;
  if (exact) return exact;
  const a = alias[`${r.venue}:${r.symbol}`];
  return a ? prices[a] : null;
}

const instruments = () => state.rows.filter((r) => !r.sec);

/** The list as it is shown: sections folded, then the filter, then the chosen sort. */
function visible() {
  const { rows, filter, prefs } = state;

  /* A SORT OR A FILTER IS NOT THE LIST'S OWN ARRANGEMENT, so the sections step aside while one is
     on. Keeping them would mean headings standing over rows that no longer belong under them -
     a heading that lies is worse than no heading. */
  if (filter || prefs.sort) {
    let out = rows.filter((r) => !r.sec);
    if (filter) out = out.filter((r) => `${r.symbol} ${r.venue}`.toLowerCase().includes(filter));
    if (!prefs.sort) return out;

    const dir = prefs.dir;
    const val = (r) => {
      if (prefs.sort === 'symbol') return r.symbol.toLowerCase();
      const t = tickerFor(r);
      if (!t) return null;
      if (prefs.sort === 'last') return t.last;
      if (prefs.sort === 'chg') return t.change;
      if (prefs.sort === 'pct') return t.changePct;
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

  const out = [];
  let folded = false;
  for (const r of rows) {
    if (r.sec) { folded = state.folded.has(r.sec); out.push(r); continue; }
    if (!folded) out.push(r);
  }
  return out;
}

/** How many instruments a section owns, which is what its row says while it is folded. */
function sectionSize(id) {
  const { rows } = state;
  let at = rows.findIndex((r) => r.sec === id);
  if (at < 0) return 0;
  let n = 0;
  for (at += 1; at < rows.length && !rows[at].sec; at++) n++;
  return n;
}

const COLUMNS = [
  ['symbol', 'Symbol', 'wl-sym'],
  ['last', 'Last', 'wl-last'],
  ['chg', 'Chg', 'wl-chg'],
  ['pct', 'Chg%', 'wl-pct'],
  [null, '', 'wl-spark'],
  ['turnover', 'Turnover', 'wl-vol'],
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

/* THE MARK. The venue's own art where it exists, the ticker's initials in a box where it does not.
 *
 * The box is only drawn for the initials. A coin's mark is already a shape - almost always a disc -
 * and setting one inside a bordered square is the sort of double container that reads as a
 * template rather than as a table. */
function markFor(base) {
  const mark = el('span', 'wl-mark');
  mark.appendChild(el('span', 'wl-initials', assetOf(base).slice(0, 2)));
  return mark;
}

/** Build every row once. Data lands in these nodes; nothing here runs on a poll. */
function build() {
  const { body } = state;
  body.innerHTML = '';
  swiped = null;
  state.cells.clear();

  /* THE VENUE IS ONLY NAMED WHEN IT DISAMBIGUATES. A row that says BTCUSD and a row that says
     BTCUSD are two different instruments if one is Bybit's inverse perp and the other is
     Hyperliquid's - and are the same name twice if they are not both in the list. So the tag
     appears exactly where it answers a question, and the full description is on the row's title
     either way. */
  const seen = new Map();
  for (const r of instruments()) seen.set(r.symbol, (seen.get(r.symbol) || 0) + 1);

  for (const r of state.rows) {
    if (r.sec) { body.appendChild(buildSection(r)); continue; }
    const key = rowKey(r);
    const row = el('div', 'wl-row');
    row.dataset.key = key;
    row.tabIndex = -1;
    row.title = `${r.symbol} on ${r.venue}${r.market ? ` (${r.market})` : ''}`;

    /* THE SWIPE REVEALS THE DELETE. The row's contents slide left inside an overflow-hidden row
       and a delete plate waits underneath at the right edge - the grammar every list on a phone
       speaks, and the delete this panel otherwise offered only through a context menu a finger
       cannot reach. `startDrag` arbitrates: a horizontal gesture slides, a vertical one reorders. */
    const inner = el('div', 'wl-in');
    const del = el('button', 'wl-del');
    del.type = 'button';
    del.setAttribute('aria-label', `Delete ${r.symbol}`);
    del.appendChild(lucide('trash', 15));
    del.appendChild(el('span', 'wl-del-label', 'Delete'));
    del.addEventListener('click', (ev) => {
      ev.stopPropagation();
      /* A delete gets the same receipt a close gets - the finger's confirmation that the row
         is gone rather than a tap that missed. */
      pulse(18);
      if (swiped === row) swiped = null;
      remove(key);
    });
    row.append(del, inner);

    const base = baseOf(r.symbol);
    const sym = el('span', 'wl-sym');
    const mark = markFor(base);
    sym.appendChild(mark);
    /* The same instrument name the toolbar and the picker say, set the same way - the asset in
       full ink, the settlement half a step back (lib/ticker.js). A column of BTCUSD, BTCUSDC and
       BNBUSDT at one weight is one texture; given the join, it is three names. */
    sym.appendChild(setTicker(el('span', 'wl-name'), r.symbol, base));
    if ((seen.get(r.symbol) || 0) > 1) sym.appendChild(el('span', 'wl-venue', r.venue));
    inner.appendChild(sym);

    const last = el('span', 'wl-last', '–');
    inner.appendChild(last);
    const chg = el('span', 'wl-chg', '–');
    inner.appendChild(chg);
    const pct = el('span', 'wl-pct', '–');
    inner.appendChild(pct);

    const sparkCell = el('span', 'wl-spark');
    const cv = document.createElement('canvas');
    sparkCell.appendChild(cv);
    inner.appendChild(sparkCell);

    const vol = el('span', 'wl-vol', '–');
    inner.appendChild(vol);

    row.addEventListener('click', () => {
      /* A tap on an opened row closes it rather than trading instruments - the plate is in the
         way of the thing the tap meant, so the first tap puts it away. */
      if (swiped === row) {
        inner.style.transform = '';
        row.classList.remove('swiped');
        swiped = null;
        return;
      }
      select(key);
      open(r);
    });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      select(key);
      rowMenu(e.clientX, e.clientY, r, key);
    });
    row.addEventListener('pointerdown', (e) => startDrag(e, key));

    body.appendChild(row);
    state.cells.set(key, { key, row, base, last, chg, pct, vol, spark: cv, mark, art: false, text: null });
  }
  order();
  paint();
  paintLogos();
  redrawSparks();
}

/* A SECTION IS A ROW, not a container. Nesting the instruments inside a wrapper would mean the
   drag that reorders the list has to move rows between parents, and a list whose grouping is
   positional cannot then be dragged into a state its own record cannot describe. */
function buildSection(r) {
  const key = rowKey(r);
  const row = el('div', 'wl-row wl-sec');
  row.dataset.key = key;
  row.tabIndex = -1;
  const fold = lucide('chevronDown', 13);
  fold.classList.add('wl-fold');
  row.appendChild(fold);
  const name = el('span', 'wl-secname', r.name || '');
  row.appendChild(name);
  const count = el('span', 'wl-seccount', '');
  row.appendChild(count);
  row.addEventListener('click', () => toggleSection(r.sec));
  row.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    sectionMenu(e.clientX, e.clientY, r);
  });
  row.addEventListener('pointerdown', (e) => startDrag(e, key));
  state.cells.set(key, { key, row, sec: r.sec, name, count });
  return row;
}

function toggleSection(id) {
  if (state.folded.has(id)) state.folded.delete(id);
  else state.folded.add(id);
  savePrefs(state.prefs);
  order();
}

/* Reorder in place. The nodes already exist, so a sort is a move rather than a rebuild - which is
   what keeps the hover, the focus and any tint mid-flight through it. */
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
    if (rec.sec) {
      const folded = state.folded.has(rec.sec);
      rec.row.classList.toggle('folded', folded);
      const n = sectionSize(rec.sec);
      rec.count.textContent = folded && n ? String(n) : '';
    }
    const at = prev ? prev.nextSibling : body.firstChild;
    if (at !== rec.row) body.insertBefore(rec.row, at);
    prev = rec.row;
  }
  for (const rec of cells.values()) if (!shown.has(rec.key)) rec.row.hidden = true;

  const total = instruments().length;
  const n = want.filter((r) => !r.sec).length;
  state.count.textContent = total ? (state.filter ? `${n} of ${total}` : String(total)) : '';
  emptyState(n);
}

function emptyState(n) {
  const { body } = state;
  const msg = body.querySelector('.lstate');
  if (n) { if (msg) msg.remove(); return; }
  const name = (state.lists.lists[state.lists.active] || {}).name || 'this list';
  const text = instruments().length
    ? `Nothing matches "${state.search.value.trim()}".`
    : `Nothing on ${name}. Add an instrument to start it.`;
  if (msg) { msg.querySelector('.lstate-msg').textContent = text; return; }
  body.appendChild(listState({ icon: 'search', message: text }));
}

/** Write the current prices into the rows that are already on screen. */
function paint() {
  const byKey = new Map(instruments().map((r) => [rowKey(r), r]));
  for (const rec of state.cells.values()) {
    const r = byKey.get(rec.key);
    if (!r) continue;
    const t = tickerFor(r);
    const dp = t ? (Number.isInteger(t.dp) ? t.dp : decimalsFor(t.last)) : 2;

    /* A price that has not arrived prints a dash, never a zero. A watchlist showing 0.00 for an
       instrument that is trading is the one failure mode that is worse than showing nothing. */
    const text = t ? full(t.last, dp) : '–';
    const before = state.last.get(rec.key);
    const dir = t && before != null && t.last !== before ? (t.last > before ? 1 : -1) : 0;
    writePrice(rec, text, dir);
    if (t) state.last.set(rec.key, t.last);

    const chgText = t && t.change != null ? full(t.change, dp) : '–';
    if (rec.chg.textContent !== chgText) rec.chg.textContent = chgText;
    tone(rec.chg, t ? t.change : null);

    const pct = t && t.changePct != null ? t.changePct : null;
    const pctText = pct == null ? '–' : `${pct.toFixed(2)}%`;
    if (rec.pct.textContent !== pctText) rec.pct.textContent = pctText;
    tone(rec.pct, pct);

    const volText = t && t.turnover != null ? short(t.turnover) : '–';
    if (rec.vol.textContent !== volText) rec.vol.textContent = volText;
  }
}

/* Zero is neither. A market that has not moved printing green because 0 >= 0 is a small lie the
   eye believes, and there are always two or three of them on a list of twenty. */
function tone(node, v) {
  node.classList.toggle('up', v != null && v > 0);
  node.classList.toggle('down', v != null && v < 0);
}

/* THE DIGITS THAT MOVED.
 *
 * The price is split at the first character that differs from the price this row was already
 * showing, and only the tail is tinted - so 77,577.6 becoming 77,577.9 lights one digit, and
 * 98.867 becoming 97.204 lights the number. That is the difference between "something changed
 * here" and "this is how far it moved", read without a number being compared to anything.
 *
 * The tint is an ANIMATION, not a class with a timer. A class-and-setTimeout leaves colour stuck
 * on any row whose timer is cancelled by a re-render and needs a forced reflow to restart while it
 * is still running; the animation API restarts cleanly, cannot leak into the row's resting style,
 * and is composited off the main thread.
 */
function writePrice(rec, text, dir) {
  if (rec.text === text) return;
  const prev = rec.text;
  rec.text = text;

  if (!dir || prev == null || !rec.last.animate) { rec.last.textContent = text; return; }

  /* A price that gained or lost a digit did not change "from here on" - the whole number is new,
     and pretending otherwise would light an arbitrary tail. */
  let cut = 0;
  if (prev.length === text.length) {
    while (cut < text.length && prev[cut] === text[cut]) cut++;
  }
  rec.last.textContent = '';
  if (cut > 0) rec.last.appendChild(document.createTextNode(text.slice(0, cut)));
  const tail = el('span', 'wl-tick', text.slice(cut));
  rec.last.appendChild(tail);

  const css = getComputedStyle(rec.last);
  const tint = css.getPropertyValue(dir > 0 ? '--buy-hi' : '--sell-hi').trim() || (dir > 0 ? '#35c46f' : '#e85449');
  tail.animate(
    [{ color: tint }, { color: tint, offset: 0.3 }, { color: css.color }],
    { duration: TINT_MS, easing: 'ease-out' },
  );
}

function redrawSparks() {
  for (const rec of state.cells.values()) if (rec.spark) drawSpark(rec.spark, state.spark[rec.key]);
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
    /* Into the section the selection is standing in, not always at the end: adding a row while
       looking at a group and finding it eleven rows below is the list ignoring where you were. */
    const at = insertPoint();
    state.rows.splice(at, 0, { venue: row.venue, symbol: row.symbol, market: row.market });
    saveWatchlist(state.rows);
    build();
    select(key);
    void refresh();
    void loadSparks();
    loadLogos();
  });
}

/** The end of the section the selected row sits in, or the end of the list. */
function insertPoint() {
  const { rows, sel } = state;
  const at = sel ? rows.findIndex((r) => rowKey(r) === sel) : -1;
  if (at < 0) return rows.length;
  let i = at + 1;
  while (i < rows.length && !rows[i].sec) i++;
  return i;
}

function addSection() {
  askText('New section', 'A name for it', '').then((name) => {
    const n = String(name || '').trim();
    if (!n || !state || state.dead) return;
    const rec = { sec: newSecId(), name: n };
    state.rows.splice(insertPoint(), 0, rec);
    saveWatchlist(state.rows);
    build();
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
  build();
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
    { label: 'Add a section here', action: 'section' },
    { label: 'Remove from list', action: 'remove', tone: 'danger' },
  ], (act) => {
    if (act === 'open') open(r);
    else if (act === 'newtab') { if (state.opts.onOpenInTab) state.opts.onOpenInTab(r); else open(r); }
    else if (act === 'copy') navigator.clipboard?.writeText(r.symbol).catch(() => {});
    else if (act === 'top') moveToTop(key);
    else if (act === 'section') addSection();
    else if (act === 'remove') remove(key);
  });
}

function sectionMenu(x, y, r) {
  showMenuAt({ x, y }, [
    { label: state.folded.has(r.sec) ? 'Unfold' : 'Fold', action: 'fold' },
    { label: 'Rename…', action: 'rename' },
    { sep: true },
    /* Removing the heading leaves its rows exactly where they are - they join the section above,
       which is what positional grouping means. Anything else would be a delete wearing the word
       "remove". */
    { label: 'Remove this section', action: 'drop', tone: 'danger' },
  ], (act) => {
    if (act === 'fold') toggleSection(r.sec);
    else if (act === 'rename') {
      askText('Rename section', 'A name for it', r.name || '').then((name) => {
        const n = String(name || '').trim();
        if (!n || !state || state.dead) return;
        r.name = n;
        saveWatchlist(state.rows);
        const rec = state.cells.get(rowKey(r));
        if (rec) rec.name.textContent = n;
      });
    } else if (act === 'drop') {
      state.folded.delete(r.sec);
      remove(rowKey(r));
      savePrefs(state.prefs);
    }
  });
}

/* Switching, naming and adding lists. Rename and New both ask for a name through the app's own
   ask dialog rather than a native prompt - the same rule the rest of the chrome follows. */
function openListMenu(x, y) {
  const rec = state.lists;
  showMenuAt({ x, y }, [
    { head: 'Lists' },
    ...rec.lists.map((l, i) => ({
      label: `${l.name}  (${l.rows.filter((r) => !r.sec).length})`,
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
  loadLogos();
}

function openColumnMenu(x, y) {
  const cols = state.prefs.cols;
  showMenuAt({ x, y }, [
    { head: 'Columns' },
    ...OPTIONAL.map(([id, label]) => ({ label, checked: cols[id] !== false, action: `col:${id}` })),
  ], (act) => {
    if (typeof act === 'string' && act.startsWith('col:')) {
      const id = act.slice(4);
      cols[id] = cols[id] === false;
      savePrefs(state.prefs);
      applyCols();
    }
  });
}

function openMenu(x, y) {
  showMenuAt({ x, y }, [
    { label: 'Find in this list', action: 'find' },
    { label: 'Add a section', action: 'section' },
    { sep: true },
    { label: 'Manual order', checked: !state.prefs.sort, action: 'manual' },
    { sep: true },
    { label: 'Remove every row', action: 'clear', tone: 'danger' },
  ], (act) => {
    if (act === 'find') startFilter();
    else if (act === 'section') addSection();
    else if (act === 'manual') {
      state.prefs.sort = null;
      savePrefs(state.prefs);
      paintColhead();
      order();
    } else if (act === 'clear') {
      state.rows = [];
      state.folded.clear();
      saveWatchlist(state.rows);
      savePrefs(state.prefs);
      build();
    }
  });
}

function startFilter(seed) {
  state.wrap.classList.add('finding');
  if (seed) state.search.value = seed;
  state.filter = state.search.value.trim().toLowerCase();
  state.search.focus();
  /* At the end of what was typed, not selecting it: the first letter came from the list, and a
     second letter must extend it rather than replace it. */
  const n = state.search.value.length;
  state.search.setSelectionRange(n, n);
  order();
}

function endFilter() {
  state.search.value = '';
  state.filter = '';
  state.wrap.classList.remove('finding');
  order();
  state.body.focus();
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
  const rows = visible().filter((r) => !r.sec);
  if (e.key === '/') { e.preventDefault(); startFilter(); return; }
  /* A letter typed AT a list is a search everywhere else in this trade, and it is the reason the
     filter can afford not to be standing on screen at all times. */
  if (e.key.length === 1 && /[a-z0-9]/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    startFilter(e.key);
    return;
  }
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
  /* The delete plate is a button, not a handle - a press on it must not slide the row away
     from under the very tap that means "delete". */
  if (e.target.closest('.wl-del')) return;
  const rec = state.cells.get(key);
  if (!rec) return;
  const row = rec.row;
  const inner = row.querySelector('.wl-in');
  const from = { x: e.clientX, y: e.clientY };
  /* Swipe and reorder share one finger, so the gesture's DIRECTION elects the mode: horizontal
     slides the row over its delete plate, vertical lifts it into the reorder flow. Until one
     wins, nothing has been decided - a tap stays a tap. */
  let mode = null;
  let dx = 0;
  const base = swiped === row ? SWIPE_W : 0;

  const shut = (r) => {
    r.classList.remove('swiped');
    const i = r.querySelector('.wl-in');
    if (i) i.style.transform = '';
  };

  const move = (ev) => {
    const dxT = ev.clientX - from.x;
    const dyT = ev.clientY - from.y;
    if (!mode) {
      if (Math.abs(dxT) < 8 && Math.abs(dyT) < 4) return;
      if (Math.abs(dxT) > Math.abs(dyT) * 1.2 && inner) {
        mode = 'swipe';
        if (swiped && swiped !== row) shut(swiped);
        row.classList.add('swiping');
      } else if (Math.abs(dyT) >= 4 || !inner) {
        mode = 'reorder';
        /* A FOLDED SECTION CANNOT BE DRAGGED FOLDED. Its rows are off screen and positional, so
           moving the heading alone would leave them behind under whatever heading they landed
           under - the one arrangement the record cannot describe. It opens, then it moves. */
        if (rec.sec && state.folded.has(rec.sec)) toggleSection(rec.sec);
        row.classList.add('dragging');
        state.wrap.classList.add('wl-dragging');
      } else return;
    }
    if (mode === 'swipe') {
      dx = Math.max(-SWIPE_W, Math.min(0, base + dxT));
      inner.style.transform = `translateX(${dx}px)`;
      return;
    }
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    const over = under && under.closest('.wl-row');
    if (!over || over === row || over.classList.contains('wl-colhead')) return;
    const r = over.getBoundingClientRect();
    const after = ev.clientY > r.top + r.height / 2;
    state.body.insertBefore(row, after ? over.nextSibling : over);
  };

  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    if (mode === 'swipe') {
      row.classList.remove('swiping');
      const open = dx < -SWIPE_W / 2;
      inner.style.transform = open ? `translateX(${-SWIPE_W}px)` : '';
      row.classList.toggle('swiped', open);
      swiped = open ? row : null;
      /* A swipe is a click that travelled: swallow the click it would otherwise fire. */
      row.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true });
      return;
    }
    if (mode !== 'reorder') { if (swiped && swiped !== row) shut(swiped); return; }
    row.classList.remove('dragging');
    state.wrap.classList.remove('wl-dragging');
    /* The DOM is the order now, so the stored list is read back off it rather than tracked in
       parallel - two records of one order is how they end up disagreeing. */
    const seq = [...state.body.querySelectorAll('.wl-row')].map((n) => n.dataset.key);
    state.rows.sort((a, b) => seq.indexOf(rowKey(a)) - seq.indexOf(rowKey(b)));
    saveWatchlist(state.rows);
    order();
    /* A drag is a click that travelled: swallow the click it would otherwise fire. */
    row.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true });
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

/* ------------------------------------------------------------------ data */

async function refresh() {
  if (!state || state.dead) return;
  const mine = state;
  try {
    /* BOUNDED: a poll that never answers holds the row at its dashes in silence - the exact
       "live price renders as a dash" report, from the client side. Nine seconds is past the
       server's own upstream budget; past this the catch fires, the miss counter climbs and the
       foot says "Stale" instead of the row pretending nothing was asked. */
    const r = await fetch('/api/tickers', { signal: AbortSignal.timeout(9000) }).then((x) => x.json());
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
  if (state.prefs.cols.spark === false) return;     // a folded column is not worth a request
  const mine = state;
  const keys = instruments().map(rowKey).join(',');
  if (!keys) return;
  try {
    const r = await fetch(`/api/spark?keys=${encodeURIComponent(keys)}`).then((x) => x.json());
    if (mine.dead || state !== mine || !r || !r.spark) return;
    state.spark = r.spark;
    redrawSparks();
  } catch { /* the column simply stays empty until the next attempt */ }
}

/* THE ART, asked for as a LIST rather than as one request per row.
 *
 * A row must never fire a request for a picture that does not exist - a column of 404s in the
 * network panel is how a tool starts looking unfinished - so the server is asked which of these
 * assets it holds art for, and only those rows get an image. The ones it does not hold are
 * downloaded in the background there, which is why this asks again a few times and then stops.
 *
 * WHAT THIS INSTALL HOLDS IS REMEMBERED across reloads and shared with every other view on the
 * page (lib/logo-cache.js), so paintLogos is called FIRST, before anything is asked: a list of the
 * same four instruments somebody opens every morning wears its marks in the first frame, off the
 * browser's own cache, and the request below is only ever about an instrument newly added. */
function loadLogos(retry = false) {
  if (!state || state.dead) return;
  /* Whatever is already known, in place now - no round trip. */
  paintLogos();
  const bases = [...new Set(instruments().map((r) => baseOf(r.symbol)))].filter((b) => b && !hasArt(b));
  if (!bases.length) return;
  /* The poll is the server's DOWNLOAD queue's clock: art it was still fetching when this list
     first asked. A few tries and then the initials stand, which is the right answer for an
     instrument that is not a coin. */
  if (retry) {
    if (state.logoTries++ > LOGO_TRIES) return;
    retryArt(bases);
    return;
  }
  wantArt(bases);
}

function paintLogos() {
  for (const rec of state.cells.values()) {
    if (rec.art || !rec.base || !hasArt(rec.base)) continue;
    const img = el('img', 'wl-logo');
    img.src = artUrl(rec.base);
    img.alt = '';
    img.decoding = 'async';
    /* Art that fails to decode puts the initials back rather than leaving a hole where the first
       column is - a broken image is the one thing worse than no image. */
    img.addEventListener('error', () => {
      rec.art = false;
      rec.mark.classList.remove('art');
      img.remove();
      /* The remembered answer was wrong, or every view on this page draws the same broken image. */
      forgetArt(rec.base);
    }, { once: true });
    rec.mark.classList.add('art');
    rec.mark.appendChild(img);
    rec.art = true;
  }
}

/* ===================================================================== PHONE */
/* THE PHONE WATCHLIST IS A DIFFERENT DRAWING OF THE SAME LIST. The panel above is a desktop
   instrument - columns, sections, right-click menus, a filter field - furniture that has no
   answer on a 390pt screen, and which the owner read as "not loading". A phone watchlist is
   GLANCED at: the pairs saved from the instrument menu (the same favourites the pair wheel
   rides, in saved order), one row per pair - the symbol (".P" when it is a perpetual), the
   contract's name and venue under it, and on the right the price with its 24-hour move beneath
   it, green or red, live. A tap opens the pair; "Add instruments" opens the picker whose star
   saves into this list. */

const PHONE_CAT = { p: null };
const phoneCatalogue = () => {
  PHONE_CAT.p ??= fetch('/api/catalogue').then((x) => x.json()).catch(() => null);
  return PHONE_CAT.p;
};

const PERP_MARKETS = new Set(['linear', 'inverse', 'perp', 'swap']);
const VENUE_NAMES = { bybit: 'Bybit', hyperliquid: 'Hyperliquid' };
const phoneVenueName = (v) => VENUE_NAMES[v] || (String(v).charAt(0).toUpperCase() + String(v).slice(1));
/* HIP-3 COINS TRAVEL DEX-PREFIXED ("xyz:GOLD") because that is their identity on the venue - but
   the prefix is plumbing, not a name. Every place a human reads the coin, and every lookup keyed
   by what a human would type (art, monogram), reads the bare coin. */
const phoneBareSym = (s) => String(s ?? '').replace(/^[a-z0-9]+:/i, '');
const phoneDispSym = (r) => phoneBareSym(r.symbol) + (PERP_MARKETS.has(r.market) ? '.P' : '');
const phoneDispName = (r) => (PERP_MARKETS.has(r.market)
  ? `${r.base}${r.quote || 'USD'} Perpetual Contract`
  : `${r.base} / ${r.quote || ''}`);

function phoneFavs() {
  try { return JSON.parse(localStorage.getItem('orderflow.favourites.v1') || '[]'); } catch { return []; }
}

/* 20f, THE LIST THAT IS THERE BEFORE ITS DATA IS (owner: the watchlist was "blank sometimes" and
 * "slow to update price - so preload it"). Both blanks had one door: the rows only existed once
 * the catalogue resolved, so a slow or failed /api/catalogue left the page EMPTY, and the first
 * prices only landed a poll later. Two localStorage caches close it:
 *   - the RESOLVED ROWS (venue, market, symbol, base, quote - everything the row draws from) are
 *     written after every successful build, so the next render paints the full list at once,
 *     from cache, before the catalogue is even asked;
 *   - the LAST TICKERS for those rows are written (throttled - a localStorage write is on the
 *     UI thread, and this runs under a 500ms poll) so the cached rows wake up already priced,
 *     and the first live tick diffs against a real previous value instead of a dash.
 * Both are garnish-grade: a corrupt record costs nothing, the live poll corrects everything. */
const WL_ROWS_CACHE = 'orderflow.wlRows.v1';
const WL_TICK_CACHE = 'orderflow.wlTickers.v1';
function wlRowsCacheGet() {
  try { return JSON.parse(localStorage.getItem(WL_ROWS_CACHE) || '[]'); } catch { return []; }
}
function wlRowsCacheSet(rows) {
  try {
    localStorage.setItem(WL_ROWS_CACHE, JSON.stringify(rows.map((r) => ({
      venue: r.venue, venueId: r.venueId, market: r.market, symbol: r.symbol, base: r.base, quote: r.quote,
    }))));
  } catch { /* private mode, full quota - the list still works, it just rebuilds */ }
}
function wlTickCacheGet() {
  try { return JSON.parse(localStorage.getItem(WL_TICK_CACHE) || '{}'); } catch { return {}; }
}
let wlTickSavedAt = 0;
function wlTickCacheSet(tickers, keys) {
  const now = Date.now();
  if (now - wlTickSavedAt < 5000) return;
  wlTickSavedAt = now;
  const out = {};
  for (const k of keys) {
    const t = tickers[k];
    if (t) out[k] = { last: t.last, dp: t.dp, change: t.change, changePct: t.changePct };
  }
  try { localStorage.setItem(WL_TICK_CACHE, JSON.stringify(out)); } catch { /* garnish */ }
}
/* One hydrated write of a cached ticker into a fresh row - the same shapes the poll writes. */
function wlHydrate(rec, t) {
  if (!t || t.last == null) return;
  const dp = Number.isInteger(t.dp) ? t.dp : 2;
  rec.price.textContent = full(t.last, dp);
  rec.last = t.last;
  rec.lastPrice = t.last;
  if (t.change != null && t.changePct != null) {
    const up = t.change >= 0;
    rec.chg.textContent = `${up ? '+' : ''}${full(t.change, dp)} ${up ? '+' : ''}${Number(t.changePct).toFixed(2)}%`;
    rec.chg.classList.toggle('up', up);
    rec.chg.classList.toggle('dn', !up);
  }
}


const FIAT = new Set(['USD', 'USDT', 'USDC', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'BRL', 'AED', 'ZAR', 'TRY', 'MXN', 'SGD', 'HKD', 'SEK', 'NOK', 'PLN', 'KRW', 'INR', 'PHP', 'IDR', 'VND', 'UAH', 'RUB', 'ARS', 'CLP', 'COP']);
const PHONE_METALS = /XAU|XAG|XPT|XPD|GOLD|SILVER|PLAT|PALL/i;
const PHONE_COMMOD = /OIL|BRENT|WTI|NGAS|GAS|CORN|WHEAT|SOYB|SUGAR|COFFEE|COCOA|COTTON|COPPER|ALUM|NICKEL|ZINC/i;
const PHONE_INDEX = /US30|US100|NAS100|SPX|SP500|UK100|GER40|DAX|JP225|HK50|AUS200|VIX|NIKK|CAC|IBEX|SMI|ASX|WS30/i;
/* Neutral category colours - blue fiat, gold metals, grey commodities, purple indices, orange
   crypto - solid discs, a white monogram on each. No third-party art is implied by the disc. */
const PHONE_CAT_COLOR = { crypto: '#f7931a', fx: '#2f6fd0', metal: '#c9a227', comm: '#8a8f98', index: '#7a5cd0' };
function phoneCat(r) {
  const b = String(r.base || '').toUpperCase();
  const q = String(r.quote || '').toUpperCase();
  if (PHONE_METALS.test(b)) return 'metal';
  if (PHONE_COMMOD.test(b)) return 'comm';
  if (PHONE_INDEX.test(b) || PHONE_INDEX.test(q)) return 'index';
  if (FIAT.has(b) && FIAT.has(q)) return 'fx';
  return 'crypto';
}

/* Which instruments have alerts standing: the alert store is per-symbol local records
   (orderflow.alerts.<key>), so the badge is read off the same store the chart draws from. */
function phoneAlertKeys() {
  const out = new Set();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('orderflow.alerts.')) continue;
      let items = [];
      try { items = JSON.parse(localStorage.getItem(k) || '[]'); } catch { continue; }
      if (Array.isArray(items) && items.some((a) => a && a.armed !== false)) out.add(k.slice('orderflow.alerts.'.length));
    }
  } catch { /* no storage, no badges */ }
  return out;
}

function phoneMark(r, alerts) {
  const base = baseOf(phoneBareSym(r.symbol));
  const mark = el('span', 'wlp-mark');
  mark.dataset.base = base;
  const ini = el('span', 'wlp-ini', assetOf(base).slice(0, 2));
  /* QUIET DISC (owner: the list's colours were mismatching): a neutral plate with a dim
     monogram - the same restraint as the desktop initials - until real art replaces it
     (paintLogos). The old per-category paints (bitcoin orange, fx blue, metal gold) were the
     loudest thing on the page and matched nothing else on it. */
  mark.appendChild(ini);
  const alertKey = `${r.venue}:${r.symbol}`;
  if (alerts.has(alertKey) || alerts.has(r.symbol)) {
    const badge = el('span', 'wlp-badge');
    badge.appendChild(lucide('alarmClock', 9));
    mark.appendChild(badge);
  }
  return mark;
}

function phonePaintLogos() {
  if (!state || state.dead) return;
  for (const rec of state.cells.values()) {
    if (rec.art || !hasArt(rec.base)) continue;
    const img = el('img', 'wlp-logo');
    img.src = artUrl(rec.base);
    img.alt = '';
    img.decoding = 'async';
    img.addEventListener('error', () => {
      rec.art = false;
      forgetArt(rec.base);
      img.remove();
    }, { once: true });
    rec.mark.classList.add('art');
    rec.mark.appendChild(img);
    rec.art = true;
  }
}

export function renderWatchlistPhone(host, opts) {
  closeWatchlist();
  const wrap = el('div', 'wl wl-phone');
  const head = el('div', 'wl-head panel-head');
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => opts.onBack && opts.onBack());
  head.appendChild(back);
  head.appendChild(el('span', 'wlp-title', 'Watchlist'));
  /* The + is the picker door, always in the same corner - the empty state names it in words,
     the filled list keeps it as one glyph. */
  const addBtn = el('button', 'wlp-addbtn');
  addBtn.type = 'button';
  addBtn.setAttribute('aria-label', 'Add instruments');
  addBtn.appendChild(lucide('plus', 16));
  head.appendChild(addBtn);
  wrap.appendChild(head);
  const body = el('div', 'wlp-body');
  const foot = el('div', 'wlp-foot', 'Connecting');
  wrap.appendChild(body);
  wrap.appendChild(foot);
  host.appendChild(wrap);

  state = {
    wrap, body, foot, opts,
    cells: new Map(),
    timer: null, logoTimer: null, offArt: null, ro: null,
    logoTries: 0,
    misses: 0, fetchedAt: 0,
    dead: false,
  };

  const phoneAddFlow = () => {
    opts.onAdd && opts.onAdd((row) => {
      if (!row || !row.venueId || !row.symbol) return;
      const favs = phoneFavs();
      const key = `${row.venueId}:${row.symbol}`;
      if (!favs.includes(key)) {
        favs.push(key);
        localStorage.setItem('orderflow.favourites.v1', JSON.stringify(favs));
      }
      void build();
    });
  };
  addBtn.addEventListener('click', phoneAddFlow);

  /* DRAG FROM ANYWHERE (owner's ask, replacing the grip: he had to aim at the right edge to
     move a row). A press that HOLDS about a quarter second arms the reorder - the row lifts
     with a tick - and from then the finger carries it 1:1 while the rows between step aside;
     on release the order is written into the favourites, the pair wheel's own list. Everything
     quicker keeps its old meaning: move before the hold lands = a scroll or a swipe, lift
     without moving = a tap. The armed drag claims the gesture with a non-passive touchmove
     preventDefault (the row itself stays touch-action:pan-y for everything else), and the
     click a lift would fire is swallowed, so finishing a drag never opens the pair. */
  const phoneReorder = (fromI, toI) => {
    const recs = [...state.cells.values()];
    const moved = recs[fromI];
    if (!moved || fromI === toI) return;
    recs.splice(toI, 0, recs.splice(fromI, 1)[0]);
    const shown = recs.map((c) => c.favKey);
    const rest = phoneFavs().filter((k) => !shown.includes(k));
    localStorage.setItem('orderflow.favourites.v1', JSON.stringify([...shown, ...rest]));
    body.insertBefore(moved.node, recs[toI + 1]?.node ?? null);
    window.dispatchEvent(new Event('orderflow.favourites'));
  };

  const wireDrag = (row) => {
    let rows = null, from = 0, to = 0, sy = 0, active = false, armed = false, holdT = null;
    const clearHold = () => { if (holdT != null) { clearTimeout(holdT); holdT = null; } };
    row.addEventListener('pointerdown', (e) => {
      if (!state || state.dead) return;
      sy = e.clientY;
      rows = [...body.querySelectorAll('.wlp-row')].map((n, i) => ({ n, i, h: n.getBoundingClientRect().height }));
      from = rows.findIndex((r) => r.n === row);
      to = from;
      active = false;
      armed = false;
      clearHold();
      holdT = setTimeout(() => {
        holdT = null;
        if (!rows || active) return;
        active = true;
        armed = true;
        try { row.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
        if (swiped === row) { shutSwipe(row); swiped = null; }
        row.classList.add('dragging');
        pulse(12);
      }, 250);
    });
    row.addEventListener('pointermove', (e) => {
      if (!active) {
        /* Movement before the hold lands belongs to the scroll or the swipe - stand down. */
        if (holdT != null && Math.abs(e.clientY - sy) > 8) clearHold();
        return;
      }
      e.preventDefault();
      const dy = e.clientY - sy;
      const h = rows[from].h;
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / h)));
      row.style.transform = `translateY(${dy}px)`;
      for (const r of rows) {
        if (r.n === row) continue;
        const shift = (from < to && r.i > from && r.i <= to) ? -h
          : (from > to && r.i >= to && r.i < from) ? h : 0;
        r.n.style.transform = shift ? `translateY(${shift}px)` : '';
      }
    });
    /* pan-y gives the row its everyday scroll; once the hold has armed the drag, it is ours.
       cancelable=false means the scroll machine already owns the gesture and it cannot be
       taken - vetoing then only prints a console error, so it is left alone. */
    row.addEventListener('touchmove', (e) => { if (active && e.cancelable) e.preventDefault(); }, { passive: false });
    const commit = (e) => {
      clearHold();
      if (!active) return;
      active = false;
      try { row.releasePointerCapture(e.pointerId); } catch { /* already gone */ }
      const h = rows[from].h;
      row.style.transform = to === from ? '' : `translateY(${(to - from) * h}px)`;
      setTimeout(() => {
        row.classList.remove('dragging');
        row.style.transform = '';
        for (const r of rows) r.n.style.transform = '';
        if (to !== from) phoneReorder(from, to);
        setTimeout(() => { armed = false; }, 60);
      }, 120);
    };
    row.addEventListener('pointerup', commit);
    row.addEventListener('pointercancel', commit);
    /* The lift of a finished drag must not trade the pair - a plain tap never arms, so it
       passes untouched. */
    row.addEventListener('click', (e) => { if (armed) { e.preventDefault(); e.stopPropagation(); } }, true);
  };

  const paintRows = (rows) => {
    body.innerHTML = '';
    swiped = null;
    state.cells.clear();
    if (!rows.length) {
      body.appendChild(listState({
        icon: 'squarePlus',
        message: 'No saved pairs yet',
        action: 'Add instruments',
        onAction: () => phoneAddFlow(),
      }));
      return;
    }
    const alerts = phoneAlertKeys();
    for (const r of rows) {
      const key = `${r.venue}:${r.market}:${r.symbol}`;
      const b = el('button', 'wlp-row');
      b.type = 'button';
      /* THE SWIPE REVEALS THE DELETE - the same plate-under-slide as every list on a phone. The
         plate is a span (a button inside a button is HTML nobody should have to parse); the row
         keeps its tap, and a tap on an opened row closes the plate instead of trading. */
      const inner = el('span', 'wl-in');
      /* A LABEL, not a span: the iOS haptic trick (armHapticClose) only works when the tap target
         is a real <label for=checkbox> - a span with a for attribute is inert, the box never
         toggles, and neither the tick nor the delete ever fires. */
      const del = el('label', 'wl-del');
      del.setAttribute('aria-label', 'Delete pair');
      del.appendChild(lucide('trash', 18));
      /* NO "Delete" WORD: the plate is a red disc with the bin on it - the icon IS the label, the
         way every swipe-to-delete list on a phone draws it. He rejected the wide text plate. */
      /* THE TRASH VIBRATES (owner ask). pulse() is Android-only - on an iPhone the only haptic
         Safari still fires in a tab is the switch-checkbox selection tick behind armHapticClose,
         the same one the close icons use: label = the whole plate, change = the receipt.
         stopPropagation so the tap never reaches the row and opens the pair instead. */
      armHapticClose(del, () => {
        pulse(18);
        if (swiped === b) swiped = null;
        const favs = phoneFavs().filter((k) => k !== `${r.venueId}:${r.symbol}`);
        localStorage.setItem('orderflow.favourites.v1', JSON.stringify(favs));
        window.dispatchEvent(new Event('orderflow.favourites'));
      }, { stopPropagation: true });
      const base = baseOf(phoneBareSym(r.symbol));
      const mark = phoneMark(r, alerts);
      const id = el('span', 'wlp-id');
      id.appendChild(el('span', 'wlp-sym', phoneDispSym(r)));
      id.appendChild(el('span', 'wlp-name', `${phoneDispName(r)} · ${phoneVenueName(r.venue)}`));
      const nums = el('span', 'wlp-nums');
      const price = el('span', 'wlp-price', '–');
      const chg = el('span', 'wlp-chg', '');
      nums.appendChild(price);
      nums.appendChild(chg);
      /* THE GRIP IS GONE (owner's ask): the icon at the row's right edge left, and with it the
         need to aim - a HOLD anywhere on the row now reorders it (see wireDrag). */
      inner.append(mark, id, nums);
      b.append(del, inner);
      b.addEventListener('click', () => {
        if (swiped === b) { shutSwipe(b); return; }
        opts.onOpen && opts.onOpen(r);
      });
      attachSwipe(b, inner);
      wireDrag(b);
      body.appendChild(b);
      state.cells.set(key, { base, mark, price, chg, node: b, favKey: `${r.venueId}:${r.symbol}`, art: false, last: null, lastPrice: null });
    }
    /* 20f: the rows wake up ALREADY PRICED from the last session's ticks - the poll corrects
       them within half a second, but the list is never a column of dashes while it waits. */
    const tickCache = wlTickCacheGet();
    for (const [key, rec] of state.cells) wlHydrate(rec, tickCache[key]);
    phonePaintLogos();
  };

  const build = async () => {
    const cat = await phoneCatalogue();
    if (!state || state.dead) return;
    /* 20f: the catalogue is unreachable and the cached paint from render already stands -
       rebuilding over it with an empty byKey would wipe the list into "No saved pairs yet",
       which is the one state a watchlist with eleven saved pairs must never show. */
    if (!cat) return;
    const byKey = new Map();
    for (const pair of cat?.pairs || []) {
      for (const v of pair.venues || []) byKey.set(`${v.venueId}:${v.symbol}`, { ...v, base: pair.base, quote: pair.quote });
    }
    const rows = [];
    const seen = new Set();
    for (const key of phoneFavs()) {
      const row = byKey.get(key);
      const k = row ? `${row.venue}:${row.market}:${row.symbol}` : key;
      if (!row || seen.has(k)) continue;
      seen.add(k);
      rows.push(row);
    }
    paintRows(rows);
    /* 20f: this build succeeded - it becomes the next render's instant paint. */
    if (rows.length) wlRowsCacheSet(rows);
    const bases = [...new Set(rows.map((r) => baseOf(phoneBareSym(r.symbol))))].filter((b) => b && !hasArt(b));
    if (bases.length) wantArt(bases);
    /* Art confirmed by any other view on this page is this list's news too. */
    state.offArt = onArt(phonePaintLogos);
  };
  /* 20f, PAINT FIRST, ASK AFTER: the rows from the last successful build go up immediately,
     priced from the tick cache, and build() corrects them when the catalogue answers. The blank
     page - sometimes seconds of it - existed only because everything waited on the catalogue. */
  const cachedRows = wlRowsCacheGet();
  if (cachedRows.length) paintRows(cachedRows);
  void build();

  /* A star toggled anywhere - the picker, the wheel footer - re-reads the list at once. */
  const onFavs = () => { void build(); void refresh(); };
  window.addEventListener('orderflow.favourites', onFavs);
  state.offFavs = () => window.removeEventListener('orderflow.favourites', onFavs);

  const refresh = async () => {
    if (!state || state.dead) return;
    const mine = state;
    try {
      /* The same bound the desktop poll keeps - see refresh in the panel half of this file. */
      const r = await fetch('/api/tickers', { signal: AbortSignal.timeout(9000) }).then((x) => x.json());
      if (mine.dead || state !== mine) return;
      if (!r || !r.tickers) throw new Error('no tickers');
      for (const [key, rec] of mine.cells) {
        const t = r.tickers[key];
        if (!t) { rec.price.textContent = '–'; rec.chg.textContent = ''; continue; }
        const dp = Number.isInteger(t.dp) ? t.dp : 2;
        const text = full(t.last, dp);
        /* A VALUE THAT CHANGED SAYS SO: a faint green/red tint on the price cell, faded back out
           over half a second - keyed to the previous value, not to the render. */
        if (rec.lastPrice != null && text !== rec.last) {
          rec.price.classList.remove('flash-up', 'flash-dn');
          void rec.price.offsetWidth;
          rec.price.classList.add(t.last >= rec.lastPrice ? 'flash-up' : 'flash-dn');
        }
        rec.last = text;
        rec.lastPrice = t.last;
        rec.price.textContent = text;
        if (t.change != null && t.changePct != null) {
          const up = t.change >= 0;
          rec.chg.textContent = `${up ? '+' : ''}${full(t.change, dp)} ${up ? '+' : ''}${Number(t.changePct).toFixed(2)}%`;
          rec.chg.classList.toggle('up', up);
          rec.chg.classList.toggle('dn', !up);
        } else {
          rec.chg.textContent = '';
        }
      }
      /* Live is the expected state - the foot stays empty and invisible until it is not. */
      wlTickCacheSet(r.tickers, [...mine.cells.keys()]);
      mine.foot.textContent = '';
      mine.foot.classList.remove('stale');
      mine.misses = 0;
    } catch {
      if (!state || state.dead) return;
      mine.misses++;
      /* One failed poll keeps the last prices rather than blanking the list - but it SAYS so. */
      if (mine.misses >= 2) {
        mine.foot.textContent = 'Reconnecting…';
        mine.foot.classList.add('stale');
      }
    }
  };
  void refresh();
  /* HALF-SECOND POLLS, and only a CHANGE touches the screen. He asked for the tape, not a
     clock: a row should move when the market moves and sit still when it does not, and the
     fastest visible cadence needs the poll well under the server's own one-second cache. The
     server answers from cache either way, so the extra poll costs a local round trip only. */
  state.timer = setInterval(refresh, 500);
  /* Art the server was still rendering: a few tries while the page is open, then the initials
     stand - the same clock the desktop list keeps. */
  state.logoTimer = setInterval(() => {
    if (!state || state.dead) return;
    const pending = [...new Set([...state.cells.values()].filter((c) => !c.art).map((c) => c.base).filter((b) => b && !hasArt(b)))];
    if (!pending.length || state.logoTries++ > 10) { clearInterval(state.logoTimer); return; }
    retryArt(pending);
  }, 1200);
}

export function closeWatchlist() {
  if (!state) return;
  state.dead = true;
  clearInterval(state.timer);
  clearInterval(state.sparkTimer);
  clearInterval(state.logoTimer);
  state.offArt?.();
  state.offFavs?.();
  if (state.ro) state.ro.disconnect();
  state.wrap.remove();
  state = null;
}
