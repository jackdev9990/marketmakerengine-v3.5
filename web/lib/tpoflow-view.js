/* TPO FLOW: market profile as its own workstation, not as an overlay.
 *
 * ------------------------------------------------------------------ why it is a separate view
 *
 * The chart draws TPO where the session SITS - pinned to the timeline, so a profile is as wide as
 * the hours it took and no wider. That is the right answer on a chart, and it is the wrong answer
 * when the question is "compare these fourteen days". At any zoom that fits two weeks on screen,
 * fourteen profiles are fourteen smears three pixels apart.
 *
 * This board answers the other question. Every session gets the width it needs to be READ, laid
 * out left to right against ONE shared price scale, so the distributions line up and the thing
 * market profile is for - where value moved, and where it stopped - is the shape of the page.
 *
 * ------------------------------------------------------------------ what it adds
 *
 * A profile is a picture; the reading is a set of facts about it. The board carries those beside
 * it, because a trader marking up a session writes down the same eight numbers every time:
 * POC, value area and its width, the initial balance, the range extension either side, the
 * rotation factor, where the close sat, and what kind of day it was. tpo-analysis.js computes
 * them, with every threshold written out where it can be argued with.
 *
 * NAKED POCs are the one thing here that no single session knows. A POC no later session traded
 * back to is the most-watched carry-over level in this method, and it is a fact about the
 * SEQUENCE - so it is computed across the board and drawn as a level that runs to the right edge.
 *
 * ------------------------------------------------------------------ one implementation
 *
 * The blocks, letters, value area, rays and structure marks come from tpo-render.js, the same
 * code the chart overlay uses, through drawProfile(). Two market-profile renderers would drift
 * within a week and then disagree with each other in front of the user, which is worse than
 * either being wrong.
 */

import { PALETTE, short, full, fontStack, snapTextOn } from './draw.js';
import { tpo } from './profile.js';
import { drawProfile, buildTpoConfig } from './tpo-render.js';
import { readSession, nakedPocs } from './tpo-analysis.js';
import { foldSessions, loadMerges, saveMerges, toggleMerge } from './tpo-merge.js';
import { lucide } from './icons.js';
import { acquireStream } from './live-streams.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const PREF_KEY = 'orderflow.tpoflow.v1';

/* How many profiles are ON SCREEN at once, which is the only number a reader of this board
 * actually chooses. It is not how many are loaded: history is always deeper than the pane so you
 * can scroll back into it, and the pane always divides evenly into the count you picked.
 *
 * Making this "how many to fetch" instead was the first version and it was the wrong control.
 * Twenty profiles fetched and three of them visible is not a twenty-session board; it is a
 * three-session board with a very long scrollbar, and the price axis then had to fit seventeen
 * sessions nobody could see, which squashed the three that were visible into hairlines.
 */
const SPANS = [
  { label: '5', show: 5, days: 25 },
  { label: '10', show: 10, days: 45 },
  { label: '20', show: 20, days: 90 },
];

const PERIODS = [15, 30, 60];
const SPLITS = ['Session', 'UTC+00', 'Week', 'Month'];

/* The gutter between two profiles. Wide enough that two adjacent distributions never read as one,
   narrow enough that twenty of them still fit. */
const GUTTER = 26;
const AXIS_W = 62;
const HEAD_H = 34;
const PAD_TOP = 10;
const PAD_BOTTOM = 26;

/* Only one board at a time per document, the same contract every other view here keeps. */
let live = null;

export function closeTpoFlow() {
  if (live) { live.destroy(); live = null; }
}

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return {
      span: SPANS.some((s) => s.label === p.span) ? p.span : '10',
      period: PERIODS.includes(p.period) ? p.period : 30,
      split: SPLITS.includes(p.split) ? p.split : 'Session',
      letters: p.letters !== false,
      table: p.table !== false,
      naked: p.naked !== false,
    };
  } catch {
    return { span: '10', period: 30, split: 'Session', letters: true, table: true, naked: true };
  }
}

function savePrefs(p) {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch { /* private mode */ }
}

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const dayName = (ms) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(ms).getUTCDay()];

/** Price formatter that keeps the instrument's own resolution without printing noise. */
function priceFmt(tick) {
  /* Unknown means "show enough": an instrument whose step has not been reported yet is far more
     likely to be a cheap coin printed as 0.0 than an index printed with four decimals. */
  const dp = !(tick > 0) ? 4
    : tick >= 1 ? 0 : tick >= 0.1 ? 1 : tick >= 0.01 ? 2 : tick >= 0.001 ? 3 : tick >= 0.0001 ? 4 : 5;
  return (p) => (Number.isFinite(p) ? full(p, dp) : '-');
}

/**
 * Mount the board.
 *
 * @param {HTMLElement} host
 * @param {object} handlers { onBack, api } - api is the same contract the order book takes
 */
