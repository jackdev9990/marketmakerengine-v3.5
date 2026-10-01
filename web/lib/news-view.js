/* NEWS: the wires, as a view that can BE a panel.
 *
 * A chart says what an instrument did. The liquidation feed says what got forced out. This answers
 * the third question a desk keeps a screen for: what just happened in the world, and to what.
 *
 * WHY IT IS SHAPED LIKE THIS
 *
 * Newest at the TOP, unlike the liquidation feed one directory over, and the difference is not a
 * whim. A liquidation feed is a tape: it is read as a running log, so it grows downward like a
 * chat. Headlines are read as a page - you open it, you scan from the top, you stop when you reach
 * something you have already seen. Every terminal that carries news does it this way and every
 * reader already knows how to use it.
 *
 * ONE ROW IS A SENTENCE AND THREE FACTS: who said it, what happened, how long ago, and underneath,
 * WHAT IT MOVES. The last of those is the whole product. A headline about Houthis in the Red Sea
 * is a headline about crude, and a feed that cannot say so is a list of sentences. The pills carry
 * the percentage AND the price, which is the owner's own call over the reference tool: a
 * percentage answers "did this move", a price answers "from where", and a story about oil is
 * unreadable without the second one.
 *
 * EVERY FILTER IS LOCAL AND INSTANT. The stream carries every source and the client decides what
 * to show, so a category chip, a search, a muted source and a symbol filter all repaint from
 * memory with no round trip. Only the scrollback goes back to the server, because that reads days
 * off disk.
 *
 * PER MOUNT, NOT PER MODULE. The split grid can hold four of these at once - a crypto feed beside
 * a macro one beside a chart - so every scrap of state lives in the closure. The module keeps only
 * the set of live mounts, so a caller with no handle can still shut them all down.
 */
import { lucide } from './icons.js';
import { PHONE } from './device.js';
import { listState } from './list-states.js';
import { showMenuAt } from './menu.js';
import { ago, clock, exact, pillPrice, pct, monogram, CATS, KIND_GROUP } from './news-format.js';
import { openWindow, focusWindow, isOpen } from './window.js';
import { openDayPicker } from './day-picker.js';
import * as squawk from './squawk-view.js?v=20261001r';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Deep enough that an afternoon of every wire fits without paging twice, bounded so a tab left
   open over a weekend does not grow without limit. */
const KEEP = 3000;
const PAGE = 100;
const SEED = 150;
/* The pills are meant to MOVE. Every crypto price on this screen comes from a websocket the server
   is already holding open (its answers cost the server a Map lookup - it re-reads the snapshot on
   every request), and everything HIP-3 from one cached call that covers all 116 markets at once -
   so a poll a second costs the venue almost nothing. One second is what "live" means on a number
   the reader could trade: the tick lands within a breath of the print, which is the whole point. */
const QUOTE_MS = 1_000;

const K = {
  cats: 'orderflow.news.cats.v1',
  muted: 'orderflow.news.muted.v1',
  tradeable: 'orderflow.news.tradeable.v1',
  semis: 'orderflow.news.semis.v1',
  pillMode: 'orderflow.news.pills.v1',
  timeMode: 'orderflow.news.time.v1',
  density: 'orderflow.news.density.v1',
  triggers: 'orderflow.news.triggers.v1',
  sound: 'orderflow.news.sound.v1',
};

const read = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
};

/* SEMIS & AI: the symbols and title words behind the owner's scalping book (Intel, AMD, Nvidia,
 * Broadcom, Cerebras and the rest of the complex). The "Semis & AI" chip filters rows to this
 * set - by matched asset where the tagger knows the ticker, or by the words in the headline,
 * because half the AI-chip stories never name one it knows. */
const SEMIS_SYMS = new Set(['NVDA', 'AMD', 'INTC', 'AVGO', 'TSM', 'MU', 'QCOM', 'ARM', 'TXN', 'ADI', 'MRVL', 'ON', 'LSCC', 'SMH', 'SOXL', 'SOXS', 'ASML', 'AMAT', 'LRCX', 'KLAC', 'SNPS', 'CDNS', 'GFS', 'UMC', 'CBRS', 'CRDO', 'ALAB']);
const SEMIS_WORDS = /\b(ai|artificial intelligence|gpu|gpus|chip|chips|semiconductor|semiconductors|foundry|foundries|wafer|fabs?\b|hbm|cerebras|nvidia|amd|intel|broadcom|tsmc|qualcomm|arm holdings|datacenter|data center)\b/i;
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* session only */ }
};

/* ONE ALERT TONE, SYNTHESISED.
 *
 * The reference tool ships a sound per event and the owner has it switched off in his own
 * screenshot, which is the right default and the reason this is one quiet tone rather than a
 * library: a keyword you asked to be told about is worth a sound, and nothing else in a news feed
 * is. Generated rather than a file so there is no asset to ship, no format to fall back from, and
 * nothing that can play at the wrong volume because a device decoded it differently. */
let audio = null;
function blip() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') void audio.resume();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(1320, t + 0.08);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.24);
  } catch { /* a browser that will not make a sound is not an error */ }
}

/** A trigger's words, in the same grammar the search box uses: every word must appear, a leading
 *  minus vetoes. "opec -opinion" fires on an OPEC headline that is not an opinion piece. */
