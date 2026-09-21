/* THE LADDER: a resting order book, drawn the way a scalper reads one.
 *
 * This is the engine. It knows nothing about where it lives - the docked column on the right of
 * the chart and the floating DOM window both mount the same thing into a host element, so there
 * is one implementation of the book and two places to put it.
 *
 * WHAT A DOM HAS TO DO THAT A PROFILE DOES NOT
 *
 * A volume profile is a picture of the past and it is allowed to sit still. A book is a picture
 * of intent and it is allowed to lie: every level can be pulled a millisecond after it appears.
 * So the three things this has to get right are not the three things a profile gets right.
 *
 *   1. IT MUST NOT MOVE WHEN THE DATA DOES NOT.  Anything derived per frame from the current
 *      snapshot - the price window, the bar scale - becomes motion. Both are held: the window
 *      recentres only when price leaves a dead zone, and the width reference decays rather than
 *      tracking the instant maximum.
 *   2. IT MUST SHOW CHANGE, NOT JUST STATE.  Size arriving at a level and size being pulled from
 *      it are the whole signal, and a ladder that only paints the current number throws it away.
 *      Every level carries a short flash: brighter when it grows, dimmer when it is cut, and
 *      always its own side's colour - two hues is the whole language of a ladder.
 *   3. IT MUST REACH.  The owner's complaint, verbatim: "I can only see one percent down, one
 *      percent up." That was ours, not the exchange's - the old ladder drew a fixed 24 rows at up
 *      to x50 grouping, which on a half-dollar tick is +/- $600. Rows are sized in tick multiples
 *      to x10000 now, and `Fit` sizes one so the entire loaded book lands in the column at once.
 *
 * WHAT THE FEED ACTUALLY CONTAINS - and this is a real ceiling, not a setting.
 *
 * Bybit publishes AGGREGATED depth: size per price level, no order ids, no queue. There is no
 * public order-by-order ("level 3") feed for these contracts anywhere, so the deepest honest
 * thing that can be drawn is every level the venue publishes, which is what this draws. The REST
 * book stops at 1000 levels a side. Measured 2026-08-22 with BTC at 77.3k: inverse BTCUSD covers
 * -3.0% / +3.4%, linear BTCUSDT only -0.30% / +0.28%, because a 0.1 tick spends its thousand
 * levels inside a hundred dollars. The header prints the range it actually has, so the column can
 * never imply depth it was not given.
 */
import { PALETTE, short, full, snapTextOn, crispFont } from './draw.js';
import { acquireStream } from './live-streams.js';
import { withAlpha } from './tpo-render.js';
import { showMenuAt } from './menu.js';
import { STEP_MULTS, nearestStepIndex, stepDecimals } from './dom-ranges.js';

/* AUTO is not restricted to the stepper's rungs, and it matters more than it sounds. Snapping to
   the manual list meant a book that wanted x1128 got x2000, so the column drew twice the price
   range it needed and half of it was empty shadow. A 1-2-5 decade ladder with the halves in it
   lands within about a tenth of what was asked for, which is the difference between a full column
   and a column with the book squeezed into the middle of it. */
const NICE = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
function niceStep(want) {
  if (!(want > 0)) return 1;
  const decade = 10 ** Math.floor(Math.log10(want));
  for (const n of NICE) if (n * decade >= want) return n * decade;
  return 10 * decade;
}

const TAPE_KEEP = 200;
/* Long enough for the widest short lookback with room to spare, short enough that a busy
   contract cannot grow the array without bound. */
const PRINT_KEEP_MS = 330_000;
const FLASH_MS = 420;
/* ONE LINE OF HEADER, and it took three to work that out.
 *
 * It carried the last price, the spread, where the venue's book stopped, that distance in per
 * cent, and a two-colour imbalance strip - five facts stacked over a ladder, none of which is
 * the ladder. No book on any exchange puts more than the instrument and its controls above the
 * column: the last price lives IN the ladder at the touch, where it means something, and the
 * imbalance lives at the foot as a single strip. Both moved. What is left is the one line a DOM
 * has always had - the price, and the spread it is trading inside. */
const HEAD_H = 24;
const COLHEAD_H = 15;
const FOOT_H = 20;
const TAPE_ROW_H = 15;
/* Below this the column shows the book OR the tape, never both - see the segmented switch in the
   bar. 520 is where the tape's own 152pt floor stops leaving the ladder enough width for three
   readable columns; a phone is 360 to 430 and a docked desktop panel is comfortably past it. */
const SOLO_W = 520;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lsGet = (k, d) => {
  try {
    const v = Number(localStorage.getItem(k));
    return Number.isFinite(v) && v !== 0 ? v : d;
  } catch { return d; }
};
const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* private mode */ } };

/**
 * Mount a ladder into `host`. Returns the handle its panel or window drives it with.
 *
 * @param {HTMLElement} host   filled edge to edge; gets a controls strip and a canvas
 * @param {{symbol:Function, venue:Function, tick:Function, get:Function, set:Function, time:Function}} api
 */
