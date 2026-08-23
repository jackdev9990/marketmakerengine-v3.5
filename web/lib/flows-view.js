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
import { money, priceText, heatOf, weightOf } from './flows-format.js';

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
const MIN_STEPS = [0, 10_000, 25_000, 50_000, 100_000, 250_000, 1_000_000];

/* A CASCADE IS NOT AN EVENT. IT IS A SHAPE THE FEED MAKES, and the reference channel publishes it
 * as one: "Liquidation Cascade - $420.13K Total", then a line per coin. It earns its place because
 * the thing a run of liquidations means is not in any one of its rows - six prints of $70K read as
 * six ordinary Tuesdays scrolling past, and what actually happened was four hundred thousand
 * dollars of forced flow inside one minute.
 *
 * COMPUTED FROM THE ROWS ON SCREEN, never sent by the server, and that is deliberate twice over.
 * The recording is what was observed and a roll-up is not an observation, so nothing derived
 * belongs in it. And the summary counts what the reader is actually looking at: raise the minimum
 * to $250K and the cascade line re-adds itself from the rows that survive, rather than quoting a
 * total that includes prints the filter has hidden.
 *
 * A run is liquidations closer together than the gap, and it has to clear BOTH a count and a
 * total, because either alone names something that is not a cascade: three $60K prints a minute
 * apart is a slow market, and one $2M print is already the loudest row in the feed on its own.
 */
const CASCADE_GAP_MS = 60_000;
const CASCADE_MIN = 3;
const CASCADE_USD = 250_000;
/* As many legs as the reference prints, biggest first. A cascade that touched nine coins is still
   a cascade about the two that mattered. */
const CASCADE_LEGS = 4;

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
const KIND_LABEL = { liq: 'Liquidations', imminent: 'Imminent', close: 'Large closes' };
/* LIQUIDATIONS ONLY, by default.
 *
 * The feed carries large voluntary closes too - the reference channel publishes both - and the
 * owner's read of it was immediate: a column that mixes forced exits with somebody deciding to
 * take profit is answering two questions at once, and only one of them is why anyone opens a
 * liquidation feed. Closes stay a switch rather than a deletion: they are real events, cheap to
 * carry, and off is a better default than gone. */