export function renderTpoFlow(host, handlers = {}) {
  closeTpoFlow();
  const api = handlers.api || {};
  const prefs = loadPrefs();

  const root = el('div', 'tpf-root');
  const state = {
    bars: [],
    sessions: [],
    reads: [],
    naked: new Map(),
    loading: true,
    error: '',
    /* Price window. null means "fit the data", which is what a board opens on and what the
       Fit button puts back. */
    lo: null,
    hi: null,
    scrollX: 0,
    layout: [],
    selected: -1,
    hover: null,
    liveOn: false,
    /* The venue's own price step, from the response. Used for how many decimals a price is
       printed with; 0 until the first load answers. */
    exchangeTick: 0,
    /* Composite profiles, by session key. See "merges" below. */
    merges: loadMerges(venueOf(), symbolOf()),
    groups: [],
    opts: null,
  };

  /* ------------------------------------------------------------------ chrome */

  /* `panel-head` marks this as the panel's title bar: when the view is a cell in the shell's
     grid it boots bare, with no tab strip, so its header is the handle someone drags to move
     it. One class, so the page arms whichever view it mounted - see armPanelHandle. */
  const head = el('div', 'tpf-head panel-head');
  if (handlers.onBack) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => { destroy(); handlers.onBack(); });
    head.appendChild(back);
  }

  const title = el('div', 'tpf-title');
  title.appendChild(el('span', 'tpf-name', 'TPO Flow'));
  const instr = el('span', 'tpf-instr');
  title.appendChild(instr);
  const liveBadge = el('span', 'tpf-live', 'LIVE');
  liveBadge.hidden = true;
  title.appendChild(liveBadge);
  head.appendChild(title);

  const bar = el('div', 'tpf-controls');
  head.appendChild(bar);
  root.appendChild(head);

  /** A labelled group of mutually exclusive chips. */
  function segment(label, values, get, set, fmt = (v) => String(v)) {
    const wrap = el('div', 'tpf-seg');
    wrap.appendChild(el('span', 'tpf-seglabel', label));
    const btns = [];
    for (const v of values) {
      const b = el('button', 'chip tpf-chip', fmt(v));
      b.type = 'button';
      b.addEventListener('click', () => { set(v); paintSeg(); });
      wrap.appendChild(b);
      btns.push([b, v]);
    }
    const paintSeg = () => { for (const [b, v] of btns) b.classList.toggle('on', get() === v); };
    paintSeg();
    wrap.repaint = paintSeg;
    bar.appendChild(wrap);
    return wrap;
  }

  const segSpan = segment('Show', SPANS.map((s) => s.label),
    () => prefs.span, (v) => { prefs.span = v; savePrefs(prefs); state.forcedMult = 0; load(); });
  const segPeriod = segment('Period', PERIODS,
    () => prefs.period, (v) => {
      prefs.period = v;
      savePrefs(prefs);
      state.forcedMult = 0;
      load();
    }, (v) => `${v}m`);
  const segSplit = segment('Split', SPLITS,
    () => prefs.split, (v) => {
      prefs.split = v;
      savePrefs(prefs);
      state.forcedMult = 0;
      rebuild();
      draw();
    });

  const toggles = el('div', 'tpf-seg');
  bar.appendChild(toggles);
  function toggle(label, get, set) {
    const b = el('button', 'chip tpf-chip', label);
    b.type = 'button';
    b.classList.toggle('on', get());
    b.addEventListener('click', () => { set(!get()); b.classList.toggle('on', get()); });
    toggles.appendChild(b);
    return b;
  }
  toggle('Letters', () => prefs.letters,
    (v) => { prefs.letters = v; savePrefs(prefs); draw(); });
  toggle('Naked POC', () => prefs.naked,
    (v) => { prefs.naked = v; savePrefs(prefs); draw(); });
  toggle('Table', () => prefs.table, (v) => {
    prefs.table = v;
    savePrefs(prefs);
    root.classList.toggle('tpf-notable', !prefs.table);
    resize();
  });

  /* Only present when there is something to undo. A permanent "Reset merges" on a board with no
     merges is a control that spends a slot to do nothing. */
  const unmerge = el('button', 'chip tpf-chip tpf-unmerge', 'Reset merges');
  unmerge.type = 'button';
  unmerge.hidden = true;
  unmerge.addEventListener('click', () => resetMerges());
  bar.appendChild(unmerge);
  function paintMergeChip() {
    /* Based on what is actually MERGED, not on what is stored. A merge is remembered by session
       key and only applies while both of its ends are on the board, so a stored merge from
       another span left a "Reset merges" chip standing over a board with no composite on it -
       a control offering to undo something the reader cannot see. */
    unmerge.hidden = !state.groups.some((g) => g.merged);
  }

  const stat = el('span', 'tpf-stat');
  bar.appendChild(stat);

  const fit = el('button', 'ctl tpf-fit');
  fit.type = 'button';
  fit.title = 'Fit every profile to the pane';
  fit.appendChild(lucide('maximize', 14));
  fit.addEventListener('click', () => {
    state.pinned = false;
    state.lo = null;
    state.hi = null;
    state.scrollX = 1e9;
    draw();
  });
  bar.appendChild(fit);

  /* ------------------------------------------------------------------ body */

  const body = el('div', 'tpf-body');
  const boardWrap = el('div', 'tpf-board');
  const canvas = el('canvas', 'tpf-canvas');
  boardWrap.appendChild(canvas);
  const note = el('div', 'tpf-note');
  boardWrap.appendChild(note);
  body.appendChild(boardWrap);

  const side = el('div', 'tpf-side');
  const detail = el('div', 'tpf-detail');
  side.appendChild(detail);
  const tableHost = el('div', 'tpf-tablewrap');
  side.appendChild(tableHost);
  body.appendChild(side);
  root.appendChild(body);
  if (!prefs.table) root.classList.add('tpf-notable');

  host.appendChild(root);

  /* Labels snap to the pixel grid like every other surface - the text gate flags raw fillText. */
  const ctx = snapTextOn(canvas.getContext('2d'));
  let dpr = 1;
  let W = 0;
  let H = 0;

  /* ------------------------------------------------------------------ data */

  const spanOf = () => SPANS.find((x) => x.label === prefs.span) || SPANS[1];

  function fetchRange() {
    const span = spanOf();
    const to = new Date();
    const from = new Date(to.getTime() - span.days * 86_400_000);
    /* Keep more than fits, so there is somewhere to scroll to, and bound it so a wide split does
       not build a hundred profiles the pane will never show. */
    return { from: iso(from.getTime()), to: iso(to.getTime()), keep: Math.min(120, span.show * 5) };
  }

/* THE TICK THIS BOARD ASKS FOR, which is not the instrument's tick.
 *
 * Two things go wrong when a profile board asks for the venue's own tick. The cheap one is
 * weight: ninety days of thirty-minute bars carrying $1 cells is fifty megabytes of JSON to draw
 * a page whose rows are twenty-five dollars tall - a factor of twenty-five thrown away on
 * arrival. The expensive one is silent: below a dollar the server cannot roll up from its $1 base
 * grid for BTCUSD, so it reads the fine store and CLAMPS the window to what it can serve. A board
 * that asked for the real half-dollar tick got four days when it asked for thirty, and nothing on
 * the page said so.
 *
 * So the request is sized to the page: one cheap daily probe gives the window's price range, and
 * the tick asked for is the first round number that keeps that range under ~600 rows - more rows
 * than the pane has pixels for, so nothing that could have been seen is lost.
 *
 * THE LADDER IS RELATIVE, and the first version of it was not. It was a list of whole dollars
 * floored at one, which is right for an instrument priced in tens of thousands and nonsense for
 * one priced at twenty cents: DOGEUSDT came out with a ONE DOLLAR row on a $0.22 coin, so the
 * whole profile collapsed into a single row and the board printed a POC of 0.0. A tick is a
 * fraction of a price, never a constant.
 */
