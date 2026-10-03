/* THE LIQUIDATION FEED AS A NATIVE DATA GRID.
 *
 * It was a chat log - newest at the bottom, day rules, arrivals rising into place, the whole row
 * painted by its size - and it read as a web widget next to the News grid the rest of the product
 * had already become. The owner's order (2026-10-03) was the terminal grammar the app now ships:
 * black, flat, square, Segoe, tabular digits, a compact data grid with a toolbar and a status
 * line, size told through BRIGHTNESS rather than a red or green flood, and the row under the
 * cursor never moving while a cascade lands.
 *
 * WHAT DID NOT CHANGE is everything behind the glass: the same /api/flows stream, the same
 * recorded scrollback, the same dedup key, the same stored minimum and coins and event switches,
 * the same $50K default floor. Filters were rebuilt as native controls; nothing was re-wired.
 * The server's ingest floors and the update rate are untouched.
 *
 * THE ORIENTATION TURNED OVER, deliberately. A chat log sticks to the bottom because a
 * conversation has an end; a tape is read from the top, and the owner reads this as a tape -
 * new events enter at the TOP, the view holds still under the cursor while they arrive, and the
 * footer says how many are waiting behind a "N new" the reader clicks to take.
 */

import { lucide } from './icons.js';
import { priceText } from './flows-format.js';
import { hhmmss, displayZone, zoneLabel } from './timefmt.js';
import { showMenuAt, showPanelAt } from './menu.js';
import { PHONE } from './device.js';

/* Deep enough that a full day of majors fits, bounded so a tab left open overnight cannot grow
   without limit. A setting since the grid pass (default 5000); trims only the OLD end, which is
   the bottom of a newest-first list and therefore never under the reader's cursor. */
const DEFAULT_KEEP = 5000;
const PAGE = 250;
const HISTORY_DAYS = 7;

/* Stored settings, all through the same localStorage pattern this view has always used. The
   minimum keeps its old key and its old default: $50K was measured as the reference channel's
   own publish floor (58 consecutive prints, nothing under fifty thousand), and it remains only a
   CLIENT filter - the ingest probe floor is $2K, so a reader who asks for smaller rows gets
   them. Since the control became a number input the value is any number the reader typed, not
   one of six steps; a stored value this build cannot read falls back to the default. */
const MIN_KEY = 'orderflow.flows.min.v2';
const MAX_KEY = 'orderflow.flows.max.v1';
const SIDE_KEY = 'orderflow.flows.side.v1';
const COINS_KEY = 'orderflow.flows.coins.v1';
const KINDS_KEY = 'orderflow.flows.kinds.v1';
const HI_KEY = 'orderflow.flows.hi.v1';
const BIG_KEY = 'orderflow.flows.big.v1';
const KEEP_KEY = 'orderflow.flows.keep.v1';
const COLS_KEY = 'orderflow.flows.cols.v1';
const WIN_KEY = 'orderflow.flows.win.v1';

const DEFAULT_MIN = 50_000;
/* Size emphasis, in brightness rather than colour: below the highlight threshold a value is
   dim, above it bright, above the large threshold semi-bold with a 2px edge in the side's
   colour. The defaults sit where the old continuous ramp's most useful breaks sat; both are
   settings. */
const DEFAULT_HI = 500_000;
const DEFAULT_BIG = 2_000_000;

/* The quick floors offered as buttons beside the number input. */
const PRESETS = [50_000, 100_000, 250_000, 500_000, 1_000_000];

/* THE ARCHIVE IS A RECORD; THE FEED IS A RULE, and they are allowed to disagree.

   TWAP announcements were recorded from a $250K floor before the reference channel's own floor
   was measured at $10M, and those rows are on disk forever - so scrolling back showed exactly the
   wall of half-million-dollar orders the live feed had just stopped printing. The recording stays
   honest and the feed applies today's rule to all of it. Kept in step with src/live/hlTwap.ts by
   tools/verify-flows-filters.mjs. */
const TWAP_MIN = 10_000_000;

/* ------------------------------------------------------------- the event kinds
 * Carried unchanged from the chat-log build: the kind vocabulary, its default (liquidations
 * alone), and the one-shot migrations, because a stored switch is a promise to the reader that
 * reopening the feed looks the way they left it. */

const KIND_ORDER = ['liq', 'imminent', 'twap', 'surge', 'deposit', 'stake', 'close'];
const DEFAULT_KINDS = ['liq'];
const KIND_LABEL = {
  liq: 'Liquidations', imminent: 'Imminent', twap: 'TWAPs', surge: 'Volume surges',
  deposit: 'Deposits', stake: 'Staking', close: 'Large closes',
};
const kindOf = (p) => (KIND_ORDER.includes(p?.kind) ? p.kind : 'liq');

const TWAP_MIGRATION_KEY = 'orderflow.migrated.flowsTwap';
const QUIET_MIGRATION_KEY = 'orderflow.migrated.flowsQuiet';
const QUIET_KINDS = ['deposit', 'stake', 'close'];
const LIQONLY_MIGRATION_KEY = 'orderflow.migrated.flowsLiqOnly';
const LIQONLY_KINDS = ['imminent', 'twap'];

const addKindOnce = (set, kind, key) => {
  try {
    if (localStorage.getItem(key)) return set;
    localStorage.setItem(key, '1');
    if (set.has(kind)) return set;
    set.add(kind);
    localStorage.setItem(KINDS_KEY, JSON.stringify([...set]));
  } catch { /* private mode: the default set already carries it */ }
  return set;
};

const dropKindsOnce = (set, kinds, key) => {
  try {
    if (localStorage.getItem(key)) return set;
    localStorage.setItem(key, '1');
    const before = set.size;
    for (const k of kinds) set.delete(k);
    /* Never leave the feed with nothing in it: somebody watching ONLY deposits keeps them. */
    if (!set.size) { for (const k of kinds) set.add(k); return set; }
    if (set.size !== before) localStorage.setItem(KINDS_KEY, JSON.stringify([...set]));
  } catch { /* private mode: the default set is already the narrow one */ }
  return set;
};

const loadKinds = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(KINDS_KEY) || 'null');
    const set = new Set(Array.isArray(raw) && raw.length ? raw : DEFAULT_KINDS);
    const kinds = set.size ? set : new Set(DEFAULT_KINDS);
    addKindOnce(kinds, 'twap', TWAP_MIGRATION_KEY);
    dropKindsOnce(kinds, QUIET_KINDS, QUIET_MIGRATION_KEY);
    return dropKindsOnce(kinds, LIQONLY_KINDS, LIQONLY_MIGRATION_KEY);
  } catch { return new Set(DEFAULT_KINDS); }
};

