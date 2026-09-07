/* FLOWS: the liquidation feed, as its own view.
 *
 * A chart answers "what is this instrument doing". This answers the other question a desk keeps a
 * second screen for: what is getting FORCED out, anywhere, right now.
 *
 * It is built as a CHAT LOG, not a table, because that is the thing people already read this data
 * in and the reading habit is the product. Newest at the BOTTOM, older above, scroll up to walk
 * backwards through the day - and the scroll sticks to the bottom while you are at the bottom, so
 * a feed you are watching never scrolls itself out from under you, and a feed you have scrolled
 * back into holds still while prints keep arriving behind your back. Days are separated the way a
 * chat separates them.
 *
 * SIZE IS THE ONLY THING PAINTED, and it is painted continuously. There were emoji markers here -
 * up to three per row, copied from Hyperdash - and the owner removed them after putting Coinglass's
 * real-time feed beside ours: a pale wash for a small print, a saturated band for a big one, and
 * nothing else. Three arguments, all of them right. Emoji are the loudest AI tell a trading tool
 * can wear. They render as tofu boxes wherever colour-emoji coverage is missing, which reads as a
 * broken font rather than as a marker. And a three-step staircase flattens a quantity that is
 * genuinely smooth - $180K and $900K both came out "very large" and drew identically.
 *
 * The ramp is in flows-format.js, log-scaled so every doubling of size costs the same amount of
 * ink. At the top of it a print is a WHALE, and a whale row is not merely the brightest row: it
 * carries a backdrop behind its text, which is the one place in this feed where something moves.
 * A million-dollar liquidation happens a handful of times a day and should stop the eye dead.
 *
 * SCROLLBACK IS REAL. Reaching the top pulls the next page out of the recorded archive
 * (/api/flows/history), so the history goes back as far as the recorder has been running rather
 * than as far as this tab has been open.
 *
 * It replaces the page rather than floating over it, the same as the Web directory, so a panel can
 * BE the feed - split the window and you have a chart beside a live flow, which is the layout this
 * exists for.
 *
 * The data is HYPERLIQUID (/api/flows), and the reason is identity. Bybit publishes a liquidation
 * topic that says a long was closed and never whose; Hyperliquid publishes no liquidation stream at
 * all, but every fill carries the account it belonged to - so a row here names the wallet and can
 * be clicked through to it. That is the difference between a row you read and a row you follow.
 *
 * This header used to say Hyperliquid publishes no liquidation feed, full stop. It was wrong, it
 * shipped, and Gustav caught it by reading one. What is true is narrower: no STREAM. See
 * src/live/hlLiq.ts for how the events are derived, and for the three dead ends that look like
 * answers.
 */

import { lucide } from './icons.js';
import { listState } from './list-states.js';
import { money, priceText, heatOf, weightOf } from './flows-format.js';
import { hasArt, wantArt, retryArt, artUrl, forgetArt, onArt } from './logo-cache.js';

/* Deep enough that a full day of majors fits without paging twice, bounded so a tab left open
   overnight does not grow without limit. Trimming only ever happens at the OLD end, and only
   while the reader is at the bottom - see add(). */
const KEEP = 4000;
const PAGE = 250;
const HISTORY_DAYS = 7;

const MIN_KEY = 'orderflow.flows.min.v2';
const COINS_KEY = 'orderflow.flows.coins.v1';

/* $50K is the floor because it is the floor the channel this copies uses: across fifty-eight
   consecutive prints from Hyperdash's flow, nothing under fifty thousand dollars was published,
   and the weight tiers below sit where that sample's own breaks fall. */
const DEFAULT_MIN = 50_000;

/* THE ARCHIVE IS A RECORD; THE FEED IS A RULE, and they are allowed to disagree.

   TWAP announcements were recorded from a $250K floor before the reference channel's own floor was
   measured at $10M, and those rows are on disk forever - so scrolling back showed exactly the wall
   of half-million-dollar orders the live feed had just stopped printing. The recording stays
   honest and the feed applies today's rule to all of it.

   Module scope, not the mount's: it is a constant of the product rather than of one panel, and the
   filter that reads it is declared two hundred lines above where it used to sit. Kept in step with
   src/live/hlTwap.ts by tools/verify-flows-filters.mjs. */
const TWAP_MIN = 10_000_000;
/* NO "ANY". A liquidation feed with no floor is a tape of dust: CASHCAT prints forty forced exits
   an hour at eight hundred dollars each - real, and they bury the ones that move a market. The
   reference channel's own floor is fifty thousand and it has never published below it (see
   verify:flowsfilters, measured). Ten thousand is the lowest this offers, and a stored zero from
   the build that had one is lifted to the default rather than kept. */
const MIN_STEPS = [10_000, 25_000, 50_000, 100_000, 250_000, 1_000_000];

/* NO CASCADE SUMMARY, and it was removed rather than never built.
 *
 * The line was the reference channel's own device, on their own measured rule: two qualifying
 * prints inside a minute, a hundred thousand dollars between them, legs biggest first. It read
 * correctly and it was still wrong for this window. A tape is rows. A line that interrupts the
 * rows to restate the four above it as a total is a second voice in a surface that has one job,
 * and in a real cascade - twenty prints in the same minute - it fired again and again down the
 * feed, so the thing it was summarising was the thing it kept cutting in half.
 *
 * Nothing was lost with it. A cascade IS the run of rows, one under the other, all carrying the
 * same minute and each painted by its own size: that is what a cascade looks like on a tape, and
 * it is legible from across the room without a sentence explaining it.
 *
 * If the total ever earns its place it belongs BESIDE the feed - a figure in the header - not
 * inside the column it is counting. */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};