const MAX_ROWS = 600;

  /** The next round number at or above x: 1, 2, 2.5 or 5 times a power of ten. */
  function niceTick(x) {
    if (!(x > 0)) return 0;
    const mag = 10 ** Math.floor(Math.log10(x));
    for (const f of [1, 2, 2.5, 5]) if (x <= f * mag) return f * mag;
    return 10 * mag;
  }

  /**
   * One daily request, for the price range and the finest grid the server actually has.
   *
   * The probe's own tick has to be one that EXISTS or the request 404s - and a 404 here is not a
   * dead end, because the server names the grids it does have in `available[]`. So: try the
   * instrument's own step, and if that is not a grid, take the coarsest one it offered.
   */
  async function probeTick(symbol, venue, from, to) {
    /* NO INVENTED FLOOR. A view has no chart behind it, so the venue's own step is often still
       0 here - and a hard fallback of a cent put a ten-cent row on a twenty-cent coin, which is
       the same class of mistake as the whole-dollar ladder it replaced. Unknown means unknown;
       the grid the server reports is the floor that matters. */
    const exch = api.tick && api.tick() > 0 ? api.tick() : 0;
    const ask = async (tick) => {
      const q = new URLSearchParams({ symbol, venue, tf: '1440', tick: String(tick), from, to });
      const r = await fetch(`/api/bars?${q}`);
      return r.json();
    };
    /* The first ask has to be a POSITIVE tick or the server rejects it outright - "tickSize must
       be > 0" - and that rejection carries no `available` list, so the recovery below never
       fires and the probe returns nothing useful. The tab's own tick is the first guess: it is
       whatever the chart last used, it is always positive, and when it is wrong for this
       instrument the 404 names the grids that are right. */
    const get = api.get || (() => undefined);
    const first = exch > 0 ? exch : (Number(get('chart.tickSize')) || 1);
    try {
      let j = await ask(first);
      if (j.error && Array.isArray(j.available) && j.available.length) {
        /* The coarsest grid it has is also the cheapest thing to ask it for. */
        const coarsest = j.available.reduce((a, b) => (b.tick > a.tick ? b : a));
        j = await ask(coarsest.tick);
      }
      const bars = j.bars || [];
      if (!bars.length) return exch || 0;
      let lo = Infinity;
      let hi = -Infinity;
      for (const b of bars) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }
      if (!Number.isFinite(lo) || hi <= lo) return exch || 0;
      /* FLOORED BY THE SERVER'S FINEST GRID, and by nothing else.
         The client's own `api.tick()` used to be part of this max, and on a view it is whatever
         the last chart left behind: it read 0.1 on DOGEUSDT, whose real step the server reports
         as 0.00001, so a $0.22 coin got a ten-cent row and the whole profile collapsed to one
         line with a POC of 0.0. The venue's step is a floor on how FINE a grid can be, never on
         how coarse a row must be, and the only authority on it is the response. */
      const finest = (j.source && (j.source.finest || j.source.tick)) || 0;
      return Math.max(finest, niceTick((hi - lo) / MAX_ROWS));
    } catch {
      return exch || 0;
    }
  }

  async function load() {
    state.loading = true;
    state.error = '';
    state.clamped = '';
    draw();
    const symbol = api.symbol ? api.symbol() : 'BTCUSD';
    const venue = api.venue ? api.venue() : 'bybit';
    instr.textContent = `${symbol} · ${venue}`;
    const { from, to, keep } = fetchRange();
    const token = ++loadToken;
    try {
      const tick = await probeTick(symbol, venue, from, to);
      if (token !== loadToken) return;         // a later span click owns the board now
      const q = new URLSearchParams({
        symbol, venue, tf: String(prefs.period), tick: String(tick), from, to,
      });
      const r = await fetch(`/api/bars?${q}`);
      const j = await r.json();
      if (token !== loadToken) return;
      if (j.error) throw new Error(j.error);
      state.bars = Array.isArray(j.bars) ? j.bars : [];
      state.cellTick = j.tick || tick;
      /* The VENUE'S step, as the response reports it - which is the only place that knows. The
         client's cached copy is whatever instrument the last chart was on, and formatting DOGE
         with BTCUSD's step printed every price on the board as 0.0. */
      if (j.exchangeTick > 0) state.exchangeTick = j.exchangeTick;
      state.footprint = j.footprint !== false;
      /* The server says when it could not serve the whole window. Saying so on the page is the
         difference between "there are only four sessions" and "we only have four". */
      const w = j.window || {};
      state.clamped = w.clamped ? `history served from ${w.servedFrom}` : '';
      state.keep = keep;
      state.loading = false;
      rebuild();
      paintMergeChip();
      state.pinned = false;
      state.lo = null;
      state.hi = null;
      state.scrollX = 1e9;              // open on the newest session, as a chart does
      draw();
      startLive();
    } catch (e) {
      if (token !== loadToken) return;
      state.loading = false;
      state.error = String(e.message || e);
      draw();
    }
  }
  let loadToken = 0;

  /** Recompute the model. Cheap enough to run on every settings flip, and never on a frame. */
  function rebuild() {
    const tick = state.cellTick || (api.tick ? api.tick() : 10);
    const get = api.get || (() => undefined);
    const mult = Math.max(1, Number(get('tpoSet.ticksPerBarMult')) || 1);
    /* The board's row height is chosen for LEGIBILITY over the whole window, not per session, so
       every profile on the page shares one grid and two of them can be compared by eye. A shipped
       multiplier of 1 means "decide for me", which is the same contract the chart keeps. */
    const rowMult = mult > 1 ? mult : (state.forcedMult || autoRowMult(tick));
    state.opts = {
      periodMs: prefs.period * 60_000,
      splitBy: prefs.split,
      sessionKind: prefs.split,
      /* The board split on UTC days whatever `data.session` said - it never passed one. So a
         NASDAQ chart and the NASDAQ board disagreed about which day was which, and the board was
         the one that was wrong. */
      session: get('data.session') || 'Default UTC',
      tickSize: tick,
      ticksPerBar: rowMult,
      valueAreaPct: (Number(get('tpo.vaPerc')) || 68) / 100,
      useVolumeForVa: !!get('tpoVa.useVolumeForVa'),
      ibCandles: Math.max(1, Number(get('tpoIb.candles')) || ibDefault()),
      singleMinRows: Math.max(1, Number(get('tpoSingle.minRows')) || 3),
      buyTailMinRows: Math.max(1, Number(get('tpoTails.btMinRows')) || 1),
      sellTailMinRows: Math.max(1, Number(get('tpoTails.stMinRows')) || 3),
      poorHighMinBlocks: Math.max(1, Number(get('tpoPoor.phMinBlocks')) || 2),
      poorLowMinBlocks: Math.max(1, Number(get('tpoPoor.plMinBlocks')) || 2),
    };
    const model = tpo(state.bars, state.opts);
    const all = model.sessions || [];
    state.sessions = all.slice(Math.max(0, all.length - (state.keep || 20)));
    state.reads = state.sessions.map(readSession);
    state.naked = nakedPocs(state.sessions);
    state.rowMult = rowMult;
    if (state.selected >= state.sessions.length) state.selected = state.sessions.length - 1;
    buildGroups();
    paintTable();
    paintDetail();
  }