function matchWords(text, phrase) {
  const hay = text.toLowerCase();
  const words = String(phrase || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  let any = false;
  for (const w of words) {
    if (w.startsWith('-')) {
      if (w.length > 1 && hay.includes(w.slice(1))) return false;
      continue;
    }
    if (!hay.includes(w)) return false;
    any = true;
  }
  return any;
}

const live = new Set();

/** Close every mounted feed. The per-mount destroy() is the precise one; this is the sweep. */
export function closeNews() {
  for (const inst of [...live]) inst.destroy();
  /* The squawk's voice is MODULE state, not instance state - the destroy() loop above cannot
     reach it, and a news tab that was closed used to leave it talking over the chart with no
     desk anywhere to stop it. The tab takes the desk away, so it takes the voice with it. */
  squawk.standDown();
}

/**
 * @param {HTMLElement} host the page this view owns
 * @param {{ onBack?: fn, onSymbol?: (sym) => void, cat?: string }} handlers
 *        onSymbol opens a chart on a crypto symbol; absent, the pill only filters.
 */
export function renderNews(host, handlers = {}) {
  let inst = null;
  const root = el('div', 'nw-root');

  /* Every visit is armed (v3.1): a news tab reopened in the same page session comes back with
     the voice on, exactly like a fresh boot - closing the last one stood it down. */
  squawk.rearm();

  /* ------------------------------------------------------------------ state */
  const state = {
    rows: [],
    seen: new Set(),
    sources: new Map(),
    health: new Map(),
    /* Which assets have a downloaded logo, so a pill draws one only where one exists. */
    logos: new Set(),
    quotes: new Map(),
    /* The category filter can be handed in by the door that opened this view, which is how a
       "Crypto News" widget differs from a "News" widget without being a second implementation. */
    cats: new Set(handlers.cat ? [handlers.cat] : read(K.cats, [])),
    muted: new Set(read(K.muted, [])),
    /* OFF BY DEFAULT AGAIN, and the reversal is the point rather than a wobble.
     *
     * It went on when the registry was forty-odd sources deep and a Reuters world desk was filing
     * Congolese peace talks down the same pipe as an OPEC output cut: 41% of rows named an
     * instrument, so hiding the rest doubled the signal. Then the source list became the
     * twenty-five he actually wants, and the wide wires got `marketsOnly` at INGEST - so the noise
     * that filter existed for is gone before a row is ever written.
     *
     * What it hides now is the half of a curated feed that has no ticker in the sentence. Measured
     * the day he asked why he had not seen it: Trump visiting Ireland, Zelenskyy seeking grain
     * talks with Putin, a hundred-thousand-dollar H-1B fee, the EU voting six billion for Ukraine,
     * Exxon circling Shell's chemicals unit, USD/CAD at 1.3832. Twenty-four rows an hour of it, and
     * none of it noise - the tagger simply has no instrument to pin to a sentence about a state
     * visit.
     *
     * The switch is still there for anyone who wants only the rows with a market on them. */
    tradeable: !!read(K.tradeable, false),
  semis: !!read(K.semis, false),
    /* Not remembered between sessions on purpose: it is a "let me look at everything" gesture, not
       a preference, and a panel that opens full of dead rows because of a click last Tuesday is
       the thing this was added to prevent. */
    showDark: false,
    /* A PHONE PILL IS THE ASSET AND ITS FACE, not a quote row. Two rolling numbers under every
     headline turned the feed into a ticker tape (his words: he does not like the price and
     percentage change underneath the news); the pill on a phone is the logo and the symbol,
     pressable exactly as before, and the quote modes stay one setting away. */
  pillMode: read(K.pillMode, PHONE ? 'sym' : 'both'),
    timeMode: read(K.timeMode, 'relative'),
    density: read(K.density, 'comfortable'),
    triggers: read(K.triggers, []),
    sound: !!read(K.sound, false),
    q: '',
    sym: '',
    src: null,
    stuck: true,
    unseen: 0,
    loading: false,
    exhausted: false,
    oldest: null,
    /* The day being READ, as YYYY-MM-DD, or null for the live wire. Set by the date control, and
       the one thing that makes a live arrival wait rather than push in at the top. */
    day: null,
    /* Which days the archive holds, so the calendar shows what is there instead of offering every
       day back to 1970 and answering most of them with nothing. Filled by the sources fetch. */
    days: [],
    sel: -1,
    onDoc: null,
    onKey: null,
    ticker: null,
    quoteTimer: null,
  };

  /* -------------------------------------------------------------------- head */
  /* `panel-head` marks this as the panel's title bar: when the view is a cell in the shell's
     grid it boots bare, with no tab strip, so its header is the handle someone drags to move
     it. One class, so the page arms whichever view it mounted - see armPanelHandle. */
  const head = el('div', 'nw-head panel-head');
  /* Back goes where it came from - which inside a floating window is nowhere, so it is not drawn
     there: the window's own title bar is how that one is put away. */
  if (handlers.onBack && !handlers.windowed) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => { inst?.destroy(); handlers.onBack(); });
    head.appendChild(back);
  }
  const title = el('div', 'nw-title');
  const dot = el('span', 'nw-dot');
  title.appendChild(dot);
  /* The window's title bar already says News, and saying it again directly underneath is the kind
     of doubled label that makes a panel look assembled rather than designed. The live dot and the
     source count stay - those carry state the title bar does not. */
  if (!handlers.windowed) title.appendChild(el('span', 'nw-name', 'News'));
  const status = el('span', 'nw-status', 'connecting');
  title.appendChild(status);
  head.appendChild(title);

  /* The category chips, which are the filter people actually use: "if you're a crypto trader,
     only crypto news - and then overall, global geopolitics also". All is not a category, it is
     the absence of one, so it clears rather than selecting everything. */
  const chips = el('div', 'nw-cats');
  const chipAll = el('button', 'nw-chip', 'All');
  chipAll.type = 'button';
  chipAll.addEventListener('click', () => {
    state.cats.clear();
    write(K.cats, []);
    paintChips();
    refilter();
  });
  chips.appendChild(chipAll);
  const catBtns = new Map();
  for (const c of CATS) {
    const b = el('button', 'nw-chip', c.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (state.cats.has(c.id)) state.cats.delete(c.id);
      else state.cats.add(c.id);
      write(K.cats, [...state.cats]);
      paintChips();
      refilter();
    });
    catBtns.set(c.id, b);
    chips.appendChild(b);
  }

  /* A one-press lane for the semis-and-AI complex the owner scalps - see SEMIS_SYMS above. */
  const semisChip = el('button', 'nw-chip', 'Semis & AI');
  semisChip.type = 'button';
  semisChip.classList.toggle('on', state.semis);
  semisChip.addEventListener('click', () => {
    state.semis = !state.semis;
    write(K.semis, state.semis);
    semisChip.classList.toggle('on', state.semis);
    refilter();
  });
  chips.appendChild(semisChip);
  head.appendChild(chips);

  const tools = el('div', 'nw-tools');
  const searchWrap = el('div', 'nw-searchwrap');
  searchWrap.appendChild(lucide('search', 12));
  const search = el('input', 'nw-search');
  search.type = 'text';
  search.placeholder = 'Search headlines';
  search.setAttribute('aria-label', 'Search headlines');
  searchWrap.appendChild(search);
  tools.appendChild(searchWrap);

  /* ONE DOOR TO THE SETTINGS.
   *
   * There were two, side by side in the same toolbar: a sliders button holding "market news only"
   * and the source list, and a gear holding the display options and the keyword alerts. Nothing
   * about that split is a distinction a reader has - both are "the settings" - and it cost the
   * header a button while making every option a coin toss over which icon to press first.
   *
   * The count rides the one that is left, because "some of your sources are off" is worth seeing
   * without opening anything, and it is the reason a feed can look like it is missing stories. */
  const filterCount = el('span', 'nw-toolcount');

  /* THE FEED IN A WINDOW, INSIDE THE PAGE.
   *
   * The first cut of this opened a real browser window, on the reasoning that the operating system
   * already draws resize edges and remembers monitors. He was clear that is not what he wanted: a
   * window inside the site, the way a terminal floats its panels, movable anywhere and sized by its
   * own edges.
   *
   * Which this application already has - `openWindow` in lib/window.js drags by the title bar,
   * resizes from every edge, remembers each window's geometry by id, and stacks by focus. Building
   * a second floating-window implementation next to it is how one of them quietly stops matching
   * the other, so this is the same frame the DOM ladder and the settings window use. */
  if (!handlers.windowed) {
    const popBtn = el('button', 'ctl nw-tool nw-windowbtn');
    popBtn.type = 'button';
    popBtn.title = 'Open the feed in a window';
    popBtn.setAttribute('aria-label', 'Open the feed in a window');
    popBtn.appendChild(lucide('maximize', 13));
    popBtn.addEventListener('click', () => openNewsWindow(handlers));
    tools.appendChild(popBtn);
  }

  /* GO TO A DAY.
   *
   * "If I want to see what news happened seven days ago, am I able to do that? Like a calendar."
   * The archive was always there and reachable, but only by scrolling: four days back is about
   * three thousand rows of flicking, which is not an answer.
   *
   * A NATIVE picker behind an app-styled button, which is what the chart's own Go to date already
   * does - the input is hidden and `showPicker()` opens the platform's calendar. A hand-drawn
   * month grid here would be a second calendar to keep in step with the first, and the platform's
   * knows about locales, weeks and keyboards already. */
  const dayBtn = el('button', 'ctl nw-tool');
  dayBtn.type = 'button';
  dayBtn.title = 'Go to a day';
  dayBtn.setAttribute('aria-label', 'Go to a day');
  dayBtn.appendChild(lucide('calendar', 13));
  dayBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const r = dayBtn.getBoundingClientRect();
    openDayPicker({
      at: { x: r.right - 232, y: r.bottom + 6 },
      value: state.day,
      days: state.days,
      /* null is the Live button inside the calendar - the same act as the jump control, so it is
         offered in both places rather than making the reader remember which one it was. */
      onPick: (day) => (day ? goToDay(day) : backToLive()),
    });
  });
  tools.appendChild(dayBtn);