const hhmm = (ts) => {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

const dayOf = (ts) => new Date(ts).toISOString().slice(0, 10);

/** "Today", "Yesterday", then the date - a chat's own way of saying when. */
const dayLabel = (day) => {
  const today = dayOf(Date.now());
  if (day === today) return 'Today';
  if (day === dayOf(Date.now() - 86_400_000)) return 'Yesterday';
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

/** Strip the quote so the row says ZEC, not ZECUSDT - the coin is the subject of the sentence. */
const coinOf = (symbol) => String(symbol || '').replace(/(USDT|USDC|USD|PERP)$/, '') || symbol;

/* Bybit lists BTC twice - BTCUSDT is the linear perp, BTCUSD the coin-margined inverse - and both
 * strip to "BTC", so a plain coin label printed two identical buttons side by side in the filter
 * and two identical names in the feed. Where a coin collapses from more than one symbol the quote
 * is named; where it does not, it stays the bare coin, because "BTC USDT" everywhere would be
 * noise for the sake of two rows. */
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

/* A print has no id of its own, so it is keyed on the four things that make it that print. Two
   liquidations of the same size at the same price in the same millisecond on the same side are
   indistinguishable in the feed anyway - and the alternative is what this fixes: the server seeds
   a joiner from the recorded buffer AND each room replays its own buffer to a new listener, so
   every row arrived twice. Deduping at the door is robust to both, to a reconnect replaying the
   overlap, and to a history page overlapping what is already on screen. */
/* WHAT MAKES TWO ROWS THE SAME PRINT.
 *
 * Deliberately NOT the price. A liquidation reaches this feed by two routes - the live stream and
 * the recorded scrollback - and a float that has been through a rounding step on one path and not
 * the other is a different string on each, so the same event arrived twice with 0.2142744 and
 * 0.214274 and the reader saw a double feed. The source of that is fixed (see normaliseLegacyPrice
 * in src/live/hlLiq.ts), and identity should not have depended on a value that can be re-derived
 * anyway.
 *
 * What is left is enough on its own: one wallet, one coin, one side, one size, one millisecond. */
const keyOf = (p) => `${p.ts}|${p.symbol ?? p.coin}|${p.address ?? ''}|${p.side}|${p.size}`;

/** Hyperliquid rows name their coin directly; Bybit rows carry an exchange symbol. */
const marketOf = (p) => p.coin ?? p.symbol ?? '';

/* THE NAME THE ROW'S ART IS FILED UNDER, which is not always the name the row prints.
 *
 * A Bybit symbol carries its quote (ZECUSDT is ZEC's mark), and a Hyperliquid builder-dex market
 * carries its namespace - `xyz:SOXL` is a stock, not a coin called SOXL, and the two must not
 * share a file. The server keeps the same rule; see cleanBase in src/server/logos.ts. */
const artKey = (p) => {
  const m = String(marketOf(p) || '').toUpperCase();
  if (!m) return '';
  return m.includes(':') ? m : String(coinOf(m)).toUpperCase();
};
const shortAddr = (a) => (typeof a === 'string' && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a || '');

/* ONE FEED PER MOUNT, not one per module.
 *
 * This kept its state in a module-level `state`, which is fine while a view owns a whole tab and
 * fatal the moment two can exist: the split grid is meant to hold a chart beside a feed, or three
 * feeds at once, and a second mount would have silently taken the first one's socket, scroll
 * position and filters. The state lives in the mount's closure now; the module only keeps a set of
 * what is live so a caller with no handle can still shut everything down.
 */
const live = new Set();

/** Close every mounted feed. The per-mount `destroy()` is the precise one; this is the sweep. */
export function closeFlows() {
  for (const inst of [...live]) inst.destroy();
}

const loadMin = () => {
  try {
    const raw = localStorage.getItem(MIN_KEY);
    if (raw == null) return DEFAULT_MIN;
    const v = Number(raw);
    return MIN_STEPS.includes(v) ? v : DEFAULT_MIN;
  } catch { return DEFAULT_MIN; }
};

const KINDS_KEY = 'orderflow.flows.kinds.v1';

/* WHAT THIS FEED CARRIES, in the order a reader ranks it.
 *
 * It is called Liquidations because that is what people come here for, and it carries four things
 * because the reference channel does and because the other three are the same question at
 * different distances: a position about to be forced out, a position being forced out, an order
 * announcing that somebody intends to buy for the next two hours, and somebody choosing to close
 * for a large profit. Any of them can be switched off; the name of the window is the thing it is
 * FOR, not an inventory of what is in it. */
const KIND_ORDER = ['liq', 'imminent', 'twap', 'surge', 'deposit', 'stake', 'close'];
/* ONE KIND BY DEFAULT, AND IT IS THE ONE ON THE DOOR.
 *
 * "Just the liquidations by default, in settings so you can add the realized and other things like
 * TWAP, realized, or those other ones."
 *
 * It was three - liquidations, imminent warnings and TWAPs - and three is already a feed answering
 * more than one question. A window called Liquidations opens on liquidations; everything else this
 * recording carries is one switch away in the filter panel, with a live count beside it, and stays
 * on once it is turned on.
 *
 * OFF IS A BETTER DEFAULT THAN GONE. All six kinds are still built, still recorded and still
 * switches - what changed is only what a fresh install, and a reader who has never touched the
 * panel, sees first. What the header calls "changed" is measured against THIS, not against
 * everything being on: a default that reports itself as a modification teaches a reader to ignore
 * the one place the chrome has to say the feed is narrowed. */
const DEFAULT_KINDS = ['liq'];
const kindsAreDefault = (set) => set.size === DEFAULT_KINDS.length && DEFAULT_KINDS.every((k) => set.has(k));
const KIND_LABEL = {
  liq: 'Liquidations', imminent: 'Imminent', twap: 'TWAPs', surge: 'Volume surges',
  deposit: 'Deposits', stake: 'Staking', close: 'Large closes',
};
/* A row with no kind is a liquidation - the recording carried none before the other three existed,
   and a day of scrollback should not become uncategorised because the schema grew. */
const kindOf = (p) => (KIND_ORDER.includes(p?.kind) ? p.kind : 'liq');

/* THE MARKET A ROW BELONGS TO, FOR THE PURPOSE OF THE MARKET CHIPS, and a deposit belongs to none.
   Its coin is USDC - the money, not a thing traded - and the chip rail is built from whatever the
   rows have named, so without this a deposit puts "USDC" in the filter beside BTC. The live path
   and the scrollback both grow that rail, and they had drifted: only one of them knew. */
const marketFor = (p) => (kindOf(p) === 'deposit' ? '' : marketOf(p));

/* The scale's own labels, which are not the same thing as the sizes in the feed. A column of
   notionals is read down and needs its cents ($53.20K beside $53.24K); a filter step is read once
   and needs to be short enough that seven of them fit one track. */
const stepLabel = (v) => (v >= 1e6 ? `${v / 1e6}M` : `${v / 1e3}K`);
/* LIQUIDATIONS ONLY, by default.
 *
 * The feed carries large voluntary closes too - the reference channel publishes both - and the
 * owner's read of it was immediate: a column that mixes forced exits with somebody deciding to
 * take profit is answering two questions at once, and only one of them is why anyone opens a
 * liquidation feed. Closes stay a switch rather than a deletion: they are real events, cheap to
 * carry, and off is a better default than gone. */
/* A NEW KIND HAS TO REACH THE PEOPLE WHO ALREADY USE THIS.
 *
 * The switches are remembered, so anyone who has opened the feed once has a stored set - and a set
 * written before TWAPs existed cannot contain them. Without this, every existing reader would get
 * the feature and never see it: the rows would arrive, the filter would drop them, and the only
 * clue would be a switch they had no reason to look for.
 *
 * One shot, with its own key, and it ADDS rather than resets - somebody who deliberately turned
 * imminent warnings off keeps them off. The pattern is the app's own (see the flowsLiqOnly
 * migration in app.js); it lives here because this key belongs to this view. */
const TWAP_MIGRATION_KEY = 'orderflow.migrated.flowsTwap';
/* AND A DEFAULT THAT NARROWS HAS TO REACH THEM TOO, which is the same argument pointing the other
   way. Deposits and staking were added to every existing set by the two migrations that used to
   live here; leaving them switched on would mean the new default applied to nobody who had ever
   opened the feed - the owner included. So this one SUBTRACTS, once, and after that the switches
   are theirs again: turn deposits back on and they stay on through every later load. */
const QUIET_MIGRATION_KEY = 'orderflow.migrated.flowsQuiet';
const QUIET_KINDS = ['deposit', 'stake', 'close'];
/* AND THE SAME ARGUMENT AGAIN, one step further: the default is liquidations alone now, so the
   readers who already have imminent and TWAP in their stored set - everyone who has opened this
   window - would never see the change. Once, keyed, and after that their switches are theirs. */
const LIQONLY_MIGRATION_KEY = 'orderflow.migrated.flowsLiqOnly';
const LIQONLY_KINDS = ['imminent', 'twap'];
/* A NEW EVENT KIND IS INVISIBLE TO EVERYONE WHO HAS ALREADY USED THE FEED, which is the whole
 * point of remembering their switches and is also a way to ship a feature nobody sees.
 *
 * The stored set is what the reader chose, and it cannot know about a kind that did not exist when
 * they chose it - so a returning reader would open the feed, look for the thing that was just
 * built, and find it switched off. Each new kind gets ONE migration, keyed so it runs once ever:
 * it is added unless they have already made a decision about it, and after that their switches are
 * theirs again.
 */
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

/** The same shape as addKindOnce, for a default that took kinds away rather than adding one. */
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
    /* IMMINENT IS ON BY DEFAULT, where large closes are not - it answers the same question the
       feed is opened for, one step earlier, rather than a different one. A reader who has already
       chosen their switches keeps them; only a fresh install gets the new default. */
    const set = new Set(Array.isArray(raw) && raw.length ? raw : DEFAULT_KINDS);
    const kinds = set.size ? set : new Set(DEFAULT_KINDS);
    addKindOnce(kinds, 'twap', TWAP_MIGRATION_KEY);
    dropKindsOnce(kinds, QUIET_KINDS, QUIET_MIGRATION_KEY);
    return dropKindsOnce(kinds, LIQONLY_KINDS, LIQONLY_MIGRATION_KEY);
  } catch { return new Set(DEFAULT_KINDS); }
};