/* ------------------------------------------------------------- small helpers */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const readNum = (key, fallback, { min = 0, max = Infinity } = {}) => {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v >= min && v <= max ? v : fallback;
  } catch { return fallback; }
};
const writeNum = (key, v) => { try { localStorage.setItem(key, String(v)); } catch { /* session only */ } };

/** Strip the quote so the row says ZEC, not ZECUSDT. */
const coinOf = (symbol) => String(symbol || '').replace(/(USDT|USDC|USD|PERP)$/, '') || symbol;

/* Where a coin collapses from more than one symbol the quote is named; where it does not, it
   stays the bare coin. Carried over from the chat build unchanged. */
const labelsFor = (symbols) => {
  const byCoin = new Map();
  for (const sym of symbols) {
    const c = coinOf(sym);
    if (!byCoin.has(c)) byCoin.set(c, []);
    byCoin.get(c).push(sym);
  }
  const out = new Map();
  for (const [coin, syms] of byCoin) {
    for (const sym of syms) {
      out.set(sym, syms.length > 1 ? `${coin} ${sym.slice(coin.length) || 'PERP'}` : coin);
    }
  }
  return out;
};

/* A print has no id of its own, so it is keyed on the five things that make it that print.
   Deliberately NOT the price: the live path and the scrollback round it differently, and one
   wallet, one coin, one side, one size, one millisecond is already unique in practice. This is
   the reconnect answer too - the server seeds a joiner from its buffer AND replays overlap, so
   every row would otherwise arrive twice. */
const keyOf = (p) => `${p.ts}|${p.symbol ?? p.coin}|${p.address ?? ''}|${p.side}|${p.size}`;

const marketOf = (p) => p.coin ?? p.symbol ?? '';
const marketFor = (p) => (kindOf(p) === 'deposit' ? '' : marketOf(p));
const shortAddr = (a) => (typeof a === 'string' && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a || '');
const dayKey = (ts) => new Date(ts).toISOString().slice(0, 10);

/* THE GRID'S OWN MONEY. The chat feed's money() prints two decimals on every size ("$53.20K")
   because its reference channel does; a data grid column of values is read down and the owner's
   spec named the tighter grammar - $820K, $3.5M. The exact amount rides in the tooltip. */