/* THE SQUAWK BUTTON. One job: open the desk. Start, stop, replay and settings live in the
   desk where they can be seen and pressed - nothing about the squawk hides behind a hover,
   a right-click or a toggle. The dot answers "is the voice on" at a glance. */
  tools.appendChild(squawk.squawkButton('ctl nw-tool'));

  const gearBtn = el('button', 'ctl nw-tool');
  gearBtn.type = 'button';
  gearBtn.title = 'News settings';
  gearBtn.setAttribute('aria-label', 'News settings');
  gearBtn.appendChild(lucide('settings', 13));
  gearBtn.appendChild(filterCount);
  tools.appendChild(gearBtn);
  head.appendChild(tools);
  root.appendChild(head);

  /* A symbol filter is a state the header has to SAY, or a reader who clicked a pill and walked
     away comes back to a feed that looks broken. It is its own bar rather than a chip in the row
     of categories, because it is the one filter that came from a click on the content. */
  const symBar = el('div', 'nw-symbar');
  symBar.hidden = true;
  root.appendChild(symBar);

  /* ------------------------------------------------------------- the panels */
  const setPanel = el('div', 'nw-panel');
  setPanel.hidden = true;
  root.appendChild(setPanel);

  /* -------------------------------------------------------------- the list */
  const scroller = el('div', 'nw-list');
  const stack = el('div', 'nw-stack');
  scroller.appendChild(stack);
  const older = el('div', 'nw-older');
  stack.appendChild(older);
  root.appendChild(scroller);

  const empty = listState({ icon: 'clock', message: 'Waiting for the first headline.' });

  const jump = el('button', 'nw-jump');
  jump.type = 'button';
  jump.hidden = true;
  jump.appendChild(lucide('chevronUp', 13));
  const jumpLabel = el('span', null, 'New');
  jump.appendChild(jumpLabel);
  root.appendChild(jump);

  host.appendChild(root);
  root.dataset.density = state.density;

  /* ------------------------------------------------------------- filtering */
  const passes = (n) => {
    if (state.muted.has(n.src)) return false;
    if (state.cats.size && !n.cats.some((c) => state.cats.has(c))) return false;
    if (state.tradeable && !n.assets.length) return false;
    if (state.semis && !(n.assets.some((a) => SEMIS_SYMS.has(a.sym)) || SEMIS_WORDS.test(n.title))) return false;
    if (state.sym && !n.assets.some((a) => a.sym === state.sym)) return false;
    if (state.q) {
      const hay = `${n.title} ${n.body ?? ''} ${(state.sources.get(n.src)?.name) ?? ''}`.toLowerCase();
      for (const raw of state.q.toLowerCase().split(/\s+/).filter(Boolean)) {
        const veto = raw.startsWith('-');
        const w = veto ? raw.slice(1) : raw;
        if (!w) continue;
        if (hay.includes(w) === veto) return false;
      }
    }
    return true;
  };

  const triggerFor = (n) => state.triggers.find((t) => t.words && matchWords(`${n.title} ${n.body ?? ''}`, t.words));

  /* ------------------------------------------------------------------ a row */

  /* The search terms are marked in the headline, because a reader who typed "opec" is scanning for
     it and a feed that filtered without showing where the match is makes them read every row
     twice. Built out of text nodes rather than innerHTML: these strings come off the public
     internet and one of them will eventually contain a tag. */
  function titleNode(text) {
    const wrap = el('span', 'nw-title-text');
    const terms = state.q.toLowerCase().split(/\s+/).filter((w) => w && !w.startsWith('-'));
    if (!terms.length) { wrap.textContent = text; return wrap; }
    const lower = text.toLowerCase();
    let i = 0;
    while (i < text.length) {
      let at = -1;
      let len = 0;
      for (const t of terms) {
        const p = lower.indexOf(t, i);
        if (p >= 0 && (at < 0 || p < at)) { at = p; len = t.length; }
      }
      if (at < 0) { wrap.appendChild(document.createTextNode(text.slice(i))); break; }
      if (at > i) wrap.appendChild(document.createTextNode(text.slice(i, at)));
      wrap.appendChild(el('mark', 'nw-hit', text.slice(at, at + len)));
      i = at + len;
    }
    return wrap;
  }

  /* WHICH INSTRUMENT A PILL MEANS, when somebody clicks it.
   *
   * The tag already carries its market - that was the rule when the tagger was written: a pill that
   * names no market is decoration. So there is nothing to look up and no catalogue to load; the
   * mapping is three lines and it is exact.
   *
   * EQUITIES, COMMODITIES AND CURRENCIES go to Hyperliquid's HIP-3 markets, because that is where
   * this audience can actually take them and it is the price the pill is already quoting.
   *
   * CRYPTO GOES TO BYBIT INSTEAD, which is the one place the obvious answer is wrong. The tag says
   * Hyperliquid - that is where its price comes from - but the HL perp has no local archive here,
   * so opening it gives a chart with no history in it. Bybit's pair is recorded on this box going
   * back years, so clicking BTC gives a chart worth looking at. BTC takes the inverse pair, which
   * is the one this application already defaults to. */
  function marketRowFor(a) {
    if (a.kind !== 'crypto') return { venue: 'hyperliquid', market: 'linear', symbol: a.market };
    if (a.sym === 'BTC') return { venue: 'bybit', market: 'inverse', symbol: 'BTCUSD' };
    return { venue: 'bybit', market: 'linear', symbol: `${a.sym}USDT` };
  }

  /* ONE WRITER for a pill's numbers, used by the first paint and by every repaint after it.
   *
   * Two copies of this drifted apart once already - the builder formatted the price with the
   * instrument's own unit and the repainter did not, so a yen pill corrected itself to dollars the
   * first time it ticked. `dir` is which way the last tick went, and null on a first paint, where
   * there is nothing to roll from. */
  function writeQuote(pill, a, q, dir) {
    const px = pill.querySelector('.nw-pill-px.od');
    if (px) {
      /* The unit is the instrument's own. A yen pill saying $158.94 would be wrong by a factor of
         a hundred and fifty, and a reader would believe it - and an INDEX has no unit at all: the
         dollar index reads 97.15 and the S&P reads 7,687, so a pill printing $7,687 says the
         index costs seven thousand dollars. The server answers this per instrument (see `level`
         in assets.ts); the dollar is only for what is actually quoted in dollars, rather than for
         everything that failed to name a currency. */
      const unit = q.ccy === 'USD' ? '$' : '';
      px.classList.remove('dim');
      /* PLAIN, THE OWNER'S WORD (20u): the number is text, white, in the default type - no roll,
         no cell tint, no direction colour. The price changed and that is the whole story. */
      px.textContent = `${unit}${pillPrice(q.last)}`;
    }
    const pc = pill.querySelector('.nw-pill-pct.od');
    if (pc) {
      if (q.changePct == null) { pc.hidden = true; return; }
      pc.hidden = false;
      pc.textContent = pct(q.changePct);
      pc.className = 'nw-pill-pct od';
    }
  }

  function pillNode(a) {
    const q = state.quotes.get(a.sym);
    const b = el('button', `nw-pill${a.score < 1 ? ' soft' : ''}`);
    b.type = 'button';
    /* Which instrument this pill is, so a repaint can find it again instead of replacing it. */
    b.dataset.sym = a.sym;
    /* NO TOOLTIP. A pill is a button you press, and a card that appears under the pointer while
       you are on your way to pressing it is in the way - the owner's words were "I just want to be
       able to click it". The sentence stays as the accessible name, where a screen reader still
       reads it and nothing is drawn over the feed. */
    b.setAttribute('aria-label', `${a.market} - ${a.score < 1 ? 'implied by the subject of' : 'named in'} this story.`
      + (handlers.onOpenMarket ? ` Opens the ${a.sym} chart; right-click to filter.`
        : ` Shows every story tagged ${a.sym}.`));
    /* THE VENUE'S OWN ART. Hyperliquid publishes a mark for every market it lists, including the
       HIP-3 equities, and `logos` says which ones this install has - so a pill never asks for a
       picture that is known not to exist. Three coins here are Bybit-only and have none; those
       show the symbol alone, which is what the pill was before. */
    if (state.logos.has(a.sym)) {
      const img = el('img', 'nw-pill-logo');
      img.src = `/api/news/logo/${encodeURIComponent(a.sym)}`;
      img.alt = '';
      img.width = 12;
      img.height = 12;
      img.loading = 'lazy';
      img.addEventListener('error', () => img.remove(), { once: true });
      b.appendChild(img);
    }
    b.appendChild(el('span', 'nw-pill-sym', a.sym));
    /* THE PILL'S SHAPE DOES NOT DEPEND ON WHETHER A QUOTE HAD ARRIVED YET.
     *
     * It used to: a pill built before its price was known got a single dim dot instead of the two
     * number slots, and the next repaint threw the whole pill away and built it again with the
     * price in it. Now that repaints update in place - which is what lets the digits roll - that
     * rebuild is gone, and a pill born without a quote would have kept its dot for as long as the
     * row was on screen. Both slots exist from the start and repaint fills them. */
    if (state.pillMode !== 'price' && state.pillMode !== 'sym') {
      const pc = el('span', 'nw-pill-pct od');
      pc.hidden = true;
      b.appendChild(pc);
    }
    if (state.pillMode !== 'pct' && state.pillMode !== 'sym') {
      const px = el('span', 'nw-pill-px od dim');
      px.textContent = '\u00b7';
      b.appendChild(px);
    }
    if (q) writeQuote(b, a, q, null);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      /* The chart is what a trader wants from a price they just read. Filtering the feed by the
         symbol is still here, one right-click away, and it is what happens where no chart can be
         opened - a news panel with no application around it. */
      if (handlers.onOpenMarket) handlers.onOpenMarket(marketRowFor(a));
      else setSymbol(state.sym === a.sym ? '' : a.sym);
    });
    b.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      showMenuAt({ x: ev.clientX, y: ev.clientY }, [
        { label: `Open ${a.sym} chart`, action: 'chart' },
        { label: state.sym === a.sym ? `Stop filtering by ${a.sym}` : `Filter by ${a.sym}`, action: 'filter' },
      ], (action) => {
        if (action === 'chart' && handlers.onOpenMarket) handlers.onOpenMarket(marketRowFor(a));
        else if (action === 'filter') setSymbol(state.sym === a.sym ? '' : a.sym);
      });
    });
    return b;
  }

  function rowEl(n) {
    const src = state.sources.get(n.src);
    const trig = triggerFor(n);
    const row = el('article', `nw-row${trig ? ' hit' : ''}`);
    row.dataset.id = n.id;
    row.tabIndex = -1;

    /* A source whose mark this install has downloaded shows it; one whose mark does not exist
       shows its initials. Which it is comes down the wire with the source list, so nothing here
       asks for an image that is known not to be there - a column of 404s in the console is noise
       that reads as a fault, and the fallback still fires if a mark is deleted under us. */
    const mark = el('span', 'nw-mark');
    if (src && src.mark) {
      const img = el('img');
      img.src = `/api/news/mark/${n.src}`;
      img.alt = '';
      img.width = 16;
      img.height = 16;
      img.loading = 'lazy';
      img.addEventListener('error', () => {
        img.remove();
        mark.appendChild(el('span', 'nw-mono', monogram(src?.name || n.src)));
      }, { once: true });
      mark.appendChild(img);
    } else {
      mark.appendChild(el('span', 'nw-mono', monogram(src?.name || n.src)));
    }
    row.appendChild(mark);

    const body = el('div', 'nw-body');
    const meta = el('div', 'nw-meta');
    meta.appendChild(el('span', 'nw-src', src?.display || src?.name || n.src));
    const age = el('time', 'nw-age', state.timeMode === 'absolute' ? clock(n.ts) : ago(n.ts));
    age.dateTime = new Date(n.ts).toISOString();
    age.title = exact(n.ts);
    meta.appendChild(age);
    body.appendChild(meta);

    const h = el('h3', 'nw-title-line');
    h.appendChild(titleNode(n.title));
    body.appendChild(h);

    /* THE REST OF A LINE THAT DID NOT FIT.
     *
     * A headline is capped at 240 characters on the way in, and what is past the cap is kept in the
     * body. For a wire that body is the article's first paragraph, which this feed deliberately
     * does not print - a column of summaries is the airy, sloppy thing the rows were tightened away
     * from. But for a SQUAWK it is the other half of the sentence, cut mid-word, and the only way
     * to read it was to leave the site.
     *
     * So the control appears on exactly the rows that were CUT - the title ends in an ellipsis this
     * feed put there - and nowhere else. Measured against production: twenty-five rows of four
     * hundred and forty-four, all of them Kobeissi, First Squawk or The Information. */
    const cut = n.body && /\.\.\.$/.test(n.title) && n.body.length > n.title.length ? n.body : null;
    if (cut) {
      const more = el('button', 'nw-more', 'Show more');
      more.type = 'button';
      more.addEventListener('click', (ev) => {
        /* The row itself opens the story. This is a control INSIDE it, so the click stops here -
           otherwise reading the rest of a sentence navigates away from it. */
        ev.stopPropagation();
        const open = row.classList.toggle('open');
        h.textContent = '';
        h.appendChild(titleNode(open ? cut : n.title));
        more.textContent = open ? 'Show less' : 'Show more';
      });
      body.appendChild(more);
    }

    if (n.assets.length) {
      const pills = el('div', 'nw-pills');
      for (const a of n.assets) pills.appendChild(pillNode(a));
      body.appendChild(pills);
    }
    row.appendChild(body);

    if (n.url) {
      row.classList.add('opens');
      row.addEventListener('click', () => openStory(n));
    }
    row.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      rowMenu(ev, n);
    });
    return row;
  }

  const openStory = (n) => {
    if (!n.url) return;
    /* noopener because these are other people's pages, and this one holds a live session. */
    window.open(n.url, '_blank', 'noopener,noreferrer');
  };

  function rowMenu(ev, n) {
    const src = state.sources.get(n.src);
    const entries = [
      { label: 'Open story', action: 'open', disabled: n.url ? false : 'this source publishes text with no article behind it' },
      { label: 'Copy link', action: 'copy', disabled: n.url ? false : 'nothing to copy' },
      { sep: true },
      { label: `Only ${src?.display || src?.name || n.src}`, action: 'only' },
      { label: `Mute ${src?.display || src?.name || n.src}`, action: 'mute' },
    ];
    if (n.assets.length) {
      entries.push({ sep: true }, { head: 'Markets' });
      for (const a of n.assets) entries.push({ label: `Filter by ${a.sym}`, action: `sym:${a.sym}` });
      if (handlers.onSymbol) {
        const crypto = n.assets.filter((a) => a.kind === 'crypto');
        for (const a of crypto) entries.push({ label: `Open ${a.sym} chart`, action: `chart:${a.sym}` });
      }
    }
    showMenuAt({ x: ev.clientX, y: ev.clientY }, entries, (action) => {
      if (action === 'open') openStory(n);
      else if (action === 'copy') { try { void navigator.clipboard.writeText(n.url); } catch { /* denied */ } }
      else if (action === 'only') {
        for (const id of state.sources.keys()) if (id !== n.src) state.muted.add(id);
        state.muted.delete(n.src);
        write(K.muted, [...state.muted]);
        paintSettings();
        refilter();
      } else if (action === 'mute') {
        state.muted.add(n.src);
        write(K.muted, [...state.muted]);
        paintSettings();
        refilter();
      } else if (action.startsWith('sym:')) setSymbol(action.slice(4));
      else if (action.startsWith('chart:') && handlers.onSymbol) handlers.onSymbol(action.slice(6));
    });
  }

  /* ------------------------------------------------------------- painting */

  function paintChips() {
    chipAll.classList.toggle('on', state.cats.size === 0);
    for (const [id, b] of catBtns) b.classList.toggle('on', state.cats.has(id));
  }

  function paintSymBar() {
    symBar.textContent = '';
    symBar.hidden = !state.sym;
    if (!state.sym) return;
    symBar.appendChild(el('span', 'nw-symlabel', 'Showing stories tagged'));
    const chip = el('span', 'nw-symchip', state.sym);
    symBar.appendChild(chip);
    const q = state.quotes.get(state.sym);
    if (q) {
      /* The same rule the pill uses: a dollar for what is quoted in dollars, and nothing for an
         index level. See writeQuote. */
      symBar.appendChild(el('span', 'nw-sympx', `${q.ccy === 'USD' ? '$' : ''}${pillPrice(q.last)} ${pct(q.changePct)}`));
    }
    if (handlers.onSymbol && state.rows.some((r) => r.assets.some((a) => a.sym === state.sym && a.kind === 'crypto'))) {
      const open = el('button', 'nw-symopen', 'Open chart');
      open.type = 'button';
      open.addEventListener('click', () => handlers.onSymbol(state.sym));
      symBar.appendChild(open);
    }
    const x = el('button', 'nw-symx');
    x.type = 'button';
    x.title = 'Clear this filter';
    x.setAttribute('aria-label', 'Clear the market filter');
    x.appendChild(lucide('x', 12));
    x.addEventListener('click', () => setSymbol(''));
    symBar.appendChild(x);
  }

  /* EVERY FILTER CHANGE REOPENS THE ARCHIVE.
   *
   * `exhausted` is a claim about the current query, not about the recording: a narrow filter runs
   * out of matches in two pages, and without resetting it here the flag stayed true after the
   * filter was widened again - so a feed that had once been filtered to nothing would never page
   * back again, on any filter, for the life of the tab. It looked exactly like an archive that
   * ends an hour ago. */
  function refilter() {
    state.exhausted = false;
    state.oldest = null;
    repaint();
    void fill();
  }

  const setSymbol = (sym) => {
    state.sym = sym;
    paintSymBar();
    refilter();
  };

  function paintTools() {
    const n = state.muted.size;
    filterCount.textContent = n ? String(n) : '';
    gearBtn.classList.toggle('on', n > 0 || state.tradeable);
  }

  function paintOlder() {
    older.textContent = state.exhausted
      ? (state.rows.length ? 'Beginning of the archive' : '')
      : (state.loading ? 'Loading earlier headlines' : '');
    older.classList.toggle('on', !!older.textContent);
  }

  function repaint() {
    const shown = state.rows.filter(passes);
    stack.textContent = '';
    if (!shown.length) {
      empty.querySelector('.lstate-msg').textContent = state.rows.length
        ? 'No headline matches these filters.'
        : 'Waiting for the first headline.';
      stack.appendChild(empty);
    } else {
      for (const n of shown) stack.appendChild(rowEl(n));
    }
    stack.appendChild(older);
    paintOlder();
    paintTools();
    void wantQuotes();
  }

  /* Do these rows all belong above everything already on screen? If so, build them and put them
     there, and hand back the nodes so they can be animated in. Null means "not my case" and the
     caller rebuilds - a wrong order is a worse bug than a slow paint. */
  function prepend(list) {
    const first = stack.querySelector('.nw-row');
    if (!first) return null;
    const topTs = Date.parse(first.querySelector('.nw-age')?.dateTime ?? '');
    if (!Number.isFinite(topTs)) return null;
    if (!list.every((n) => n.ts >= topTs)) return null;
    const nodes = [];
    /* Oldest of the batch first, each one inserted above the last, so the batch ends up in the
       same order the list is sorted in. */
    for (const n of [...list].sort((a, b) => a.ts - b.ts)) {
      const node = rowEl(n);
      stack.insertBefore(node, stack.firstChild);
      nodes.push(node);
    }
    return nodes;
  }

  const reduceMotion = () => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  };

  function markFresh(node) {
    node.classList.add('fresh');
    setTimeout(() => node.classList.remove('fresh'), 4200);
  }

  /* A HEADLINE ARRIVING, and the whole point is that it is caught in the corner of an eye rather
   * than noticed as a flicker.
   *
   * THE VIEWPORT MOVES, NOT THE CONTENT. Inserting at the top pushes everything below down by the
   * height of what arrived. To make that a slide rather than a jump, the scroller is put straight
   * back where it was - scrollTop = that height, which is visually identical to the instant before -
   * and then scrolled to zero over half a second. The rows appear to slide down; nothing is
   * transformed, nothing is relaid out, and scrolling is the one thing a browser is built to do
   * sixty times a second.
   *
   * THIS IS THE SECOND DESIGN. The first translated the list itself - one compositor animation,
   * which sounds cheaper and is, on a short list. Measured on seven hundred rows, which is what a
   * feed left open on a second monitor becomes, it dropped fourteen frames of a sixty frame
   * animation: promoting a list that tall to its own layer costs more to rasterise than the
   * animation saves. Removing the tint changed nothing, so it was the transform. Scrolling has no
   * layer to rasterise.
   *
   * THE CURVE is a quintic ease-out: quick to commit, long to settle, no overshoot. Overshoot is
   * what makes motion read as a template - it draws the eye to the animation instead of to the
   * headline, and this is a trading feed.
   *
   * The row itself only fades. It is already moving with the list, and a second motion on top of
   * that is the thing that looks cheap.
   */
  const ARRIVE_MS = 460;
  let arriving = null;

  /* A reader who touches the scroller owns it. Anything that means "I am scrolling" cancels the
     animation where it stands rather than fighting the input - the alternative is a list that
     pulls against a finger, which is the worst feeling a list can have. */
  for (const ev of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    scroller.addEventListener(ev, () => { if (arriving) { cancelAnimationFrame(arriving); arriving = null; } }, { passive: true });
  }

  function arrive(nodes) {
    for (const node of nodes) markFresh(node);
    if (reduceMotion()) return;
    let height = 0;
    for (const node of nodes) height += node.offsetHeight;
    /* Never animate more than a screenful. A squawk account filing eight lines at once should
       slide the top of the list, not replay the whole viewport. */
    height = Math.min(height, Math.round(scroller.clientHeight * 0.4));
    if (height < 4) return;

    /* ONE MOVEMENT. The row's fade used to run 260ms on its own curve while the list glided for
       460 on another - two things moving at two speeds, which is the difference between a feed
       that settles and one that shuffles. Both now share the clock and the curve below, so what a
       reader sees is a single glide that happens to bring a new line with it.
       cubic-bezier(.22,1,.36,1) is the easeOutQuint the scroller runs, written the way CSS wants
       it, so the two cannot drift apart. */
    nodes.forEach((node, i) => {
      node.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        {
          duration: ARRIVE_MS,
          /* A squawk filing four lines at once should still read as one arrival, so the stagger is
             a hair rather than a cascade. */
          delay: Math.min(i, 4) * 28,
          easing: 'cubic-bezier(.22, 1, .36, 1)',
          fill: 'backwards',
        },
      );
    });

    if (arriving) cancelAnimationFrame(arriving);
    scroller.scrollTop = height;
    const from = height;
    const started = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - started) / ARRIVE_MS);
      /* easeOutQuint, written out rather than imported: one line, and the curve is the design. */
      const eased = 1 - ((1 - t) ** 5);
      scroller.scrollTop = from * (1 - eased);
      arriving = t < 1 ? requestAnimationFrame(step) : null;
    };
    arriving = requestAnimationFrame(step);
  }

  /* A repaint costs a full rebuild, which is right for a filter change and wrong for a clock: the
     ages tick every fifteen seconds and rebuilding the list that often would fight scrolling and
     drop the reader's selection. So the clock repaints only the time cells. */
  function tickAges() {
    const now = Date.now();
    for (const node of stack.querySelectorAll('.nw-age')) {
      const ts = Date.parse(node.dateTime);
      if (!Number.isFinite(ts)) continue;
      const next = state.timeMode === 'absolute' ? clock(ts) : ago(ts, now);
      /* Compared before it is written. Assigning the same string is not free once this runs every
         second over three hundred rows - it is three hundred writes the browser has to decide are
         no-ops. Reading first turns that into three hundred comparisons and one write. */
      if (node.textContent !== next) node.textContent = next;
    }
  }

  /* ------------------------------------------------------------- the quotes */

  let quoteBusy = false;
  async function wantQuotes() {
    if (quoteBusy) return;
    const need = new Set();
    for (const n of state.rows) {
      for (const a of n.assets) if (!state.quotes.has(a.sym)) need.add(a.sym);
      if (need.size >= 40) break;
    }
    if (state.sym) need.add(state.sym);
    if (!need.size) return;
    quoteBusy = true;
    try {
      const res = await fetch(`/api/news/quotes?syms=${[...need].join(',')}`, { signal: AbortSignal.timeout(5_000) });
      const j = await res.json();
      for (const [sym, q] of Object.entries(j.quotes || {})) state.quotes.set(sym, q);
      paintPills();
      paintSymBar();
    } catch { /* the pills stay bare, which is what they look like before the first answer */ }
    finally { quoteBusy = false; }
  }

  /** Refresh what is already known without rebuilding rows. One poll in flight at a time - at a
      poll a second a slow answer must not stack requests behind itself. */
  let refreshBusy = false;
  async function refreshQuotes() {
    if (refreshBusy) return;
    const syms = [...new Set(state.rows.filter(passes).slice(0, 60).flatMap((n) => n.assets.map((a) => a.sym)))];
    if (!syms.length) return;
    refreshBusy = true;
    try {
      const res = await fetch(`/api/news/quotes?syms=${syms.join(',')}`, { signal: AbortSignal.timeout(5_000) });
      const j = await res.json();
      for (const [sym, q] of Object.entries(j.quotes || {})) state.quotes.set(sym, q);
      paintPills();
      paintSymBar();
    } catch { /* keep the last good numbers */ }
    finally { refreshBusy = false; }
  }

  /* The pills are repainted in place rather than through repaint(), so a price arriving does not
     rebuild the list under a reader's cursor. */
  /* WHICH PRICES JUST MOVED, so the pill can say so for a moment.
   *
   * Read before the repaint and compared after: a number that changes without any sign it changed
   * reads as a static label a reader stops looking at. One tick of colour on the price itself -
   * not the row, not the whole pill - is the difference between a feed that is live and a feed
   * that merely IS live. */
  const lastSeenPx = new Map();

  function paintPills() {
    const byId = new Map(state.rows.map((n) => [n.id, n]));
    const moved = new Map();
    for (const [sym, q] of state.quotes) {
      const was = lastSeenPx.get(sym);
      if (was != null && q.last !== was) moved.set(sym, q.last > was ? 'up' : 'down');
      lastSeenPx.set(sym, q.last);
    }
    for (const row of stack.querySelectorAll('.nw-row')) {
      const n = byId.get(row.dataset.id);
      const holder = row.querySelector('.nw-pills');
      if (!n || !holder) continue;

      /* UPDATED IN PLACE, and that is what makes the digits able to roll at all.
       *
       * This used to empty the holder and build every pill again on every quote poll. A brand new
       * node has no previous number in it, so there was nothing for a roll to travel FROM - the
       * best it could ever do was appear with the new value already showing, which is precisely
       * the instant swap the owner asked to be rid of. It also meant a hundred rows of buttons,
       * images and listeners were thrown away and rebuilt every few seconds to change six
       * characters, which is work a live feed cannot afford to do for nothing.
       *
       * The pills are only rebuilt when the row's instruments actually change, which is when the
       * row itself changed. */
      const have = holder.children;
      /* THE MODE THE HOLDER WAS BUILT UNDER IS PART OF "INTACT" (owner: changing the pill
         setting did nothing until a reload). A pill built as Symbol-only has no price/% slots,
         and count+syms matching cannot see that - so the holder also records the pillMode it
         was built with, and a mode change rebuilds the pills through pillNode, which builds
         exactly the slots the current mode wants. */
      let intact = have.length === n.assets.length && holder.dataset.mode === state.pillMode;
      if (intact) {
        for (let i = 0; i < n.assets.length; i++) {
          if (have[i].dataset.sym !== n.assets[i].sym) { intact = false; break; }
        }
      }
      if (!intact) {
        holder.textContent = '';
        holder.dataset.mode = state.pillMode;
        for (const a of n.assets) holder.appendChild(pillNode(a));
      }

      for (let i = 0; i < n.assets.length; i++) {
        const a = n.assets[i];
        const pill = holder.children[i];
        const q = state.quotes.get(a.sym);
        if (!pill || !q) continue;
        writeQuote(pill, a, q, moved.get(a.sym) ?? null);
      }
    }
  }

  /* --------------------------------------------------------------- arrivals */

  const nearTop = () => scroller.scrollTop < 24;

  function add(batch, { live: isLive = true } = {}) {
    if (!Array.isArray(batch) || !batch.length) return;
    const fresh = [];
    for (const n of batch) {
      if (!n || !n.id || state.seen.has(n.id)) continue;
      /* THE SAME EVENT, FROM A BETTER SOURCE. The server decides that two headlines are one story
         and which source keeps the row - see similar.ts - and when the winner arrives second it
         carries the id of the row it supersedes. Removing it here is what makes the reader see one
         headline instead of two: the alternative is a feed that says "Trump: Iran is completely
         collapsing" and "IRAN IS COMPLETELY COLLAPSING!!! PRESIDENT DJT" two minutes apart. */
      if (n.replaces && state.seen.has(n.replaces)) {
        const at = state.rows.findIndex((r) => r.id === n.replaces);
        if (at >= 0) state.rows.splice(at, 1);
        state.seen.delete(n.replaces);
        const gone = stack.querySelector(`.nw-row[data-id="${CSS.escape(n.replaces)}"]`);
        if (gone) gone.remove();
      }
      state.seen.add(n.id);
      state.rows.push(n);
      fresh.push(n);
    }
    if (!fresh.length) return;
    state.rows.sort((a, b) => b.ts - a.ts);
    if (state.rows.length > KEEP) {
      for (const gone of state.rows.splice(KEEP)) state.seen.delete(gone.id);
    }

    const shown = fresh.filter(passes);
    if (isLive && shown.length) {
      /* A trigger is the one thing in this view that is allowed to make a noise, and only when it
         was asked for by name. */
      if (state.sound && shown.some((n) => triggerFor(n))) blip();
    }
    /* Inserting at the top while the reader is at the top is invisible and correct. Anywhere else
       it would push the page under their eyes, so the arrivals are counted and announced instead
       and the list is rebuilt only when they ask for it. */
    /* A DAY BEING READ IS NOT INTERRUPTED. Live arrivals would otherwise prepend themselves above
       last Tuesday's headlines the moment the reader happened to be at the top. They queue on the
       jump control instead, which is where new stories already wait when someone has scrolled. */
    if (!isLive || (nearTop() && !state.day)) {
      /* A REBUILD IS THE WRONG TOOL FOR AN ARRIVAL. repaint() empties the stack and re-appends
         every row - up to three thousand of them - which is right for a filter change and absurd
         for one headline. It is also why an arrival used to appear rather than arrive: there is no
         continuity between two different DOM trees, so nothing can be animated.

         So a live arrival is PREPENDED, and only when the batch really does belong at the top.
         Anything else - a backfill, an out-of-order timestamp - falls back to the rebuild, which
         is always correct and merely slower. */
      const inserted = isLive && shown.length ? prepend(shown) : null;
      if (!inserted) {
        repaint();
        if (isLive && shown.length) {
          for (const n of shown) {
            const node = stack.querySelector(`.nw-row[data-id="${CSS.escape(n.id)}"]`);
            if (node) markFresh(node);
          }
        }
      } else {
        arrive(inserted);
        void wantQuotes();
      }
    } else if (shown.length) {
      state.unseen += shown.length;
      /* While a past day is on screen the control says how to get back, not how many arrived -
         the count is about a feed the reader is not looking at. */
      if (!state.day) {
        jumpLabel.textContent = state.unseen === 1 ? '1 new story' : `${state.unseen} new stories`;
      }
      jump.hidden = false;
    }
    void wantQuotes();
  }

  jump.addEventListener('click', () => {
    /* Back to the wire. Reading a past day is left the same way new stories are caught up with,
       because they are the same act: this control already meant "take me to the top of the live
       feed", and a day being read is only ever a reason it is not there. */
    if (state.day) return void backToLive();
    state.unseen = 0;
    jump.hidden = true;
    repaint();
    scroller.scrollTop = 0;
  });

  /** Read a chosen day, and everything before it. */
  function goToDay(value) {
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return;
    /* THE END of that day, in the reader's own clock, because that is the day the picker showed
       them. `before` is exclusive-ish in the archive, so asking from one millisecond past midnight
       gets the day's last story first and pages backwards from there. */
    const end = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    state.day = value;
    state.unseen = 0;
    /* The live rows already in hand are not this day's, and keeping them would put today's
       headlines above the day being read. */
    state.rows = [];
    state.oldest = end + 1;
    state.exhausted = false;
    state.sel = -1;
    jumpLabel.textContent = `Back to live - reading ${fmtDay(y, m, d)}`;
    jump.hidden = false;
    repaint();
    scroller.scrollTop = 0;
    /* fill(), not one page: a day read through a narrow filter can hold four stories, and four
       rows never overflow the scroller, so the scroll event that would fetch the next page can
       never fire and the day looks empty. */
    void fill();
  }

  function backToLive() {
    state.day = null;
    state.unseen = 0;
    state.rows = [];
    state.oldest = null;
    state.exhausted = false;
    state.sel = -1;
    jump.hidden = true;
    repaint();
    scroller.scrollTop = 0;
    /* The stream seeds the ring again on its own; this asks the archive for the newest pages so the
       reader is not looking at an empty feed until the next headline files. */
    void fill();
  }

  const DAY_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDay = (y, m, d) => `${d} ${DAY_NAMES[m - 1]}${y === new Date().getFullYear() ? '' : ` ${y}`}`;

  /* ------------------------------------------------------------ scrollback */

  async function loadOlder() {
    if (state.loading || state.exhausted) return;
    state.loading = true;
    paintOlder();
    const before = state.oldest ?? state.rows[state.rows.length - 1]?.ts;
    try {
      const q = new URLSearchParams({ limit: String(PAGE) });
      if (before) q.set('before', String(before));
      /* The filters go WITH the request. The live stream is unfiltered because a reader changes
         chips constantly; the archive is filtered because it reads day files, and paging an
         unfiltered archive to fill one screen of "crypto only" would read a week. */
      if (state.cats.size) q.set('cats', [...state.cats].join(','));
      if (state.sym) q.set('syms', state.sym);
      if (state.tradeable) q.set('tradeable', '1');
      if (state.q) q.set('q', state.q);
      const res = await fetch(`/api/news/history?${q}`);
      const j = await res.json();
      const got = Array.isArray(j.news) ? j.news : [];
      state.oldest = Number.isFinite(j.oldest) ? j.oldest : before ?? null;
      if (j.exhausted || !got.length) state.exhausted = true;
      if (got.length) add(got, { live: false });
    } catch {
      state.exhausted = true;   // no archive reachable; the stream still runs
    } finally {
      state.loading = false;
      paintOlder();
      /* A PAGE THAT LANDS UNDER A READER WHO IS ALREADY AT THE BOTTOM MUST PULL THE NEXT ONE.
         Paging is driven by the scroll event, and a reader who reached the end and stayed there
         generates no further scrolls - so the feed loaded one page and stopped, which reads as an
         archive that ends an hour ago. Bounded by the same guards as any other load: one page in
         flight, and nothing at all once the archive is exhausted. */
      if (!state.exhausted && scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 400) {
        setTimeout(() => { void loadOlder(); }, 60);
      }
    }
  }

  /* KEEP PULLING UNTIL THE SCREEN IS FULL. A page is a hundred stories but a filter of "crypto,
     tradeable only" can leave four of them, and four rows never overflow, so the scroll event that
     would fetch the next page can never fire. Bounded, because a narrow filter over a quiet week
     would otherwise walk the whole archive in one go. */
  async function fill(maxPages = 8) {
    for (let i = 0; i < maxPages; i++) {
      if (state.exhausted) break;
      if (scroller.scrollHeight > scroller.clientHeight + 40) break;
      const before = state.rows.length;
      await loadOlder();
      if (state.rows.length === before) break;
    }
  }

  scroller.addEventListener('scroll', () => {
    const wasTop = state.stuck;
    state.stuck = nearTop();
    if (state.stuck && !wasTop && state.unseen) { state.unseen = 0; jump.hidden = true; repaint(); }
    if (scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 400) void loadOlder();
  }, { passive: true });

  /* ------------------------------------------------------------ the panels */

  const panelRow = (label, node) => {
    const r = el('div', 'nw-prow');
    r.appendChild(el('div', 'nw-plabel', label));
    r.appendChild(node);
    return r;
  };

  const segmented = (options, value, onPick) => {
    const wrap = el('div', 'nw-seg');
    for (const [id, label] of options) {
      const b = el('button', `nw-segbtn${id === value ? ' on' : ''}`, label);
      b.type = 'button';
      b.addEventListener('click', () => onPick(id));
      wrap.appendChild(b);
    }
    return wrap;
  };

  const toggle = (on, onPick, label) => {
    const b = el('button', `nw-switch${on ? ' on' : ''}`);
    b.type = 'button';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', on ? 'true' : 'false');
    b.setAttribute('aria-label', label);
    b.appendChild(el('span', 'nw-knob'));
    b.addEventListener('click', () => onPick(!on));
    return b;
  };

  /* THE PANEL IS THREE SECTIONS IN ONE PLACE: what the feed shows, what it shouts about, and
   * where it reads from. That order is deliberate - it goes from the setting a reader changes
   * most often to the one they set once - and it is the order the reference panel he asked this
   * to match uses. Each section is a function so the panel reads as its own table of contents. */
  function sectionFeed(into) {
    into.appendChild(panelRow('Market news only', toggle(state.tradeable, (v) => {
      state.tradeable = v;
      write(K.tradeable, v);
      paintSettings();
      refilter();
    }, 'Market news only')));
    /* Said in the panel rather than left to be discovered, because this one is ON when a reader
       arrives and a filter nobody knows about reads as a feed that is missing things. */
    into.appendChild(el('div', 'nw-pnote',
      state.tradeable
        ? 'Showing only stories that name an instrument. Turn this off for everything the wires file.'
        : 'Showing everything the wires file, including stories with no market in them.'));
  }

  function sectionSources(into) {
    /* The heading carries the action. It used to be a SOURCES group head with a "Sources" row
       directly beneath it - the same name twice in nine pixels, which is the doubled label that
       makes a panel read as assembled rather than designed. */
    const head2 = el('div', 'nw-phead');
    head2.appendChild(el('div', 'nw-pgroup', 'Sources'));
    const all = el('button', 'nw-plink', state.muted.size ? 'Turn all on' : 'All on');
    all.type = 'button';
    all.disabled = !state.muted.size;
    all.addEventListener('click', () => {
      state.muted.clear();
      write(K.muted, []);
      paintSettings();
      refilter();
    });
    head2.appendChild(all);
    into.appendChild(head2);

    /* ONE LIST, ALPHABETICAL, WITH A SWITCH ON EACH ROW.
     *
     * This was a grid of buttons grouped by how each source is READ - publishers, accounts, other -
     * which is a fact about this program's plumbing and not something a reader knows or cares
     * about. Looking for Watcher Guru meant knowing it arrives from Telegram. One alphabetical
     * list is how every settings panel worth copying does it, and it is scannable at a glance.
     *
     * AND THE SWITCH IS THE STATE, which is the bug he hit. The old row printed "off" next to a
     * source the INSTALL does not poll, while clicking the same row toggled whether HE wanted it -
     * two different meanings of off on one line, so clicking a source and watching "off" stay put
     * read as a broken control. Now the switch is his choice and nothing else, and a source this
     * install cannot poll says so in its own words on a dimmed row that does not pretend to be a
     * control at all. */
    const list = el('div', 'nw-srclist');
    /* `name`, NOT `display`. The registry draws the distinction on purpose: `display` is what a ROW
       says, where Bloomberg's markets, economics and technology desks should all read "Bloomberg"
       because the desk is plumbing; `name` is what the SETTINGS list says, where they are three
       feeds a reader switches separately. Using display here printed "Bloomberg" three times with
       the same logo and no way to tell which was which. */
    /* ONE ROW PER PUBLISHER, NOT ONE PER FEED.
     *
     * "Why are there three Bloomberg in the settings? Make it one." Bloomberg publishes markets,
     * economics and technology as three RSS feeds and this listed all three, because they ARE
     * three things the poller reads. That is a fact about our plumbing. To a reader they are one
     * newspaper, and three rows with the same name and the same logo is a list that looks broken
     * before it looks configurable - the same doubled-label problem as a panel titled twice.
     *
     * Grouped by `display`, which the registry already carries for exactly this distinction, and
     * the switch drives every feed in the group. Nothing is lost: all three still poll, and
     * turning Bloomberg off turns off all of Bloomberg, which is what pressing it means. The
     * separate feeds remain separate everywhere it matters - they are polled, rate-limited and
     * reported on individually. */
    const groups = new Map();
    for (const s of state.sources.values()) {
      const key = s.display || s.name;
      const g = groups.get(key);
      if (g) g.push(s); else groups.set(key, [s]);
    }
    const sorted = [...groups.entries()]
      .map(([label, feeds]) => ({
        label,
        feeds,
        /* A publisher counts as readable if ANY of its feeds is, and as ON unless every one of
           them has been switched off - so a half-muted group still reads as on, which is true. */
        polled: feeds.some((f) => f.polled),
        id: feeds[0].id,
        mark: feeds.find((f) => f.mark)?.mark,
        note: feeds.find((f) => f.note)?.note,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));

    /* THE ONES THIS INSTALL DOES NOT POLL GO BEHIND A LINE.
     *
     * Half the registry is off on any given install - paywalled wires, feeds measured stale, X
     * accounts with no session - and listing them first meant a panel that opened on Al Jazeera,
     * BBC Business, BBC World, BeInCrypto and Benzinga, all dead, before it reached a single
     * source a reader could switch. Twenty-two dead rows above twenty-three live ones is the
     * difference between a settings panel and a wall of text.
     *
     * They are not HIDDEN - a source that exists and is not being read is exactly the thing an
     * owner needs to find - they are one click down, with the count on the line so nobody has to
     * wonder what is behind it. */
    const shown = sorted.filter((s) => s.polled);
    const dark = sorted.filter((s) => !s.polled);

    for (const s of state.showDark ? [...shown, ...dark] : shown) {
      const row = el('div', `nw-srcrow${s.polled ? '' : ' dark'}`);

      const mark = el('span', 'nw-srcmark');
      if (s.mark) {
        const img = el('img');
        /* THE MARK IS ADDRESSED BY THE SOURCE'S ID. This used to read s.markId - a field the
           server has never sent (it sends `mark: true` + the source's own `id`) - so every image
           asked for /api/news/mark/undefined, 404'd, and every source wore its monogram instead
           of its logo. */
        img.src = `/api/news/mark/${encodeURIComponent(s.id)}`;
        img.alt = '';
        img.width = 18;
        img.height = 18;
        img.loading = 'lazy';
        img.addEventListener('error', () => img.replaceWith(el('span', 'nw-mono sm', monogram(s.label))), { once: true });
        mark.appendChild(img);
      } else {
        mark.appendChild(el('span', 'nw-mono sm', monogram(s.label)));
      }
      row.appendChild(mark);

      const name = el('div', 'nw-srcname');
      name.appendChild(el('span', 'nw-srctitle', s.label));
      /* THE HEALTH IS STILL PRINTED, because a source that is failing or frozen looks exactly like
         a quiet news day from the outside, and a reader who cannot tell those apart stops trusting
         the other forty. It sits UNDER the name now rather than beside it, where it cannot be
         mistaken for the switch's label. */
      /* The worst health in the group. Bloomberg is three feeds behind one row, and a row that
         reported only the first one would say nothing while a desk was failing. */
      const hs = s.feeds.map((f) => state.health.get(f.id)).filter(Boolean);
      const h = hs.find((x) => x.err) || hs.sort((a, b) => (a.newest ?? 0) - (b.newest ?? 0))[0];
      if (!s.polled) {
        const why = el('span', 'nw-srcwhy', 'not polled by this install');
        if (s.note) why.title = s.note;
        name.appendChild(why);
      } else if (h?.err) {
        const bad = el('span', 'nw-srcwhy bad', h.err);
        bad.title = h.err;
        name.appendChild(bad);
      } else if (h?.newest && Date.now() - h.newest > 36 * 3600_000) {
        name.appendChild(el('span', 'nw-srcwhy warn', `quiet for ${Math.round((Date.now() - h.newest) / 3600_000)}h`));
      }
      row.appendChild(name);

      /* A source the install is not polling has nothing to switch: showing a live control over a
         source that cannot produce a row is the same lie in the other direction. */
      if (s.polled) {
        /* ON unless every feed behind it is off, so a group half-muted by an older build still
           reads as on - which is true, since it is still filing. */
        const live = s.feeds.filter((f) => f.polled);
        const on = live.some((f) => !state.muted.has(f.id));
        const sw = toggle(on, (v) => {
          for (const f of live) { if (v) state.muted.delete(f.id); else state.muted.add(f.id); }
          write(K.muted, [...state.muted]);
          paintSettings();
          refilter();
        }, s.label);
        row.appendChild(sw);
        /* THE ROW IS THE TARGET, not the 34x18 switch at the end of it.
         *
         * On a phone that switch is eighteen points tall - less than half the floor - and it is
         * one of twenty in a list somebody is trying to mute a source from while walking. The
         * pattern is the settings dialog's own: the row forwards to its control, so the whole
         * line including the name and the health note is pressable, and the switch stays exactly
         * where it was for anyone aiming at it. */
        row.classList.add('opens');
        row.addEventListener('click', (ev) => {
          if (ev.target.closest('.nw-switch')) return;   // it pressed itself
          sw.click();
        });
      } else {
        row.appendChild(el('span', 'nw-srcoff', 'off'));
      }
      list.appendChild(row);
    }
    into.appendChild(list);

    if (dark.length) {
      const more = el('button', 'nw-plink nw-srcmore',
        state.showDark
          ? `Hide the ${dark.length} this install does not poll`
          : `Show ${dark.length} more this install does not poll`);
      more.type = 'button';
      more.addEventListener('click', () => {
        state.showDark = !state.showDark;
        paintSettings();
      });
      into.appendChild(more);
    }
  }

  function paintSettings() {
    const keepScroll = setPanel.scrollTop;
    setPanel.textContent = '';

    setPanel.appendChild(el('div', 'nw-pgroup', 'Feed'));
    sectionFeed(setPanel);
    setPanel.appendChild(panelRow('Market pills', segmented(
      [['sym', 'Symbol only'], ['both', 'Price and %'], ['pct', '% only'], ['price', 'Price only']],
      state.pillMode,
      (v) => { state.pillMode = v; write(K.pillMode, v); paintSettings(); paintPills(); },
    )));
    setPanel.appendChild(panelRow('Time', segmented(
      [['relative', 'Age'], ['absolute', 'Clock']],
      state.timeMode,
      (v) => { state.timeMode = v; write(K.timeMode, v); paintSettings(); tickAges(); },
    )));
    setPanel.appendChild(panelRow('Rows', segmented(
      [['comfortable', 'Comfortable'], ['compact', 'Compact']],
      state.density,
      (v) => { state.density = v; write(K.density, v); root.dataset.density = v; paintSettings(); },
    )));

    setPanel.appendChild(el('div', 'nw-pgroup', 'Keyword triggers'));
    setPanel.appendChild(el('div', 'nw-pnote',
      'A headline matching one of these is marked in the feed. Every word must appear; start a word '
      + 'with a minus to veto it, the same as the search box.'));
    const list = el('div', 'nw-trigs');
    state.triggers.forEach((t, i) => {
      const row = el('div', 'nw-trig');
      const input = el('input', 'nw-triginput');
      input.type = 'text';
      input.value = t.words || '';
      input.placeholder = 'opec -opinion';
      input.setAttribute('aria-label', 'Keyword trigger');
      input.addEventListener('change', () => {
        state.triggers[i].words = input.value.trim();
        write(K.triggers, state.triggers);
        repaint();
      });
      row.appendChild(input);
      const del = el('button', 'nw-trigx');
      del.type = 'button';
      del.title = 'Remove this alert';
      del.setAttribute('aria-label', 'Remove this alert');
      del.appendChild(lucide('trash', 12));
      del.addEventListener('click', () => {
        state.triggers.splice(i, 1);
        write(K.triggers, state.triggers);
        paintSettings();
        repaint();
      });
      row.appendChild(del);
      list.appendChild(row);
    });
    setPanel.appendChild(list);
    const addBtn = el('button', 'nw-plink', 'Add an alert');
    addBtn.type = 'button';
    addBtn.addEventListener('click', () => {
      state.triggers.push({ words: '' });
      write(K.triggers, state.triggers);
      paintSettings();
      const inputs = setPanel.querySelectorAll('.nw-triginput');
      inputs[inputs.length - 1]?.focus();
    });
    setPanel.appendChild(addBtn);
    setPanel.appendChild(panelRow('Sound on an alert', toggle(state.sound, (v) => {
      state.sound = v;
      write(K.sound, v);
      paintSettings();
      if (v) blip();
    }, 'Sound on an alert')));

    sectionSources(setPanel);

    /* EVERY CHANGE IN HERE REBUILDS THE WHOLE PANEL, and the source list is long: without this,
       muting the fortieth source threw the reader back to the top of the panel to find it again. */
    setPanel.scrollTop = keepScroll;
  }

  gearBtn.addEventListener('click', () => {
    paintSettings();
    setPanel.hidden = !setPanel.hidden;
    gearBtn.classList.toggle('open', !setPanel.hidden);
    if (!setPanel.hidden) setPanel.scrollTop = 0;
  });

  state.onDoc = (ev) => {
    if (head.contains(ev.target) || setPanel.contains(ev.target)) return;
    setPanel.hidden = true;
    gearBtn.classList.remove('open');
  };
  document.addEventListener('pointerdown', state.onDoc, true);

  /* ------------------------------------------------------------- searching */
  let searchTimer = null;
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = search.value.trim();
      refilter();
    }, 160);
  });
  search.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      search.value = '';
      state.q = '';
      repaint();
      search.blur();
    }
  });

  /* ------------------------------------------------------------- keyboard
   *
   * j and k rather than the arrows, because the arrows belong to the chart in every other panel
   * of this application and a reader with a feed open beside one should not have to think about
   * which surface has focus. Enter opens, slash searches, Escape leaves. */
  state.onKey = (ev) => {
    if (!root.isConnected) return;
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const rows = [...stack.querySelectorAll('.nw-row')];
    if (ev.key === '/') { ev.preventDefault(); search.focus(); return; }
    if (ev.key === 'j' || ev.key === 'k') {
      if (!rows.length) return;
      ev.preventDefault();
      state.sel = Math.max(0, Math.min(rows.length - 1, state.sel + (ev.key === 'j' ? 1 : -1)));
      for (const r of rows) r.classList.remove('sel');
      const node = rows[state.sel];
      node.classList.add('sel');
      node.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (ev.key === 'Enter' && state.sel >= 0 && rows[state.sel]) {
      const n = state.rows.find((x) => x.id === rows[state.sel].dataset.id);
      if (n) openStory(n);
    }
  };
  document.addEventListener('keydown', state.onKey);

  /* ---------------------------------------------------------------- the wire */
  /* THE FIRST BATCH IS THE SEED, NOT NEWS. The stream opens by writing the last hundred and fifty
     stories down the same channel it later writes arrivals on, and treating those as arrivals
     flashed the whole screen as new the moment a panel opened - fifty highlighted rows announcing
     headlines from four hours ago. Everything after the first message is genuinely live.

     Per CONNECTION, not per mount: a stream that is reopened seeds itself again, and a reconnect
     that slid a hundred and fifty rows in one at a time would be the same bug by another road. */
  let seeded = false;
  function wireStream(es) {
    es.addEventListener('sources', (ev) => {
      let list = [];
      try { list = JSON.parse(ev.data); } catch { return; }
      for (const s of list) state.sources.set(s.id, s);
      const on = list.filter((s) => s.polled).length;
      status.textContent = `${on} sources`;
      dot.classList.add('on');
      paintSettings();
      repaint();
    });
    es.onmessage = (ev) => {
      let batch;
      try { batch = JSON.parse(ev.data); } catch { return; }
      add(batch, { live: seeded });
      seeded = true;
    };
    es.onerror = () => {
      status.textContent = 'reconnecting';
      dot.classList.remove('on');
    };
  }
  function openStream() {
    seeded = false;
    const es = new EventSource(`/api/news?limit=${SEED}`);
    state.src = es;
    wireStream(es);
  }
  openStream();

  /* COMING BACK TO A FEED THAT WAS LEFT OPEN.
   *
   * "I don't see the SpaceX one that just came out - I only see the fifteen minute old one."
   *
   * A phone suspends a tab it is not showing, and a suspended EventSource does not always die
   * loudly: the socket is frozen rather than closed, `onerror` never fires, `readyState` still
   * reads OPEN, and the page goes on believing it is connected while nothing arrives. Whatever was
   * filed meanwhile is simply missing, and the feed looks like the wires went quiet.
   *
   * So the moment this page is looked at again it stops trusting the connection and asks. The
   * archive's newest page is one request, and `add` is keyed by id, so anything already held is
   * ignored and only the gap lands - as a BACKFILL rather than as live arrivals, because a quarter
   * of an hour of news sliding in with the arrival animation is not new, it is a catch-up wearing
   * the clothes of one.
   *
   * The stream is reopened only when it has genuinely closed. One that is merely stale recovers on
   * its own once the tab is awake, and closing a healthy one would throw away its seed and ask for
   * a hundred and fifty rows to learn nothing. */
  const catchUp = async () => {
    if (document.visibilityState !== 'visible') return;
    if (state.src && state.src.readyState === EventSource.CLOSED) {
      openStream();          // a fresh stream seeds itself, which is the same catch-up by another road
      return;
    }
    try {
      const q = new URLSearchParams({ limit: String(PAGE) });
      if (state.cats.size) q.set('cats', [...state.cats].join(','));
      if (state.sym) q.set('syms', state.sym);
      if (state.tradeable) q.set('tradeable', '1');
      if (state.q) q.set('q', state.q);
      const res = await fetch(`/api/news/history?${q}`);
      const j = await res.json();
      const got = Array.isArray(j.news) ? j.news : [];
      if (got.length) add(got, { live: false });
    } catch { /* offline, or the box is restarting - the stream says so itself */ }
  };
  state.onVis = () => { if (document.visibilityState === 'visible') void catchUp(); };
  document.addEventListener('visibilitychange', state.onVis);
  /* A desktop window that was behind another one is the same problem without the suspension. */
  addEventListener('focus', state.onVis);

  /* The health line behind the source list. Read once on open and then only while the panel is
     visible, because it is the answer to "is this source dead" and nobody asks that continuously. */
  const loadHealth = async () => {
    try {
      const res = await fetch('/api/news/sources');
      const j = await res.json();
      for (const s of j.sources || []) state.sources.set(s.id, s);
      for (const h of j.health || []) state.health.set(h.id, h);
      if (Array.isArray(j.logos) && j.logos.length) {
        state.logos = new Set(j.logos);
        paintPills();
      }
      /* Which days the calendar may offer. Sorted at the server, and taken as given. */
      if (Array.isArray(j.days)) state.days = j.days;
      if (!setPanel.hidden) paintSettings();
    } catch { /* the names still come down the stream */ }
  };
  void loadHealth();

  paintChips();
  paintTools();
  paintSymBar();
  repaint();
  void fill();

  /* ONCE A SECOND, and it costs almost nothing: tickAges writes text into the time cells that are
     already on screen and touches nothing else - no rebuild, no layout of the list, no repaint of a
     row. Fifteen seconds was right when the newest row said "now" for the first minute; it is wrong
     the moment that row counts in seconds, because the number would sit still for fifteen of them.

     The rows that are NOT counting seconds are unchanged by the extra passes: writing "3h ago" over
     "3h ago" is a no-op the browser does not repaint. */
  state.ticker = setInterval(tickAges, 1000);
  state.quoteTimer = setInterval(() => { void refreshQuotes(); }, QUOTE_MS);
  const healthTimer = setInterval(() => { if (!setPanel.hidden) void loadHealth(); }, 30_000);

  inst = {
    destroy() {
      live.delete(inst);
      try { state.src?.close(); } catch { /* already gone */ }
      clearInterval(state.ticker);
      clearInterval(state.quoteTimer);
      clearInterval(healthTimer);
      clearTimeout(searchTimer);
      document.removeEventListener('pointerdown', state.onDoc, true);
      document.removeEventListener('keydown', state.onKey);
      document.removeEventListener('visibilitychange', state.onVis);
      removeEventListener('focus', state.onVis);
      root.remove();
    },
  };
  live.add(inst);
  return inst;
}