/* ------------------------------------------------------------------ merges
 *
 * A COMPOSITE PROFILE, which is the thing multi-day market profile is actually read on.
 *
 * A week of sessions side by side answers "what happened each day". Merged into one distribution
 * it answers the different and more useful question - where the WEEK's value is, and whether the
 * last two days accepted it or rejected it - and that is a shape no arrangement of five separate
 * profiles shows you. The reference has had this since its quick-access menu grew a "Reset all
 * merges" row; this board had five profiles and no way to ask the question.
 *
 * It is built by running the SAME model over the merged range with the split turned off, so a
 * composite is a profile in every respect: its own value area, its own POC, its own initial
 * balance, its own single prints. Nothing here re-implements any of that.
 *
 * Merges are stored by session KEY rather than by index, because the index of a Tuesday changes
 * every time the window scrolls or the span control is touched, and a merge that silently moved
 * to a different week would be worse than one that disappeared.
 */

  /** Re-derive the drawable groups: singles and composites, oldest first.
   *
   * The folding itself is in tpo-merge.js because the CHART folds the same list the same way. A
   * merge made here shows there, which it has to: they are two views of one profile, and a
   * composite that exists on one of them and not the other is two products. */
  function buildGroups() {
    state.groups = foldSessions(state.sessions, state.bars, state.opts, state.merges)
      .map((g) => ({ ...g, read: g.merged ? readSession(g.session) : state.reads[g.from] }));
    paintMergeChip();
  }

  function applyMerges(next) {
    state.merges = next;
    saveMerges(venueOf(), symbolOf(), state.merges);
    buildGroups();
    paintMergeChip();
    paintDetail();
    draw();
  }

  const mergeRange = (from, to) => {
    const a = state.sessions[Math.min(from, to)];
    const b = state.sessions[Math.max(from, to)];
    if (a && b) applyMerges(toggleMerge(state.merges, a.key, b.key));
  };

  const resetMerges = () => applyMerges([]);

  /* Declarations rather than const arrows: loadMerges() runs while `state` is being built, which
     is above this line, and a const in its temporal dead zone throws there. */
  function venueOf() { return api.venue ? api.venue() : '?'; }
  function symbolOf() { return api.symbol ? api.symbol() : '?'; }

  /** The group a session index belongs to. */
  const groupOfSession = (i) => state.groups.find((g) => i >= g.from && i <= g.to) || null;

  /* One hour of initial balance, expressed in the periods this board is built from. IB is a
     duration in the method - the first hour - not a candle count, so it has to follow the
     period rather than be a constant. */
  const ibDefault = () => Math.max(1, Math.round(60 / prefs.period));

  /** The coarsest row that still leaves the tallest session readable in the pane.
   *
   * Measured against ONE SESSION's range, not the whole history's. The price axis on this board
   * fits the sessions currently on screen, so a profile occupies most of the pane whatever the
   * three-month range happens to be - sizing rows against the three months instead produced a
   * $200 row on a $1,200 day and drew every profile as six blocks.
   */
  function autoRowMult(tick) {
    if (!state.bars.length) return 1;
    const spans = sessionRanges();
    if (!spans.length) return 1;
    /* The BIGGEST session sets the row, because the axis has to hold it and every other profile
       is drawn on the same grid. Sorted rather than maxed so one gap-driven outlier day does not
       coarsen the whole board: the 90th percentile is the tallest day anyone is reading. */
    spans.sort((a, b) => a - b);
    const tall = spans[Math.min(spans.length - 1, Math.floor(spans.length * 0.9))];
    const usable = Math.max(120, (H || 600) - HEAD_H - PAD_TOP - PAD_BOTTOM);
    /* A session takes roughly 80% of the pane once the axis has padded it, and a row wants about
       seven pixels: tall enough for a letter, short enough that a distribution still has shape. */
    const wantRows = Math.max(12, (usable * 0.8) / 7);
    const need = (tall / tick) / wantRows;
    return [1, 2, 4, 5, 10, 20, 25, 50, 100, 200, 500].find((n) => n >= need) ?? 500;
  }

  /** Each session's high-to-low, without building a profile for any of them. */
  function sessionRanges() {
    const per = new Map();
    const dayMs = 86_400_000;
    const key = (t) => (prefs.split === 'Week' ? Math.floor(t / (7 * dayMs))
      : prefs.split === 'Month' ? new Date(t).getUTCFullYear() * 12 + new Date(t).getUTCMonth()
        : Math.floor(t / dayMs));
    for (const b of state.bars) {
      const k = key(b.timeStart);
      const e = per.get(k);
      if (e) { if (b.high > e.hi) e.hi = b.high; if (b.low < e.lo) e.lo = b.low; }
      else per.set(k, { hi: b.high, lo: b.low });
    }
    return [...per.values()].map((e) => Math.max(1e-9, e.hi - e.lo));
  }

  /* ------------------------------------------------------------------ live */

  let releaseLive = null;
  function startLive() {
    stopLive();
    /* A venue that publishes candles and no trades has no live room to join, and asking for one
       is a 400 in the console plus an EventSource that retries it every three seconds forever.
       Hyperliquid is exactly that: /api/bars answers, `footprint` is false, and there is nothing
       for a profile to be built from anyway - which the board already says on the page. */
    if (state.footprint === false) return;
    /* And nothing to stream into. A load that came back empty - a venue rate-limiting us, an
       instrument with no archive - has no bars for a live print to merge with, and opening the
       room anyway is a request that fails and an EventSource that retries it forever. */
    if (!state.bars.length) return;
    const symbol = api.symbol ? api.symbol() : 'BTCUSD';
    const venue = api.venue ? api.venue() : 'bybit';
    /* The live room must bucket at the SAME tick the archive was read at, or the forming bar's
       cells land on a different ladder and the developing profile grows a second, offset column
       of rows that no earlier session has. */
    const q = new URLSearchParams({
      symbol, venue, tf: String(prefs.period), tick: String(state.cellTick || 1),
    });
    let pending = false;
    releaseLive = acquireStream(`/api/live?${q}`, (ev) => {
      let incoming;
      try { incoming = JSON.parse(ev.data); } catch { return; }
      if (!Array.isArray(incoming)) incoming = [incoming];
      /* THE BADGE MEANS THE TAPE IS ATTACHED, not that a bar moved.
       *
       * It used to light on the first bar this board actually took, and the guard below refuses a
       * live bar until it carries at least as much volume as the archive's copy of the same bar -
       * which, on a thirty-minute period loaded halfway through, can be most of an hour. So the
       * stream was connected and delivering and the board said LIVE = no for three minutes
       * straight. The rule the guard enforces is right; what it is not is a connection test. */
      if (!state.liveOn) { state.liveOn = true; liveBadge.hidden = false; }
      let touched = false;
      for (const b of incoming) {
        if (!b || !Number.isFinite(b.timeStart)) continue;
        const i = state.bars.findIndex((x) => x.timeStart === b.timeStart);
        if (i >= 0) {
          /* More volume is strictly more complete - the same rule the chart applies, and for the
             same reason: a live room seeded part-way through a bar must not overwrite a bar the
             archive already has in full. */
          if (b.volume >= (state.bars[i].volume || 0)) { state.bars[i] = b; touched = true; }
        } else if (!state.bars.length || b.timeStart > state.bars[state.bars.length - 1].timeStart) {
          state.bars.push(b);
          touched = true;
        }
      }
      if (!touched) return;
      /* Coalesced to a frame. The tape can deliver several bars a second and rebuilding a
         twenty-session model per message would spend the whole budget on the one session that
         changed. */
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; rebuild(); draw(); });
    });
  }

  function stopLive() {
    if (releaseLive) { releaseLive(); releaseLive = null; }
    state.liveOn = false;
    liveBadge.hidden = true;
  }

  /* ------------------------------------------------------------------ geometry */