const loadKinds = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(KINDS_KEY) || 'null');
    /* IMMINENT IS ON BY DEFAULT, where large closes are not - it answers the same question the
       feed is opened for, one step earlier, rather than a different one. A reader who has already
       chosen their switches keeps them; only a fresh install gets the new default. */
    const set = new Set(Array.isArray(raw) && raw.length ? raw : ['liq', 'imminent']);
    return set.size ? set : new Set(['liq', 'imminent']);
  } catch { return new Set(['liq', 'imminent']); }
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
  const head = el('div', 'fl-head');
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
  const stack = el('div', 'fl-stack');
  const older = el('div', 'fl-older', '');
  stack.appendChild(older);
  scroller.appendChild(stack);
  root.appendChild(scroller);

  const empty = el('div', 'fl-empty', 'Waiting for the next liquidation.');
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
    stuck: true, loading: false, exhausted: false, oldest: null, onDoc: null,
  };

  /* ---- filter panel ---- */
  const minRow = el('div', 'fl-prow');
  minRow.appendChild(el('div', 'fl-plabel', 'Minimum size'));
  const minSteps = el('div', 'fl-steps');
  minRow.appendChild(minSteps);
  panel.appendChild(minRow);

  /* Two kinds of event share this feed and they answer different questions, so either can be
     turned off. Hyperdash carries both; a reader watching for forced exits does not always want
     nine-figure profit-taking in the same column. */
  const kindRow = el('div', 'fl-prow');
  kindRow.appendChild(el('div', 'fl-plabel', 'Events'));
  const kindSteps = el('div', 'fl-steps');
  kindRow.appendChild(kindSteps);
  panel.appendChild(kindRow);

  const coinRow = el('div', 'fl-prow');
  const coinHead = el('div', 'fl-phead');
  coinHead.appendChild(el('div', 'fl-plabel', 'Markets'));
  const coinAll = el('button', 'fl-plink');
  coinAll.type = 'button';
  coinAll.textContent = 'All';
  coinHead.appendChild(coinAll);
  coinRow.appendChild(coinHead);
  const coinWrap = el('div', 'fl-coins');
  coinRow.appendChild(coinWrap);
  panel.appendChild(coinRow);
  /* Said plainly rather than left to be discovered - and corrected: this note used to claim
     Hyperliquid publishes no liquidation feed, which is what I believed when the feed was Bybit's.
     It publishes no liquidation STREAM; every fill carries the account it belonged to, which is
     both how these rows exist and why they name a wallet. */
  panel.appendChild(el('div', 'fl-pnote',
    'Hyperliquid perpetuals. Forced exits and large closes, each with the wallet that took it - '
    + 'click an address to open it.'));

  const nameOf = (sym) => state.labels.get(sym) || coinOf(sym);

  const paintFilterBtn = () => {
    const n = state.coins.size;
    const parts = [state.min ? money(state.min) : 'Any'];
    if (n) parts.push(n === 1 ? nameOf([...state.coins][0]) : `${n} markets`);
    filterLabel.textContent = parts.join(' · ');
    filterBtn.classList.toggle('on', state.min !== DEFAULT_MIN || n > 0);
  };

  const paintSteps = () => {
    minSteps.textContent = '';
    for (const v of MIN_STEPS) {
      const b = el('button', `fl-step${v === state.min ? ' on' : ''}`, v ? money(v) : 'Any');
      b.type = 'button';
      b.addEventListener('click', () => {
        state.min = v;
        try { localStorage.setItem(MIN_KEY, String(v)); } catch { /* session only */ }
        paintSteps();
        paintFilterBtn();
        repaint(true);
        void fill();
      });
      minSteps.appendChild(b);
    }
  };

  const paintKinds = () => {
    kindSteps.textContent = '';
    for (const k of ['liq', 'imminent', 'close']) {
      const on = state.kinds.has(k);
      const b = el('button', `fl-step${on ? ' on' : ''}`, KIND_LABEL[k]);
      b.type = 'button';
      b.addEventListener('click', () => {
        if (on && state.kinds.size > 1) state.kinds.delete(k);
        else state.kinds.add(k);
        try { localStorage.setItem(KINDS_KEY, JSON.stringify([...state.kinds])); } catch { /* ok */ }
        paintKinds();
        paintFilterBtn();
        repaint(true);
        void fill();
      });
      kindSteps.appendChild(b);
    }
  };

  const paintCoins = () => {
    coinWrap.textContent = '';
    coinAll.textContent = state.coins.size ? 'Clear' : 'All';
    coinAll.classList.toggle('on', state.coins.size === 0);
    for (const sym of state.symbols) {
      const on = state.coins.has(sym);
      const b = el('button', `fl-chip${on ? ' on' : ''}`, nameOf(sym));
      b.type = 'button';
      b.addEventListener('click', () => {
        if (on) state.coins.delete(sym); else state.coins.add(sym);
        try { localStorage.setItem(COINS_KEY, JSON.stringify([...state.coins])); } catch { /* ok */ }
        paintCoins();
        paintFilterBtn();
        repaint(true);
        void fill();
      });
      coinWrap.appendChild(b);
    }
    if (!state.symbols.length) coinWrap.appendChild(el('div', 'fl-pnote', 'Waiting for the market list.'));
  };

  coinAll.addEventListener('click', () => {
    state.coins.clear();
    try { localStorage.setItem(COINS_KEY, '[]'); } catch { /* ok */ }
    paintCoins();
    paintFilterBtn();
    repaint(true);
  });

  filterBtn.addEventListener('click', () => {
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

  /* ---- one row ----
   *
   * Reads as a sentence: a dot for the side, the coin, what happened to whom, the size and the
   * price it happened at. The dot is GREEN for a short being liquidated - forced buying, price
   * pushed up - and red for a long, which is the convention every flow channel uses and the
   * opposite of what "short = red" would suggest, so it is spelled out in the words as well as in
   * the colour rather than left to the dot alone.
   */
  const rowEl = (p) => {
    const isClose = p.kind === 'close';
    /* NOT SOMETHING THAT HAPPENED. An imminent row is a position the map has measured sitting
       within a per cent of being closed out - the reference channel publishes these beside the
       liquidations and they are the more useful half, because a liquidation is news while a
       position about to be liquidated is still tradeable. It must never be mistaken for one, so
       it takes none of the size wash and wears the map's own warning ink instead. */
    const isImminent = p.kind === 'imminent';
    /* A close is coloured by its RESULT, not by its side. A liquidation's colour says which side
       was forced out; a voluntary exit's only interesting fact is whether it made money. */
    const won = isClose && (p.pnl ?? 0) >= 0;
    const tone = isClose ? (won ? 'up' : 'down') : (p.side === 'short' ? 'up' : 'down');
    /* A voluntary close is a decision, not an accident, so it never takes the size paint - see the
       `close` rule in panel.css. Its heat is zero and it says so, rather than being tinted and
       then untinted by a later rule. */
    const heat = isClose || isImminent ? 0 : heatOf(p.usd);
    const wt = isClose || isImminent ? 0 : weightOf(p.usd);
    const row = el('div', `fl-row ${tone}${wt === 2 ? ' whale' : wt === 1 ? ' hot' : ''}`
      + `${isClose ? ' close' : ''}${isImminent ? ' imminent' : ''}`);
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
    if (wt === 2) {
      const media = el('div', 'fl-media');
      media.setAttribute('aria-hidden', 'true');
      row.appendChild(media);
    }
    /* THE VENUE'S OWN MARK, downloaded rather than drawn.
     *
     * A coloured dot said which SIDE was taken out, which the words beside it already say. What a
     * row could not tell you is whose book this is - and every row in this feed is Hyperliquid's,
     * which is the fact that makes the wallet clickable. The file is their published app icon with
     * its white ground keyed out; nothing here is an illustration of a logo. */
    const mark = el('img', 'fl-venue');
    mark.src = '/hl-mark.png';
    mark.alt = 'Hyperliquid';
    mark.width = 13;
    mark.height = 13;
    row.appendChild(mark);
    /* The reference channel's own grammar: "#BTC Liquidated Long: $120.52K at $76,624.00". */
    row.appendChild(el('span', 'fl-coin', `#${nameOf(marketOf(p))}`));
    /* TWO SPELLINGS OF THE SAME PHRASE, one shown at a time by width.
       Narrow, the track cannot hold "Liquidated Short:" and CSS truncation made it "Liquid" - a
       word that is not the word, on every row. The side is the one thing this cell exists to say,
       so the short form drops the verb and keeps it. Both are in the DOM and neither is a tenth
       grid child, because they live INSIDE the phrase cell. */
    const side = p.side === 'short' ? 'Short' : 'Long';
    const what = el('span', 'fl-what');
    const verb = isImminent ? `Imminent ${side} Liquidation:` : `${isClose ? 'Closed' : 'Liquidated'} ${side}:`;
    what.appendChild(el('span', 'fl-what-full', verb));
    what.appendChild(el('span', 'fl-what-abbr', isImminent ? `${side} soon` : side));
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
    /* The price on an imminent row is where it WILL go, not where anything traded. */
    row.appendChild(el('span', 'fl-at', isImminent ? 'liq' : 'at'));
    row.appendChild(el('span', 'fl-price', `$${priceText(p.price)}`));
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

  const passes = (p) => p.usd >= state.min
    && (!state.coins.size || state.coins.has(marketOf(p)))
    && state.kinds.has(p.kind === 'close' ? 'close' : p.kind === 'imminent' ? 'imminent' : 'liq');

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

  /* ---- the run, and the line it leaves behind ----
   *
   * A cascade is only knowable once it has STOPPED, so the summary is emitted by whatever proves
   * the run is over: the next print arriving more than a gap later, or a gap of silence. Both go
   * through closeRun, so the live feed and a repaint of the scrollback cut a run in exactly the
   * same place - the alternative is two rules that agree until the day they do not.
   */
  const runReset = () => { state.run = { rows: [], total: 0 }; };
  runReset();

  const closeRun = () => {
    const { rows, total } = state.run;
    runReset();
    if (rows.length < CASCADE_MIN || total < CASCADE_USD) return;
    /* Per coin AND per side, which is how the reference cuts it: a coin where longs and shorts
       were both taken out in the same minute is two different things happening, not one. */
    const legs = new Map();
    for (const p of rows) {
      const k = `${marketOf(p)}|${p.side}`;
      const leg = legs.get(k) ?? { market: marketOf(p), side: p.side, n: 0, usd: 0 };
      leg.n++;
      leg.usd += p.usd;
      legs.set(k, leg);
    }
    const sorted = [...legs.values()].sort((a, b) => b.usd - a.usd);
    const box = el('div', 'fl-cascade');
    const head = el('div', 'fl-cascade-head');
    head.appendChild(el('span', 'fl-cascade-word', 'Cascade'));
    head.appendChild(el('span', 'fl-cascade-n', `${rows.length} liquidations`));
    head.appendChild(el('span', 'fl-cascade-tot', money(total)));
    box.appendChild(head);
    const legLine = el('div', 'fl-cascade-legs');
    for (const leg of sorted.slice(0, CASCADE_LEGS)) {
      const one = el('span', 'fl-leg');
      one.appendChild(el('span', 'fl-leg-coin', `#${nameOf(leg.market)}`));
      one.appendChild(el('span', 'fl-leg-n', `${leg.n} ${leg.side}${leg.n === 1 ? '' : 's'}`));
      one.appendChild(el('span', 'fl-leg-usd', money(leg.usd)));
      legLine.appendChild(one);
    }
    /* What was left out is SAID rather than silently dropped - a summary that quotes a total the
       lines beneath it do not add up to is worse than no summary. */
    if (sorted.length > CASCADE_LEGS) {
      legLine.appendChild(el('span', 'fl-leg fl-leg-more', `+${sorted.length - CASCADE_LEGS} more`));
    }
    box.appendChild(legLine);
    state.stack.appendChild(box);
  };

  /* The run is closed by silence as well as by the next print, or a cascade that ends the day
     would sit there un-summarised until something unrelated arrived an hour later. */
  const armRunTimer = () => {
    clearTimeout(state.runTimer);
    const last = state.run.rows[state.run.rows.length - 1];
    if (!last) return;
    state.runTimer = setTimeout(closeRun, Math.max(1000, last.ts + CASCADE_GAP_MS - Date.now()));
  };

  /* Append one print to the bottom, inserting a day separator when the date turns over. Appending
     rather than repainting is what keeps the feed still: a full rebuild on every socket message
     would reset scrollTop and throw a reader out of the history they were reading. */
  const appendRow = (p) => {
    const day = dayOf(p.ts);
    if (state.stack.dataset.lastDay !== day) {
      state.stack.dataset.lastDay = day;
      state.stack.appendChild(el('div', 'fl-day', dayLabel(day)));
    }
    /* Only a forced close counts toward a run. An imminent warning has not happened yet and a
       voluntary exit is a decision; neither belongs in a total that says how much was taken out.
       They do not break a run either - a warning landing mid-cascade is part of the same minute. */
    if (p.kind !== 'close' && p.kind !== 'imminent') {
      const prev = state.run.rows[state.run.rows.length - 1];
      if (prev && p.ts - prev.ts > CASCADE_GAP_MS) closeRun();
      state.run.rows.push(p);
      state.run.total += p.usd;
    }
    state.stack.appendChild(rowEl(p));
  };

  function repaint(keepView = false) {
    const shown = state.rows.filter(passes);
    const anchor = keepView && !state.stuck
      ? state.scroller.scrollHeight - state.scroller.scrollTop
      : null;
    state.stack.textContent = '';
    state.stack.dataset.lastDay = '';
    state.stack.appendChild(older);
    /* The runs are rebuilt with the rows, because the filter decides what is in them: a repaint
       after the minimum changes has to re-add the cascades from what survives it. */
    runReset();
    clearTimeout(state.runTimer);
    if (!shown.length) {
      state.stack.appendChild(state.empty);
    } else {
      for (const p of shown) appendRow(p);
      const last = state.run.rows[state.run.rows.length - 1];
      if (last && Date.now() - last.ts > CASCADE_GAP_MS) closeRun();
      else armRunTimer();
    }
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
    for (const p of fresh) { const m = marketOf(p); if (m && !seenM.has(m)) { seenM.add(m); grewLive = true; } }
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

    const shown = fresh.filter(passes);
    if (!shown.length) return;
    if (state.empty.parentNode) state.empty.remove();
    for (const p of shown) appendRow(p);
    armRunTimer();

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
        for (const p of add2) { const m = marketOf(p); if (m && !known.has(m)) { known.add(m); grew = true; } }
        if (grew) {
          state.symbols = [...known].sort();
          state.labels = labelsFor(state.symbols);
          paintCoins();
        }
        state.rows = add2.concat(state.rows).sort((a, b) => a.ts - b.ts);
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
    for (let i = 0; i < maxPages; i++) {
      if (state.exhausted) break;
      if (state.scroller.scrollHeight > state.scroller.clientHeight + 40) break;
      const before = state.rows.length;
      await loadOlder();
      if (state.rows.length === before) break;
    }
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

  /* Everything this mount owns, released together: its stream, its document-level listener, and
     its own DOM. Leaving the root behind was survivable when a view owned the tab and the tab was
     thrown away with it; in a grid cell that is a leak with a live socket attached. */
  inst = {
    destroy() {
      if (!live.has(inst)) return;
      live.delete(inst);
      state.src?.close();
      /* The run timer outlives the DOM otherwise: a cascade closing thirty seconds after the panel
         was torn down would append its summary into a stack nobody is holding. */
      clearTimeout(state.runTimer);
      document.removeEventListener('pointerdown', state.onDoc, true);
      root.remove();
    },
  };
  live.add(inst);
  return inst;
}