/* ONE NEWS WINDOW, and reopening focuses it rather than stacking another.
 *
 * The window frame owns the geometry - lib/window.js saves it per id, so where he drags it and how
 * big he makes it survives a reload without this file knowing anything about pixels.
 *
 * `windowed` is what stops the copy inside the window offering to open a window: the same view
 * renders in both places and only its host differs. */
const NEWS_WIN_ID = 'news';

export function openNewsWindow(handlers = {}) {
  if (isOpen(NEWS_WIN_ID)) { focusWindow(NEWS_WIN_ID); return; }
  const body = el('div', 'nw-winbody');
  let inner = null;
  const rec = openWindow({
    id: NEWS_WIN_ID,
    title: 'News',
    body,
    /* Wide enough for the header to hold everything it has: the category chips are 240px, the
       search field 200, the tools 60, and the source count the rest. At 520 the chips strip was
       172px holding 240 and three of the five categories were scrolled out of sight - a filter
       nobody can see is a filter nobody uses. He can still drag it narrower, which is what the
       fade on the strip is for. */
    w: 660,
    h: 760,
    side: 'right',
    onClose: () => { inner?.destroy(); inner = null; },
  });
  /* The frame is generic and this feed is not: `.nw-root` is `position: absolute; inset: 0`, so it
     needs a host with a height and a position to resolve against, and a plain div inside a
     scrolling body has neither. Marked here rather than styled by `:has`, so the rule reads as
     what it is. See `.win.news-win` in news.css. */
  rec.node.classList.add('news-win');
  /* Everything the host view could do, minus the two that make no sense in a frame that has its
     own title bar and its own close. */
  inner = renderNews(body, { ...handlers, onBack: null, windowed: true });
}