/* ------------------------------------------------------------------ geometry
 *
 * The board is a fixed PITCH of columns - the pane divided by however many profiles you asked to
 * see - and every profile is drawn inside its own column. Two consequences, both wanted: the
 * columns line up, so the eye can run down a level across five days; and no profile can ever
 * overrun into the next one, which is what makes a merged smear.
 *
 * The cell width falls out of the pitch rather than out of the font. The widest profile ON SCREEN
 * fills its column exactly, and everything else is drawn at that same cell width - so a session
 * with half the TPOs takes half the column, which is the comparison the board is for. The letter
 * size then follows the cell, because a glyph wider than its block is a glyph in the next block.
 */

  /** Columns whose slot intersects the pane right now. */
  function visibleRange(pitch, paneW) {
    const first = Math.max(0, Math.floor(state.scrollX / pitch));
    const last = Math.min(state.sessions.length - 1,
      Math.ceil((state.scrollX + paneW) / pitch));
    return { first, last };
  }

  /** Columns at least half in view - which is what the price axis should be fitted to. */
  function fitRange(pitch, paneW) {
    const { first, last } = visibleRange(pitch, paneW);
    let a = -1;
    let b = -1;
    for (let i = first; i <= last; i++) {
      const x = i * pitch - state.scrollX;
      const seen = Math.min(x + pitch, paneW) - Math.max(x, 0);
      if (seen < pitch / 2) continue;
      if (a < 0) a = i;
      b = i;
    }
    return a < 0 ? { first, last } : { first: a, last: b };
  }

  /* How many columns the pane is divided into.
   *
   * Two clamps on the number the reader picked. A session cannot be narrower than something a
   * profile fits in, so a phone shows four columns however many the desktop was set to; and when
   * there are fewer sessions than columns the board uses the sessions it has, or a month split
   * with two months in it draws them into a fifth of the page and leaves the rest empty. */
  function showCount(paneW) {
    const want = Math.max(1, spanOf().show);
    const fits = Math.max(2, Math.floor(paneW / 95));
    return Math.max(1, Math.min(want, fits, Math.max(1, state.sessions.length)));
  }

  /** Where the price axis WANTS to be: the sessions you can currently see, plus a margin. */
  function targetWindow(pitch, paneW) {
    /* Fitted to the columns at least HALF in view. Counting the sliver of a column at the left
       edge dragged the axis onto a session nobody was looking at - a fifteen-thousand-dollar
       range from three weeks ago squashing the five days on screen into hairlines. */
    const { first, last } = fitRange(pitch, paneW);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = first; i <= last; i++) {
      const s = state.sessions[i];
      if (!s) continue;
      if (s.stats.low < lo) lo = s.stats.low;
      if (s.stats.high > hi) hi = s.stats.high;
    }
    if (!Number.isFinite(lo) || hi <= lo) return null;
    const pad = (hi - lo) * 0.05;
    return { lo: lo - pad, hi: hi + pad };
  }

  function metrics() {
    const paneW = Math.max(80, W - AXIS_W);
    const show = showCount(paneW);
    const pitch = paneW / show;
    const colW = Math.max(24, pitch - GUTTER);
    const total = Math.max(paneW, state.sessions.length * pitch);

    const lo = state.lo;
    const hi = state.hi;
    const plotH = Math.max(40, H - HEAD_H - PAD_TOP - PAD_BOTTOM);
    const top = HEAD_H + PAD_TOP;
    const span = Math.max(1e-9, hi - lo);
    const yOf = (p) => top + ((hi - p) / span) * plotH;
    const pOf = (y) => hi - ((y - top) / plotH) * span;

    const rowTick = state.sessions.length ? state.sessions[0].rowTick : 1;
    const rowH = Math.max(0.5, (rowTick / span) * plotH);

    /* One cell width for the whole board, set by the busiest profile in view. */
    const { first, last } = visibleRange(pitch, paneW);
    /* Sized against the widest profile in view AND the slots it has. A composite is both wider in
       TPO count and wider in slots, so it is measured against its own slot rather than one
       session's, or merging a week would shrink every other profile on the page. */
    const { first: gf, last: gl } = visibleRange(pitch, paneW);
    let need = 1;
    for (const g of state.groups) {
      if (g.to < gf || g.from > gl) continue;
      need = Math.max(need, g.session.maxCount / Math.max(1, g.span));
    }
    const widest = need;
    const cellW = Math.max(1.5, Math.min(colW / widest, rowH * 1.4));
    const font = Math.max(3, Math.min(15, Math.min(rowH / 1.2, cellW / 1.5)));

    const cols = state.groups.map((g) => {
      /* A composite keeps the WIDTH OF THE DAYS IT SWALLOWED, so merging five sessions does not
         quietly compress a week into one day's worth of page. It is the same range of time; it
         is now one distribution instead of five. */
      const slot = g.span * pitch - GUTTER;
      return {
        i: g.from,
        g,
        x: g.from * pitch + GUTTER / 2,
        w: Math.max(6, Math.min(slot, g.session.maxCount * cellW)),
        slot,
      };
    });
    return { lo, hi, top, plotH, yOf, pOf, rowH, font, cellW, cols, total, pitch, paneW, first, last };
  }

  function clampScroll(m) {
    const room = Math.max(0, m.total - m.paneW);
    state.scrollX = Math.max(0, Math.min(room, state.scrollX));
  }

  /* The axis EASES to where the visible sessions want it, rather than jumping.
   *
   * Fitting the price scale to what is on screen is the whole reason a ten-session board stays
   * readable - the alternative is fitting three months of range into a pane and drawing every
   * profile as a hairline. But refitting on the frame a tall session scrolls into view snaps the
   * whole page, so the target is approached over a few frames instead. A user zoom pins the axis
   * and stops the easing until Fit hands it back. */
  let easing = 0;
  function easeAxis(m) {
    if (state.pinned) return false;
    const t = targetWindow(m.pitch, m.paneW);
    if (!t) return false;
    if (!Number.isFinite(state.lo) || !Number.isFinite(state.hi) || state.hi <= state.lo) {
      state.lo = t.lo;
      state.hi = t.hi;
      /* TRUE, not false. This branch is the first frame after a load, when the metrics the caller
         is holding were computed against no window at all - every y is NaN in them. Reporting
         "nothing changed" here drew one entirely blank board and no price axis, and the next
         frame never came because nothing had asked for one. */
      return true;
    }
    const k = 0.28;
    const dLo = t.lo - state.lo;
    const dHi = t.hi - state.hi;
    const scale = Math.max(1e-9, state.hi - state.lo);
    if (Math.abs(dLo) / scale < 0.0015 && Math.abs(dHi) / scale < 0.0015) {
      state.lo = t.lo;
      state.hi = t.hi;
      return false;
    }
    state.lo += dLo * k;
    state.hi += dHi * k;
    return true;
  }

  /* ------------------------------------------------------------------ paint */

  function resize() {
    const r = boardWrap.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(200, Math.round(r.width));
    H = Math.max(160, Math.round(r.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    draw();
  }

  function draw() {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, W, H);

    note.textContent = state.loading ? 'Loading sessions…'
      : state.error ? state.error
        : !state.sessions.length ? 'No sessions in this window.'
          : state.footprint === false ? 'This venue publishes candles only - no TPO can be built from them.'
            : '';
    note.hidden = !note.textContent;
    /* What grid this is. A profile board that does not say how tall a row is has hidden the one
       setting that changes every shape on it. */
    stat.textContent = state.sessions.length
      ? [
        `rows ${priceFmt(state.exchangeTick)(state.sessions[0].rowTick)}`,
        `${state.sessions.length} loaded`,
        state.clamped,
      ].filter(Boolean).join('  ·  ')
      : '';
    if (!state.sessions.length) return;

    let m = metrics();
    clampScroll(m);
    /* Ease first, then measure again: the eased window changes the row height, which changes the
       cell width, which changes how wide every profile is drawn this frame. */
    if (easeAxis(m)) {
      m = metrics();
      if (!easing) easing = requestAnimationFrame(() => { easing = 0; draw(); });
    }

    drawGrid(m);

    const get = api.get || (() => undefined);
    const cfg = buildTpoConfig(get, fontStack(get('chart.font')));
    /* Board overrides. These are not preferences, they are consequences of the layout: a ray that
       runs "to the axis" on a chart would run across every later session here, and the width
       stepper belongs to the chart's own canvas. */
    cfg.showLetters = prefs.letters;
    cfg.widthMultiplier = 1;
    cfg.leftPadding = 0;
    cfg.raysNakedToAxis = false;
    cfg.vaNakedExtend = false;
    cfg.ibNakedExtend = false;
    cfg.spNakedExtend = false;
    cfg.stNakedExtend = false;
    cfg.btNakedExtend = false;
    cfg.phNakedExtend = false;
    cfg.plNakedExtend = false;
    cfg.showTicksMultTop = false;
    cfg.showWidthMultChart = false;
    cfg.showProfileCandle = false;
    cfg.mp = { ...cfg.mp, show: false };
    cfg.mp2 = { ...cfg.mp2, show: false };
    cfg.ticksPerBarMult = state.rowMult;

    const plotRight = W - AXIS_W;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HEAD_H, plotRight, H - HEAD_H);
    ctx.clip();

    const geom = {
      yOf: m.yOf,
      barX: () => 0,
      barW: 0,
      barsW: plotRight,
      tick: state.sessions[0].rowTick,
      clipTop: HEAD_H,
      clipBottom: H - PAD_BOTTOM,
      left: 0,
      legendH: 0,
      legendW: 0,
    };

    for (const col of m.cols) {
      const x0 = col.x - state.scrollX;
      if (x0 > plotRight + 40 || x0 + col.w < -40) continue;
      const s = col.g.session;
      const selected = state.selected >= col.g.from && state.selected <= col.g.to;
      if (selected) {
        ctx.fillStyle = PALETTE.panel;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x0 - GUTTER / 2, HEAD_H, col.slot + GUTTER, H - HEAD_H - PAD_BOTTOM + 8);
        ctx.globalAlpha = 1;
      }
      drawProfile(ctx, s, geom, cfg, {
        x0,
        /* The slot, not the profile: bands and rays that "run to the next profile" must stop at
           the column boundary, or a wide value area on a quiet day paints over its neighbour. */
        nextX: x0 + col.slot,
        sessionColor: cfg.monoColor,
        font: cfg.font,
        marksCfg: cfg,
      });
    }
    ctx.restore();

    if (prefs.naked) drawNaked(m, plotRight);
    drawHeaders(m, plotRight);
    drawAxis(m, plotRight);
    drawHover(m, plotRight);
    if (!easing) maybeRegrid(m);
  }

  /* THE ROW GRID FOLLOWS THE AXIS, and the axis is not known until the board has been laid out.
   *
   * The multiplier is chosen before the first frame from a typical session's range, which is the
   * right guess when the ten sessions on screen are all the same size and badly wrong when they
   * are not - ten days that carried price from 63,000 to 78,000 need an axis fifteen times
   * taller than any one of them, and the rows chosen for one day then render at half a pixel.
   *
   * So once the easing has stopped and the axis means something, the row height is measured. If
   * it is off the seven-pixel target by more than a factor of two the model is rebuilt on the
   * rung that hits it. Bounded by construction: it only fires when the LADDER value changes, and
   * a rebuild that lands on the same rung ends the loop. */
  const TARGET_ROW_PX = 7;
  function maybeRegrid(m) {
    const get = api.get || (() => undefined);
    if ((Number(get('tpoSet.ticksPerBarMult')) || 1) > 1) return;   // the user chose; leave it
    if (!state.sessions.length || !state.cellTick) return;
    if (m.rowH >= TARGET_ROW_PX / 2 && m.rowH <= TARGET_ROW_PX * 2.2) return;
    const span = Math.max(1e-9, m.hi - m.lo);
    const wantTick = (span * TARGET_ROW_PX) / m.plotH;
    const need = wantTick / state.cellTick;
    const next = [1, 2, 4, 5, 10, 20, 25, 50, 100, 200, 500].find((n) => n >= need) ?? 500;
    if (next === state.rowMult) return;
    state.forcedMult = next;
    rebuild();
    draw();
  }

  function drawGrid(m) {
    const step = niceStep(m.hi - m.lo, Math.max(2, Math.floor(m.plotH / 60)));
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let p = Math.ceil(m.lo / step) * step; p <= m.hi; p += step) {
      const y = Math.round(m.yOf(p)) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(W - AXIS_W, y);
    }
    ctx.stroke();
  }

  /* A POC no later session came back to. Drawn from its own session to the right edge, because
     that is what the level IS: an unfinished auction still sitting out there. */
  function drawNaked(m, plotRight) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HEAD_H, plotRight, H - HEAD_H);
    ctx.clip();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1;
    const fmt = priceFmt(state.exchangeTick);
    for (const col of m.cols) {
      /* A merged range has no naked POC of its own to publish - the composite's POC is a new
         level, not one of the days'. Only unmerged sessions carry the mark. */
      if (col.g.merged) continue;
      const info = state.naked.get(col.i);
      if (!info || !info.naked) continue;
      const s = col.g.session;
      const y = Math.round(m.yOf(s.poc)) + 0.5;
      const x0 = col.x - state.scrollX;
      ctx.strokeStyle = PALETTE.poc;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `10px ${PALETTE.uiNum}`;
      ctx.fillStyle = PALETTE.poc;
      ctx.textAlign = 'right';
      ctx.fillText(`nPOC ${fmt(s.poc)}`, plotRight - 4, y - 3);
      ctx.textAlign = 'left';
      ctx.setLineDash([5, 4]);
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  /* The band across the top: which session each column is, and what kind of day it was. */
  function drawHeaders(m, plotRight) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotRight, HEAD_H);
    ctx.clip();
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, plotRight, HEAD_H);
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEAD_H - 0.5);
    ctx.lineTo(plotRight, HEAD_H - 0.5);
    ctx.stroke();

    for (const col of m.cols) {
      const x0 = col.x - state.scrollX;
      if (x0 > plotRight || x0 + col.w < 0) continue;
      const g = col.g;
      const s = g.session;
      const rd = g.read;
      const selected = state.selected >= g.from && state.selected <= g.to;
      const cx = x0 + col.slot / 2;
      ctx.textAlign = 'center';
      /* MEASURED, not assumed. Ten headers in a phone-width pane is a 33-pixel slot, and
         "Thu 07-09" over "Double Distribution" printed into it read as one unbroken line of
         overlapping text across the top of the board. Each line prints only if it fits its own
         slot, and the date falls back to a short form before it gives up entirely. */
      ctx.font = `11px ${PALETTE.ui}`;
      const room = col.slot - 4;
      let label = g.merged
        ? `${shortHead(s.key)} - ${shortHead(s.keyTo)}  (${g.span})`
        : headLabel(s.key);
      if (ctx.measureText(label).width > room) {
        label = g.merged ? `merged (${g.span})` : shortHead(s.key);
      }
      if (ctx.measureText(label).width <= room) {
        ctx.fillStyle = selected ? PALETTE.ink : PALETTE.inkDim;
        ctx.fillText(label, cx, 14);
      }
      ctx.font = `10px ${PALETTE.ui}`;
      if (ctx.measureText(rd.type).width <= room) {
        ctx.fillStyle = selected ? PALETTE.inkDim : PALETTE.inkFaint;
        ctx.fillText(rd.type, cx, 27);
      }
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  /* The same session, in as few characters as it can be told apart by. */
  function shortHead(key) {
    if (prefs.split === 'Week') return iso(key).slice(5);
    if (prefs.split === 'Month') return iso(key).slice(2, 7);
    return iso(key).slice(8);
  }

  function headLabel(key) {
    if (prefs.split === 'Week') return `wk ${iso(key).slice(5)}`;
    if (prefs.split === 'Month') return iso(key).slice(0, 7);
    return `${dayName(key)} ${iso(key).slice(5)}`;
  }

  function drawAxis(m, plotRight) {
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(plotRight, 0, AXIS_W, H);
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotRight + 0.5, 0);
    ctx.lineTo(plotRight + 0.5, H);
    ctx.stroke();

    const step = niceStep(m.hi - m.lo, Math.max(2, Math.floor(m.plotH / 60)));
    const fmt = priceFmt(state.exchangeTick);
    ctx.font = `11px ${PALETTE.uiNum}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.textAlign = 'left';
    for (let p = Math.ceil(m.lo / step) * step; p <= m.hi; p += step) {
      const y = m.yOf(p);
      if (y < HEAD_H + 8 || y > H - 6) continue;
      ctx.fillText(fmt(p), plotRight + 6, y + 4);
    }
  }

  function drawHover(m, plotRight) {
    const h = state.hover;
    if (!h || h.x > plotRight) return;
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, Math.round(h.y) + 0.5);
    ctx.lineTo(plotRight, Math.round(h.y) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    const fmt = priceFmt(state.exchangeTick);
    const price = m.pOf(h.y);
    const label = fmt(price);
    ctx.font = `11px ${PALETTE.uiNum}`;
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = PALETTE.panel2;
    ctx.fillRect(plotRight, Math.round(h.y) - 8, Math.min(AXIS_W, w + 6), 16);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(label, plotRight + 6, Math.round(h.y) + 4);

    /* What this price WAS in the session under the cursor: how many periods traded here, and how
       much. A profile board with no readout makes you count blocks. */
    const col = colAt(m, h.x);
    if (col == null) return;
    const s = col.g.session;
    const rt = s.rowTick;
    const row = s.rows.find((r) => price >= r.price && price < r.price + rt);
    if (!row) return;
    const txt = `${row.count} TPO  ·  ${short(row.total)}  ·  ${row.delta >= 0 ? '+' : ''}${short(row.delta)}`;
    ctx.font = `11px ${PALETTE.uiNum}`;
    const tw = ctx.measureText(txt).width;
    const bx = Math.min(plotRight - tw - 14, h.x + 12);
    ctx.fillStyle = PALETTE.panel2;
    ctx.fillRect(bx, h.y - 22, tw + 12, 18);
    ctx.strokeStyle = PALETTE.line;
    ctx.strokeRect(bx + 0.5, h.y - 21.5, tw + 11, 17);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(txt, bx + 6, h.y - 9);
  }

  function colAt(m, x) {
    const i = Math.floor((x + state.scrollX) / m.pitch);
    if (i < 0 || i >= state.sessions.length) return null;
    /* Indexed by SESSION, matched by group, because a composite owns several session slots. */
    return m.cols.find((c) => i >= c.g.from && i <= c.g.to) || null;
  }

  /** A grid step a human would have chosen. */
  function niceStep(span, want) {
    const raw = span / Math.max(1, want);
    const mag = 10 ** Math.floor(Math.log10(raw));
    for (const f of [1, 2, 2.5, 5, 10]) if (raw <= f * mag) return f * mag;
    return 10 * mag;
  }

  /* ------------------------------------------------------------------ the table */

/* NINE COLUMNS, because the tenth is where a table stops being read.
 *
 * The first cut of this had fifteen and it scrolled sideways, which means the last six were
 * never seen by anybody. Everything that was cut is on the detail card above the table, where it
 * belongs: a table is for finding the row, the card is for reading it. */
  const TABLE_COLS = [
    ['Session', (s) => headLabel(s.key), 'l'],
    ['Type', (s, r) => r.type, 'l'],
    ['POC', (s, r, f) => f(s.poc), 'r'],
    ['VAH', (s, r, f) => f(s.vah), 'r'],
    ['VAL', (s, r, f) => f(s.val), 'r'],
    ['IB', (s, r, f) => f(r.ibRange), 'r'],
    ['Range', (s, r, f) => f(r.range), 'r'],
    ['R/F', (s) => (s.stats.rotation >= 0 ? '+' : '') + s.stats.rotation, 'r'],
    ['Close', (s, r) => (Number.isFinite(r.closeAt) ? `${Math.round(r.closeAt * 100)}%` : '-'), 'r'],
  ];

/* THE CARD, for the one session being looked at.
 *
 * Nothing here is computed twice - it is the same session object and the same reading the board
 * drew from. It exists because the numbers a profile reader writes down do not fit in a row, and
 * squeezing them in is how a table becomes a spreadsheet nobody opens. */
  function paintDetail() {
    detail.textContent = '';
    const i = state.selected >= 0 ? state.selected : state.sessions.length - 1;
    /* The card describes whatever is DRAWN at that column, which for a merged range is the
       composite - reading a week's profile and being shown Tuesday's numbers beside it is the
       kind of mismatch that makes a reader stop trusting the page. */
    const g = groupOfSession(i);
    const s = g ? g.session : state.sessions[i];
    const rd = g ? g.read : state.reads[i];
    if (!s || !rd) return;
    const f = priceFmt(state.exchangeTick);
    const nk = g && g.merged ? null : state.naked.get(i);

    const head2 = el('div', 'tpf-dhead');
    head2.appendChild(el('span', 'tpf-dday', g && g.merged
      ? `${headLabel(s.key)} → ${headLabel(s.keyTo)}`
      : headLabel(s.key)));
    head2.appendChild(el('span', 'tpf-dtype', rd.type));
    if (g && g.merged) head2.appendChild(el('span', 'tpf-dhint', `${g.span} sessions merged`));
    else if (state.selected < 0) head2.appendChild(el('span', 'tpf-dhint', 'latest'));
    detail.appendChild(head2);
    if (rd.why) detail.appendChild(el('div', 'tpf-dwhy', rd.why));

    const grid = el('div', 'tpf-dgrid');
    const cell = (label, value, tone) => {
      const c = el('div', 'tpf-dcell' + (tone ? ` tpf-${tone}` : ''));
      c.appendChild(el('span', 'tpf-dlabel', label));
      c.appendChild(el('span', 'tpf-dvalue', value));
      grid.appendChild(c);
    };
    const sign = (n) => (n >= 0 ? '+' : '') + short(n);
    cell('POC', f(s.poc), nk && nk.naked ? 'naked' : '');
    cell('VAH', f(s.vah));
    cell('VAL', f(s.val));
    cell('VA width', f(rd.vaWidth));
    cell('High', f(s.stats.high));
    cell('Low', f(s.stats.low));
    cell('Range', f(rd.range));
    cell('Close', `${f(rd.close)}  (${Math.round(rd.closeAt * 100)}%)`);
    cell('IB', s.ib ? `${f(s.ib.low)} - ${f(s.ib.high)}` : '-');
    cell('IB range', `${f(rd.ibRange)}  (${Math.round(rd.ibPct * 100)}% of day)`);
    cell('Extension', `${rd.extUp ? `+${f(rd.extUp)}` : '-'} / ${rd.extDn ? `-${f(rd.extDn)}` : '-'}`);
    cell('Rotation', (s.stats.rotation >= 0 ? '+' : '') + s.stats.rotation);
    cell('Close vs VA', rd.closeVsVa || '-');
    cell('Open', rd.openType || '-');
    cell('TPO periods', String(s.stats.periods));
    cell('Volume', short(s.stats.volume));
    cell('Delta', sign(s.stats.delta));
    cell('vPOC', f(s.vpoc));
    cell('Single prints', s.singlePrints.length
      ? s.singlePrints.map((r) => `${f(r.low)}-${f(r.high)}`).join(', ') : 'none');
    cell('Tails', [
      s.buyTail ? `buy ${f(s.buyTail.high - s.buyTail.low + s.rowTick)}` : '',
      s.sellTail ? `sell ${f(s.sellTail.high - s.sellTail.low + s.rowTick)}` : '',
    ].filter(Boolean).join(', ') || 'none');
    cell('Poor extremes', [s.poorHigh ? 'high' : '', s.poorLow ? 'low' : ''].filter(Boolean).join(', ') || 'none');
    cell('Naked POC', nk && nk.naked ? 'yes - never revisited'
      : nk && nk.testedBy >= 0 ? `tested ${headLabel(state.sessions[nk.testedBy].key)}`
        : g && g.merged ? 'n/a on a composite' : '-');
    detail.appendChild(grid);
  }

  function paintTable() {
    tableHost.textContent = '';
    if (!state.sessions.length) return;
    const fmt = priceFmt(state.exchangeTick);

    const tbl = el('table', 'tpf-table');
    const thead = el('thead');
    const hr = el('tr');
    for (const [label, , align] of TABLE_COLS) {
      const th = el('th', align === 'r' ? 'tpf-r' : null, label);
      hr.appendChild(th);
    }
    thead.appendChild(hr);
    tbl.appendChild(thead);

    const tb = el('tbody');
    /* Newest FIRST. The board reads left to right in time; the table is a list you scan, and the
       row anyone wants is the one that just closed. */
    for (let i = state.sessions.length - 1; i >= 0; i--) {
      const s = state.sessions[i];
      const rd = state.reads[i];
      const grp = groupOfSession(i);
      const inSel = state.selected >= 0 && grp && state.selected >= grp.from && state.selected <= grp.to;
      const tr = el('tr', inSel ? 'on' : null);
      if (grp && grp.merged) tr.classList.add('tpf-merged');
      if (state.naked.get(i)?.naked) tr.classList.add('tpf-naked');
      for (const [, get, align] of TABLE_COLS) {
        const td = el('td', align === 'r' ? 'tpf-r' : null, String(get(s, rd, fmt)));
        tr.appendChild(td);
      }
      tr.title = rd.why ? `${rd.type} - ${rd.why}` : rd.type;
      tr.addEventListener('click', () => select(i, true));
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    tableHost.appendChild(tbl);
  }

  function select(i, scroll) {
    state.selected = i;
    if (scroll && i >= 0) {
      const m = metrics();
      state.scrollX = Math.max(0, (i + 0.5) * m.pitch - m.paneW / 2);
    }
    paintTable();
    paintDetail();
    draw();
  }

  /* ------------------------------------------------------------------ interaction */

  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.offsetX, y: e.offsetY, sx: state.scrollX, moved: false, axis: e.offsetX > W - AXIS_W };
    if (drag.axis) { const m = metrics(); drag.lo = m.lo; drag.hi = m.hi; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.offsetX - drag.x;
      const dy = e.offsetY - drag.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
      if (drag.axis) {
        /* Dragging the axis scales the price window about its centre, which is the gesture every
           chart here already answers to. */
        const mid = (drag.lo + drag.hi) / 2;
        const half = ((drag.hi - drag.lo) / 2) * (1 + dy / 200);
        if (half > 0) { state.pinned = true; state.lo = mid - half; state.hi = mid + half; draw(); }
      } else {
        state.scrollX = drag.sx - dx;
        draw();
      }
      return;
    }
    state.hover = { x: e.offsetX, y: e.offsetY };
    draw();
  });
  canvas.addEventListener('pointerup', (e) => {
    const wasDrag = drag && drag.moved;
    drag = null;
    if (wasDrag || e.offsetX > W - AXIS_W) return;
    const m = metrics();
    const col = colAt(m, e.offsetX);
    if (!col) return;
    /* Shift-click is the range gesture every list in every application already uses: click the
       first session, shift-click the last, and the days between them become one distribution.
       Shift-clicking an existing composite takes it apart again. */
    if (e.shiftKey) {
      if (col.g.merged) mergeRange(col.g.from, col.g.to);
      else if (state.selected >= 0 && state.selected !== col.i) mergeRange(state.selected, col.i);
      return;
    }
    select(col.g.from === state.selected ? -1 : col.g.from, false);
  });
  canvas.addEventListener('pointerleave', () => { state.hover = null; draw(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const m = metrics();
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      state.scrollX += (e.deltaX || e.deltaY);
      draw();
      return;
    }
    /* Zoom the PRICE axis about the cursor, so the level under the pointer stays under it. */
    const at = m.pOf(e.offsetY);
    const k = e.deltaY > 0 ? 1.12 : 1 / 1.12;
    const lo = at - (at - m.lo) * k;
    const hi = at + (m.hi - at) * k;
    if (hi > lo) { state.pinned = true; state.lo = lo; state.hi = hi; draw(); }
  }, { passive: false });

  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(boardWrap);

  function destroy() {
    stopLive();
    window.removeEventListener('resize', onResize);
    if (ro) ro.disconnect();
    root.remove();
    if (live && live.root === root) live = null;
  }

  live = { root, destroy };
  requestAnimationFrame(() => { resize(); load(); });
  return live;
}