const compact = (v) => {
  if (!Number.isFinite(v)) return '--';
  const a = Math.abs(v);
  if (a >= 1e9) return `$${trim0((v / 1e9).toFixed(1))}B`;
  if (a >= 1e6) return `$${trim0((v / 1e6).toFixed(1))}M`;
  if (a >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${Math.round(v)}`;
};
const trim0 = (s) => (s.endsWith('.0') ? s.slice(0, -2) : s);
const exactUsd = (v) => (Number.isFinite(v)
  ? v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
  : '');

/* Size in coin. Trimmed rather than padded: the column holds 0.42 BTC and 2,104,800 CATUSDM in
   the same track, and a fixed decimal count would be noise for one of them on every row. */
const szText = (v) => {
  if (!Number.isFinite(v) || v === 0) return '—';
  if (v >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (v >= 1) return String(Number(v.toFixed(4)));
  return String(Number(v.toFixed(6)));
};

/* ONE FEED PER MOUNT. The state lives in the mount's closure; the module only keeps a set of
   what is live so a caller with no handle can still shut everything down. */
const live = new Set();

/** Close every mounted feed. The per-mount `destroy()` is the precise one; this is the sweep. */
export function closeFlows() {
  for (const inst of [...live]) inst.destroy();
}

/* ------------------------------------------------------------- the columns
 *
 * Seven columns, every one a field the event really carries. The wallet takes the leftover width
 * (it is the only cell already elided, so it is the only one that can lose pixels without losing
   a fact); everything else is fixed and resizable, and widths plus visibility persist. */
const COLS = [
  { id: 'time', label: 'Time', w: 64 },
  { id: 'coin', label: 'Coin', w: 62 },
  { id: 'side', label: 'Side', w: 80 },
  { id: 'usd', label: 'USD', w: 74, num: true },
  { id: 'price', label: 'Price', w: 92, num: true },
  { id: 'size', label: 'Size', w: 80, num: true },
  { id: 'wallet', label: 'Wallet', w: 120, num: true },
];
const loadCols = () => {
  const widths = {};
  /* On a phone the two densest number columns fold away by default - the time, the market,
     the side and the USD are the read a thumb is here for, and the rest is one tap deep. */
  const hidden = PHONE ? ['price', 'size'] : [];
  try {
    const raw = JSON.parse(localStorage.getItem(COLS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      for (const c of COLS) if (Number.isFinite(raw.w?.[c.id])) widths[c.id] = raw.w[c.id];
      if (Array.isArray(raw.hidden)) {
        hidden.length = 0;
        hidden.push(...raw.hidden.filter((h) => COLS.some((c) => c.id === h)));
      }
    }
  } catch { /* fresh install */ }
  return { widths, hidden };
};

const WINDOWS = [['5m', 300_000], ['15m', 900_000], ['1h', 3_600_000], ['4h', 14_400_000], ['24h', 86_400_000], ['all', Infinity]];

/**
 * Render the feed into a host element that the caller owns (the new-tab page's stage).
 * @param {HTMLElement} host
 * @param {{ onBack?: () => void, onWallet?: (addr: string) => void }} handlers
 */
export function renderFlows(host, handlers = {}) {
  let inst = null;
  const root = el('div', 'fl-root');
  const rowH = () => parseFloat(getComputedStyle(root).getPropertyValue('--fl-row-h')) || 22;

  /* ---- state ---- */
  const cols = loadCols();
  const state = {
    host, dead: false, src: null,
    /* RAW buffer, ascending by time - the one truth the footer and the verification recounts
       from. Gap markers live in it at the moment they happened. */
    rows: [], seen: new Set(), oldest: null, exhausted: false, loading: false,
    /* The displayed list: raw, filtered, newest first, with day markers spliced in. */
    view: [],
    min: readNum(MIN_KEY, DEFAULT_MIN),
    max: readNum(MAX_KEY, 0),
    side: (() => { try { const s = localStorage.getItem(SIDE_KEY); return ['both', 'long', 'short'].includes(s) ? s : 'both'; } catch { return 'both'; } })(),
    coins: (() => {
      try { return new Set(JSON.parse(localStorage.getItem(COINS_KEY) || '[]')); } catch { return new Set(); }
    })(),
    kinds: loadKinds(),
    hi: readNum(HI_KEY, DEFAULT_HI, { min: 1 }),
    big: readNum(BIG_KEY, DEFAULT_BIG, { min: 1 }),
    keep: readNum(KEEP_KEY, DEFAULT_KEEP, { min: 200, max: 50_000 }),
    win: (() => {
      try { const w = localStorage.getItem(WIN_KEY); return WINDOWS.some(([id]) => id === w) ? w : '1h'; } catch { return '1h'; }
    })(),
    symbols: [], labels: new Map(),
    paused: false, pauseMark: 0, buffered: 0, unseen: 0,
    stream: 'connecting', lastTs: null, gapFrom: null,
    mounted: new Map(), seq: 0, paintQueued: false, statsQueued: false,
    hover: false,
  };
  const nameOf = (sym) => state.labels.get(sym) || coinOf(sym);

  /* ---- head: the shared panel strip ---- */
  const head = el('div', 'fl-head panel-head');
  if (handlers.onBack) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => { inst?.destroy(); handlers.onBack(); });
    head.appendChild(back);
  }
  head.appendChild(el('span', 'fl-name', 'Liquidations'));
  /* The filter state in words, so narrowing the feed is visible without opening anything. */
  const fstate = el('span', 'fl-fstate');
  head.appendChild(fstate);

  /* ---- toolbar: Side, Min, Coins, Pause, Settings, on one row behind 1px dividers ---- */
  const tools = el('div', 'fl-tools');

  /* SIDE: a flat three-way segment, square, one answer lit. */
  const seg = el('div', 'fl-seg');
  const paintSeg = () => {
    seg.textContent = '';
    for (const [id, label] of [['both', 'Both'], ['long', 'Longs'], ['short', 'Shorts']]) {
      const b = el('button', `fl-segbtn${state.side === id ? ' on' : ''}`, label);
      b.type = 'button';
      b.addEventListener('click', () => {
        state.side = id;
        try { localStorage.setItem(SIDE_KEY, id); } catch { /* session only */ }
        paintSeg(); applyFilters();
      });
      seg.appendChild(b);
    }
  };
  paintSeg();
  tools.appendChild(seg);
  tools.appendChild(el('span', 'fl-div'));

  /* MIN: a native number input plus the quick floors as square buttons. */
  const minWrap = el('span', 'fl-min');
  minWrap.appendChild(el('span', 'fl-tlabel', 'Min'));
  const minInput = el('input', 'fl-num');
  minInput.type = 'number';
  minInput.min = '0';
  minInput.step = '10000';
  minInput.title = 'Smallest USD value to show';
  minInput.value = String(state.min);
  minInput.addEventListener('change', () => {
    const n = Math.max(0, Math.floor(Number(minInput.value)));
    state.min = Number.isFinite(n) ? n : DEFAULT_MIN;
    minInput.value = String(state.min);
    writeNum(MIN_KEY, state.min);
    applyFilters();
  });
  minWrap.appendChild(minInput);
  for (const v of PRESETS) {
    const b = el('button', 'fl-preset', v >= 1e6 ? `${v / 1e6}M` : `${v / 1e3}K`);
    b.type = 'button';
    b.title = `${exactUsd(v)} and above`;
    b.addEventListener('click', () => { state.min = v; minInput.value = String(v); writeNum(MIN_KEY, v); applyFilters(); });
    minWrap.appendChild(b);
  }
  tools.appendChild(minWrap);
  tools.appendChild(el('span', 'fl-div'));

  /* COINS: one button, one dropdown - search, All / None, a checkbox list of what printed. */
  const coinBtn = el('button', 'ctl fl-drop');
  coinBtn.type = 'button';
  const coinLabel = el('span', 'fl-drop-label', 'Coins: All');
  coinBtn.appendChild(coinLabel);
  coinBtn.appendChild(lucide('chevronDown', 12));
  tools.appendChild(coinBtn);
  tools.appendChild(el('span', 'fl-div'));

  /* PAUSE freezes the DISPLAY, never the recording - the buffer keeps filling and the button
     and the footer say by how much. */
  const pauseBtn = el('button', 'ctl fl-tbtn', 'Pause');
  pauseBtn.type = 'button';
  pauseBtn.addEventListener('click', () => {
    state.paused = !state.paused;
    pauseBtn.textContent = state.paused ? 'Resume' : 'Pause';
    pauseBtn.classList.toggle('on', state.paused);
    if (state.paused) {
      state.pauseMark = state.rows.length;
    } else if (state.buffered) {
      state.unseen += state.buffered;
      state.buffered = 0;
      state.pauseMark = 0;
      recomputeView();
      jumpTop();
    }
    paintFoot();
  });
  tools.appendChild(pauseBtn);

  /* SETTINGS: the one menu that holds everything not worth a toolbar control. */
  const setBtn = el('button', 'ctl fl-tbtn', 'Settings');
  setBtn.type = 'button';
  tools.appendChild(setBtn);

  head.appendChild(tools);
  root.appendChild(head);

  /* ---- grid ---- */
  const list = el('div', 'fl-list');
  const colhead = el('div', 'fl-colhead');
  list.appendChild(colhead);
  const viewport = el('div', 'fl-viewport');
  list.appendChild(viewport);
  const tail = el('div', 'fl-tail');
  list.appendChild(tail);
  /* The empty / loading line: plain small grey text, top-left, no picture. */
  const stateLine = el('div', 'fl-state');
  stateLine.textContent = 'Loading the recording…';
  list.appendChild(stateLine);
  root.appendChild(list);

  /* ---- footer: connection, the new-count, and the cascade readout ---- */
  const foot = el('div', 'fl-foot');
  const conn = el('span', 'fl-conn', 'Connecting');
  foot.appendChild(conn);
  const newBtn = el('button', 'fl-new');
  newBtn.type = 'button';
  newBtn.hidden = true;
  foot.appendChild(newBtn);
  foot.appendChild(el('span', 'fl-foot-gap'));
  const winBtn = el('button', 'ctl fl-drop');
  winBtn.type = 'button';
  foot.appendChild(winBtn);
  const stats = el('span', 'fl-stats');
  foot.appendChild(stats);
  root.appendChild(foot);

  host.appendChild(root);

  /* ================================================================= columns */

  const visibleCols = () => COLS.filter((c) => !cols.hidden.includes(c.id));
  const widthOf = (c) => `${cols.widths[c.id] ?? c.w}px`;

  /* One template drives the header and every row through --fl-cols, so they cannot drift.
     Kept SEPARATE from the header build: a drag updates only the template, because rebuilding
     the header mid-drag would destroy the grip that owns the pointer capture. */
  const paintTemplate = () => {
    const vis = visibleCols();
    const tracks = vis.map((c) => widthOf(c));
    tracks[tracks.length - 1] = `minmax(${widthOf(vis[vis.length - 1])}, 1fr)`;
    root.style.setProperty('--fl-cols', tracks.join(' '));
  };

  const buildHeader = () => {
    paintTemplate();
    colhead.textContent = '';
    for (const c of visibleCols()) {
      const h = el('span', `fl-ch${c.num ? ' r' : ''}`, c.label);
      const grip = el('span', 'fl-grip');
      grip.title = 'Drag to resize';
      let drag = null;
      grip.addEventListener('pointerdown', (ev) => {
        drag = { x: ev.clientX, w: cols.widths[c.id] ?? c.w, id: c.id };
        grip.setPointerCapture(ev.pointerId);
        ev.preventDefault();
      });
      grip.addEventListener('pointermove', (ev) => {
        if (!drag) return;
        cols.widths[drag.id] = Math.max(28, Math.min(600, Math.round(drag.w + ev.clientX - drag.x)));
        paintTemplate();
      });
      const finish = () => {
        if (!drag) return;
        drag = null;
        try { localStorage.setItem(COLS_KEY, JSON.stringify({ w: cols.widths, hidden: cols.hidden })); } catch { /* session only */ }
      };
      grip.addEventListener('pointerup', finish);
      grip.addEventListener('pointercancel', finish);
      h.appendChild(grip);
      colhead.appendChild(h);
    }
  };
  buildHeader();

  /* ================================================================= filters */

  /* THE ONE RULE, in one place: what the grid, the footer and the counts all agree on. The
     client's own TWAP floor rides here (see TWAP_MIN); the server's ingest floors are untouched. */
  const passes = (p) => {
    if (p.usd < state.min) return false;
    if (state.max > 0 && p.usd > state.max) return false;
    if (!state.kinds.has(kindOf(p))) return false;
    if (kindOf(p) === 'twap' && p.usd < TWAP_MIN) return false;
    if (state.side !== 'both') {
      /* A deposit or a stake has no side; they pass only when no side is asked for. */
      if (kindOf(p) === 'deposit' || kindOf(p) === 'stake') return false;
      if (p.side !== state.side) return false;
    }
    if (state.coins.size && kindOf(p) !== 'deposit' && !state.coins.has(marketOf(p))) return false;
    return true;
  };

  /* Everything except the kind switches - the counts beside those switches are the number that
     throwing them would produce, computed under the same rule. */
  const passesSansKind = (p) => p.usd >= state.min
    && !(state.max > 0 && p.usd > state.max)
    && !(kindOf(p) === 'twap' && p.usd < TWAP_MIN)
    && (state.side === 'both' || (p.side === state.side && kindOf(p) !== 'deposit' && kindOf(p) !== 'stake'))
    && (!state.coins.size || kindOf(p) === 'deposit' || state.coins.has(marketOf(p)));

  const paintFilterState = () => {
    const parts = [`Min ${compact(state.min)}${state.max > 0 ? `–${compact(state.max)}` : ''}`];
    parts.push(state.coins.size
      ? (state.coins.size <= 3 ? [...state.coins].map(nameOf).join(', ') : `${state.coins.size} coins`)
      : 'All coins');
    parts.push(state.side === 'both' ? 'Both' : state.side === 'long' ? 'Longs' : 'Shorts');
    fstate.textContent = parts.join(' · ');
  };

  function applyFilters() {
    recomputeView();
    paintFilterState();
    paintCoinsBtn();
    scheduleStats();
  }

  /* While paused, the display is rebuilt from the rows that existed when the pause began - a
     filter change narrows the frozen picture rather than leaking the buffer into it. */
  const displayRows = () => (state.paused ? state.rows.slice(0, state.pauseMark) : state.rows);

  function recomputeView() {
    const base = displayRows();
    const list2 = [];
    /* Newest first; the pause slice is already the newest prefix of an ascending buffer. */
    for (let i = base.length - 1; i >= 0; i--) {
      const p = base[i];
      if (p.gap) { list2.push(p); continue; }
      if (passes(p)) list2.push(p);
    }
    /* Day markers are derived from the SURVIVING rows, so a filter that hides a day's only
       event hides its divider too, and a marker can never dangle off-screen. */
    const out = [];
    let prevDay = null;
    for (const p of list2) {
      if (!p.gap) {
        const day = dayKey(p.ts);
        if (day !== prevDay) { prevDay = day; out.push({ day, ts: p.ts, _id: ++state.seq }); }
      }
      if (p._id == null) p._id = ++state.seq;
      out.push(p);
    }
    state.view = out;
    paint();
    paintStateLine();
  }

  /* ================================================================= rows */

  /* The side column: the one place colour is spent, on the text and a small square tag, exactly
     as the app paints long and short everywhere else. A LONG liquidated is a forced sell and
     prints in the sell colour; a SHORT liquidated is a forced buy. */
  const sideText = (p) => {
    const k = kindOf(p);
    if (k === 'liq') return [p.side === 'long' ? 'Long liq' : 'Short liq', p.side === 'long' ? 'down' : 'up'];
    if (k === 'imminent') return [p.side === 'long' ? 'Long risk' : 'Short risk', p.side === 'long' ? 'down' : 'up'];
    if (k === 'twap') return [p.side === 'long' ? 'Buy TWAP' : 'Sell TWAP', p.side === 'long' ? 'up' : 'down'];
    if (k === 'surge') return ['Surge', (p.delta ?? 0) >= 0 ? 'up' : 'down'];
    if (k === 'close') return [(p.pnl ?? 0) >= 0 ? 'Close win' : 'Close loss', (p.pnl ?? 0) >= 0 ? 'up' : 'down'];
    if (k === 'deposit') return ['Deposit', 'flat'];
    if (k === 'stake') return [p.stake === 'unstaked' ? 'Unstake' : 'Stake', 'flat'];
    return ['—', 'flat'];
  };

  const rowEl = (p) => {
    if (p.gap) {
      const row = el('div', 'fl-row fl-gaprow');
      row.appendChild(el('span', 'fl-markertext',
        `Gap: feed disconnected ${hhmmss(displayZone(), p.from)}–${hhmmss(displayZone(), p.to)}`));
      return row;
    }
    if (p.day) {
      const today = dayKey(Date.now());
      const label = p.day === today ? 'Today'
        : p.day === dayKey(Date.now() - 86_400_000) ? 'Yesterday'
          : new Date(`${p.day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const row = el('div', 'fl-row fl-dayrow');
      row.appendChild(el('span', 'fl-markertext', label));
      return row;
    }
    const kind = kindOf(p);
    const quiet = kind !== 'liq';
    const [sideTxt, tone] = sideText(p);
    const tier = quiet ? 0 : p.usd >= state.big ? 2 : p.usd >= state.hi ? 1 : 0;
    const row = el('div', `fl-row ${tone}${tier === 2 ? ' big' : tier === 1 ? ' hi' : ''}`);

    row.appendChild(el('span', 'fl-c fl-ctime', hhmmss(displayZone(), p.ts)));
    row.appendChild(el('span', 'fl-c fl-ccoin', nameOf(marketOf(p))));

    const side = el('span', `fl-c fl-cside ${tone}`);
    side.appendChild(el('span', 'fl-tag'));
    side.appendChild(el('span', null, sideTxt));
    if (kind === 'imminent' && Number.isFinite(p.away)) side.title = `${(p.away * 100).toFixed(1)}% from the mark`;
    if (kind === 'twap' && p.minutes > 0) {
      side.title = (p.minutes >= 60 ? `${(p.minutes / 60).toFixed(1)}h` : `${p.minutes}m`) + ` · ${compact(p.usd / p.minutes)}/min`;
    }
    row.appendChild(side);

    const usd = el('span', 'fl-c fl-cusd', compact(p.usd));
    usd.title = exactUsd(p.usd) + (kind === 'close' && Number.isFinite(p.pnl)
      ? ` · realised ${(p.pnl ?? 0) >= 0 ? '+' : '-'}${exactUsd(Math.abs(p.pnl))}` : '');
    row.appendChild(usd);

    const px = el('span', 'fl-c fl-cprice');
    if (kind === 'surge') { px.textContent = `vs ${compact(p.avg)}`; px.title = 'Average five-minute volume over the last day'; }
    else if (kind === 'deposit') { px.textContent = p.from ? shortAddr(p.from) : '—'; if (p.from) px.title = `From ${p.from}`; }
    else if (Number.isFinite(p.price)) px.textContent = priceText(p.price);
    else px.textContent = '—';
    row.appendChild(px);

    const sz = el('span', 'fl-c fl-csize', szText(p.size));
    if (Number.isFinite(p.size) && p.size > 0) sz.title = `${p.size.toLocaleString('en-US', { maximumFractionDigits: 8 })} ${nameOf(marketOf(p))}`;
    row.appendChild(sz);

    const who = el('span', 'fl-c fl-cwho', p.address ? shortAddr(p.address) : '—');
    if (p.address) {
      who.title = p.address;
      who.classList.add('opens');
      who.addEventListener('click', (ev) => { ev.stopPropagation(); if (handlers.onWallet) handlers.onWallet(p.address); });
    }
    row.appendChild(who);

    /* THE CONTEXT MENU: the shared native one, carrying the four actions that exist here.
       "Track wallet" and "Open wallet" are the wallet tracker's own features - this only calls
       them, it does not build a second one. */
    row.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      const entries = [];
      if (p.address) {
        entries.push({ label: 'Copy wallet', action: 'copywallet' });
        entries.push({ label: 'Copy price', action: 'copprice', disabled: !Number.isFinite(p.price) });
        entries.push({ sep: true });
        entries.push({ label: 'Open wallet', action: 'openwallet' });
        entries.push({ label: 'Track wallet', action: 'trackwallet' });
      } else if (Number.isFinite(p.price)) {
        entries.push({ label: 'Copy price', action: 'copprice' });
      }
      showMenuAt({ x: ev.clientX, y: ev.clientY }, entries, (id) => {
        const addr = String(p.address || '');
        if (id === 'copywallet') void navigator.clipboard?.writeText(addr);
        else if (id === 'copprice') void navigator.clipboard?.writeText(String(p.price));
        else if (id === 'openwallet') { if (handlers.onWallet) handlers.onWallet(addr); }
        else if (id === 'trackwallet') {
          import('./wallet-view.js').then((w) => { w.trackWallet(addr, nameOf(marketOf(p))); });
        }
      });
    });
    return row;
  };

  /* Virtualised paint: only the visible slice (plus overscan) exists in the DOM. The viewport
     carries the full height so the scrollbar is honest; rows are absolutely placed on the row
     lattice. A cascade of hundreds a second touches ~forty elements, not thousands. */
  function paint() {
    if (state.paintQueued || state.dead) return;
    state.paintQueued = true;
    requestAnimationFrame(() => {
      if (state.dead) return;
      state.paintQueued = false;
      const H = rowH();
      viewport.style.height = Math.max(state.view.length * H, 1) + 'px';
      const first = Math.max(0, Math.floor(list.scrollTop / H) - 6);
      const last = Math.min(state.view.length, Math.ceil((list.scrollTop + list.clientHeight) / H) + 6);
      const need = new Set();
      for (let i = first; i < last; i++) {
        const p = state.view[i];
        if (p._id == null) p._id = ++state.seq;
        need.add(p._id);
        let m = state.mounted.get(p._id);
        if (!m) {
          m = { el: rowEl(p), i };
          m.el.style.top = `calc(${i} * var(--fl-row-h))`;
          viewport.appendChild(m.el);
          state.mounted.set(p._id, m);
        } else if (m.i !== i) {
          m.i = i;
          m.el.style.top = `calc(${i} * var(--fl-row-h))`;
        }
      }
      for (const [id, m] of state.mounted) {
        if (!need.has(id)) { m.el.remove(); state.mounted.delete(id); }
      }
    });
  }

  const paintStateLine = () => {
    if (state.loading && !state.rows.length) { stateLine.textContent = 'Loading the recording…'; stateLine.hidden = false; return; }
    if (!state.view.length) {
      stateLine.textContent = state.rows.length ? 'Nothing matches the current filters.' : 'Waiting for the next liquidation.';
      stateLine.hidden = false;
    } else stateLine.hidden = true;
  };

  const paintTail = () => {
    tail.textContent = state.exhausted
      ? (state.rows.length ? 'Beginning of the recording' : '')
      : (state.loading ? 'Loading earlier prints…' : '');
    tail.classList.toggle('on', !!tail.textContent);
  };

  /* ================================================================= arrival */

  /* THE VIEW HOLDS STILL, and the row under the cursor never moves. New rows enter the model at
     the top; the SCROLL is compensated by exactly the height they added whenever the reader is
     anywhere but resting at the very top with the pointer outside the grid. The footer counts
     what is waiting; clicking it (or scrolling back to the top) takes the feed back to now. */
  const holding = () => state.paused || state.hover || list.scrollTop > 0;

  function jumpTop() {
    list.scrollTop = 0;
    state.unseen = 0;
    paintFoot();
    paint();
  }

  function add(batch) {
    if (!Array.isArray(batch) || !batch.length) return;
    const fresh = [];
    for (const p of batch) {
      if (!p || !Number.isFinite(p.usd)) continue;
      const k = keyOf(p);
      if (state.seen.has(k)) continue;
      state.seen.add(k);
      p._id = ++state.seq;
      state.rows.push(p);
      fresh.push(p);
    }
    if (!fresh.length) return;

    const last = state.rows[state.rows.length - 1];
    const outOfOrder = fresh.some((p, i) => i && p.ts < fresh[i - 1].ts) || fresh[0].ts < (last?.ts ?? 0) - 1;

    /* The coin rail grows from what has actually printed - Hyperliquid announces no list. */
    const seenM = new Set(state.symbols);
    let grew = false;
    for (const p of fresh) { const m = marketFor(p); if (m && !seenM.has(m)) { seenM.add(m); grew = true; } }
    if (grew) { state.symbols = [...seenM].sort(); state.labels = labelsFor(state.symbols); }

    /* The buffer is bounded at the OLD end, which is the bottom of the display; a trim there
       cannot move anything the reader is looking at. */
    if (state.rows.length > state.keep + 250) {
      const gone = state.rows.splice(0, state.rows.length - state.keep);
      for (const g of gone) state.seen.delete(keyOf(g));
      if (state.paused) state.pauseMark -= gone.length;
    }

    for (const p of fresh) if (p.ts > (state.lastTs ?? 0)) state.lastTs = p.ts;

    if (outOfOrder) {
      state.rows.sort((a, b) => a.ts - b.ts);
      recomputeView();
      paintFoot();
      scheduleStats();
      return;
    }

    const shown = fresh.filter(passes);
    if (state.paused) {
      state.buffered += shown.length;
      paintFoot();
      scheduleStats();
      return;
    }
    scheduleStats();
    if (!shown.length) return;

    if (holding()) {
      /* Compensate BEFORE the browser paints the taller viewport, in the same task: the content
         under the pointer stays on its pixels, and the arrival is felt only as the footer count
         and the scrollbar thumb. */
      state.view = shown.reverse().concat(state.view);
      list.scrollTop += shown.length * rowH();
      state.unseen += shown.length;
    } else {
      state.view = shown.reverse().concat(state.view);
      state.unseen = 0;
    }
    spliceDays();
    paint();
    paintStateLine();
    paintFoot();
  }

  /* A day boundary that arrives with the batch gets its divider without rebuilding the list. */
  function spliceDays() {
    const head2 = state.view[0];
    if (!head2 || head2.day || head2.gap) return;
    const second = state.view[1];
    if (!second || second.day || dayKey(head2.ts) === dayKey(second.ts)) return;
    state.view.splice(1, 0, { day: dayKey(second.ts), ts: second.ts, _id: ++state.seq });
  }

  /* ================================================================= scrollback
   *
   * The archive is the only copy of this data that exists, so reading back is reading our own
   * recording. `before` walks further back one page at a time; `min` is sent as zero so changing
   * the on-screen filter never refetches what is already held. */

  async function loadOlder() {
    if (state.loading || state.exhausted) return;
    state.loading = true;
    paintTail();
    paintStateLine();
    const before = state.oldest ?? state.rows[0]?.ts;
    try {
      const q = new URLSearchParams({ days: String(HISTORY_DAYS), min: '0', limit: String(PAGE) });
      if (before) q.set('before', String(before));
      const res = await fetch(`/api/flows/history?${q}`);
      const j = await res.json();
      const got = Array.isArray(j.rekt) ? j.rekt : [];
      const add2 = got.filter((p) => p && Number.isFinite(p.usd) && !state.seen.has(keyOf(p)));
      if (!j.more || !got.length) state.exhausted = true;
      state.oldest = Number.isFinite(j.oldest) ? j.oldest : before;
      if (add2.length) {
        for (const p of add2) { state.seen.add(keyOf(p)); p._id = ++state.seq; }
        const known = new Set(state.symbols);
        let grew = false;
        for (const p of add2) { const m = marketFor(p); if (m && !known.has(m)) { known.add(m); grew = true; } }
        if (grew) { state.symbols = [...known].sort(); state.labels = labelsFor(state.symbols); }
        state.rows = add2.concat(state.rows).sort((a, b) => a.ts - b.ts);
        if (state.paused) state.pauseMark += add2.length;
        /* Older rows join the BOTTOM of a newest-first list. If the reader is sitting at the
           very bottom of the recording, follow it down by exactly what the page added. */
        const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 8;
        recomputeView();
        if (atBottom) list.scrollTop = list.scrollHeight;
      }
    } catch {
      state.exhausted = true;   // no archive reachable; the live feed still runs
    } finally {
      state.loading = false;
      paintTail();
      paintStateLine();
    }
  }

  /* Fill on open until there is something to scroll. */
  async function fill(maxPages = 10) {
    for (let i = 0; i < maxPages; i++) {
      if (state.exhausted) break;
      if (list.scrollHeight > list.clientHeight + 40) break;
      const before = state.rows.length;
      await loadOlder();
      if (state.rows.length === before) break;
    }
    paintStateLine();
  }

  list.addEventListener('scroll', () => {
    paint();
    if (list.scrollTop <= 0 && state.unseen && !state.paused) { state.unseen = 0; paintFoot(); }
    if (list.scrollTop + list.clientHeight > list.scrollHeight - 400) void loadOlder();
  }, { passive: true });

  /* HOVER HOLDS THE VIEW: while the pointer is inside the grid nothing may shift under it,
     whatever the scroll position is. */
  list.addEventListener('pointerenter', () => { state.hover = true; });
  list.addEventListener('pointerleave', () => { state.hover = false; });

  newBtn.addEventListener('click', jumpTop);

  /* ================================================================= footer */

  function paintConn() {
    const last = state.lastTs ? ` · last ${hhmmss(displayZone(), state.lastTs)}` : '';
    conn.textContent = state.stream === 'live' ? `Connected${last}`
      : state.stream === 'reconnecting' ? `Reconnecting${last}`
        : state.stream === 'down' ? `Disconnected${last}` : `Connecting${last}`;
    conn.classList.toggle('bad', state.stream !== 'live');
  }

  function paintFoot() {
    paintConn();
    if (state.paused && state.buffered) newBtn.textContent = `Paused · ${state.buffered} buffered`;
    else if (state.unseen) newBtn.textContent = `${state.unseen} new`;
    newBtn.hidden = !(state.paused ? state.buffered : state.unseen);
  }

  function paintStats() {
    const span = WINDOWS.find(([id]) => id === state.win)?.[1] ?? 3_600_000;
    const cut = Number.isFinite(span) ? Date.now() - span : -Infinity;
    let n = 0; let longs = 0; let shorts = 0; let max = 0;
    /* The buffer is ascending: walk from the newest end and stop at the window's edge. */
    for (let i = state.rows.length - 1; i >= 0; i--) {
      const p = state.rows[i];
      if (p.gap || p.ts < cut) continue;
      if (!passes(p)) continue;
      n++;
      if (kindOf(p) === 'liq') {
        if (p.side === 'long') longs += p.usd; else shorts += p.usd;
      }
      if (p.usd > max) max = p.usd;
    }
    stats.textContent = `${n.toLocaleString('en-US')} events · Long ${compact(longs)} · Short ${compact(shorts)}`
      + (max > 0 ? ` · Max ${compact(max)}` : '');
  }
  const scheduleStats = () => {
    if (state.statsQueued) return;
    state.statsQueued = true;
    setTimeout(() => { state.statsQueued = false; paintStats(); }, 250);
  };

  winBtn.addEventListener('click', () => {
    const r = winBtn.getBoundingClientRect();
    showMenuAt({ x: r.left, y: r.bottom + 3, minW: r.width }, WINDOWS.map(([id]) => ({
      label: `Last ${id}`, action: id, checked: state.win === id,
    })), (id) => {
      state.win = id;
      try { localStorage.setItem(WIN_KEY, id); } catch { /* session only */ }
      winBtn.textContent = `Last ${state.win}`;
      paintStats();
    });
  });
  winBtn.textContent = `Last ${state.win}`;

  /* The window slides: a 5m window is a different cut five minutes later. */
  const statsTimer = setInterval(() => { if (!state.dead) paintStats(); }, 1000);

  /* ================================================================= coins menu */

  const paintCoinsBtn = () => {
    coinLabel.textContent = state.coins.size ? `Coins: ${state.coins.size}` : 'Coins: All';
  };

  coinBtn.addEventListener('click', () => {
    const panel = el('div', 'fl-cpanel');
    const find = el('input', 'fl-find');
    find.type = 'text';
    find.placeholder = 'Find a market';
    find.spellcheck = false;
    panel.appendChild(find);
    const acts = el('div', 'fl-cacts');
    const all = el('button', 'fl-clink', 'All');
    const none = el('button', 'fl-clink', 'None');
    all.type = 'button';
    none.type = 'button';
    acts.append(all, none);
    panel.appendChild(acts);
    const box = el('div', 'fl-cbox');
    panel.appendChild(box);

    const counts = () => {
      const n = new Map();
      for (const p of state.rows) { const m = marketFor(p); if (m && passesSansKind(p)) n.set(m, (n.get(m) ?? 0) + 1); }
      return n;
    };

    /* BUSIEST FIRST, with the count each market is worth under today's filters - a switch you
       are about to throw should say what throwing it will cost. */
    const paintList = () => {
      box.textContent = '';
      const q = find.value.trim().toUpperCase();
      const n = counts();
      const order = state.symbols.slice().sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || a.localeCompare(b));
      let shown = 0;
      for (const sym of order) {
        const label = nameOf(sym);
        /* A market already chosen stays visible whatever is typed, or clearing a filter would
           mean un-typing the search that hid it first. */
        if (q && !label.toUpperCase().includes(q) && !state.coins.has(sym)) continue;
        const on = state.coins.has(sym);
        const row = el('label', 'fl-check');
        const cb = el('input');
        cb.type = 'checkbox';
        cb.checked = on;
        row.appendChild(cb);
        row.appendChild(el('span', 'fl-checkname', label));
        row.appendChild(el('span', 'fl-checknote', n.get(sym) ? String(n.get(sym)) : ''));
        row.addEventListener('click', (ev) => {
          ev.preventDefault();
          if (on) state.coins.delete(sym); else state.coins.add(sym);
          try { localStorage.setItem(COINS_KEY, JSON.stringify([...state.coins])); } catch { /* ok */ }
          paintCoinsBtn();
          applyFilters();
          paintList();
        });
        box.appendChild(row);
        shown++;
      }
      if (!state.symbols.length) box.appendChild(el('div', 'fl-pnote', 'Waiting for the market list.'));
      else if (!shown) box.appendChild(el('div', 'fl-pnote', `Nothing matching "${find.value.trim()}".`));
    };
    find.addEventListener('input', paintList);
    all.addEventListener('click', () => {
      state.coins.clear();
      try { localStorage.setItem(COINS_KEY, '[]'); } catch { /* ok */ }
      paintCoinsBtn(); applyFilters(); paintList();
    });
    none.addEventListener('click', () => {
      /* None is the literal reading of the checkbox list: every box unticked, nothing shown -
         the honest parent state of a list whose boxes are all clear, and one click away from
         All again. */
      state.coins = new Set(state.symbols);
      try { localStorage.setItem(COINS_KEY, JSON.stringify([...state.coins])); } catch { /* ok */ }
      paintCoinsBtn(); applyFilters(); paintList();
    });
    paintList();
    const r = coinBtn.getBoundingClientRect();
    showPanelAt({ x: r.right - 264, y: r.bottom + 3 }, panel, 'fl-cmenu');
    setTimeout(() => { find.focus(); }, 30);
  });

  /* ================================================================= settings */

  setBtn.addEventListener('click', () => {
    const panel = el('div', 'fl-spanel');

    panel.appendChild(el('div', 'fl-shead', 'Filters'));
    panel.appendChild(sNumRow('Min size (USD)', state.min, { min: 0, step: 10000 }, (n) => {
      state.min = n; writeNum(MIN_KEY, n); minInput.value = String(n); applyFilters();
    }));
    panel.appendChild(sNumRow('Max size (USD, 0 = off)', state.max, { min: 0, step: 10000 }, (n) => {
      state.max = n; writeNum(MAX_KEY, n); applyFilters();
    }));

    panel.appendChild(el('div', 'fl-shead', 'Size emphasis'));
    panel.appendChild(sNumRow('Highlight at (USD)', state.hi, { min: 1, step: 50000 }, (n) => {
      state.hi = n; writeNum(HI_KEY, n); recomputeView();
    }, 'At or above this, values print bright'));
    panel.appendChild(sNumRow('Large at (USD)', state.big, { min: 1, step: 100000 }, (n) => {
      state.big = n; writeNum(BIG_KEY, n); recomputeView();
    }, 'Semi-bold, plus a 2px edge in the side colour'));

    panel.appendChild(el('div', 'fl-shead', 'Grid'));
    panel.appendChild(sNumRow('Rows kept', state.keep, { min: 200, max: 50000, step: 500 }, (n) => {
      state.keep = n; writeNum(KEEP_KEY, n);
    }, 'Older rows are dropped beyond this; they stay in the recording'));
    /* The clock follows the app's own setting - stated here, chosen in Chart settings. */
    const tzRow = el('div', 'fl-srow fl-stz');
    tzRow.appendChild(el('span', 'fl-sname', 'Time zone'));
    tzRow.appendChild(el('span', 'fl-stzval', `${zoneLabel(displayZone())} · follows Chart settings`));
    panel.appendChild(tzRow);

    panel.appendChild(el('div', 'fl-snote', 'Columns'));
    for (const c of COLS) {
      const row = el('label', 'fl-check');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = !cols.hidden.includes(c.id);
      row.appendChild(cb);
      row.appendChild(el('span', 'fl-checkname', c.label));
      row.addEventListener('click', (ev) => {
        ev.preventDefault();
        const shownNow = cols.hidden.includes(c.id);
        if (shownNow) cols.hidden = cols.hidden.filter((h) => h !== c.id);
        else if (COLS.length - cols.hidden.length > 1) cols.hidden.push(c.id);
        cb.checked = shownNow;
        try { localStorage.setItem(COLS_KEY, JSON.stringify({ w: cols.widths, hidden: cols.hidden })); } catch { /* ok */ }
        buildHeader();
        paint();
      });
      panel.appendChild(row);
    }

    /* The event switches this feed has always carried, restyled as the checkboxes they are.
       Their behaviour - the counts, the migrations, the persistence - is untouched. */
    panel.appendChild(el('div', 'fl-shead', 'Events'));
    const kindList = el('div', 'fl-kindlist');
    panel.appendChild(kindList);
    const paintKinds = () => {
      kindList.textContent = '';
      const counts2 = Object.fromEntries(KIND_ORDER.map((k) => [k, 0]));
      for (const p of state.rows) { const k = kindOf(p); if (counts2[k] != null && passesSansKind(p)) counts2[k]++; }
      for (const k of KIND_ORDER) {
        const on = state.kinds.has(k);
        const row = el('label', 'fl-check');
        const cb = el('input');
        cb.type = 'checkbox';
        cb.checked = on;
        row.appendChild(cb);
        row.appendChild(el('span', 'fl-checkname', KIND_LABEL[k]));
        row.appendChild(el('span', 'fl-checknote', counts2[k] ? String(counts2[k]) : ''));
        row.addEventListener('click', (ev) => {
          ev.preventDefault();
          if (on && state.kinds.size > 1) state.kinds.delete(k); else state.kinds.add(k);
          try { localStorage.setItem(KINDS_KEY, JSON.stringify([...state.kinds])); } catch { /* ok */ }
          applyFilters();
          paintKinds();
        });
        kindList.appendChild(row);
      }
    };
    paintKinds();

    const reset = el('button', 'ctl fl-reset', 'Reset filters');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      state.min = DEFAULT_MIN; state.max = 0; state.side = 'both'; state.coins.clear();
      writeNum(MIN_KEY, state.min); writeNum(MAX_KEY, 0);
      try { localStorage.setItem(SIDE_KEY, 'both'); localStorage.setItem(COINS_KEY, '[]'); } catch { /* ok */ }
      minInput.value = String(state.min);
      paintSeg(); paintCoinsBtn();
      applyFilters();
    });
    const resetRow = el('div', 'fl-sreset');
    resetRow.appendChild(reset);
    panel.appendChild(resetRow);

    const r = setBtn.getBoundingClientRect();
    showPanelAt({ x: Math.min(r.right - 274, innerWidth - 284), y: r.bottom + 3 }, panel, 'fl-smenu');
  });

  /* One labelled number row: commit only on change, never while typing. */
  function sNumRow(label, value, opts, onCommit, note) {
    const row = el('label', 'fl-srow');
    if (note) row.title = note;
    row.appendChild(el('span', 'fl-sname', label));
    const input = el('input', 'fl-num fl-snum');
    input.type = 'number';
    input.min = String(opts.min ?? 0);
    if (opts.max != null) input.max = String(opts.max);
    input.step = String(opts.step ?? 1000);
    input.value = String(value);
    input.addEventListener('change', () => {
      const n = Math.floor(Number(input.value));
      const clamped = Number.isFinite(n) ? Math.max(opts.min ?? 0, Math.min(opts.max ?? Infinity, n)) : value;
      input.value = String(clamped);
      if (clamped !== value) onCommit(clamped);
    });
    row.appendChild(input);
    return row;
  }

  /* ================================================================= stream */

  const src = new EventSource('/api/flows');
  state.src = src;
  src.onopen = () => {
    if (state.gapFrom != null) closeGap(Date.now());
    state.stream = 'live';
    paintFoot();
  };
  src.addEventListener('source', () => {
    if (state.stream === 'connecting') { state.stream = 'live'; paintFoot(); }
  });
  src.onmessage = (ev) => {
    let batch;
    try { batch = JSON.parse(ev.data); } catch { return; }
    if (state.gapFrom != null) closeGap(Date.now());
    if (state.stream !== 'live') { state.stream = 'live'; paintFoot(); }
    add(batch);
  };
  src.onerror = () => {
    if (state.stream === 'live' || state.stream === 'reconnecting') {
      if (state.gapFrom == null) state.gapFrom = Date.now();
      state.stream = src.readyState === 2 ? 'down' : 'reconnecting';
    }
    paintFoot();
  };

  /* A dropout is not a quiet market. The gap gets one grey divider where it happened - missing
     data is never silently papered over by whatever came next. */
  function closeGap(at) {
    const from = state.gapFrom;
    state.gapFrom = null;
    if (at - from < 5000) return;   /* a blip the reconnect covered is not missing data */
    const gap = { gap: true, from, to: at, ts: from, _id: ++state.seq };
    let idx = state.rows.length;
    for (let i = state.rows.length - 1; i >= 0; i--) { if (state.rows[i].ts <= from) { idx = i + 1; break; } }
    state.rows.splice(idx, 0, gap);
    recomputeView();
  }

  /* Open onto history rather than onto an empty room. */
  void fill();
  paintFilterState();
  paintCoinsBtn();
  paintFoot();
  paintStats();
  paintStateLine();

  /* The probe handle: read-only state for the verification harness (and for war audits - the
     greppable marker is window.__liqFeed). Nothing in the product reads it. */
  if (typeof window !== 'undefined' && !PHONE) {
    window.__liqFeed = {
      version: '21z.107',
      rawCount: () => state.rows.length,
      viewCount: () => state.view.length,
      raw: (n = 50) => state.rows.slice(-n).filter((p) => !p.gap).reverse(),
      settings: () => ({
        min: state.min, max: state.max, side: state.side, coins: [...state.coins],
        hi: state.hi, big: state.big, keep: state.keep, win: state.win,
        cols: { w: { ...cols.widths }, hidden: [...cols.hidden] },
      }),
      statsText: () => stats.textContent,
      connText: () => conn.textContent,
      closeStream: () => state.src?.close(),
    };
  }

  const ro = new ResizeObserver(() => paint());
  ro.observe(list);

  inst = {
    destroy() {
      if (!live.has(inst)) return;
      live.delete(inst);
      state.dead = true;
      state.src?.close();
      clearInterval(statsTimer);
      ro.disconnect();
      if (typeof window !== 'undefined' && window.__liqFeed?.version === '21z.107') delete window.__liqFeed;
      root.remove();
    },
  };
  live.add(inst);
  return inst;
}