export function createLadder(host, api) {
  /* 20y ONE-SHOT MIGRATION: 'Venue' was the SHIPPED default for the size unit, so almost every
     profile carries it without anybody ever having chosen it - and the owner's phone was one of
     them, reading his tape in BTC at the gym. The shipped default is USD now; this flips the
     untouched value exactly once. Anyone who goes back to the menu and picks Venue afterwards
     keeps it (the guard below means this never runs twice). */
  try {
    if (api.get('domWin.sizeUnit') === 'Venue' && !localStorage.getItem('orderflow.dom.unitDefault20y')) {
      localStorage.setItem('orderflow.dom.unitDefault20y', '1');
      api.set('domWin.sizeUnit', 'USD');
    }
  } catch { /* private mode: the getter default already says USD */ }
  const st = {
    book: null,
    tape: [],
    lastPrice: null,
    prevPrice: null,
    venueWrong: false,
    raf: 0,
    relDom: null,
    relTape: null,
    /* The held view. `center` is the price in the middle of the column; `follow` re-arms it. */
    center: null,
    follow: true,
    peak: 0,
    prevSizes: new Map(),
    flash: new Map(),
    flashDir: new Map(),
    hoverY: null,
    hoverX: null,
    autoGroup: 1,
    /* The measured level spacing, averaged - see nearGap. */
    spacing: 0,
    tick: api.tick(),
    groupKey: 0,
    split: clamp(lsGet('orderflow.domSplit.v2', 0.34), 0.15, 0.6),
    /* WHICH OF THE TWO, on a column too narrow to hold both - see SOLO_W. Its own value rather
       than domWin.showTape, because that setting is about the tape sitting BESIDE the ladder and
       the answer to it should not change because a panel was made narrow. It starts on the book:
       this view is called the order book, and the ladder is what it is opened for. */
    soloTape: lsGet('orderflow.domSolo.v1', 0) === 1,
    dead: false,
    layout: null,
    dragSplit: false,
    panFrom: null,
    centerAtGrab: null,
    /* WHAT TRADED, as against what is resting. The book answers "who is willing"; this answers
       "who actually did", and reading one without the other is half the picture - a wall nobody
       has traded into is a very different object from a wall price has already been sawing at. */
    /* Two half-window accumulators of the smallest size each raw price has held. */
    heldCur: new Map(),
    heldPrev: new Map(),
    heldFlip: 0,
    bookAt: 0,
    agg: null,      // { venues, cover, step, band } when the book is a combined one
    vap: null,          // { cells: Map(price -> {buy, sell}), tick, high, low, poc, vwap, at }
    vapTimer: 0,
    vapBusy: false,
    vapAt: 0,
    /* Raw prints, kept long enough for the short lookbacks. The tape strip keeps its own much
       shorter list; this one exists to be summed by price, not to be read. */
    prints: [],
    /* THE MOTION LAYER. Data arrives ten to twenty times a second; the screen runs at sixty.
       Painting the new widths the instant a frame lands is correct and looks like a slideshow -
       the reference terminals read as "liquid" because a bar TRAVELS to its new length over a
       few frames instead of teleporting. So every bar keeps a displayed width that eases toward
       the data's width; the data is the only thing that can move a target, so nothing here
       invents motion - it only spends a tenth of a second getting to the truth. */
    anim: new Map(),          // key -> displayed value, eased toward the data each frame
    animTouched: null,        // keys seen this paint; anything else is pruned
    animLive: false,          // true while any value is still travelling
    lastPaintT: 0,
    dt: 16,
  };

  /* Motion is only easing toward what the data already said - see st.anim - and it is skipped
     wholesale for anyone who asked their OS for less of it. */
  const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SMOOTH_TAU = 90;

  /** The displayed value for `key`, one exponential step closer to `target` than last frame. */
  function smooth(key, target) {
    if (REDUCED) return target;
    st.animTouched?.add(key);
    const prev = st.anim.get(key);
    if (prev === undefined) { st.anim.set(key, target); return target; }
    const k = 1 - Math.exp(-(st.dt || 16) / SMOOTH_TAU);
    let v = prev + (target - prev) * k;
    if (Math.abs(v - target) < 0.3) v = target;
    else st.animLive = true;
    st.anim.set(key, v);
    return v;
  }

  /* ---------------------------------------------------------------- markup */
  host.classList.add('ladder-host');
  const bar = document.createElement('div');
  bar.className = 'ladder-bar';
  const cv = document.createElement('canvas');
  cv.className = 'ladder-cv';
  host.append(bar, cv);
  /* Text on the device grid for the life of this context - the ladder repaints on every print,
     and a price column re-rasterised at a fractional offset every time is the flicker you read as
     cheap. See snapTextOn. */
  const ctx = snapTextOn(cv.getContext('2d'));

  const mkBtn = (label, title, onClick) => {
    const b = document.createElement('button');
    b.className = 'ctl';
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
  };
  const spacer = () => {
    const s = document.createElement('span');
    s.className = 'ladder-sp';
    return s;
  };

  /* THE CONTROL EVERY ORDER BOOK HAS, in the unit every order book uses.
   *
   * This used to read "Fit +/-3.7%" with a minus and a plus either side of it, and it was the
   * first thing the owner named as not belonging on a professional panel. He was right, and the
   * reference tools say so unanimously: Bybit groups by 0.1 / 1 / 10 / 50 / 100, Binance from
   * 0.01, OKX puts a minus and a plus around "0.1", and the Exocharts DOM groups by a tick
   * multiple. All four name THE SIZE OF A ROW in the currency the price is quoted in. None of
   * them asks for a reach, because the reach is simply however many rows the column is tall
   * enough to hold - which is a fact, not a setting.
   *
   * So the value between the arrows is the price step. Pressing it opens the same list as a
   * dropdown, because that is the gesture someone arriving from an exchange already has. */
  const groupLabel = document.createElement('button');
  groupLabel.type = 'button';
  groupLabel.className = 'ctl ladder-group';
  groupLabel.title = 'Price per row';
  groupLabel.addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    openStepMenu(r.left, r.bottom + 4);
  });

  /* Minus is a finer row, plus is a coarser one - the direction the numbers themselves run in.
     Stepping from Fit or from Chart starts at whatever rung the auto size landed nearest, so the
     first press moves by one step rather than jumping to the end of the ladder. */
  const stepGroup = (delta) => {
    const i = nearestStepIndex(groupMult());
    const next = clamp(i + delta, 0, STEP_MULTS.length - 1);
    api.set('domWin.group', `x${STEP_MULTS[next]}`);
    st.follow = true;
    sync();
  };

  const btnMinus = mkBtn('−', 'Finer rows', () => stepGroup(-1));
  const btnPlus = mkBtn('+', 'Coarser rows', () => stepGroup(+1));
  /* The one door to everything else. An icon rather than a word, because it is chrome and the
     words belong to the things behind it. */
  const btnMenu = mkBtn('⋯', 'Book settings', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    openLadderMenu(r.left, r.bottom + 4);
  });

  /* Appears only when the view has been dragged off price, and then says what it does. A verb
     that is meaningless until you are lost should not be on screen while you are not - which is
     precisely what "Centre" was, sitting there permanently next to a book that was already
     centred. */
  const btnBack = mkBtn('Back to price', 'Recentre on the last traded price and follow it', () => {
    st.follow = true;
    st.center = null;
    schedulePaint();
  });
  btnBack.classList.add('ladder-back');
  btnBack.hidden = true;

  const stepper = document.createElement('div');
  stepper.className = 'ladder-step';
  stepper.append(btnMinus, groupLabel, btnPlus);

  /* WHAT STAYS ON THE SURFACE, and it is almost nothing.
   *
   * Users reported this as hard to use and named the reason: "they don't understand the top thing,
   * like the Fit and the Centre button." They were right, and so was the reading behind it - the
   * strip carried eight equally-weighted words, which is a row of verbs to decode before you can
   * look at a book. Every serious ladder is built the other way: one grouping control, and
   * configuration reached by right-clicking the thing you want to configure.
   *
   * So the bar keeps the ONE control that is touched constantly - the size of a row - and
   * everything else moves to the menu, where it is a labelled row with a tick beside it rather
   * than an abbreviation. */
  /* BOOK OR TAPE, one at a time, on a column too narrow to hold both - see SOLO_W.
   *
   * Side by side the tape takes its 152-point floor - it drops the clock below that, and a tape
   * with no clock is most of a tape gone - which on a 390-point phone leaves the ladder 238 for
   * a bid column, a price column and an ask column.
   *
   * It owns its own choice rather than driving `domWin.showTape`: that setting answers "should
   * the tape sit beside the ladder", and the answer to it must not change because a window was
   * made narrow and then wide again. */
  const seg = document.createElement('div');
  seg.className = 'ladder-seg';
  const setSolo = (on) => { st.soloTape = on; lsSet('orderflow.domSolo.v1', on ? 1 : 0); schedulePaint(); };
  const segBook = mkBtn('Book', 'The resting ladder', () => setSolo(false));
  const segTape = mkBtn('Tape', 'The prints, as they land', () => setSolo(true));
  segBook.classList.add('ladder-segbtn');
  segTape.classList.add('ladder-segbtn');
  seg.append(segBook, segTape);
  seg.hidden = true;

  bar.append(stepper, seg, btnBack, spacer(), btnMenu);

  /* THE ROW SIZE, as a list of prices. Fit and Chart sit above the rungs because they are the
     two answers that are not a number - and they are named for what they do rather than for the
     mechanism, so nothing on the surface says "tick multiple" at anybody. */
  function openStepMenu(x, y) {
    const raw = String(api.get('domWin.group') || 'Auto');
    const t = st.tick || 0.5;
    const entries = [
      { label: 'Auto', action: 'g:Auto', checked: raw === 'Auto' },
      { label: 'Fit the whole book', action: 'g:Fit', checked: raw === 'Fit' },
      { label: 'Match the chart', action: 'g:Chart', checked: raw === 'Chart' },
      { sep: true },
      { head: 'Price per row' },
      ...STEP_MULTS.map((m) => ({
        label: full(t * m, decimals(t * m)),
        action: `g:x${m}`,
        checked: raw === `x${m}`,
      })),
    ];
    showMenuAt({ x, y }, entries, (action) => {
      if (!action) return;
      api.set('domWin.group', action.slice(2));
      st.follow = true;
      sync();
    });
  }

  /* EVERY SETTING AS A SENTENCE WITH A TICK BESIDE IT.
   *
   * This is where the eight abbreviations went. A menu row can afford to say "Traded volume -
   * this session" where a button could only say "Traded", and the tick carries the state so
   * nothing has to be inferred from a highlight. It is also the convention the reference tools
   * use - configuration is reached by right-clicking the thing you want to configure - which
   * means someone arriving from one of them already knows where to look.
   *
   * Opened from the strip's one icon, and from a right-click anywhere on the ladder.
   */
  /* COLOUR PAIRS THAT MEAN SOMETHING, not a swatch grid.
   *
   * Red against green is the worst possible pair for an order book and the most common one: it is
   * the exact axis that around one man in twelve cannot separate, and a book is nothing BUT that
   * separation - if bid and ask look alike the panel conveys no information at all. Every list
   * below is a pair that survives a colour-vision deficiency, which is why they are presets with
   * reasons rather than a picker with two wells.
   *
   * The last one carries no hue at all: direction reads by brightness, which is the approach that
   * works for every kind of colour blindness at once including the total ones.
   *
   * Custom colours still exist - the Colours settings page has had a well for buy and sell all
   * along. What it did not have was a route to it from the book, or a single sensible answer for
   * someone who does not want to choose two hex values. */
  const COLOR_SETS = [
    { name: 'Teal / red', buy: '#26a69a', sell: '#ef5350' },
    { name: 'Green / blue', buy: '#26a65b', sell: '#3b82d6' },
    { name: 'Blue / orange', buy: '#3b82d6', sell: '#e8833a' },
    /* BOTH SIDES SIT ABOVE THE GROUND. The first version paired near-white with a dark grey,
       which is correct on paper and wrong on a dark panel: bars are drawn at a third alpha, so
       the darker half sank into the background and the ask column simply was not there. On a dark
       ground a brightness scheme has to run from bright to less-bright, never from bright to
       dark. */
    { name: 'Light / dark', buy: '#e6e9ef', sell: '#8d93a1' },
  ];

  /* THE LADDER'S OWN COLOURS (21y), not the chart's. The presets below used to call
     setMarketColors - the SHARED market colours - and the volume pane, the delta pane and every
     other reader of the chart palette repainted with the book. They write two ladder-private
     settings now (domWin.bidColor / domWin.askColor); an unset pair falls back to the chart's own
     colours, so a fresh install is pixel-identical to before. The "hi" steps - the held hairlines
     and the small figures - lift a custom colour toward white the way the palette's own lighter
     steps lift green and red. */
  const hexToRgb = (h) => {
    const n = parseInt(String(h).replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const lift = (hex) => {
    const mix = (c) => Math.round(c + (255 - c) * 0.35);
    return `#${hexToRgb(hex).map((c) => mix(c).toString(16).padStart(2, '0')).join('')}`;
  };
  const ladderColors = () => {
    const bid = api.get('domWin.bidColor');
    const ask = api.get('domWin.askColor');
    if (!bid && !ask) {
      return { buy: PALETTE.buy, sell: PALETTE.sell, buyHi: PALETTE.buyHi, sellHi: PALETTE.sellHi };
    }
    return {
      buy: bid || PALETTE.buy,
      sell: ask || PALETTE.sell,
      buyHi: bid ? lift(bid) : PALETTE.buyHi,
      sellHi: ask ? lift(ask) : PALETTE.sellHi,
    };
  };

  const TRADED = ['Off', 'Session', '5m', '1m'];
  const FILTERS = [0, 2, 5, 10];
  const UNITS = ['Venue', 'Coin', 'USD'];
  const ROW_HEIGHTS = [['Compact', 12], ['Normal', 18], ['Tall', 24]];

  function openLadderMenu(x, y) {
    const tmode = String(api.get('domWin.traded') || 'Off');
    const hide = Number(api.get('domWin.hideBelow')) || 0;
    const unit = String(api.get('domWin.sizeUnit') || 'Venue');
    const entries = [
      { head: 'Traded volume' },
      ...TRADED.map((m) => ({
        label: m === 'Off' ? 'Off' : m === 'Session' ? 'Session' : `Last ${m}`,
        action: 'traded:' + m,
        checked: tmode === m,
        disabled: m === 'Session' && api.venue() !== 'bybit'
          ? 'No buy/sell split on this venue'
          : false,
      })),
      { sep: true },
      { head: 'Show' },
      { label: 'Session levels', action: 'levels', checked: !!api.get('domWin.levels') },
      { label: 'Cumulative depth', action: 'cum', checked: !!api.get('domWin.cumulative') },
      { label: 'Resting size', action: 'held', checked: api.get('domWin.held') !== false },
      { label: 'Flash on change', action: 'flash', checked: api.get('domWin.flash') !== false },
      /* The narrow column shows one or the other, so while it is narrow the row asks THAT
         question - a row offering to put the tape "beside the ladder" where nothing can sit
         beside anything is a control that cannot do what it says. */
      (st.layout && st.layout.W < SOLO_W)
        ? { label: 'Tape instead of book', action: 'solotape', checked: st.soloTape }
        : { label: 'Time and sales', action: 'tape', checked: !!api.get('domWin.showTape') },
      { label: 'All exchanges combined', action: 'combine', checked: !!api.get('domWin.combine') },
      { sep: true },
      { head: 'Hide levels under' },
      ...FILTERS.map((f) => ({
        label: f === 0 ? 'Off' : `${f}% of the largest`,
        action: 'hide:' + f,
        checked: hide === f,
      })),
      { sep: true },
      /* The one control people actually reach for after the stepper, and until now it only
         existed as ctrl+scroll - a gesture nothing on screen teaches. Three named sizes cover
         what anyone means by it; the wheel still tunes by the pixel. */
      { head: 'Row height' },
      ...ROW_HEIGHTS.map(([nm, h]) => ({
        label: nm,
        action: 'rowh:' + h,
        checked: rowHeight() === h,
      })),
      { sep: true },
      { head: 'Size in' },
      ...UNITS.map((u) => ({
        label: u === 'Venue' ? `Venue (${unitLabel()})`
          : u === 'Coin' ? baseName() : (api.quote ? api.quote() : 'USD'),
        action: 'unit:' + u,
        checked: unit === u,
      })),
      { sep: true },
      { head: 'Colours' },
      ...COLOR_SETS.map((c) => {
        const lc = ladderColors();
        return {
          label: c.name === 'Blue / orange' ? `${c.name} · colour-blind safe` : c.name,
          action: 'colors:' + c.name,
          checked: lc.buy.toLowerCase() === c.buy && lc.sell.toLowerCase() === c.sell,
        };
      }),
      { sep: true },
      { label: 'Settings…', action: 'settings', tone: 'act' },
    ];
    showMenuAt({ x, y }, entries, (action) => {
      if (!action) return;
      const [k, v] = action.split(':');
      if (k === 'traded') { api.set('domWin.traded', v); loadVap(); }
      else if (k === 'hide') api.set('domWin.hideBelow', Number(v));
      else if (k === 'rowh') api.set('domWin.rowHeight', Number(v));
      else if (k === 'unit') api.set('domWin.sizeUnit', v);
      else if (k === 'levels') { api.set('domWin.levels', !api.get('domWin.levels')); loadVap(); }
      else if (k === 'cum') api.set('domWin.cumulative', !api.get('domWin.cumulative'));
      else if (k === 'held') api.set('domWin.held', api.get('domWin.held') === false);
      else if (k === 'flash') api.set('domWin.flash', api.get('domWin.flash') === false);
      else if (k === 'tape') api.set('domWin.showTape', !api.get('domWin.showTape'));
      else if (k === 'solotape') setSolo(!st.soloTape);
      else if (k === 'combine') {
        api.set('domWin.combine', !api.get('domWin.combine'));
        /* A different book entirely, so everything held about the old one goes with it. */
        st.book = null;
        st.agg = null;
        st.bookAt = 0;
        st.center = null;
        st.follow = true;
        startStreams();
      }
      else if (k === 'colors') {
        const set = COLOR_SETS.find((c) => c.name === v);
        /* THE LADDER'S OWN PAIR (21y). This used to be setMarketColors - the SHARED market
           colours, so picking a preset for the book repainted the volume pane and every other
           reader of the chart palette with it. The presets are book-scoped now: they write two
           ladder-private settings that only this panel's paint reads, and the chart keeps its
           own colours (the Colours settings page). */
        if (set) {
          api.set('domWin.bidColor', set.buy);
          api.set('domWin.askColor', set.sell);
        }
        return;
      } else if (k === 'settings' && api.openSettings) { api.openSettings('domWin'); return; }
      sync();
    });
  }

  /* ------------------------------------------------------------ book maths */

  /** The stored row size: 'Fit', 'Chart', or a tick multiple written 'x250'. */
  const groupSetting = () => String(api.get('domWin.group') || 'Auto');
  /** The ticks per row asked for, or null when the size is worked out rather than chosen. */
  function groupChoice() {
    const m = /^x(\d+)$/.exec(groupSetting());
    return m ? Number(m[1]) : null;
  }
  const isChartTick = () => groupSetting() === 'Chart';
  const isAuto = () => groupSetting() === 'Auto';

  /* HOW FAR APART THE VENUE ACTUALLY QUOTES, which is not the tick and is the reason a ladder
   * can open as a column of empty rows.
   *
   * Bybit publishes inverse BTCUSD to a tenth of a dollar and a thousand levels a side, and those
   * thousand levels are spread over three per cent - so the real spacing between one resting
   * level and the next is nearer two dollars. A row per tick is then four empty rows in five,
   * which is exactly what a book "built by AI" looks like and nothing like the reference tools,
   * whose defaults land on a step where every row carries something.
   *
   * So the auto size is measured off the data rather than guessed: the mean gap between the
   * levels nearest the touch, times three, snapped to a rung. Averaged over the near levels only
   * - the far tail of any book is sparse by nature and would drag the whole ladder coarse.
   */
  function nearGap(bids, asks) {
    const N = 120;
    let span = 0;
    let n = 0;
    for (const side of [bids, asks]) {
      const k = Math.min(N, side.length) - 1;
      if (k > 0) { span += Math.abs(side[k][0] - side[0][0]); n += k; }
    }
    return n > 0 ? span / n : 0;
  }
  /** The chart's own row height, in ladder rows. One book row per footprint row. */
  const chartMult = () => {
    const t = Number(api.get('chart.tickSize'));
    const base = st.tick || 0.5;
    return t > 0 ? Math.max(1, Math.round(t / base)) : 1;
  };
  /* Ticks per row, as the current setting works out to. Held on the state rather than computed
     here because two of the three answers are measured at paint: `Auto` reads the venue's own
     level spacing and `Fit` reads the height available. A chosen multiple is simply itself. */
  const groupMult = () => st.autoGroup;
  const step = () => (st.tick || 0.5) * groupMult();
  const rowHeight = () => clamp(Number(api.get('domWin.rowHeight')) || 18, 10, 40);

  /* Decimals for a price printed at this row size - see stepDecimals, which lives in dom-ranges
     because it is arithmetic with no document behind it and a gate reads it there. */
  const decimals = stepDecimals;

  /* WHAT A SIZE IS COUNTED IN, which is not the same question on every contract and is why this
   * ladder could not be compared with anybody else's.
   *
   * Bybit's INVERSE contracts are quoted in USD - a size of 1410 on BTCUSD is one thousand four
   * hundred and ten dollars, because a contract IS a dollar. Its LINEAR contracts are quoted in
   * the coin - a size of 0.014 on BTCUSDT is fourteen thousandths of a bitcoin. Measured against
   * the live venue, both at the same moment: the identical depth reads as "1410" on one and
   * "0.014" on the other.
   *
   * Showing the venue's raw number therefore changed units under the reader whenever they
   * switched instrument, without saying so - and matched another tool only by luck. So the unit
   * is a choice, made once, and everything obeys it: the bars, the scale they are measured
   * against, the numbers on them and the tape. Converting at bucket time rather than at the label
   * is what makes the bars agree with their own numbers. */
  /* MATCHED ON THE WORD, not on the whole string. The venue's own term is "inverse perp" - and
     "inverse quarterly" exists too - so an equality test against "inverse" silently never matches
     and every inverse contract is treated as if it quoted in the coin. */
  /* A COMBINED BOOK IS ALWAYS IN THE COIN. It is summed across venues that quote in different
     units, so the server normalises before it adds - asking the chart's contract what unit this
     is would answer for an instrument this book is no longer about. */
  const isInverse = () => !api.get('domWin.combine')
    && /inverse/i.test(String(api.market ? api.market() : ''));
  const baseName = () => {
    const s = String(api.symbol() || '');
    const m = s.match(/^[A-Z0-9]+?(?=USD)/);
    /* A HYPERLIQUID SYMBOL HAS NO USD SUFFIX - the coin IS the symbol ("BTC"), and the old
       matcher fell through to "coin", so the combined request asked for a market nobody lists:
       empty frames, mid falling back to 0, and a ladder centred at price zero. */
    return m ? m[0] : (s || 'coin');
  };
  function sizeUnit() {
    /* 20y: THE DEFAULT IS DOLLARS, EVERYWHERE. The owner reads the tape and the ladder from his
       phone and "it was showing me ... in BTC instead of USD" - a linear or Hyperliquid book
       defaulted to Coin, so every print on the tape was a number he had to price in his head.
       Dollars are the unit money is reasoned in; an explicit menu pick of Coin or Venue still
       wins for the markets where the coin number IS the number (an inverse is USD natively
       either way). */
    const want = String(api.get('domWin.sizeUnit') || 'Venue');
    if (want === 'Coin' || want === 'Venue') return want;
    return 'USD';
  }
  /** Convert one raw venue size at `price` into the chosen unit. */
  function conv(size, price) {
    const want = sizeUnit();
    if (want === 'Venue' || !(price > 0)) return size;
    const inv = isInverse();
    if (want === 'USD') return inv ? size : size * price;
    return inv ? size / price : size;          // Coin
  }
  const unitLabel = () => (sizeUnit() === 'USD' ? (api.quote ? api.quote() : 'USD') : baseName());

  /* WHOLE DEVICE PIXELS, NOT WHOLE CSS PIXELS - and the difference is the whole reason this
   * column could look soft.
   *
   * Two separate faults were doing it. The price column is centred, so its left edge sat at
   * (ladderW - priceW) / 2, which is a half pixel for exactly half of all panel widths: drag the
   * book one pixel wider and every bar edge, every column rule and every size number moves onto
   * the boundary between two pixels and is drawn across both. Measured over the 641 widths this
   * panel can be dragged to, 324 landed there. That is the difference between a ruled table and a
   * photocopy of one, and it flips back and forth while resizing - which is exactly why it reads
   * as "sometimes it looks a bit soft".
   *
   * The second is displays that are not at 100% or 200%. At 125% or 150%, the default on a great
   * many Windows machines, one CSS pixel is 1.25 or 1.5 device pixels - so rounding in CSS space
   * guarantees a fractional device coordinate however carefully it is done. Snapping has to happen
   * in the units the screen actually has. */
  const snap = (v) => {
    const d = st.dpr || 1;
    return Math.round(v * d) / d;
  };
  /* THE DIGITS GO ON THE GRID TOO.
   *
   * The rows in this ladder have been snapped since the note above was written and not one of the
   * numbers printed inside them was. A DOM ladder IS a table of numbers - the one surface in this
   * product where a resampled digit is the whole content rather than a detail of it - and it
   * repaints on every book update, so that softness was on screen continuously. Nothing here is
   * allowed to be sharper than the figures standing on it. */

  /* A one-pixel stroke is centred on its path, so it wants HALF a device pixel of offset to cover
     one whole one. At dpr 1 that is the familiar 0.5; at 1.25 it is 0.4, and the familiar constant
     would put the line back across two pixels. */
  const hairline = () => 0.5 / (st.dpr || 1);

  /* SIZE IS NOT ALWAYS A BIG NUMBER, and the shared short-number formatter assumes it is: it
     rounds anything under a thousand to a whole figure, so a Hyperliquid book quoted in BTC
     printed every ordinary level as "0". A tape of zeroes next to a live chart is the most
     obviously broken a panel can look, and the data was fine. Below one, the decimals are what
     the number IS. */
  function sizeFormatter() {
    const shortN = api.get('domWin.shortNumbers') !== false;
    return (v) => {
      const a = Math.abs(v);
      if (a > 0 && a < 1) return a < 0.001 ? v.toExponential(1) : String(Number(v.toFixed(4)));
      if (a < 1000) return String(Number(v.toFixed(a < 10 ? 2 : 1)));
      return shortN ? short(v) : full(v, 0);
    };
  }

  /** Bucket one side. BOTH sides floor to the bucket's base price, and the row is labelled with
   *  that base - which is what "rows are 1,250 wide" already means.
   *
   *  Asks used to round UP, on the reasoning that a row must never claim liquidity at a better
   *  price than where it rests. That rule is right at the touch and wrong everywhere else, and on
   *  a coarse grouping it was visibly wrong: with $1,250 rows, a best bid of 77,508 floored to
   *  77,500 while a best ask of 77,509 ceiled to 78,750, so the two halves of the same dollar sat
   *  a full row apart with a hole between them. Every ask above it was shifted a bucket too, which
   *  turns "a wall at 80,000" into a wall that actually rests anywhere from 78,751 upward - a
   *  distortion of the one thing the ladder is being read for.
   *
   *  One base per row means the touch bucket holds both sides at once, which is what it is: the
   *  exact spread is printed in the header, where a number that precise belongs. */
  /* ------------------------------------------------------------- HOW LONG IT HAS BEEN THERE
   *
   * A ladder shows what the book is NOW, and that is the least interesting thing about it. Size
   * that has rested at a price for half a minute is somebody's actual intention; size that
   * appeared two hundred milliseconds ago and is three times its neighbours is very often a
   * quote that will be gone before anyone can trade against it. Both draw as an identical bar in
   * every footprint tool there is, including the one this was measured against.
   *
   * Bookmap answers this by giving the book a time axis and charging for it. That is a different
   * view, and a second view is not what someone watching a ladder wants - they want the ladder to
   * carry the answer. So each price keeps a WATERMARK: the smallest size it has held over the
   * last twenty seconds. Size at or below that line has been continuously available for the whole
   * window and is not going to evaporate as you reach for it; everything past it arrived inside
   * the window and may not be real.
   *
   * The window slides in two halves rather than resetting, because a hard reset makes the mark
   * jump every twenty seconds - the exact "drawing changes its mind about unchanged data" fault
   * the price window and the bar scale are already held against. Two accumulators, each covering
   * half the window, minimum of the pair: one comparison per level per frame and no history to
   * store.
   */
  /* A BOOK THAT HAS STOPPED ARRIVING IS THE MOST DANGEROUS THING THIS CAN DRAW.
   *
   * The hour-long soak turned into a reconnection test by accident - another session was
   * restarting the server underneath it, so the streams were cut twenty-six times. The ladder
   * recovered from every one of them, which is the good half. The bad half is what it showed in
   * between: the last book it received, at full strength, indefinitely, with nothing to say the
   * feed had gone. On one sample it sat like that for a full minute.
   *
   * Stale depth that looks live is worse than no depth at all, because someone acts on it. Three
   * seconds is comfortably longer than the hundred-millisecond cadence the server emits at and
   * short enough that nobody trades a dead ladder. */
  const STALE_MS = 3_000;
  const HELD_HALF_MS = 10_000;
  /* HOW MUCH HAS TO BE NEW BEFORE IT IS WORTH SAYING. At a tenth, a live book marks almost every
     row - real depth breathes by more than that in twenty seconds - and a mark on every row is a
     second grid to read past rather than a signal. Two fifths is the point where the mark means
     "a material part of this was not here", which is the only version of the statement anybody
     acts on. */
  const HELD_SHARE = 0.6;

  function trackHeld(levels, now) {
    if (now - (st.heldFlip || 0) >= HELD_HALF_MS) {
      st.heldPrev = st.heldCur;
      st.heldCur = new Map();
      st.heldFlip = now;
    }
    const cur = st.heldCur;
    for (let i = 0; i < levels.length; i++) {
      const price = levels[i][0];
      const size = levels[i][1];
      const seen = cur.get(price);
      if (seen === undefined || size < seen) cur.set(price, size);
    }
  }

  /** The part of one raw level that has been continuously resting for the whole window. */
  function heldAt(price) {
    const a = st.heldCur.get(price);
    if (a === undefined) return 0;               // not seen this half: nothing is established
    const b = st.heldPrev.get(price);
    if (b === undefined) return 0;               // brand new: nothing established either
    return a < b ? a : b;
  }

  function bucketSide(levels, s, held) {
    const m = new Map();
    for (let i = 0; i < levels.length; i++) {
      const p = levels[i][0];
      const b = Math.floor(p / s) * s;
      m.set(b, (m.get(b) || 0) + conv(levels[i][1], p));
      /* SUMMED, not minimised. The question a row answers is "how much of the size shown here has
         been sitting here", and that is the sum of each constituent level's established part -
         not the smallest of them, which would describe one level and label it as the row. */
      if (held) held.set(b, (held.get(b) || 0) + conv(heldAt(p), p));
    }
    return m;
  }

  /* ------------------------------------------------------- what actually traded
   *
   * TWO SOURCES, because the two spans genuinely have two answers.
   *
   * The SESSION profile comes from the archive: one day-long bar, whose cells are the day's
   * volume by price with the buy/sell split already made. That is a real footprint, it includes
   * everything that happened before this panel was opened, and it costs one request.
   *
   * The SHORT spans come from the live tape this ladder is already subscribed to, summed by price
   * over the window asked for. They cannot reach back before the panel opened, and they do not
   * need to - a one-minute lookback is about the last minute by construction.
   *
   * Hyperliquid publishes candles and no side split, so there is no footprint to read; the column
   * says so rather than drawing an invented one. */
  const tradedMode = () => String(api.get('domWin.traded') || 'Off');
  const wantsSession = () => tradedMode() === 'Session' || !!api.get('domWin.levels');

  /** A row height for the session profile: fine enough to be a profile, coarse enough to ship. */
  function vapTick(mid) {
    const t = st.tick || 0.5;
    if (!(mid > 0)) return t;
    return Math.max(t, niceStep((mid * 0.00015) / t) * t);
  }

  async function loadVap() {
    if (st.dead || st.vapBusy) return;
    if (!wantsSession()) return;
    /* Already holding a profile and nobody watching: leave it. A first fetch still runs while
       hidden, so a panel restored into a background tab is not blank when it is looked at. */
    if (st.vap && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (api.venue() !== 'bybit') return;      // no cells exist to read
    const mid = midOf();
    if (!(mid > 0)) return;                    // wait for the book to name a price
    /* ITS OWN THROTTLE, so the call site does not have to be careful.
     *
     * The first attempt happens before the book has arrived and returns without doing anything,
     * and the refresh timer is twenty seconds out - so the profile did not appear for twenty
     * seconds after opening, which reads as the feature being broken. It is retried on book
     * frames instead, and the throttle lives here because that is the only place that knows
     * whether an attempt was real. */
    if (Date.now() - (st.vapAt || 0) < 5000) return;
    st.vapAt = Date.now();
    st.vapBusy = true;
    /* WHICH INSTRUMENT THIS ANSWER IS ABOUT. A request in flight when the symbol changes still
       lands, and without this it wrote the previous instrument's day over the new one - its
       profile, and worse its high, low, POC and VWAP drawn as horizons across a ladder they have
       nothing to do with. A stale answer to a question nobody is asking any more is thrown away
       rather than displayed. */
    const forSymbol = api.symbol();
    const forVenue = api.venue();
    try {
      const day = new Date().toISOString().slice(0, 10);
      const q = new URLSearchParams({
        symbol: forSymbol, venue: forVenue,
        tick: String(vapTick(mid)), tf: '1440', from: day, to: day,
      });
      const r = await fetch('/api/bars?' + q);
      if (!r.ok) return;
      const j = await r.json();
      if (st.dead || api.symbol() !== forSymbol || api.venue() !== forVenue) return;
      const b = j.bars && j.bars[j.bars.length - 1];
      if (!b || !Array.isArray(b.cells) || !b.cells.length) return;
      const cells = new Map();
      let poc = null;
      let pocVol = 0;
      let notional = 0;
      let vol = 0;
      for (const c of b.cells) {
        const total = (c.bidVol || 0) + (c.askVol || 0);
        cells.set(c.price, { buy: c.askVol || 0, sell: c.bidVol || 0 });
        if (total > pocVol) { pocVol = total; poc = c.price; }
        notional += c.price * total;
        vol += total;
      }
      st.vap = {
        cells,
        tick: j.tick || vapTick(mid),
        high: b.high, low: b.low,
        poc,
        vwap: vol > 0 ? notional / vol : null,
        at: Date.now(),
      };
      schedulePaint();
    } catch {
      /* the ladder is a book first; a missing profile must not take it down */
    } finally {
      st.vapBusy = false;
    }
  }

  /** The traded profile for the CURRENT mode, as a lookup by ladder-row price. */
  function tradedRows(s) {
    const mode = tradedMode();
    if (mode === 'Off') return null;
    const out = new Map();
    if (mode === 'Session') {
      if (!st.vap) return null;
      const vt = st.vap.tick || s;
      /* TWO DIRECTIONS, AND ONLY ONE OF THEM IS A SUM.
       *
       * The archive serves the day at its own row height, and the ladder's row height is set by
       * the reach - so either can be the finer of the two. Aggregating cells into ladder buckets
       * is right only when the ladder row is the COARSER one. Doing it unconditionally is what
       * broke the profile the moment the ladder went fine: each cell landed in one ladder row and
       * left the rest empty, so at Chart tick on a dollar grid barely a quarter of the rows
       * carried anything and the profile read as scattered stripes rather than a shape. Measured
       * before the fix: 23% of rows at $3, 8% at $1.
       *
       * When the ladder is the finer one there is nothing to sum. Every row inside a cell is
       * described by that cell, so each looks up the cell it falls in and they draw as one band -
       * which is exactly what the data says and, unlike spreading the volume across them, invents
       * no detail the archive did not have. */
      if (s >= vt) {
        for (const [price, v] of st.vap.cells) {
          const b = Math.floor(price / s) * s;
          const cur = out.get(b) || { buy: 0, sell: 0 };
          cur.buy += v.buy;
          cur.sell += v.sell;
          out.set(b, cur);
        }
        return { at: (p) => out.get(p) };
      }
      const cells = st.vap.cells;
      return { at: (p) => cells.get(+(Math.floor(p / vt + 1e-9) * vt).toFixed(8)) };
    }
    const windowMs = mode === '5m' ? 300_000 : 60_000;
    const from = Date.now() - windowMs;
    for (let i = st.prints.length - 1; i >= 0; i--) {
      const t = st.prints[i];
      if (t.ts < from) break;
      const b = Math.floor(t.price / s) * s;
      const cur = out.get(b) || { buy: 0, sell: 0 };
      if (t.side === 'buy') cur.buy += t.size; else cur.sell += t.size;
      out.set(b, cur);
    }
    /* Prints are raw, so bucketing them to the ladder's rows is exact whichever way round the
       two resolutions happen to be. */
    return { at: (p) => out.get(p) };
  }

  const midOf = () => {
    if (!st.book) return 0;
    const bb = st.book.b && st.book.b.length ? st.book.b[0][0] : null;
    const ba = st.book.a && st.book.a.length ? st.book.a[0][0] : null;
    return bb != null && ba != null ? (bb + ba) / 2 : (bb ?? ba ?? 0);
  };

  /* --------------------------------------------------------------- painting */

  function schedulePaint() {
    if (st.dead || st.raf) return;
    st.raf = requestAnimationFrame(() => {
      st.raf = 0;
      paint();
    });
  }

  function paint() {
    if (st.dead) return;
    const W = cv.clientWidth;
    const H = cv.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const bw = Math.round(W * dpr);
    const bh = Math.round(H * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    st.dpr = dpr;
    /* The motion clock. dt is capped so a background tab coming back does not integrate an hour
       of easing into one violent jump - it just lands. */
    const nowP = performance.now();
    st.dt = clamp(nowP - (st.lastPaintT || nowP), 1, 100);
    st.lastPaintT = nowP;
    st.animLive = false;
    st.animTouched = new Set();
    ctx.fillStyle = PALETTE.panel || PALETTE.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'middle';

    /* One or the other below SOLO_W, both side by side above it - see the segmented switch. */
    const solo = W < SOLO_W;
    const showTape = solo ? st.soloTape : !!api.get('domWin.showTape');
    /* The tape has a floor AND a ceiling. A floor because below about 150px it starts dropping
       columns, and the first to go is the clock, which is most of what a tape is for. A ceiling
       because a share of the width is the wrong rule once the panel is the whole cell: a third of
       1500px is five hundred pixels of three narrow columns and a lot of nothing, next to a
       ladder that could have used it. Both yield to a genuinely narrow panel. */
    seg.hidden = !solo;
    if (solo) {
      segBook.classList.toggle('on', !showTape);
      segTape.classList.toggle('on', showTape);
    }
    /* HOW FAR THE COLUMN REACHES is a question about the ladder. With the tape filling the whole
       width there is no ladder to ask it of, and the value it reads is computed inside drawLadder
       - so left standing it sat there empty, two arrows either side of a blank box. */
    stepper.hidden = solo && showTape;
    const tapeW = solo
      ? (showTape ? W : 0)
      : (showTape ? Math.round(clamp(W * st.split, Math.min(152, W * 0.45), Math.min(360, W * 0.6))) : 0);
    const ladderW = W - tapeW;
    st.layout = { W, H, ladderW, tapeW };

    if (ladderW > 0) {
      if (st.venueWrong) {
        empty(ladderW, H, 'The order book feed is Bybit and Hyperliquid.');
      } else if (!st.book || (!st.book.b?.length && !st.book.a?.length)) {
        empty(ladderW, H, 'Connecting to the book...');
      } else {
        drawLadder(ladderW, H);
      }
    }
    if (tapeW > 0) drawTape(ladderW, tapeW, H);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    /* A flash is animation, so it owns the next frame until it has burnt out. */
    if (st.flash.size) {
      const now = performance.now();
      let alive = false;
      for (const [k, t] of st.flash) {
        if (now - t > FLASH_MS) { st.flash.delete(k); st.flashDir.delete(k); } else alive = true;
      }
      if (alive) schedulePaint();
    }
    /* Bars still travelling own the next frame too, and rows that scrolled away are let go of -
       an eased value for a price nobody is drawing is a leak with a delay on it. */
    if (st.anim.size) {
      for (const k of st.anim.keys()) if (!st.animTouched.has(k)) st.anim.delete(k);
      if (st.animLive) schedulePaint();
    }
  }

  function empty(w, H, msg) {
    ctx.font = `500 ${crispFont(11)}px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.textAlign = 'center';
    ctx.fillText(msg, snap(w / 2), snap(H / 2));
    ctx.textAlign = 'left';
  }

  function drawLadder(ladderW, H) {
    const bids = st.book.b || [];
    const asks = st.book.a || [];
    const bb = bids.length ? bids[0][0] : null;
    const ba = asks.length ? asks[0][0] : null;
    const mid = bb != null && ba != null ? (bb + ba) / 2 : (bb ?? ba ?? 0);
    const bookLo = bids.length ? bids[bids.length - 1][0] : mid;
    const bookHi = asks.length ? asks[asks.length - 1][0] : mid;

    const rowH = rowHeight();
    const top = HEAD_H + COLHEAD_H;
    const bodyH = H - top - FOOT_H;
    const rows = Math.max(3, Math.floor(bodyH / rowH));

    /* THE ROW SIZE IS CHOSEN, and the reach is whatever the column is tall enough to hold.
     *
     * That is the way round every order book works, and it is the way round this one now asks
     * the question - see the note on the stepper. A chosen multiple is taken as it stands: it is
     * a price the reader picked off a list and it has to keep meaning that price when the panel
     * is dragged taller.
     *
     * The two exceptions are the two answers that are not a number. Fit sizes the row so the
     * whole book the venue published lands in the column at once, snapped to a nice multiple
     * because a row of 1,137 ticks prints prices nobody can read down a column. Chart takes the
     * chart's own tick EXACTLY, unsnapped: the whole point is that this row and the footprint
     * row are the same bucket, and a size rounded to something readable would be a different
     * bucket that merely looks similar. */
    const chosen = groupChoice();
    if (chosen != null) st.autoGroup = chosen;
    else if (isChartTick()) st.autoGroup = chartMult();
    else if (isAuto()) {
      /* Held through an average, so a rung cannot flip back and forth while the book breathes:
         the measurement is of the market's shape, and that changes over minutes. */
      const gap = nearGap(bids, asks);
      if (gap > 0) st.spacing = st.spacing ? st.spacing * 0.9 + gap * 0.1 : gap;
      st.autoGroup = st.spacing > 0
        ? Math.max(1, niceStep((st.spacing * 3) / (st.tick || 0.5)))
        : 1;
    } else st.autoGroup = niceStep((Math.max(bookHi - mid, mid - bookLo) * 2) / rows / (st.tick || 0.5));
    const s = step();
    const dp = decimals(s);
    const tickDp = decimals(st.tick || 0.5);

    /* THE WINDOW HOLDS STILL until price leaves the middle half of it. A ladder that recentres
       on every tick is a ladder nobody can read a level off. */
    const midBucket = Math.floor(mid / s) * s;
    if (st.center == null) st.center = midBucket;
    if (st.follow && Math.abs(midBucket - st.center) > rows * s * 0.25) st.center = midBucket;
    st.center = Math.round(st.center / s) * s;

    const topPrice = st.center + Math.floor(rows / 2) * s;
    const nowT = performance.now();
    const showHeld = api.get('domWin.held') !== false;
    if (showHeld) {
      trackHeld(bids, nowT);
      trackHeld(asks, nowT);
    }
    const heldBid = showHeld ? new Map() : null;
    const heldAsk = showHeld ? new Map() : null;
    const bidMap = bucketSide(bids, s, heldBid);
    const askMap = bucketSide(asks, s, heldAsk);

    /* Cumulative depth is measured from the TOUCH outward over the whole book, never over what
       happens to be on screen: the number means "size between here and the spread", and a
       version that restarted at the top of the column would be a different, useless number
       wearing the same label. */
    let cumBid = null;
    let cumAsk = null;
    if (api.get('domWin.cumulative')) {
      cumBid = new Map();
      cumAsk = new Map();
      let run = 0;
      for (const p of [...bidMap.keys()].sort((x, y) => y - x)) { run += bidMap.get(p); cumBid.set(p, run); }
      run = 0;
      for (const p of [...askMap.keys()].sort((x, y) => x - y)) { run += askMap.get(p); cumAsk.set(p, run); }
    }

    const doFlash = api.get('domWin.flash') !== false;
    const sameGroup = st.groupKey === s;
    const sizes = [];
    const visible = [];
    for (let i = 0; i < rows; i++) {
      const p = Math.round((topPrice - i * s) / s) * s;
      const key = p.toFixed(8);
      const bSz = bidMap.get(p) || 0;
      const aSz = askMap.get(p) || 0;
      if (bSz > 0) sizes.push(bSz);
      if (aSz > 0) sizes.push(aSz);
      /* Per SIDE, because a row can now carry both and one key for the pair would let a bid
         growing hide an ask being pulled at the same price. Only like is compared with like: a x1
         size against a x100 size would flash the whole column on every group change, which is
         noise wearing the costume of signal. */
      if (doFlash && sameGroup) {
        for (const [k2, v] of [[key, bSz], [`a${key}`, aSz]]) {
          if (!(v > 0)) continue;
          const prev = st.prevSizes.get(k2);
          if (prev != null && Math.abs(v - prev) / Math.max(prev, 1e-9) > 0.02) {
            st.flash.set(k2, nowT);
            st.flashDir.set(k2, v > prev ? 1 : -1);
          }
        }
      }
      visible.push({
        i, p, key, bSz, aSz,
        bHeld: heldBid ? (heldBid.get(p) || 0) : 0,
        aHeld: heldAsk ? (heldAsk.get(p) || 0) : 0,
        cum: cumBid ? (cumBid.get(p) ?? cumAsk.get(p) ?? 0) : 0,
      });
    }
    /* HIDE THE DUST. A book is hundreds of levels and most of them are a lot or two parked for a
       second; at a coarse reach they are a grey fringe along the whole ladder. The threshold is a
       share of the largest level ON SCREEN rather than an absolute size, so one control works on
       a contract quoted in thousands and one quoted in tenths, and it does not need re-setting
       every time the reach changes. */
    const hideBelow = Math.max(0, Number(api.get('domWin.hideBelow')) || 0);
    if (hideBelow > 0) {
      let biggest = 0;
      for (const r of visible) biggest = Math.max(biggest, r.bSz, r.aSz);
      const floor = biggest * (hideBelow / 100);
      for (const r of visible) {
        if (r.bSz < floor) r.bSz = 0;
        if (r.aSz < floor) r.aSz = 0;
      }
    }

    const nextPrev = new Map();
    for (const r of visible) {
      if (r.bSz > 0) nextPrev.set(r.key, r.bSz);
      if (r.aSz > 0) nextPrev.set(`a${r.key}`, r.aSz);
    }
    st.prevSizes = nextPrev;
    st.groupKey = s;

    /* WIDTH REFERENCE: a high quantile of what is on screen, decayed. Scaling to the maximum
       hands the column to one whale quote and turns every ordinary level into a hairline;
       decaying it means a big order arriving or leaving cannot snap every other bar. */
    sizes.sort((x, y) => x - y);
    const q = sizes.length ? sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * 0.92))] : 1;
    st.peak = Math.max(q || 1, st.peak * 0.94);
    const ref = Math.max(st.peak, 1e-9);
    let cumRef = 1e-9;
    if (cumBid) for (const r of visible) if (r.cum > cumRef) cumRef = r.cum;

    const priceW = clamp(Math.round(ladderW * 0.3), 58, 116);
    const px = snap((ladderW - priceW) / 2);
    /* WHAT TRADED, IN ITS OWN COLUMNS - which is how the DOM this is measured against is built.
     *
     * Exocharts' ladder is `bid, at_bid, PRICE, at_ask, ask`: the resting size on the outside,
     * what has actually traded into each side immediately beside the price, and the price down
     * the middle. That pairing is the whole reading - a wall with nothing trading into it is a
     * different object from one price has been sawing at - and drawing it as a wash behind the
     * price column, which is what this did, says the total and hides the split.
     *
     * The columns cost width, so they are taken only when the column has width to give. Under
     * 300 the ground behind the price is still the honest fallback: it carries the shape, and a
     * shape is what a 200-pixel column can hold. */
    const tradedOn = tradedMode() !== 'Off';
    const atW = tradedOn && ladderW >= 300 ? clamp(Math.round(ladderW * 0.11), 30, 54) : 0;
    const bidR = snap(px - atW);          // right edge of the bid bars
    const askL = snap(px + priceW + atW); // left edge of the ask bars
    const sideW = bidR;
    const fmtSize = sizeFormatter();
    const fpx = clamp(Math.round(rowH * 0.62), 8, 13);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, ladderW, H);
    ctx.clip();

    /* THE WHOLE COLUMN GOES DOWN, not a badge in the corner. A quiet marker somewhere on a panel
       is something you notice after you have already read the numbers; taking the light out of
       every row means the first thing you see is that this is not live. */
    const staleFor = st.bookAt ? Date.now() - st.bookAt : 0;
    const stale = staleFor > STALE_MS;
    if (stale) ctx.globalAlpha = 0.4;

    /* -------- header: the spread, and how far the book reaches --------
     *
     * The big last price lived here once - arrow, fourteen-pixel digits, top left. It is gone:
     * a price block bolted over the ladder's corner is exactly the chrome the owner asked to
     * lose, and the price already lives where it means something - as the highlighted ROW at
     * the touch, and again in the tape beside it. What stays is what has no other home: the
     * spread the two touches are trading inside, and the reach pill that swaps this book for
     * the combined one. */
    ctx.font = `500 ${crispFont(10)}px ${PALETTE.uiNum}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.textAlign = 'right';
    /* A COMBINED BOOK HAS NO SPREAD, and printing one produced "spread -60.0".
     *
     * That number was not a bug in the merge - it is the basis. Different exchanges quote the same
     * coin at different prices, so one venue's bids genuinely sit above another's asks, and the
     * combined touch is legitimately crossed. What is wrong is the WORD: "spread" claims a single
     * market with a single inside quote, and this is several markets added together. */
    if (bb != null && ba != null) {
      const gap = ba - bb;
      if (st.agg && gap < 0) {
        ctx.fillStyle = PALETTE.sell;
        ctx.fillText(`venues cross ${full(-gap, tickDp)}`, snap(ladderW - 8 - 84), snap(HEAD_H / 2));
        ctx.fillStyle = PALETTE.inkDim;
      } else {
        /* P1#6: the spread was bare 10px text jammed against the reach pill - a number floating
           between two containers reads as a rendering accident. Same grammar as the reach pill
           beside it: quiet ground, dim text, rounded, one clear object. */
        const label = `${st.agg ? 'inside' : 'spread'} ${full(gap, tickDp)}`;
        const tw = ctx.measureText(label).width;
        const pw2 = Math.ceil(tw) + 14;
        const ph2 = 16;
        const px2 = ladderW - 8 - 76 - 8 - pw2;
        const py2 = (HEAD_H - ph2) / 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px2, py2, pw2, ph2, 8);
        else ctx.rect(px2, py2, pw2, ph2);
        ctx.fillStyle = withAlpha(PALETTE.ink, 0.06);
        ctx.fill();
        ctx.fillStyle = PALETTE.inkDim;
        ctx.textAlign = 'left';
        ctx.fillText(label, snap(px2 + 7), snap(HEAD_H / 2));
        ctx.textAlign = 'right';
      }
    }
    /* -------- THE REACH PILL (20r): how far the ladder sees, as a button --------
     *
     * One venue's book reaches what that venue publishes - Bybit stops around two per cent above
     * the touch, and an owner looking for resting asks at 80k while price trades 77.3k was
     * looking three and a half per cent out: past the edge of the world, with no way to know it.
     * The merged book (every venue summed - Hyperliquid alone reaches twenty-five per cent)
     * already had the answer, but its only switch was a context-menu row, and a phone has no
     * right-click. So the switch is a pill in the header now: tap it and the whole book swaps.
     * The state is the label, because a control that says where you are beats one that says
     * where you might go. */
    {
      const combined = !!api.get('domWin.combine');
      const pw = 76;
      const ph = 18;
      const px = ladderW - 8 - pw;
      const py = (HEAD_H - ph) / 2;
      st.reachPill = { x: px, y: py, w: pw, h: ph };
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(px, py, pw, ph, 9);
      else ctx.rect(px, py, pw, ph);
      ctx.fillStyle = combined ? withAlpha(PALETTE.buy, 0.14) : withAlpha(PALETTE.ink, 0.06);
      ctx.fill();
      ctx.strokeStyle = combined ? withAlpha(PALETTE.buy, 0.55) : PALETTE.line;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = `600 ${crispFont(9)}px ${PALETTE.uiNum}`;
      ctx.fillStyle = combined ? PALETTE.buy : PALETTE.inkDim;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(combined ? 'ALL BOOKS' : 'THIS BOOK', px + pw / 2, py + ph / 2 + 0.5);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEAD_H - hairline());
    ctx.lineTo(ladderW, HEAD_H - hairline());
    ctx.stroke();

    /* -------- column heads -------- */
    ctx.fillStyle = withAlpha(PALETTE.ink, 0.04);
    ctx.fillRect(0, HEAD_H, ladderW, COLHEAD_H);
    ctx.font = `600 ${crispFont(9)}px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
    /* The heads carry the unit, because that is where someone looks to find out what a number
       means - and a size with no unit is the thing that made this incomparable with anything
       else. Dropped when the column is too narrow to hold it, where BID alone is still true. */
    const uLab = unitLabel();
    const wide = sideW > 74;
    ctx.textAlign = 'right';
    ctx.fillText(wide ? `BID (${uLab})` : 'BID', snap(bidR - 6), snap(HEAD_H + COLHEAD_H / 2));
    ctx.textAlign = 'center';
    ctx.fillText('PRICE', snap(px + priceW / 2), snap(HEAD_H + COLHEAD_H / 2));
    ctx.textAlign = 'left';
    ctx.fillText(wide ? `ASK (${uLab})` : 'ASK', snap(askL + 6), snap(HEAD_H + COLHEAD_H / 2));
    if (atW) {
      /* Named for what the print was, not for which way it moved the tape: volume that traded
         INTO the bid is a sale, and the two columns are on the side of the price that the
         liquidity they hit was resting on. */
      ctx.fillStyle = withAlpha(PALETTE.inkFaint, 0.9);
      ctx.textAlign = 'center';
      ctx.fillText('SELLS', snap(px - atW / 2), snap(HEAD_H + COLHEAD_H / 2));
      ctx.fillText('BUYS', snap(px + priceW + atW / 2), snap(HEAD_H + COLHEAD_H / 2));
      ctx.fillStyle = PALETTE.inkDim;
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEAD_H + COLHEAD_H + 0.5);
    ctx.lineTo(ladderW, HEAD_H + COLHEAD_H + 0.5);
    ctx.stroke();

    /* -------- the rows -------- */
    ctx.font = `500 ${crispFont(fpx)}px ${PALETTE.uiNum}`;
    let maxRow = 0;
    for (const r of visible) maxRow = Math.max(maxRow, r.bSz, r.aSz);

    /* WHAT TRADED, in the price column's own ground.
     *
     * It goes BEHIND the prices rather than in a fourth column, and that is a width decision as
     * much as a design one: a book column is often three hundred pixels and a fourth column would
     * have taken its width from the two that matter. Behind the price it costs nothing, and the
     * reading it supports - "price is sitting on a wall nobody has traded into" - only needs the
     * shape, not a number to two decimal places.
     *
     * Scaled against the busiest row ON SCREEN, so the profile fills the column at every reach
     * instead of collapsing to a hairline the moment the ladder is zoomed out past the day's
     * range. */
    const traded = tradedRows(s);
    let tradedRef = 0;
    if (traded) {
      for (const r of visible) {
        const t = traded.at(r.p);
        if (!t) continue;
        /* Scaled against the biggest ONE SIDE when the two are drawn as separate columns, and
           against the busiest ROW when they share one ground - a bar means "against the biggest
           thing of its own kind", and mixing the two makes every column half-length. */
        tradedRef = Math.max(tradedRef, atW ? Math.max(t.buy, t.sell) : t.buy + t.sell);
      }
    }
    const lastRowIdx = st.lastPrice != null
      ? Math.round((topPrice - Math.floor(st.lastPrice / s) * s) / s) : -1;

    /* One device pixel, in CSS units - the gap between a bar and its row's edge. At 125% or 150%
       display scaling a literal 1 is one and a quarter physical pixels, which is the smear this
       whole block exists to avoid. */
    const g = snap(1) || 1;
    for (const r of visible) {
      const y = top + r.i * rowH;
      if (y + rowH < top || y > top + bodyH) continue;
      /* The row's own edges, on whole device pixels. Every rect in this row is derived from the
         pair, so bars, grounds and highlights share edges exactly and nothing is drawn across a
         pixel boundary - the difference between a ruled table and a photocopy of one. */
      const ys = snap(y);
      const yh = snap(y + rowH) - ys;
      /* NO ZEBRA. Alternating grounds are what a table gets when its columns are not ruled;
         this one is ruled, and not one of the reference books stripes its rows - Bybit, Binance
         and OKX all sit their ladders on one flat ground and let the depth bars be the only
         thing with a fill. A stripe under every second row competes with them for exactly the
         same reading. */
      /* PAST THE EDGE OF WHAT WAS PUBLISHED. An empty row inside the book means nobody is
         bidding there; an empty row outside it means nobody told us. Those are opposite facts
         and a ladder that draws them identically is lying by omission, so everything beyond the
         venue's last level is dropped into shadow. */
      const beyond = r.p > bookHi || r.p < bookLo;
      if (beyond) {
        ctx.fillStyle = withAlpha(PALETTE.bg, 0.8);
        ctx.fillRect(0, ys, ladderW, yh);
      }
      /* THE LAST PRICE IS A ROW, and it is the row every one of the reference books builds its
         ladder around: Bybit, Binance and OKX all put the traded price between the two sides in
         their heaviest type. Here it cannot be a divider - both sides are drawn at once, in
         their own columns - so it is a BAND: a ground the eye lands on without hunting, with a
         rule top and bottom so it reads as one object rather than as a row that happens to be
         brighter. */
      if (r.i === lastRowIdx) {
        /* Direction of the last print colours the band; tick vs prev tick, not the removed
           header's own copy of it. */
        const up = st.prevPrice == null || st.lastPrice == null || st.lastPrice >= st.prevPrice;
        const col = up ? PALETTE.buy : PALETTE.sell;
        ctx.fillStyle = withAlpha(col, 0.16);
        ctx.fillRect(0, ys, ladderW, yh);
        ctx.fillStyle = withAlpha(col, 0.5);
        ctx.fillRect(0, ys, ladderW, g);
        ctx.fillRect(0, ys + yh - g, ladderW, g);
      }
      /* The touch gets a seam, so the eye lands on the spread without hunting for it. */
      if (bb != null && r.p <= bb && r.p + s > bb) {
        ctx.fillStyle = withAlpha(PALETTE.ink, 0.35);
        ctx.fillRect(0, ys, ladderW, g);
      }

      /* BOTH SIDES OF A ROW, not whichever happened to be larger.
       *
       * A row used to draw one side - the bid if it had any, otherwise the ask - which was
       * invisible while the two sides never shared a bucket. They share the touch bucket now, and
       * that is the single most-watched row on the ladder: showing only its bid there would hide
       * the offer being lifted. Each side keeps its own column, so they cannot collide. */
      const drawSide = (sz, isBid, heldSz) => {
        if (!(sz > 0)) return;
        const lc = ladderColors();
        const col = isBid ? lc.buy : lc.sell;
        const key = isBid ? r.key : `a${r.key}`;
        /* The DATA's width is the target; what is drawn is the eased value on its way there.
           Snapped after easing, so the travelling bar is still built of whole device pixels. */
        const targetW = Math.max(2, Math.min(sideW - 6, Math.round((sz / ref) * (sideW - 6))));
        const w = snap(smooth('W' + key, targetW));
        const capped = targetW >= sideW - 6;
        const age = st.flash.get(key);
        const k = age != null ? 1 - (nowT - age) / FLASH_MS : 0;
        const grew = (st.flashDir.get(key) ?? 1) > 0;
        const by = ys + g;
        const bh = yh - 2 * g;

        if (cumBid) {
          const cw = snap(smooth('C' + key, Math.max(1, Math.round((r.cum / cumRef) * (sideW - 6)))));
          ctx.fillStyle = withAlpha(col, 0.1);
          ctx.fillRect(isBid ? bidR - cw : askL, by, cw, bh);
        }
        /* A PULL STAYS THE SIDE'S OWN COLOUR. It used to wash to grey, and with a book updating
           ten times a second a third of the column was mid-flash at any instant - so a quarter of
           the rows were neither teal nor red but a third colour that means nothing on its own.
           Two hues is the entire language of a ladder. Size arriving brightens; size being cut
           dims; both stay the side they belong to. */
        ctx.fillStyle = withAlpha(col, k > 0 ? (grew ? 0.34 + 0.44 * k : 0.34 - 0.16 * k) : 0.34);
        ctx.fillRect(isBid ? bidR - w : askL, by, w, bh);
        /* The biggest resting level in the column is outlined rather than recoloured: it is the
           one row being watched for a pull, and it has to stay findable at a glance. */
        if (sz === maxRow && maxRow > 0) {
          ctx.strokeStyle = withAlpha(col, 0.95);
          ctx.lineWidth = 1;
          ctx.strokeRect((isBid ? bidR - w : askL) + hairline(), by + hairline(), Math.max(1, w - g), Math.max(1, bh - g));
        }
        /* THE MARK ONLY APPEARS WHEN IT HAS SOMETHING TO SAY.
         *
         * A tick in every row would be a second grid to read past. Drawn only where the
         * established part is meaningfully short of the whole bar, its PRESENCE is the signal -
         * this row is carrying size that was not here twenty seconds ago - and a row with no tick
         * is a row that has simply been sitting there. The eye finds the exceptions without
         * being asked to compare anything.
         *
         * At the bar's own end when nothing is established: a level that appeared inside the
         * window gets its mark at zero size, hard against the price column, which reads as "all
         * of this is new" rather than as no mark at all. */
        if (showHeld && heldSz < sz * HELD_SHARE && w > 3) {
          const hw = Math.max(0, Math.min(w, Math.round((heldSz / ref) * (sideW - 6))));
          if (w - hw < 3) return;   // a gap too small to see is a mark with nothing to say
          const hx = isBid ? bidR - hw : askL + hw;
          ctx.fillStyle = withAlpha(isBid ? lc.buyHi : lc.sellHi, 0.95);
          ctx.fillRect(snap(hx) - (isBid ? g : 0), by, g, bh);
        }
        if (rowH >= 12) {
          ctx.fillStyle = capped || sz === maxRow ? PALETTE.ink : PALETTE.inkDim;
          ctx.textAlign = isBid ? 'right' : 'left';
          ctx.fillText(fmtSize(sz), snap(isBid ? bidR - 5 : askL + 5), snap(ys + yh / 2));
        }
      };
      drawSide(r.bSz, true, r.bHeld);
      drawSide(r.aSz, false, r.aHeld);

      if (traded && tradedRef > 0) {
        const t = traded.at(r.p);
        if (t && t.buy + t.sell > 0) {
          const lc = ladderColors();
          if (atW) {
            /* A COLUMN EACH, with the number in it. Sells sit against the bid side and buys
               against the ask side, so the row reads outward from the price: what was resting,
               and what was taken. The bar behind each figure is that figure against the busiest
               row on screen - it is what makes a level someone has been hitting for ten minutes
               findable without reading a single number. */
            const draw = (v, x0c, alignRight) => {
              if (!(v > 0)) return;
              const col = alignRight ? lc.sell : lc.buy;
              const bw = snap(smooth('T' + (alignRight ? 's' : 'b') + r.key,
                Math.max(1, Math.round((v / tradedRef) * (atW - 2)))));
              ctx.fillStyle = withAlpha(col, 0.26);
              ctx.fillRect(alignRight ? snap(x0c + atW) - bw : snap(x0c), ys + g, bw, yh - 2 * g);
              if (rowH >= 12) {
                ctx.fillStyle = withAlpha(PALETTE.ink, 0.85);
                ctx.textAlign = alignRight ? 'right' : 'left';
                ctx.fillText(fmtSize(v), snap(alignRight ? x0c + atW - 4 : x0c + 4), snap(ys + yh / 2));
              }
            };
            ctx.font = `500 ${crispFont(Math.max(8, fpx - 1))}px ${PALETTE.uiNum}`;
            draw(t.sell, px - atW, true);
            draw(t.buy, px + priceW, false);
            ctx.font = `500 ${crispFont(fpx)}px ${PALETTE.uiNum}`;
          } else {
            const w = smooth('T' + r.key, Math.max(1, Math.round(((t.buy + t.sell) / tradedRef) * (priceW - 2))));
            const buyW = snap(smooth('Tb' + r.key, Math.round(w * (t.buy / (t.buy + t.sell)))));
            /* Buys from the left, sells from the right, meeting where the split is - so a row
               that traded mostly into offers leans one way and the eye reads the balance without
               a number. Kept faint: this is ground for the price, never a competitor to it. */
            ctx.fillStyle = withAlpha(lc.buy, 0.3);
            ctx.fillRect(px + g, ys + g, buyW, yh - 2 * g);
            ctx.fillStyle = withAlpha(lc.sell, 0.3);
            ctx.fillRect(px + g + buyW, ys + g, snap(w) - buyW, yh - 2 * g);
          }
        }
      }

      const onLast = r.i === lastRowIdx;
      if (onLast) ctx.font = `600 ${crispFont(fpx)}px ${PALETTE.uiNum}`;
      ctx.fillStyle = beyond ? withAlpha(PALETTE.inkFaint, 0.5)
        : onLast ? PALETTE.ink : PALETTE.inkDim;
      ctx.textAlign = 'center';
      ctx.fillText(full(r.p, dp), snap(px + priceW / 2), snap(ys + yh / 2));
      if (onLast) ctx.font = `500 ${crispFont(fpx)}px ${PALETTE.uiNum}`;
    }

    /* -------- the session's own marks --------
     *
     * Four prices that a book alone cannot tell you and that change what every level on it means:
     * where the day has been, where it has spent its time, and what the average filled price is.
     * Drawn across the whole ladder as hairlines with a tag on the left, so they read as
     * horizons rather than as rows. */
    if ((api.get('domWin.levels') || tradedMode() === 'Session') && !st.vap && api.venue() !== 'bybit') {
      /* Hyperliquid publishes candles with no side split, so there is no footprint to read. Said
         once, quietly, rather than leaving two controls looking broken. */
      /* ON ITS OWN GROUND. Printed straight onto the ladder it landed across the bottom row's
         price and size - a note explaining that something is missing, made unreadable by the
         very thing it is explaining. */
      ctx.font = `500 ${crispFont(9)}px ${PALETTE.ui}`;
      const note = 'No traded profile on this venue';
      const nw = Math.round(ctx.measureText(note).width) + 14;
      const nx = Math.round((ladderW - nw) / 2);
      const ny = Math.round(top + bodyH - 15);
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(nx, ny, nw, 14);
      ctx.strokeStyle = withAlpha(PALETTE.line, 0.9);
      ctx.lineWidth = 1;
      ctx.strokeRect(nx + 0.5, ny + 0.5, nw - 1, 13);
      ctx.fillStyle = PALETTE.inkDim;
      ctx.textAlign = 'center';
      ctx.fillText(note, snap(ladderW / 2), snap(ny + 7));
    }
    /* WHERE EACH EXCHANGE STOPS.
     *
     * The venues in a combined book do not reach equally far, and it is not close - one of them
     * covers a third of one per cent and another twenty-five. So a row out at two per cent is not
     * a market-wide total, it is one exchange, and an aggregate that does not say so is a lie told
     * in a bigger font.
     *
     * Said ONCE per venue, as the horizon where its book ends, rather than marked on every row.
     * Two faint lines carry the same fact as sixty small ones and leave the ladder readable. */
    if (st.agg && st.agg.cover) {
      ctx.font = `600 ${crispFont(8)}px ${PALETTE.ui}`;
      for (const [venue, range] of Object.entries(st.agg.cover)) {
        if (!range) continue;
        for (const edge of [range.lo, range.hi]) {
          const rowIdx = Math.round((topPrice - Math.floor(edge / s) * s) / s);
          if (rowIdx < 1 || rowIdx >= rows - 1) continue;   // an edge off-screen says nothing
          const my = snap(top + rowIdx * rowH) + hairline();
          ctx.strokeStyle = withAlpha(PALETTE.inkFaint, 0.5);
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 4]);
          ctx.beginPath();
          ctx.moveTo(0, my);
          ctx.lineTo(ladderW, my);
          ctx.stroke();
          ctx.setLineDash([]);
          const tag = `${venue} ends`;
          const tw = Math.round(ctx.measureText(tag).width) + 8;
          ctx.fillStyle = PALETTE.bg;
          ctx.fillRect(ladderW - tw, my - 5, tw, 10);
          ctx.fillStyle = PALETTE.inkFaint;
          ctx.textAlign = 'right';
          ctx.fillText(tag, snap(ladderW - 4), snap(my));
        }
      }
    }

    if (api.get('domWin.levels') && st.vap) {
      const marks = [
        ['HIGH', st.vap.high, PALETTE.inkDim],
        ['LOW', st.vap.low, PALETTE.inkDim],
        ['POC', st.vap.poc, PALETTE.poc],
        ['VWAP', st.vap.vwap, PALETTE.vwap],
      ];
      ctx.font = `600 ${crispFont(8)}px ${PALETTE.ui}`;
      /* TAGS THAT COLLIDE STEP SIDEWAYS. At a coarse reach the day's POC and its VWAP are often
         the same two hundred dollars apart as the row height, so the later tag simply covered the
         earlier one - and a mark you cannot see is a mark that is not there. Each tag remembers
         where the last one on its line ended and starts after it. */
      const placed = [];
      for (const [label, price, col] of marks) {
        if (!(price > 0)) continue;
        const rowIdx = Math.round((topPrice - Math.floor(price / s) * s) / s);
        if (rowIdx < 0 || rowIdx >= rows) continue;
        /* Placed at the price WITHIN its row rather than at the row's edge: at a coarse reach one
           row is hundreds of dollars, and a mark drawn at the row boundary can sit a long way
           from the price it names. */
        const frac = (topPrice - price) / s - rowIdx;
        const my = snap(top + (rowIdx + clamp(frac, 0, 1)) * rowH) + hairline();
        if (my < top || my > top + bodyH) continue;
        ctx.strokeStyle = withAlpha(col, 0.55);
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(0, my);
        ctx.lineTo(ladderW, my);
        ctx.stroke();
        ctx.setLineDash([]);
        const tw = ctx.measureText(label).width + 6;
        let tx = 0;
        for (const q of placed) if (Math.abs(q.y - my) < 9 && tx < q.end) tx = q.end + 2;
        placed.push({ y: my, end: tx + tw });
        ctx.fillStyle = withAlpha(col, 0.85);
        ctx.fillRect(tx, my - 5, tw, 10);
        ctx.fillStyle = PALETTE.bg;
        ctx.textAlign = 'left';
        ctx.fillText(label, snap(tx + 3), snap(my));
      }
    }

    /* Column rules over the rows, so the ladder reads as three columns rather than as a
       gradient somebody spilled. */
    ctx.strokeStyle = withAlpha(PALETTE.line, 0.9);
    ctx.beginPath();
    ctx.moveTo(px + hairline(), top);
    ctx.lineTo(px + hairline(), top + bodyH);
    ctx.moveTo(px + priceW + hairline(), top);
    ctx.lineTo(px + priceW + hairline(), top + bodyH);
    if (atW) {
      /* Five columns need four rules, or the traded figures read as part of the resting size
         beside them - which is the one confusion this layout exists to remove. */
      ctx.moveTo(bidR + hairline(), top);
      ctx.lineTo(bidR + hairline(), top + bodyH);
      ctx.moveTo(askL + hairline(), top);
      ctx.lineTo(askL + hairline(), top + bodyH);
    }
    ctx.stroke();

    /* -------- footer: the hovered row, in full -------- */
    ctx.fillStyle = withAlpha(PALETTE.ink, 0.04);
    ctx.fillRect(0, H - FOOT_H, ladderW, FOOT_H);
    ctx.font = `500 ${crispFont(9)}px ${PALETTE.uiNum}`;
    ctx.textAlign = 'left';
    const idx = st.hoverY != null && st.hoverX != null && st.hoverX < ladderW
      ? Math.floor((st.hoverY - top) / rowH) : -1;
    const hovered = idx >= 0 && idx < visible.length ? visible[idx] : null;
    if (hovered) {
      const dist = ((hovered.p - mid) / (mid || 1)) * 100;
      /* A row that carries both sides has to name them, or the number is ambiguous at exactly
         the row where it matters most. */
      const parts = [];
      /* The mark is a hairline, so the row under the pointer says the same thing in words -
         which is also where someone finds out what the hairline meant. */
      const held = (sz, h) => (showHeld && h < sz * HELD_SHARE ? ` (${fmtSize(h)} held)` : '');
      if (hovered.bSz > 0) parts.push(`bid ${fmtSize(hovered.bSz)}${held(hovered.bSz, hovered.bHeld)}`);
      if (hovered.aSz > 0) parts.push(`ask ${fmtSize(hovered.aSz)}${held(hovered.aSz, hovered.aHeld)}`);
      ctx.fillStyle = PALETTE.inkDim;
      ctx.fillText(
        `${full(hovered.p, dp)}  ${dist >= 0 ? '+' : ''}${dist.toFixed(3)}%  ${parts.join('  ') || '-'}`
        + (cumBid && hovered.cum ? `  cum ${fmtSize(hovered.cum)}` : ''),
        snap(8), snap(H - FOOT_H / 2),
      );
      const hy = top + idx * rowH;
      ctx.strokeStyle = withAlpha(PALETTE.ink, 0.28);
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, hy + 0.5, ladderW - 1, rowH - 1);
    } else {
      /* THE DEPTH IMBALANCE, as one strip across the foot of the column.
       *
       * It used to sit in the header, where it was the fifth fact in a stack of five and read as
       * decoration. It is the only figure on this panel that says which side is actually carrying
       * size, and every exchange book puts it in exactly this place: a two-colour strip with the
       * two shares written at its ends. Here it also takes the job the old footer was doing badly
       * - a line of prose teaching the wheel and the modifier, which no professional tool prints
       * and which ran off the edge of a narrow column mid-word.
       *
       * Summed over the whole loaded book rather than over what is on screen: "which side is
       * bigger" is a question about the market, not about the scroll position.
       */
      let sumB = 0;
      let sumA = 0;
      for (const v of bidMap.values()) sumB += v;
      for (const v of askMap.values()) sumA += v;
      const tot = sumB + sumA || 1;
      const lc = ladderColors();
      const pb = Math.round((sumB / tot) * 100);
      ctx.font = `600 ${crispFont(9)}px ${PALETTE.uiNum}`;
      const lab = `${pb}%`;
      const rab = `${100 - pb}%`;
      const lw = Math.round(ctx.measureText(lab).width);
      const rw = Math.round(ctx.measureText(rab).width);
      ctx.fillStyle = withAlpha(lc.buy, 0.9);
      ctx.textAlign = 'left';
      ctx.fillText(lab, snap(8), snap(H - FOOT_H / 2));
      ctx.fillStyle = withAlpha(lc.sell, 0.9);
      ctx.textAlign = 'right';
      ctx.fillText(rab, snap(ladderW - 8), snap(H - FOOT_H / 2));
      const barX = 8 + lw + 6;
      const barW = ladderW - 8 - rw - 6 - barX;
      if (barW > 24) {
        const by = snap(H - FOOT_H / 2 - 2);
        /* Split on a whole pixel: a two-colour bar with a fractional seam draws a third colour
           down the middle of itself, which at four pixels tall is most of what you see of it.
           Eased like the bars above it - a strip that snaps between frames is the jumpiest thing
           on the panel, because it is the widest. */
        const splitW = snap(smooth('IMB', barW * (sumB / tot)));
        ctx.fillStyle = withAlpha(lc.buy, 0.5);
        ctx.fillRect(barX, by, splitW, 4);
        ctx.fillStyle = withAlpha(lc.sell, 0.5);
        ctx.fillRect(barX + splitW, by, barW - splitW, 4);
      }
    }
    ctx.globalAlpha = 1;
    if (stale) {
      /* Said in seconds, because "how long has this been dead" is the question, and a word like
         "stale" alone does not answer it. */
      ctx.font = `600 ${crispFont(10)}px ${PALETTE.ui}`;
      const msg = `NO BOOK FOR ${Math.round(staleFor / 1000)}s`;
      const mw = Math.round(ctx.measureText(msg).width) + 16;
      const mx = Math.round((ladderW - mw) / 2);
      const my = HEAD_H + COLHEAD_H + 8;
      ctx.fillStyle = PALETTE.sell;
      ctx.fillRect(mx, my, mw, 16);
      ctx.fillStyle = PALETTE.bg;
      ctx.textAlign = 'center';
      ctx.fillText(msg, snap(ladderW / 2), snap(my + 8));
    }
    ctx.restore();

    /* The stepper says the size of a row, in the currency the price is quoted in - the same
       number the reference books print between their own arrows. Fit and Chart are sizes too,
       so they print the price they worked out to rather than a mode word: the reader is told
       what the ladder IS doing, and the list behind the value is where the mode is chosen. */
    groupLabel.textContent = full(s, dp);
    btnBack.hidden = st.follow;
  }

  function drawTape(x0, tapeW, H) {
    const dpT = clamp(decimals(st.tick || 0.5), 1, 4);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, tapeW, H);
    ctx.clip();
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(snap(x0) + hairline(), 0);
    ctx.lineTo(snap(x0) + hairline(), H);
    ctx.stroke();

    /* THREE COLUMNS SIZED FROM THE COLUMN, not from three fixed offsets. The old geometry put
       price at a constant 52px from the right edge and time at a constant 8px from the left, so
       below about 170px of tape the timestamp ran straight through the price - the two most
       important numbers on the strip, overlapping. Widths come out of the width available, and
       the clock is the first thing dropped when there is not enough of it: a time you cannot
       read is worth less than a price you can. */
    const padX = 6;
    const inner = tapeW - padX * 2;
    /* MEASURED, not guessed. Percentage splits are a guess about how wide "18:48:08" and
       "77,174.0" render, and the guess was wrong by a few pixels at exactly the width someone
       docks this at - which is how the clock ended up touching the price. The three columns are
       sized from what the strings actually measure in this font, and the clock is dropped whole
       when the sum stops fitting: a time you cannot read is worth less than a price you can. */
    ctx.font = `500 ${crispFont(10)}px ${PALETTE.uiNum}`;
    const sizeW = Math.max(34, Math.ceil(ctx.measureText('888.8k').width) + 6);
    const priceProbe = Math.ceil(ctx.measureText(full(st.lastPrice ?? 88888.8, dpT)).width) + 8;
    const room = inner - sizeW - priceProbe;
    /* Three tiers rather than two. When the full clock will not fit, the hour is the part worth
       losing - anyone reading a tape knows what hour it is, and mm:ss is what they are actually
       comparing between prints. Dropping the column entirely is the last resort, not the first. */
    const clock = room >= Math.ceil(ctx.measureText('00:00:00').width) + 8 ? 'full'
      : room >= Math.ceil(ctx.measureText('00:00').width) + 8 ? 'short' : 'none';
    const sizeX = x0 + tapeW - padX;
    const priceX = sizeX - sizeW;
    const timeX = clock === 'none' ? null : x0 + padX;
    const showTime = clock !== 'none';
    const stamp = (ts) => {
      const t = api.time(ts);
      return clock === 'full' ? t : t.slice(-5);
    };

    ctx.fillStyle = withAlpha(PALETTE.ink, 0.04);
    ctx.fillRect(x0 + 1, HEAD_H, tapeW, COLHEAD_H);
    ctx.font = `600 ${crispFont(9)}px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
    if (timeX != null) {
      ctx.textAlign = 'left';
      ctx.fillText('TIME', snap(timeX), snap(HEAD_H + COLHEAD_H / 2));
    }
    ctx.textAlign = 'right';
    ctx.fillText('PRICE', snap(priceX), snap(HEAD_H + COLHEAD_H / 2));
    ctx.fillText('SIZE', snap(sizeX), snap(HEAD_H + COLHEAD_H / 2));

    const top = HEAD_H + COLHEAD_H;
    const n = Math.floor((H - top - 2) / TAPE_ROW_H);
    /* A BLANK COLUMN IS AMBIGUOUS. An empty tape means either "this market has not traded yet"
       or "this panel is broken", and for the first few seconds after opening it is always the
       first - so it says so instead of leaving a third of the panel to be interpreted. */
    if (!st.tape.length) {
      ctx.font = `500 ${crispFont(11)}px ${PALETTE.ui}`;
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.textAlign = 'center';
      ctx.fillText('Waiting for prints\u2026', snap(x0 + tapeW / 2), snap(top + 26));
      ctx.textAlign = 'left';
    }
    /* Prints are scaled against the recent tape rather than an absolute number, so the same
       column reads on a contract that trades in thousands and one that trades in tenths. */
    const recent = st.tape.slice(-Math.max(n, 40)).map((t) => conv(t.size, t.price)).sort((a, b) => a - b);
    const ref = recent.length ? recent[Math.floor(recent.length * 0.9)] || 1 : 1;
    const fmtSz = sizeFormatter();
    const lc = ladderColors();
    ctx.font = `500 ${crispFont(10)}px ${PALETTE.uiNum}`;
    for (let i = 0; i < n && i < st.tape.length; i++) {
      const t = st.tape[st.tape.length - 1 - i];
      /* Row edges on whole device pixels, same reason as the ladder's rows: a strip of
         one-CSS-pixel gaps at 125% scaling is a strip of smeared seams. */
      const y = snap(top + i * TAPE_ROW_H);
      const rh = snap(top + (i + 1) * TAPE_ROW_H) - y;
      const col = t.side === 'buy' ? lc.buy : lc.sell;
      /* THE BAR GROWS FROM THE NUMBER IT MEASURES. It used to start at the strip's left edge,
         which is where the CLOCK is - so a big print lit up its own timestamp and the size it was
         actually about sat past the end of the bar. Anchored to the right instead, under the size
         column, it reads as the length of that number and leaves the time and the price on clean
         ground. */
      const w = snap(Math.min(tapeW - 2, Math.round((conv(t.size, t.price) / ref) * (tapeW - 2))));
      ctx.fillStyle = withAlpha(col, conv(t.size, t.price) >= ref ? 0.22 : 0.1);
      ctx.fillRect(snap(x0 + tapeW) - Math.max(1, w), y, Math.max(1, w), rh - (snap(1) || 1));
      if (timeX != null) {
        ctx.fillStyle = PALETTE.inkFaint;
        ctx.textAlign = 'left';
        ctx.fillText(stamp(t.ts), snap(timeX), snap(y + TAPE_ROW_H / 2));
      }
      ctx.fillStyle = col;
      ctx.textAlign = 'right';
      ctx.fillText(full(t.price, dpT), snap(priceX), snap(y + TAPE_ROW_H / 2));
      ctx.fillStyle = conv(t.size, t.price) >= ref ? PALETTE.ink : PALETTE.inkDim;
      ctx.fillText(fmtSz(conv(t.size, t.price)), snap(sizeX), snap(y + TAPE_ROW_H / 2));
    }
    ctx.restore();
  }

  /* ----------------------------------------------------------- interaction */

  const seamHit = (x) => !!st.layout && st.layout.tapeW > 0 && Math.abs(x - st.layout.ladderW) <= 4;

  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (st.dragSplit) {
      st.split = clamp((r.width - x) / r.width, 0.15, 0.6);
      schedulePaint();
      return;
    }
    if (st.panFrom != null) {
      const moved = Math.round((y - st.panFrom) / rowHeight());
      if (moved !== 0) {
        st.center = (st.centerAtGrab ?? st.center) + moved * step();
        st.follow = false;
        schedulePaint();
      }
      return;
    }
    st.hoverX = x;
    st.hoverY = y;
    const overPill = st.reachPill && y >= st.reachPill.y && y <= st.reachPill.y + st.reachPill.h
      && x >= st.reachPill.x && x <= st.reachPill.x + st.reachPill.w;
    cv.style.cursor = overPill ? 'pointer' : seamHit(x) ? 'ew-resize' : 'crosshair';
    schedulePaint();
  });

  cv.addEventListener('pointerleave', () => {
    st.hoverX = null;
    st.hoverY = null;
    schedulePaint();
  });

  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    /* THE REACH PILL is a button, not a pan: a press on it swaps THIS BOOK for ALL BOOKS (the
       merged venue book - see the server's aggBook) and restarts the stream. Everything held
       about the old book goes with the switch, exactly as the menu's own toggle does. */
    if (st.reachPill && y >= st.reachPill.y && y <= st.reachPill.y + st.reachPill.h
      && x >= st.reachPill.x && x <= st.reachPill.x + st.reachPill.w) {
      api.set('domWin.combine', !api.get('domWin.combine'));
      st.book = null;
      st.agg = null;
      st.bookAt = 0;
      startStreams();
      schedulePaint();
      return;
    }
    if (seamHit(x)) {
      st.dragSplit = true;
      cv.setPointerCapture(e.pointerId);
      return;
    }
    if (st.layout && x < st.layout.ladderW) {
      st.panFrom = e.clientY - r.top;
      st.centerAtGrab = st.center;
      cv.setPointerCapture(e.pointerId);
    }
  });

  const endDrag = () => {
    if (st.dragSplit) lsSet('orderflow.domSplit.v2', st.split);
    st.dragSplit = false;
    st.panFrom = null;
  };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);

  /* Double-click anywhere in the ladder is the universal "put it back": recentre and follow. */
  /* Right-click anywhere on the ladder opens the same menu - the convention every professional
     ladder uses, and the reason someone arriving from one of them can configure this without
     being taught where anything is. */
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openLadderMenu(e.clientX, e.clientY);
  });

  cv.addEventListener('dblclick', () => {
    st.follow = true;
    st.center = null;
    schedulePaint();
  });

  /* WHEEL IS SCROLL, MODIFIER IS ZOOM. The vertical axis of a DOM is price, and the reflex over
     a price ladder is to move through price - so the plain wheel does that and stops following,
     the way scrolling a chart stops it auto-panning. Ctrl, shift or cmd stretches the rows. */
  cv.addEventListener('wheel', (e) => {
    const r = cv.getBoundingClientRect();
    if (!st.layout || e.clientX - r.left > st.layout.ladderW) return;  // the tape keeps native feel
    e.preventDefault();
    if (e.ctrlKey || e.shiftKey || e.metaKey) {
      api.set('domWin.rowHeight', clamp(Math.round(rowHeight() + (e.deltaY < 0 ? 1 : -1)), 10, 40));
      schedulePaint();
      return;
    }
    const rowsMoved = Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / 40));
    st.center = (st.center ?? 0) - rowsMoved * step();
    st.follow = false;
    schedulePaint();
  }, { passive: false });

  /* PINCH STRETCHES THE ROWS.
   *
   * Row height is the ladder's zoom - ten points fits a hundred levels of book on a phone and
   * forty fits twenty you can actually read a size in - and the ONLY way to change it was
   * ctrl+wheel. A phone has neither half of that, and there is no menu row for it either, so on
   * a touch screen the control simply did not exist. The reach stepper answers a different
   * question: how far through price the column looks, not how tall a level is drawn.
   *
   * Two fingers cancel the pan the first one started, because a pinch begins as a drag and
   * without this the column walks fifty levels through price on the way into the gesture. */
  const pinch = { on: false, from: 0, base: 0 };
  const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  cv.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    pinch.on = true;
    pinch.from = spread(e.touches);
    pinch.base = rowHeight();
    st.panFrom = null;
  }, { passive: true });
  cv.addEventListener('touchmove', (e) => {
    if (!pinch.on || e.touches.length !== 2) return;
    e.preventDefault();
    const f = spread(e.touches) / (pinch.from || 1);
    api.set('domWin.rowHeight', clamp(Math.round(pinch.base * f), 10, 40));
    schedulePaint();
  }, { passive: false });
  const endPinch = () => { pinch.on = false; };
  cv.addEventListener('touchend', endPinch);
  cv.addEventListener('touchcancel', endPinch);

  /* -------------------------------------------------------------- streams */

  function stopStreams() {
    if (st.relDom) st.relDom();
    if (st.relTape) st.relTape();
    st.relDom = null;
    st.relTape = null;
  }

  function startStreams() {
    stopStreams();
    /* Two venues publish a book here and they publish very different ones - see the server's
       own note. Anything else says so plainly rather than showing an empty ladder. */
    st.venueWrong = api.venue() !== 'bybit' && api.venue() !== 'hyperliquid';
    if (st.venueWrong) { schedulePaint(); return; }

    /* ASK FOR EVERYTHING THE SERVER HAS. The old rule scaled depth to the row count, which was
       backwards twice over: rows are a display choice, and grouping multiplies how many raw
       levels one row consumes. 1000 is the REST book's own ceiling and reaching it is the
       entire point of this column. */
    /* COMBINED IS A VENUE HERE, which keeps the client honest by keeping it simple: the merged
       book arrives on the same endpoint in the same shape, so nothing downstream of this line
       needs to know whether it is looking at one exchange or four. The only differences it does
       carry - who contributed to each level, and how far each of them reached - ride along as
       extra fields rather than as a second code path. */
    const combined = !!api.get('domWin.combine');
    st.relDom = acquireStream('/api/dom?' + (combined
      ? new URLSearchParams({ venue: 'combined', coin: baseName(), levels: 1000 })
      : new URLSearchParams({ symbol: api.symbol(), venue: api.venue(), levels: 1000 })
    ), (ev) => {
      let next;
      try { next = JSON.parse(ev.data); } catch { return; }
      /* THE BOOK ARRIVES IN TWO CADENCES and the fast one is not the whole book: the server
         sends the near 150 levels ten times a second and the full ladder once, because the far
         levels are re-seeded from REST every thirty seconds and retransmitting them is waste.
         Replacing state with a fast frame therefore threw the deep tail away nine frames out of
         ten - which is most of why this only ever showed a percent either side. The tail already
         held is kept beyond the fresh frame's own edge. */
      if (next.full === false && st.book) {
        const keepTail = (held, fresh, dir) => {
          if (!held || !held.length) return fresh;
          const edge = fresh.length ? fresh[fresh.length - 1][0] : null;
          if (edge == null) return held;
          return fresh.concat(held.filter(([p]) => (dir < 0 ? p < edge : p > edge)));
        };
        next = {
          ...next,
          b: keepTail(st.book.b, next.b, -1),
          a: keepTail(st.book.a, next.a, +1),
        };
      }
      st.book = next;
      st.bookAt = Date.now();
      st.agg = next.venues ? { venues: next.venues, cover: next.cover, step: next.step, band: next.band } : null;
      /* The book naming a price is what unblocks the session profile; ask again now rather than
         waiting out the refresh interval. loadVap throttles itself. */
      if (!st.vap) void loadVap();
      schedulePaint();
    });

    st.relTape = acquireStream('/api/tape?' + new URLSearchParams({
      symbol: api.symbol(), venue: api.venue(),
    }), (ev) => {
      let batch;
      try { batch = JSON.parse(ev.data); } catch { return; }
      if (!Array.isArray(batch) || !batch.length) return;
      for (const t of batch) st.tape.push(t);
      if (st.tape.length > TAPE_KEEP) st.tape.splice(0, st.tape.length - TAPE_KEEP);
      /* The same prints, kept long enough to be summed by price over the short lookbacks. Pruned
         by TIME rather than by count: a count that is generous on a quiet contract is five
         minutes short on a busy one, and the window is what the reading is about. */
      for (const t of batch) st.prints.push(t);
      const cutoff = Date.now() - PRINT_KEEP_MS;
      let drop = 0;
      while (drop < st.prints.length && st.prints[drop].ts < cutoff) drop++;
      if (drop > 0) st.prints.splice(0, drop);
      st.prevPrice = st.lastPrice;
      st.lastPrice = batch[batch.length - 1].price;
      schedulePaint();
    });
  }

  /* --------------------------------------------------------------- handle */

  function sync() {
    st.tick = api.tick();
    schedulePaint();
  }

  /* The session profile is re-read on a timer rather than on every frame: it is a day's worth of
     trading and it does not change meaningfully in twenty seconds, while the book underneath it
     changes ten times a second. */
  st.vapTimer = setInterval(() => { void loadVap(); }, 20_000);

  /* A dead feed sends nothing, so nothing asks for a repaint - which would leave the staleness
     notice permanently one frame behind the truth, and never drawn at all in the case that
     matters most. One tick a second, and only while there is actually something to say. */
  st.staleTimer = setInterval(() => {
    if (st.dead || !st.bookAt) return;
    if (Date.now() - st.bookAt > STALE_MS) schedulePaint();
  }, 1000);

  /* NOBODY IS LOOKING, SO NOBODY NEEDS A REFRESH.
   *
   * The soak made the cost concrete: two open panels asked for the day's profile a hundred and
   * twenty times in twenty minutes, and each of those folds today's journal on the server before
   * rolling a day of bars into one. On this box that is fine; on a public install it is three
   * requests a minute per open panel for as long as the tab exists, most of them for a tab
   * sitting behind six others.
   *
   * A background tab is not reading anything, so it does not refresh - and it re-reads the moment
   * it comes back, so returning to the tab never shows a stale profile. The book itself is
   * untouched by this: its stream is cheap and stopping it would mean coming back to a ladder
   * that has to rebuild from nothing. */
  st.onVisible = () => { if (document.visibilityState === 'visible') void loadVap(); };
  document.addEventListener('visibilitychange', st.onVisible);

  const ro = new ResizeObserver(() => schedulePaint());
  ro.observe(cv);
  startStreams();
  void loadVap();
  schedulePaint();

  return {
    /** Point at a different instrument. Everything held is per-instrument, so all of it goes. */
    repoint() {
      st.book = null;
      st.tape = [];
      st.lastPrice = null;
      st.prevPrice = null;
      st.center = null;
      st.follow = true;
      st.peak = 0;
      /* The measured level spacing is an average, so it would otherwise carry the last
         instrument's shape into the first seconds of the new one - a $0.01 coin opening on a
         BTC-sized row. */
      st.spacing = 0;
      st.prevSizes = new Map();
      st.flash.clear();
      st.flashDir.clear();
      st.tick = api.tick();
      st.vap = null;
      st.prints = [];
      st.anim.clear();
      /* The throttle is about how often to ask, not about which instrument - leaving it set made
         a freshly picked symbol wait out the remainder of the old one's interval before its
         profile could arrive. */
      st.vapAt = 0;
      st.bookAt = 0;
      startStreams();
      void loadVap();
      schedulePaint();
    },
    sync,
    destroy() {
      st.dead = true;
      if (st.vapTimer) clearInterval(st.vapTimer);
      if (st.staleTimer) clearInterval(st.staleTimer);
      if (st.onVisible) document.removeEventListener('visibilitychange', st.onVisible);
      stopStreams();
      ro.disconnect();
      if (st.raf) cancelAnimationFrame(st.raf);
      host.classList.remove('ladder-host');
      bar.remove();
      cv.remove();
    },
  };
}