const loadCoins = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(COINS_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch { return new Set(); }
};

/**
 * Render the feed into a host element that the caller owns (the new-tab page's stage).
 * @param {HTMLElement} host
 * @param {{ onBack?: () => void }} handlers
 */
export function renderFlows(host, handlers = {}) {
  /* Declared before the chrome so the Back button can release exactly this mount. */
  let inst = null;
  const root = el('div', 'fl-root');

  /* ---- head ---- */
  /* `panel-head` marks this as the panel's title bar: when the view is a cell in the shell's
     grid it boots bare, with no tab strip, so its header is the handle someone drags to move
     it. One class, so the page arms whichever view it mounted - see armPanelHandle. */
  const head = el('div', 'fl-head panel-head');
  if (handlers.onBack) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    /* THIS mount, not every mount. Back used to call the module-wide close, which was the
       same thing while only one could exist and would shut every other cell's view in a
       grid. */
    back.addEventListener('click', () => { inst?.destroy(); handlers.onBack(); });
    head.appendChild(back);
  }
  const title = el('div', 'fl-title');
  const hmark = el('img', 'fl-venue-lg');
  hmark.src = '/hl-mark.png';
  hmark.alt = 'Hyperliquid';
  hmark.width = 16;
  hmark.height = 16;
  title.appendChild(hmark);
  title.appendChild(el('span', 'fl-name', 'Liquidations'));
  const status = el('span', 'fl-status', 'connecting');
  title.appendChild(status);
  head.appendChild(title);

  /* The filter is one button that opens one panel, top right. Two controls live in it - how big,
     and which coins - because those are the two questions a reader of this feed actually has, and
     a third would turn a feed into a query builder. */
  const filterWrap = el('div', 'fl-filter');
  const filterBtn = el('button', 'ctl fl-fbtn');
  filterBtn.type = 'button';
  filterBtn.appendChild(lucide('sliders', 13));
  const filterLabel = el('span', 'fl-fbtn-label');
  filterBtn.appendChild(filterLabel);
  filterWrap.appendChild(filterBtn);
  const panel = el('div', 'fl-panel');
  panel.hidden = true;
  filterWrap.appendChild(panel);
  head.appendChild(filterWrap);
  root.appendChild(head);

  /* ---- list ---- */
  const scroller = el('div', 'fl-list');
  /* COLUMN HEADINGS, which this feed never had. It is the reference terminal's own grammar -
     uppercase, letter-spaced, dim - and it is what lets the rows drop the punctuation they were
     using to explain themselves. Built from .fl-row so a heading physically cannot drift from the
     column beneath it, and a sibling of the stack rather than a child, because repaint() empties
     the stack and a heading is not part of what is being repainted. */
  const colhead = el('div', 'fl-row fl-colhead');
  for (const [label, cls] of [['', ''], ['Market', ''], ['Event', ''], ['Size', 'r'],
    ['Price', 'r'], ['Wallet', 'r'], ['Time', 'r']]) {
    colhead.appendChild(el('span', cls, label));
  }
  scroller.appendChild(colhead);
  const stack = el('div', 'fl-stack');
  const older = el('div', 'fl-older', '');
  stack.appendChild(older);
  scroller.appendChild(stack);
  root.appendChild(scroller);

  const empty = listState({ icon: 'clock', message: 'Waiting for the next liquidation.' });
  stack.appendChild(empty);

  /* The pill only exists while you are scrolled away from now. It is how a chat tells you the
     conversation moved on without yanking your view to it. */
  const jump = el('button', 'fl-jump');
  jump.type = 'button';
  jump.hidden = true;
  jump.appendChild(lucide('chevronDown', 13));
  const jumpLabel = el('span', null, 'Latest');
  jump.appendChild(jumpLabel);
  root.appendChild(jump);

  host.appendChild(root);

  const state = {
    host, rows: [], seen: new Set(), scroller, stack, empty, src: null,
    min: loadMin(), coins: loadCoins(), kinds: loadKinds(), symbols: [], labels: new Map(), unseen: 0,
    stuck: true, loading: false, exhausted: false, oldest: null, onDoc: null, painted: false,
    lastStamp: '',
    /* Which assets have art is remembered page-wide and across reloads; see lib/logo-cache.js. */
    logoTimer: null, offArt: null, dead: false,
  };

  /* ---- filter panel ----
   *
   * REBUILT AS THREE ANSWERS, not three heaps of chips. What was here was a column of uppercase
   * labels over wrapping chip fields with an explanatory paragraph under it, which is the shape
   * every generated settings panel has: it names each group and says nothing about the feed it is
   * filtering.
   *
   * It reads as the three questions a person actually asks of this window - how big, what kind,
   * which market - and each is answered in the idiom that fits it. The size is ONE welded control,
   * because the choices are a scale and only one can be true. The kinds are ROWS carrying live
   * counts, because the useful thing to know before switching one off is how much of the feed it
   * is. The markets are chips ordered by what has actually printed, behind a search box once there
   * are more than a screenful, because forty alphabetical chips is a wall.
   *
   * The vocabulary is the news feed's, deliberately - segment, row-with-a-count, chip - so the two
   * feeds in this product read as one instrument rather than two designs.
   */
  const minRow = el('div', 'fl-prow');
  minRow.appendChild(el('div', 'fl-plabel', 'Minimum'));
  const minSeg = el('div', 'fl-seg');
  minRow.appendChild(minSeg);
  panel.appendChild(minRow);

  /* The kinds share one feed and answer different questions, so any of them can be turned off:
     forced exits, positions about to become forced exits, announced accumulation, and somebody
     choosing to take a large profit. */
  const kindRow = el('div', 'fl-prow');
  kindRow.appendChild(el('div', 'fl-plabel', 'Events'));
  const kindList = el('div', 'fl-kinds');
  kindRow.appendChild(kindList);
  panel.appendChild(kindRow);

  const coinRow = el('div', 'fl-prow');
  const coinHead = el('div', 'fl-phead');
  coinHead.appendChild(el('div', 'fl-plabel', 'Markets'));
  const coinAll = el('button', 'fl-plink');
  coinAll.type = 'button';
  coinAll.textContent = 'All';
  coinHead.appendChild(coinAll);
  coinRow.appendChild(coinHead);
  /* The search only exists once it is needed. A box over eight chips is chrome; a box over forty
     is the difference between finding ZEC and scanning for it. */
  const coinFind = el('input', 'fl-find');
  coinFind.type = 'text';
  coinFind.placeholder = 'Find a market';
  coinFind.spellcheck = false;
  coinFind.hidden = true;
  coinRow.appendChild(coinFind);
  const coinWrap = el('div', 'fl-coins');
  coinRow.appendChild(coinWrap);
  panel.appendChild(coinRow);

  const nameOf = (sym) => state.labels.get(sym) || coinOf(sym);

  /* What the button says while the panel is shut, and it says what was CHANGED rather than
     everything that is set: a reader who has narrowed the feed needs to see that from the header,
     and one who has not should not be reading a settings summary. */
  const paintFilterBtn = () => {
    const n = state.coins.size;
    const kindsOff = !kindsAreDefault(state.kinds);
    const parts = [];
    if (state.min !== DEFAULT_MIN) parts.push(`$${stepLabel(state.min)}`);
    if (n) parts.push(n === 1 ? nameOf([...state.coins][0]) : `${n} markets`);
    if (kindsOff) parts.push(`${state.kinds.size} of ${KIND_ORDER.length} events`);
    /* Nothing changed: it states the floor, which is the one number a reader needs to know is in
       force without opening anything. */
    filterLabel.textContent = parts.length ? parts.join(' \u00b7 ') : `$${stepLabel(state.min)}`;
    filterBtn.classList.toggle('on', parts.length > 0);
  };

  /* Sizes are a SCALE: one welded control with one answer lit. They read as steps because they sit
     in a single track, where seven separate buttons wrapped into two ragged rows. */
  const paintSteps = () => {
    minSeg.textContent = '';
    for (const v of MIN_STEPS) {
      const b = el('button', `fl-segbtn${v === state.min ? ' on' : ''}`, stepLabel(v));
      b.type = 'button';
      b.title = v ? `${money(v)} and above` : 'Every print';
      b.addEventListener('click', () => {
        state.min = v;
        try { localStorage.setItem(MIN_KEY, String(v)); } catch { /* session only */ }
        paintSteps();
        paintFilterBtn();
        repaint(true);
        void fill();
      });
      minSeg.appendChild(b);
    }
  };

  /* HOW MUCH OF THE FEED EACH KIND IS, counted from the rows actually held rather than declared.
     A switch you are about to throw should say what throwing it will cost. */
  /* EVERYTHING THE FEED FILTERS ON EXCEPT WHICH KINDS ARE ON, in one place.

     The counts beside the switches used to carry their own copy of this rule, and a copy drifts:
     it did not know about the TWAP floor, so the switch read "TWAPs 13" for thirteen rows the feed
     would not show; and its tally was a literal object of four kinds, so a deposit fell through
     `n[k] != null` and the Deposits switch never counted one. A number beside a control has to be
     the number that control produces. */
  const passesExceptKind = (p) => p.usd >= state.min
    && !(kindOf(p) === 'twap' && p.usd < TWAP_MIN)
    && (!state.coins.size || kindOf(p) === 'deposit' || state.coins.has(marketOf(p)));

  const kindCounts = () => {
    const n = Object.fromEntries(KIND_ORDER.map((k) => [k, 0]));
    for (const p of state.rows) {
      const k = kindOf(p);
      if (n[k] != null && passesExceptKind(p)) n[k]++;
    }
    return n;
  };

  /* THE SAME SWITCH THE NEWS PANEL USES, on the same kind of row.
   *
   * "It feels super AI generated - make the buttons clean, like others use and not AI common
   * default selectors." What was here was the generated-settings shape exactly: every option a
   * bordered card in a two-column grid, each with a coloured tick and a count, under a shouted
   * uppercase heading. Three control languages in one 320px panel - a welded segment, a grid of
   * cards, a cloud of pills - none of them the one this product already had.
   *
   * A kind is on or off. That is a switch, and this application has one: news-view.js draws the
   * source list with it, and the row forwards to it so the whole line is the target. Same object
   * here, so the two panels are one system rather than two designs. */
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

  /** One line of the panel: a name, what it is worth, and the control that changes it. */
  const optRow = (label, note, control) => {
    const row = el('div', 'fl-opt');
    row.append(el('span', 'fl-optname', label));
    if (note) row.appendChild(el('span', 'fl-optnote', note));
    row.appendChild(control);
    /* The row is the target, not the 34x18 switch at the end of it - the settings dialog's own
       rule, and the reason this list works with a thumb. */
    row.addEventListener('click', (ev) => {
      if (ev.target.closest('.nw-switch')) return;
      control.click();
    });
    return row;
  };

  const paintKinds = () => {
    kindList.textContent = '';
    const counts = kindCounts();
    for (const k of KIND_ORDER) {
      const on = state.kinds.has(k);
      const flip = () => {
        if (on && state.kinds.size > 1) state.kinds.delete(k);
        else state.kinds.add(k);
        try { localStorage.setItem(KINDS_KEY, JSON.stringify([...state.kinds])); } catch { /* ok */ }
        paintKinds();
        paintFilterBtn();
        repaint(true);
        void fill();
      };
      kindList.appendChild(optRow(KIND_LABEL[k], counts[k] ? String(counts[k]) : '',
        toggle(on, flip, KIND_LABEL[k])));
    }
  };

  /* BUSIEST FIRST. Alphabetical put AAVE at the head of a list whose reader is looking for the
     name that has been printing all morning, and buried it below the fold. */
  const marketOrder = () => {
    const n = new Map();
    for (const p of state.rows) {
      const m = marketOf(p);
      if (m) n.set(m, (n.get(m) ?? 0) + 1);
    }
    return state.symbols.slice().sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || a.localeCompare(b));
  };

  const paintCoins = () => {
    coinWrap.textContent = '';
    coinAll.textContent = state.coins.size ? 'Clear' : 'All';
    coinAll.classList.toggle('on', state.coins.size === 0);
    coinFind.hidden = state.symbols.length <= 12;
    const q = coinFind.value.trim().toUpperCase();
    /* HOW MANY ROWS EACH MARKET IS WORTH, so the list is ordered by what is actually printing and
       each line can say it - the same question the event switches answer. */
    const n = new Map();
    for (const p of state.rows) {
      const m = marketOf(p);
      if (m && passesExceptKind(p) && state.kinds.has(kindOf(p))) n.set(m, (n.get(m) ?? 0) + 1);
    }
    let shown = 0;
    for (const sym of marketOrder()) {
      const label = nameOf(sym);
      /* A market already chosen stays visible whatever is typed, or clearing a filter would mean
         un-typing the search that hid it first. */
      if (q && !label.toUpperCase().includes(q) && !state.coins.has(sym)) continue;
      const on = state.coins.has(sym);
      const flip = () => {
        if (on) state.coins.delete(sym); else state.coins.add(sym);
        try { localStorage.setItem(COINS_KEY, JSON.stringify([...state.coins])); } catch { /* ok */ }
        paintCoins();
        paintFilterBtn();
        repaint(true);
        void fill();
      };
      /* NOTHING IS CAPPED AND NOTHING IS EXPLAINED. The chips stopped at twenty-four and printed
         a sentence about the rest - "30 quieter markets, search to find one" - which is chrome
         apologising for a layout. A list scrolls. */
      coinWrap.appendChild(optRow(label, n.get(sym) ? String(n.get(sym)) : '',
        toggle(on, flip, label)));
      shown++;
    }
    if (!state.symbols.length) coinWrap.appendChild(el('div', 'fl-pnote', 'Waiting for the market list.'));
    else if (!shown) coinWrap.appendChild(el('div', 'fl-pnote', `Nothing matching "${coinFind.value.trim()}".`));
  };

  coinFind.addEventListener('input', () => paintCoins());

  coinAll.addEventListener('click', () => {
    state.coins.clear();
    try { localStorage.setItem(COINS_KEY, '[]'); } catch { /* ok */ }
    paintCoins();
    paintFilterBtn();
    repaint(true);
  });

  filterBtn.addEventListener('click', () => {
    /* The counts are of the feed as it stands NOW, so they are taken when the panel opens rather
       than left at whatever they were when the view was mounted - which, on a fresh tab, is zero
       of everything. */
    if (panel.hidden) { paintKinds(); paintCoins(); }
    panel.hidden = !panel.hidden;
    filterBtn.classList.toggle('open', !panel.hidden);
  });
  state.onDoc = (ev) => {
    if (panel.hidden || filterWrap.contains(ev.target)) return;
    panel.hidden = true;
    filterBtn.classList.remove('open');
  };
  document.addEventListener('pointerdown', state.onDoc, true);

  paintSteps();
  paintKinds();
  paintCoins();
  paintFilterBtn();

  /* ---- the marks ----
   *
   * A row must never fire a request for a picture that does not exist: a column of 404s in the
   * network panel is how a tool starts looking unfinished. So the server is asked which of these
   * assets it HOLDS art for, and only those rows get an image; the ones it does not hold it
   * downloads in the background, which is why this asks again on a slow poll rather than once.
   *
   * THE ANSWER SURVIVES THE TAB. That question used to start from nothing on every mount, so a
   * reload of a feed whose rows are the same eight markets as yesterday drew initials and waited
   * on a round trip to put back pictures it already had on disk. What this install holds art for
   * is now remembered page-wide and across reloads in lib/logo-cache.js, hydrated before the first
   * row exists - so the common case paints art in the FIRST frame with no request at all, and the
   * ask below is only ever about markets this browser has genuinely never seen.
   */
  const LOGO_MS = 20_000;

  const paintArt = (mark) => {
    const key = mark.dataset.art;
    if (!key || mark.classList.contains('art')) return;
    const img = el('img', 'fl-logo');
    img.src = artUrl(key);
    img.alt = '';
    img.decoding = 'async';
    /* Art that fails to decode puts the initials back rather than leaving a hole at the head of
       the row - a broken image is the one thing worse than no image. And the remembered answer is
       corrected, or a stale record would have every mount drawing the same broken image forever. */
    img.addEventListener('error', () => {
      mark.classList.remove('art');
      img.remove();
      forgetArt(key);
    }, { once: true });
    mark.classList.add('art');
    mark.appendChild(img);
  };

  /** Art that arrived after its rows were drawn, put into the rows that are still on screen. */
  const fillArt = () => {
    for (const mark of state.stack.querySelectorAll('.fl-mark:not(.art)')) {
      if (hasArt(mark.dataset.art)) paintArt(mark);
    }
  };

  /* ROWS ARRIVE BY TWO ROUTES AND THE MARKS HAVE TO FOLLOW BOTH.
   *
   * This lived in add(), which is the live socket's path - so a feed opened on a quiet market,
   * where every row on screen came out of the archive through loadOlder(), sat on its initials
   * until the slow poll came round twenty seconds later. Whatever puts rows in the feed asks for
   * their art; the ask is coalesced by the cache, because a page of history lands in a burst and
   * one question covers all of it. */
  const askArt = () => {
    if (state.dead) return;
    const keys = [];
    for (const p of state.rows) {
      const k = artKey(p);
      if (k) keys.push(k);
    }
    wantArt(keys);
  };

  /* The slow poll is the DOWNLOAD queue's clock, not the reader's: it is how art the server was
     still fetching when this tab first asked eventually reaches the rows already on screen. */
  const pollArt = () => {
    if (state.dead) return;
    const keys = [];
    for (const p of state.rows) {
      const k = artKey(p);
      if (k && !hasArt(k)) keys.push(k);
    }
    if (keys.length) retryArt(keys);
  };

  /* ---- one row ----
   *
   * Reads as a sentence: a dot for the side, the coin, what happened to whom, the size and the
   * price it happened at. The dot is GREEN for a short being liquidated - forced buying, price
   * pushed up - and red for a long, which is the convention every flow channel uses and the
   * opposite of what "short = red" would suggest, so it is spelled out in the words as well as in
   * the colour rather than left to the dot alone.
   */
  const rowEl = (p) => {
    const kind = kindOf(p);
    const isClose = kind === 'close';
    /* AN ANNOUNCEMENT, NOT A PRINT. A TWAP has not traded through the price on its row - it is an
       order somebody has told the venue to work over the next hours, and the reference channel
       publishes it for the same reason it publishes an imminent liquidation: it is the only row in
       this feed about something that has not happened yet. Its colour is the direction of the
       intent, which is the plain one - buying is green - where a liquidation's colour is the side
       that got taken out and therefore reads inverted. */
    const isTwap = kind === 'twap';
    /* NOT SOMETHING THAT HAPPENED. An imminent row is a position the map has measured sitting
       within a per cent of being closed out - the reference channel publishes these beside the
       liquidations and they are the more useful half, because a liquidation is news while a
       position about to be liquidated is still tradeable. It must never be mistaken for one, so
       it takes none of the size wash and wears the map's own warning ink instead. */
    const isImminent = kind === 'imminent';
    /* NOT ABOUT A POSITION AT ALL. A deposit is a desk arriving with money, which is the reading
       that comes before any of the others - so it takes no side, no size wash and none of the
       long/short inks the rest of the feed is built on. */
    const isDeposit = kind === 'deposit';
    /* NOT A TRADE EITHER. Staking is HYPE moving between two of one wallet's own balances - the
       supply leaving the market, or a seven-day queue giving it back - so like a deposit it takes
       no side, no size wash and none of the long/short inks. */
    const isStake = kind === 'stake';
    /* NOT ONE EVENT AT ALL. A surge is five minutes of a whole market's volume against the day
       behind it, so it has no wallet, no price and no side of its own - what it has is a
       DIRECTION, which is where the five minutes' buys and sells netted out, and that is what
       the row is painted by. */
    const isSurge = kind === 'surge';
    /* A close is coloured by its RESULT, not by its side. A liquidation's colour says which side
       was forced out; a voluntary exit's only interesting fact is whether it made money. */
    const won = isClose && (p.pnl ?? 0) >= 0;
    const tone = isDeposit || isStake ? 'flat'
      : isClose ? (won ? 'up' : 'down')
        : isTwap || isSurge ? (p.side === 'long' ? 'up' : 'down')
          : (p.side === 'short' ? 'up' : 'down');
    /* A voluntary close is a decision, not an accident, so it never takes the size paint - see the
       `close` rule in panel.css. Its heat is zero and it says so, rather than being tinted and
       then untinted by a later rule. */
    const quiet = isClose || isImminent || isTwap || isDeposit || isStake || isSurge;
    /* A surge's notional is a whole market's five minutes - hundreds of millions - so the size
       ramp, which is built for one account's forced exit, would paint every one of them at full
       strength. It takes no wash, like every other row here that is not a print. */
    const heat = quiet ? 0 : heatOf(p.usd);
    const wt = quiet ? 0 : weightOf(p.usd);
    /* A MILLION DOLLARS IS A DIFFERENT EVENT FROM A QUARTER OF ONE, and for a while they shared a
       class. `whale` used to mean both "the top of the ramp" and "the row that stops being a line
       of a feed" - then the weight steps moved onto the reference channel's own bands, so the
       second treatment started firing at $250K and a screenful of them read as boxes. The bands
       set the INK; a million sets the event. */
    const mega = heat >= 1;
    const row = el('div', `fl-row ${tone}${wt === 2 ? ' whale' : wt === 1 ? ' hot' : ''}${mega ? ' mega' : ''}`
      + `${isClose ? ' close' : ''}${isImminent ? ' imminent' : ''}${isTwap ? ' twap' : ''}`
      + `${isDeposit ? ' deposit' : ''}${isStake ? ' stake' : ''}${isSurge ? ' surge' : ''}`);
    /* THE SIZE, HANDED TO CSS AS A NUMBER. The stylesheet mixes the tint from it, so there is one
       ramp rather than a JavaScript colour string that has to be kept in step with a theme it
       cannot see. Rounded to two places because a custom property that changes in the fourth
       decimal invalidates style for no visible difference. */
    row.style.setProperty('--fl-heat', heat.toFixed(2));
    /* THE WHOLE ROW OPENS THE WALLET. "You should just be able to click the liquidation itself,
       like the tab, the whole thing. If you click one, then it opens the wallet tracker."
       Previously only the six-character address at the right end was a target - a thirty-pixel
       button at the far edge of a row you had already decided you were interested in.
       There is no title on the row any more either. It said "$2.37M - whale", which is the size
       printed in the row and a word for how big it is: a tooltip that repeats what is on screen
       and then floats over the rows underneath while you read down the feed. */
    if (p.address) {
      row.classList.add('opens');
      row.addEventListener('click', () => {
        if (handlers.onWallet) handlers.onWallet(p.address);
      });
    }
    /* THE WHALE'S BACKDROP. Its own element rather than a pseudo, because it holds a background
       IMAGE the owner can swap for a clip of his choosing (--fl-whale-media) and a pseudo cannot
       be given one per side. It is inert to the pointer and carries no text, so a screen reader
       walks straight past it to the sentence. */
    if (mega) {
      const media = el('div', 'fl-media');
      media.setAttribute('aria-hidden', 'true');
      row.appendChild(media);
    }
    /* THE ASSET'S OWN MARK, at the head of the row.
     *
     * "Add logos instead of green or red or yellow or blue - logo on the left side of the ticker."
     *
     * The cell has carried three things now and the third is the right one. It was Hyperliquid's
     * app icon, which said the same thing on every row because every row here is Hyperliquid's.
     * Then it was a 3px bar in the side's colour - which the row already says twice, in the word
     * "Long" and in the leading edge the whole row is painted with - so a fourth ink (amber for
     * imminent, blue for a deposit, violet for staking) was a legend the reader had to learn to
     * read a tape.
     *
     * What the eye actually scans a flow feed for is WHICH MARKET, and a coin is recognised as a
     * mark before its ticker is read. It is also the one fact this column could not carry: BTC,
     * HYPE, SOL and xyz:NVDA are four different alphabets of the same grey capitals.
     *
     * NOTHING IS DRAWN HERE. The art is the venue's own or the coin project's, cached by
     * server/logos.ts, and an asset with no art keeps its initials in a box - which is a real
     * answer rather than a placeholder. The mark appears in place when it arrives; see fillArt. */
    const mark = el('span', 'fl-mark');
    mark.setAttribute('aria-hidden', 'true');
    const art = artKey(p);
    if (art) mark.dataset.art = art;
    mark.appendChild(el('span', 'fl-initials', nameOf(marketOf(p)).replace(/^\w+:/, '').slice(0, 2)));
    row.appendChild(mark);
    if (art && hasArt(art)) paintArt(mark);
    /* No hash and no colon. Those are the reference CHANNEL's grammar, and it is writing sentences
       into a chat window; this is a table with a column headed MARKET and another headed PRICE, so
       the hashtag, the colon and the word "at" are all punctuation pointing at nothing. */
    row.appendChild(el('span', 'fl-coin', nameOf(marketOf(p))));
    /* TWO SPELLINGS OF THE SAME PHRASE, one shown at a time by width.
       Narrow, the track cannot hold "Liquidated Short:" and CSS truncation made it "Liquid" - a
       word that is not the word, on every row. The side is the one thing this cell exists to say,
       so the short form drops the verb and keeps it. Both are in the DOM and neither is a tenth
       grid child, because they live INSIDE the phrase cell. */
    const side = p.side === 'short' ? 'Short' : 'Long';
    /* A TWAP's side is an instruction, not a position: the reference prints "Buy $11.40M", and a
       buy order that is accumulating a long is still, in the sentence, a buy. */
    const way = p.side === 'long' ? 'Buy' : 'Sell';
    const what = el('span', 'fl-what');
    /* Their three spellings, kept as they write them because the three are genuinely different
       events and the difference is the whole information: HYPE going in, HYPE joining the queue,
       and the queue letting it out seven days later. */
    const stakeVerb = p.stake === 'staked' ? 'Staked'
      : p.stake === 'unstaked' ? 'Unstake Finalized'
        : 'Unstake Initiated';
    const verb = isStake ? stakeVerb
      : isDeposit ? 'Deposit'
        : isTwap ? `TWAP ${way}`
          : isSurge ? '5m Volume Surge'
            : isImminent ? `Imminent ${side} Liquidation`
              : `${isClose ? 'Closed' : 'Liquidated'} ${side}`;
    what.appendChild(el('span', 'fl-what-full', verb));
    /* The narrow spelling is ONE WORD, because the cell is one word wide. "Short soon" was cut to
       "Short so" - a word that is not a word - and the row already says it is imminent twice over:
       in its amber and in the distance chip beside it. */
    const stakeAbbr = p.stake === 'staked' ? 'Stake' : p.stake === 'unstaked' ? 'Out' : 'Queue';
    what.appendChild(el('span', 'fl-what-abbr',
      isStake ? stakeAbbr : isDeposit ? 'In' : isTwap ? way : isSurge ? 'Surge' : side));
    /* WHICH WAY THE FIVE MINUTES NETTED, which is the reading: a hundred and sixty million dollars
       of BTC is a fact, a hundred and sixty million that netted a hundred and twenty-four million
       of SELLING is the fact people act on. Same chip the imminent row's distance and the TWAP's
       pace ride in, because all three are the qualifier that makes the number mean something. */
    if (isSurge && Number.isFinite(p.delta)) {
      what.appendChild(el('span', 'fl-away fl-pace',
        `${p.delta >= 0 ? 'net buying' : 'net selling'} ${money(Math.abs(p.delta))}`));
    }
    /* HOW LONG IT RUNS AND HOW FAST, which is the whole reading of a TWAP - eleven million dollars
       is a headline, eleven million over two and a half hours is a plan. It rides in the same chip
       the imminent row's distance does, because both are the qualifier that makes their number
       mean something. */
    if (isTwap && p.minutes > 0) {
      const hrs = p.minutes >= 60 ? `${Number((p.minutes / 60).toFixed(1))}h` : `${p.minutes}m`;
      what.appendChild(el('span', 'fl-away fl-pace', `${hrs} · ${money(p.usd / p.minutes)}/min`));
    }
    /* HOW FAR IT STILL HAS TO GO, which is the whole reading - "$10.94M @ 0.9% away". It rides
       with the phrase the way a close's realised PnL does, because only these rows carry one. */
    if (isImminent && Number.isFinite(p.away)) {
      what.appendChild(el('span', 'fl-away', `${(p.away * 100).toFixed(1)}% away`));
    }
    if (isClose && Number.isFinite(p.pnl)) {
      /* `fl-win` / `fl-loss`, NOT `win` / `loss`. A bare `win` modifier lands on `.win` - the
         floating-window class - which is `position: fixed; display: flex`, so the chip was laid
         out as a WINDOW: a 260px box floating across the rows beneath it. A modifier that is not
         namespaced is a modifier waiting to collide with a component. */
      const pnl = el('span', `fl-pnl ${won ? 'fl-win' : 'fl-loss'}`, `${won ? '+' : '-'}${money(Math.abs(p.pnl))}`);
      what.appendChild(pnl);
    }
    row.appendChild(what);
    row.appendChild(el('span', 'fl-size', money(p.usd)));
    /* The price on an imminent row is where it WILL go rather than where anything traded, and on a
       TWAP it is the mark the notional was struck at. The row already says which of those it is in
       words, so the column does not need a preposition to say it again. */
    /* A DEPOSIT HAS NO PRICE. One dollar of USDC is one dollar, and printing "$1.00" in a price
       column is a cell working hard to say nothing. What is worth the space is where the money
       came FROM, which is the only other account in the event. */
    const px = el('span', 'fl-price',
      isSurge ? `vs ${money(p.avg)}`
        : isDeposit ? (p.from ? shortAddr(p.from) : (p.method === 'bridge' ? 'Bridge' : ''))
          : `${priceText(p.price)}`);
    /* A surge has no price and the column it is in is headed PRICE, so the cell says what the
       number IS rather than leaving a reader to assume the market traded there. */
    if (isSurge) {
      px.classList.add('fl-from');
      px.title = 'Average five-minute volume over the last day';
    }
    if (isImminent) px.title = 'Liquidation price';
    if (isDeposit) {
      px.classList.add('fl-from');
      if (p.from) px.title = `From ${p.from}`;
      /* A bridge deposit came from outside Hyperliquid entirely - there is no counterparty account
         to name, only the chain it crossed from. */
      else if (p.method === 'bridge') px.title = 'Bridged in from Arbitrum';
    }
    row.appendChild(px);
    /* THE WALLET. Bybit publishes that a long was closed and never whose; Hyperliquid publishes
       the account, which is the whole reason this feed moved venue. A row you can click through
       to a position is a different object from a row you can only read. */
    if (p.address) {
      /* A SPAN, not a button. The row is the control now, so a nested one would be a second
         target for the same action inside the first - and the full address stays on it as a
         title, which is the one thing the row cannot show. */
      const who = el('span', 'fl-who', shortAddr(p.address));
      who.title = p.address;
      row.appendChild(who);
    } else {
      row.appendChild(el('span', 'fl-who'));
    }
    row.appendChild(el('span', 'fl-time', hhmm(p.ts)));
    return row;
  };

  const passes = (p) => passesExceptKind(p) && state.kinds.has(kindOf(p));

  const nearBottom = () => {
    const gap = state.scroller.scrollHeight - state.scroller.scrollTop - state.scroller.clientHeight;
    return gap <= 24;
  };
  const toBottom = () => {
    state.scroller.scrollTop = state.scroller.scrollHeight;
    state.stuck = true;
    state.unseen = 0;
    jump.hidden = true;
  };

  /* Append one print to the bottom, inserting a day separator when the date turns over. Appending
     rather than repainting is what keeps the feed still: a full rebuild on every socket message
     would reset scrollTop and throw a reader out of the history they were reading. */
  const appendRow = (p) => {
    const day = dayOf(p.ts);
    if (state.stack.dataset.lastDay !== day) {
      state.stack.dataset.lastDay = day;
      state.stack.appendChild(el('div', 'fl-day', dayLabel(day)));
      state.lastStamp = '';
    }
    const node = rowEl(p);
    /* THE CLOCK ONLY SPEAKS WHEN IT CHANGES.
     *
     * A cascade is twenty rows stamped 19:15, and printing that twenty times down the right edge
     * makes a column out of a fact that was true once. Chat logs have always done this and every
     * professional tape does it: the minute is stated when it turns over, and the rows underneath
     * belong to it. The cell keeps its place in the grid either way, so nothing shifts - and the
     * stamp comes back on hover, because a row you are pointing at should be able to say when it
     * happened without you counting upwards. */
    const stamp = hhmm(p.ts);
    if (stamp === state.lastStamp) node.classList.add('same-min');
    state.lastStamp = stamp;
    state.stack.appendChild(node);
    return node;
  };

  /* ARRIVING IS NOT THE SAME AS BEING PAINTED, and only one of them moves.
   *
   * A print that lands while you are watching is the one thing on this surface that genuinely
   * happens, so it rises into place. A repaint - changing the minimum, opening the panel, paging
   * the archive - is the same rows being drawn again, and animating those would mean the whole
   * feed shimmering every time somebody touched a filter, which is exactly the tell this is meant
   * to avoid. So the class is applied HERE, by the live path, and nowhere else.
   *
   * The stagger stops at four. Twenty prints of a cascade land in the same batch, and twenty
   * queued delays would take almost a second to finish - the feed would be visibly playing an
   * animation rather than reporting a market. */
  const markFresh = (nodes) => {
    if (!nodes.length || nodes.length > 24) return;
    nodes.forEach((n, i) => {
      if (!n) return;
      n.classList.add('fresh');
      if (i && i < 4) n.classList.add(`d${Math.min(i, 3)}`);
      /* `will-change` is a promise the browser keeps until it is told otherwise, so the class comes
         off the moment the row has arrived - a feed of four thousand permanently-promoted layers is
         how a smooth thing becomes a slow one. */
      n.addEventListener('animationend', () => n.classList.remove('fresh', 'd1', 'd2', 'd3'), { once: true });
    });
  };

  function repaint(keepView = false) {
    const shown = state.rows.filter(passes);
    const anchor = keepView && !state.stuck
      ? state.scroller.scrollHeight - state.scroller.scrollTop
      : null;
    state.stack.textContent = '';
    state.stack.dataset.lastDay = '';
    state.lastStamp = '';
    state.stack.appendChild(older);
    state.painted = false;
    if (!shown.length) {
      state.stack.appendChild(state.empty);
    } else {
      for (const p of shown) appendRow(p);
    }
    state.painted = true;
    paintOlder();
    if (anchor != null) state.scroller.scrollTop = state.scroller.scrollHeight - anchor;
    else toBottom();
  }

  const paintOlder = () => {
    older.textContent = state.exhausted
      ? (state.rows.length ? 'Beginning of the recording' : '')
      : (state.loading ? 'Loading earlier prints' : '');
    older.classList.toggle('on', !!older.textContent);
  };

  function add(batch) {
    if (!Array.isArray(batch) || !batch.length) return;
    const fresh = [];
    for (const p of batch) {
      if (!p || !Number.isFinite(p.usd)) continue;
      const k = keyOf(p);
      if (state.seen.has(k)) continue;
      state.seen.add(k);
      state.rows.push(p);
      fresh.push(p);
    }
    if (!fresh.length) return;

    /* A market this feed has never met arrives with its rows, so its mark is asked for then
       rather than up to a poll later. */
    askArt();

    /* A late print - a reconnect replaying its overlap - lands out of order. Rare enough that a
       repaint is the honest fix, and cheap because it only happens on reconnect. */
    const last = state.rows[state.rows.length - 1];
    const outOfOrder = fresh.some((p, i) => i && p.ts < fresh[i - 1].ts) || fresh[0].ts < (last?.ts ?? 0) - 1;
    if (outOfOrder) {
      state.rows.sort((a, b) => a.ts - b.ts);
      repaint(true);
      return;
    }

    /* The market chips are built from what has actually printed, since Hyperliquid announces no
       list. A coin appearing for the first time joins the filter without a refresh. */
    let grewLive = false;
    const seenM = new Set(state.symbols);
    for (const p of fresh) {
      const m = marketFor(p);
      if (m && !seenM.has(m)) { seenM.add(m); grewLive = true; }
    }
    if (grewLive) {
      state.symbols = [...seenM].sort();
      state.labels = labelsFor(state.symbols);
      paintCoins();
    }

    if (state.rows.length > KEEP && state.stuck) {
      const gone = state.rows.splice(0, state.rows.length - KEEP);
      for (const g of gone) state.seen.delete(keyOf(g));
      repaint();
      return;
    }

    /* The panel's own counts are part of the feed, not a snapshot taken when it opened. */
    if (!panel.hidden) paintKinds();
    const shown = fresh.filter(passes);
    if (!shown.length) return;
    if (state.empty.parentNode) state.empty.remove();
    const arrived = shown.map((p) => appendRow(p));
    markFresh(arrived);

    if (state.stuck) {
      toBottom();
    } else {
      state.unseen += shown.length;
      jumpLabel.textContent = `${state.unseen} new`;
      jump.hidden = false;
    }
  }

  /* ---- scrollback ----
   *
   * The archive is the only copy of this data that exists - Bybit sells no liquidation history -
   * so paging back is reading our own recording. `before` is exclusive, `min` is sent as zero so
   * changing the on-screen filter does not require a refetch of what is already held. */
  async function loadOlder() {
    if (state.loading || state.exhausted) return;
    state.loading = true;
    paintOlder();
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
        for (const p of add2) state.seen.add(keyOf(p));
        const known = new Set(state.symbols);
        let grew = false;
        for (const p of add2) { const m = marketFor(p); if (m && !known.has(m)) { known.add(m); grew = true; } }
        if (grew) {
          state.symbols = [...known].sort();
          state.labels = labelsFor(state.symbols);
          paintCoins();
        }
        state.rows = add2.concat(state.rows).sort((a, b) => a.ts - b.ts);
        askArt();
        /* Hold the reader's place: the page is inserted ABOVE what they are looking at, so the
           view must move down by exactly as much as the content grew. */
        state.stuck = false;
        repaint(true);
      }
    } catch {
      state.exhausted = true;   // no archive reachable; the live feed still runs
    } finally {
      state.loading = false;
      paintOlder();
    }
  }

  /* KEEP PULLING UNTIL THE SCREEN IS FULL.
   *
   * A page is 250 raw prints, but the feed shows the ones over the minimum - and at $50K that can
   * be eleven of them. Eleven rows do not fill a window, so the list never overflows, so the
   * scroll event that would fetch the next page can never fire: the feed opens looking like a
   * quiet market and stays that way no matter how hard you scroll. So paging continues until
   * there is something to scroll, or the recording runs out. Bounded, because a filter of $1M on
   * a calm week would otherwise walk the whole archive in one go. */
  async function fill(maxPages = 10) {
    /* AND IT ENDS AT THE BOTTOM, WHICH IS WHERE IT STARTED.
     *
     * loadOlder holds the reader's place - it drops the stick-to-bottom and anchors the view, so a
     * page inserted above what somebody is reading does not move it. Correct when a reader scrolled
     * up. Wrong here: this runs on OPEN, before anyone has read anything, and each page it pulls
     * pushed the newest rows further below the fold. On a quiet morning the feed opened on last
     * night - the newest thing on screen nine hours old, and no new print coming to correct it,
     * because it is quiet. So this remembers where the feed was before it started paging and puts
     * it back. */
    const wasStuck = state.stuck;
    for (let i = 0; i < maxPages; i++) {
      if (state.exhausted) break;
      if (state.scroller.scrollHeight > state.scroller.clientHeight + 40) break;
      const before = state.rows.length;
      await loadOlder();
      if (state.rows.length === before) break;
    }
    if (wasStuck) toBottom();
  }

  scroller.addEventListener('scroll', () => {
    const wasStuck = state.stuck;
    state.stuck = nearBottom();
    if (state.stuck && !wasStuck) { state.unseen = 0; jump.hidden = true; }
    if (scroller.scrollTop < 240) void loadOlder();
  }, { passive: true });
  jump.addEventListener('click', toBottom);

  /* ---- feed ---- */
  const src = new EventSource('/api/flows');
  state.src = src;
  /* Hyperliquid does not hand over a symbol list - the feed is every coin it watches, and the
     market list is simply what has printed. Bybit still announces its set, so both are accepted. */
  src.addEventListener('source', (ev) => {
    let info = {};
    try { info = JSON.parse(ev.data); } catch { return; }
    state.venue = info.venue || 'hyperliquid';
    status.textContent = info.venue === 'hyperliquid'
      ? `Hyperliquid · ${info.coins || 0} markets`
      : `${info.coins || 0} markets`;
    status.classList.add('on');
  });
  src.addEventListener('symbols', (ev) => {
    let list2 = [];
    try { list2 = JSON.parse(ev.data); } catch { return; }
    state.symbols = list2.slice().sort();
    state.labels = labelsFor(state.symbols);
    status.textContent = `${list2.length} markets`;
    status.classList.add('on');
    paintCoins();
    paintFilterBtn();
  });
  src.onmessage = (ev) => {
    let batch;
    try { batch = JSON.parse(ev.data); } catch { return; }
    add(batch);
  };
  src.onerror = () => {
    status.textContent = 'reconnecting';
    status.classList.remove('on');
  };

  /* Open onto history rather than onto an empty room: pages load immediately so the feed has a
     past the moment it appears, and the live socket appends onto the end of it. */
  void fill();

  /* The marks come after the rows, always: a feed paints the moment it has prints, and waiting on
     a picture from another host before drawing a liquidation would trade the thing this window is
     for against decoration. */
  state.logoTimer = setInterval(pollArt, LOGO_MS);
  /* Another view on this page confirming art is this feed's news too - one watchlist opening fills
     in every mark this feed was still waiting on. */
  state.offArt = onArt(fillArt);

  /* Everything this mount owns, released together: its stream, its document-level listener, and
     its own DOM. Leaving the root behind was survivable when a view owned the tab and the tab was
     thrown away with it; in a grid cell that is a leak with a live socket attached. */
  inst = {
    destroy() {
      if (!live.has(inst)) return;
      live.delete(inst);
      state.src?.close();
      state.dead = true;
      clearInterval(state.logoTimer);
      state.offArt?.();
      document.removeEventListener('pointerdown', state.onDoc, true);
      root.remove();
    },
  };
  live.add(inst);
  return inst;
}
