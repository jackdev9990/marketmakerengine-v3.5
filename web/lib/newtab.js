/* The new-tab page: what a "+" gives you before an instrument is chosen.
 *
 * The reference tool's flow, which the owner asked for by number: (1) a fresh tab opens BLANK with
 * the view types on it, (2) choosing Chart shows "Please select Instrument", (3) the instrument
 * window picks the asset - and only then does the tab become a chart. The old behaviour cloned the
 * active tab and floated the picker over it, which reads as "it copied my chart" with an
 * interruption on top, when the intent of a new tab is a decision not yet made.
 *
 * TPO Flow, DOM and Web are shown where they live in the flow and say plainly that they are not
 * built - a visible admission beats a menu that pretends the product is smaller than the
 * reference's.
 */

import { renderWebLinks } from './weblinks.js';
import { renderFlows, closeFlows } from './flows-view.js';
import { renderWalletView, closeWalletView } from './wallet-view.js';
import { renderLiqmap, closeLiqmapView } from './liqmap-view.js';
import { renderLiqPage } from './liqpage.js';
import { renderBookView, closeBookView } from './book-view.js';
import { renderWatchlist, closeWatchlist } from './watchlist-view.js';
import { renderNews, closeNews } from './news-view.js';
import { lucide } from './icons.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let host = null;

/**
 * @param {object} handlers { onInstrument(): opens the picker, onClose(): close this tab }
 */
export function showNewTab(handlers, initial) {
  hideNewTab();
  host = el('div', 'newtab');
  /* The chart's toolbar belongs to the chart. A symbol, a set of timeframes, a tick size and a
     row of indicator chips describe something this page does not have, and leaving them standing
     over the map or the feed makes a view look like a chart that failed to load. The tab strip
     stays - that is how you leave. */
  document.body.classList.add('view-page');

  /* It covers the STAGE, and only the stage.
   *
   * It used to be pinned `inset: top 0 0 0` - measured at the top, and glued to the bottom of the
   * window. That was right while the tab strip was above the chart. The strip is at the foot now,
   * so the blank page was laid straight over it: the tabs were still there, still live, and
   * unclickable behind an opaque sheet, with no way back to the chart you came from.
   *
   * Measuring both edges means the page can never cover a control again, whatever moves next. */
  const stage = document.querySelector('.stage');
  if (stage) {
    const r = stage.getBoundingClientRect();
    host.style.top = `${Math.max(0, Math.round(r.top))}px`;
    host.style.bottom = `${Math.max(0, Math.round(innerHeight - r.bottom))}px`;
  }

  /* A way out, on the first step as well as the second. Step one offered four view types and no
     cancel, so a tab opened by a mis-click could only be left by choosing something. */
  const close = el('button', 'newtab-close');
  close.type = 'button';
  close.title = 'Close this tab';
  close.setAttribute('aria-label', 'Close this tab');
  close.appendChild(lucide('x', 15));
  close.addEventListener('click', () => { if (handlers.onClose) handlers.onClose(); });
  host.appendChild(close);

  /* `wallet:<address>` is the whole page; `wallet:<address>:<room>` is one of its tables as a
     widget. Split rather than sliced, because the room is optional and an address never contains
     a colon. */
  if (initial && initial.startsWith('wallet:')) {
    const parts = initial.split(':');
    stepWallet(handlers, parts[1] || '', parts[2] || '');
  }
  else if (initial === 'liqmap') stepLiqmap(handlers);
  else if (initial === 'flows') stepFlows(handlers);
  else if (initial === 'book') stepBook(handlers);
  else if (initial === 'watchlist') stepWatchlist(handlers);
  /* `news` is the whole wire; `news:crypto` is the same view opened on one category, which is how
     a "Crypto News" cell differs from a "News" cell without being a second implementation. */
  else if (initial === 'news' || (initial && initial.startsWith('news:'))) {
    stepNews(handlers, initial.split(':')[1] || '');
  }
  else step1(handlers);
  document.body.appendChild(host);
}

export function hideNewTab() {
  document.body.classList.remove('view-page');
  closeWalletView();
  /* The feed holds a live stream and the map holds a refresh timer; leaving the page has to
     close both, or a tab that became a chart keeps working for a view nobody can see. */
  closeFlows();
  closeLiqmapView();
  closeBookView();
  closeWatchlist();
  closeNews();
  if (host) {
    host.remove();
    host = null;
  }
}

export const newTabVisible = () => !!host;

/** Empty the page WITHOUT removing the close button, which lives outside the step flow. */
/* The liquidation page's poll timers. Declared HERE, above clearSteps, rather than beside the
   step that starts them: clearSteps is hoisted and callable, the const is not, and a module-scope
   const used by a function declared before it is a temporal dead zone waiting for the first call
   that happens during evaluation. */
const liqPageTimers = [];

function clearSteps() {
  /* The page polls; leaving it running behind another view is a request every twenty seconds for
     something nobody is looking at. */
  while (liqPageTimers.length) clearInterval(liqPageTimers.pop());
  for (const n of [...host.children]) if (!n.classList.contains('newtab-close')) n.remove();
}

function step1(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView(null);
  /* The reference's own new-tab grammar, at the owner's word: a compact menu in the corner -
     "not a box" - where each row is a view. The centred tile grid read as a landing page;
     this reads as a chart waiting to be told what it is. */
  const menu = el('div', 'newtab-menu');

  /* GROUPED, because the list stopped being four rows.
   *
   * A flat column of a dozen views is a column you read from the top every time; three or four
   * named groups is one you learn the shape of and then jump into. The grammar is unchanged and
   * deliberately so - it is still quiet rows in the corner, not a centred tile grid, because the
   * page is a panel waiting to be told what it is rather than a landing page.
   *
   * The groups are by QUESTION, not by data source. "What is the market doing", "what is resting
   * and what got hit", "what am I holding" - which is how someone decides what to put in a cell,
   * and it is also the order they would build a layout in. */
  const groups = [
    ['Chart', [
      { label: 'Chart', icon: 'candles', live: true, go: () => step2(handlers) },
      { label: 'TPO Flow', icon: 'tpoCol', live: false, why: 'not built yet' },
    ]],
    ['Order flow', [
      { label: 'Order book', icon: 'dom', live: true, go: () => stepBook(handlers) },
      /* LIQ MAP OPENS A CHART, not a chart of its own.
       *
       * His ask, twice: "why can't we put that same chart on the liquidation heatmap instead of
       * the current chart that's there, and then overlay the liquidation levels on top of that."
       * So this row hands the tab a real instrument and switches the overlay on. Everything that
       * made the old pane feel wrong - its own candles, its own pan, its own idea of how wide a
       * candle is - stops existing rather than getting closer.
       *
       * The FIELD - time by price, and the stops - has no chart equivalent, so it keeps its own
       * pane one row down under the name people look for it by. */
      { label: 'Liq Map', icon: 'vwap', live: true, go: () => stepLiqOnChart(handlers) },
      /* His page, by name. The FIELD - time by price, and the stops - keeps its own pane a row
         further down; this is the one he keeps asking for. */
      { label: 'Liquidation map', icon: 'zap', live: true, go: () => stepLiqPage(handlers) },
      { label: 'Liq Heatmap', icon: 'vwap', live: true, go: () => stepLiqmap(handlers) },
      { label: 'Liquidations', icon: 'zap', live: true, go: () => stepFlows(handlers) },
    ]],
    ['Watch', [
      /* First in this group because it is the one view here that needs nothing chosen: the wire is
         already running, and a cell given to it is useful the second it opens. */
      { label: 'News', icon: 'newspaper', live: true, go: () => stepNews(handlers, '') },
      { label: 'Watchlist', icon: 'star', live: true, go: () => stepWatchlist(handlers) },
      { label: 'Wallet', icon: 'search', live: true, go: () => stepWallet(handlers, '') },
      { label: 'Web', icon: 'globe', live: true, go: () => stepWeb(handlers) },
    ]],
  ];

  for (const [title, views] of groups) {
    menu.appendChild(el('div', 'newtab-mgroup', title));
    for (const v of views) {
      const row = el('button', 'newtab-mrow' + (v.live ? '' : ' off'));
      row.type = 'button';
      row.appendChild(lucide(v.icon, 16));
      row.appendChild(el('span', 'newtab-mlabel', v.label));
      if (!v.live) row.appendChild(el('span', 'newtab-mwhy', v.why));
      if (v.live) row.addEventListener('click', v.go);
      else row.disabled = true;
      menu.appendChild(row);
    }
  }
  host.appendChild(menu);
}

/* The order book, given the whole cell. It needs an instrument the way the chart does, and it
   asks for one the same way - but picking here must NOT turn the tab into a chart, which is what
   the chart's own picker landing does. */
function stepBook(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView('Order book');
  if (!handlers.bookApi || !handlers.onInstrumentForView || !handlers.bookApi().symbol()) {
    const hint = el('div', 'newtab-hint', 'Please select an instrument…');
    host.appendChild(hint);
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => step1(handlers));
    host.appendChild(back);
    handlers.onInstrumentForView('book', {
      onPicked: () => { if (newTabVisible()) stepBook(handlers); },
      onCancel: () => { if (newTabVisible()) step1(handlers); },
    });
    return;
  }
  renderBookView(host, { onBack: () => step1(handlers), api: handlers.bookApi() });
}

/* THE WIRE, as a view. It replaces the page the same way the map and the liquidation feed do, so
 * a split cell can BE the news - which is the layout this was asked for: "you can have half split
 * screen, so you can have this on the right side."
 *
 * A category is carried in the view string rather than in a second module, so `news:crypto` is
 * this same feed with the crypto chip already on and a tab that says Crypto News. */
function stepNews(handlers, cat) {
  clearSteps();
  if (handlers.onView) handlers.onView(cat ? `${NEWS_NAMES[cat] || cat} News` : 'News');
  renderNews(host, {
    onBack: () => step1(handlers),
    cat: cat || '',
    /* A crypto pill is a door onto a chart: this is a charting application, and the obvious
       question about a coin a headline just named is what it is doing. */
    onSymbol: (sym) => handlers.onCoinPick && handlers.onCoinPick(sym),
  });
}

/** What a category-scoped news tab calls itself. */
const NEWS_NAMES = { crypto: 'Crypto', stocks: 'Stocks', macro: 'Macro', world: 'World' };

function stepWatchlist(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView('Watchlist');
  renderWatchlist(host, {
    onBack: () => step1(handlers),
    onOpen: (row) => handlers.onOpenInstrument && handlers.onOpenInstrument(row),
    onOpenInTab: (row) => handlers.onOpenInstrumentTab && handlers.onOpenInstrumentTab(row),
    onAdd: (cb) => handlers.onPickInstrument && handlers.onPickInstrument(cb),
  });
}

/* The wallet tracker is a PAGE in the build this is ported from, not a floating window - a
   header, four tiles, a segmented tab bar and an eleven-column table do not fit in a panel, and
   trying was the reason it read as a different product. It is a view, like the map and the feed. */
export function stepWallet(handlers, address, tab) {
  clearSteps();
  /* No address is the LIST: the tab says what it is standing on, and four cells called "Wallet"
     when one of them is the tracked board is a tab strip that tells you nothing. */
  if (handlers.onView) handlers.onView(tab ? ROOM_NAMES[tab] || 'Wallet' : (address ? 'Wallet' : 'Wallets'));
  /* A named room is the WIDGET shape: that table and nothing else. The page keeps its tiles and
     its segmented bar, because "show me everything about this account" is what the page is for
     and "did money move" is what a cell is for. */
  renderWalletView(host, {
    address,
    tab,
    single: !!tab,
    onBack: () => step1(handlers),
    /* A position's coin is a door. This is a charting application, and the obvious question about
       a position someone is looking at is what its chart looks like. */
    onCoin: (coin) => handlers.onCoinPick && handlers.onCoinPick(coin),
  });
}

/** What each room calls itself in the tab strip. */
const ROOM_NAMES = {
  positions: 'Positions', balances: 'Balances', orders: 'Open Orders', twaps: 'TWAP',
  fills: 'Fills', history: 'History', transfers: 'Transfers',
};

function stepFlows(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView('Flows');
  /* A row names the wallet that took the liquidation, and the wallet inspector is already here -
     so the feed hands the address straight to it rather than making that a copy-paste. */
  renderFlows(host, {
    onBack: () => step1(handlers),
    onWallet: (addr) => { if (handlers.onWallet) handlers.onWallet(addr); },
  });
}

/* The Liquidation Map - the HyperDiscipline heatmap as a panel-filling view. It replaces the
   page for the same reason Flows does: the map is not an overlay on a chart, it IS the view,
   and a panel that is the map is what makes chart-beside-map layouts real. */
/* The liquidation levels ON the chart: hand the tab an instrument and turn the overlay on.
   Falls back to the tab's own instrument when it already has one, so opening this from a chart
   keeps the market you were looking at rather than dragging you to BTC. */
function stepLiqOnChart(handlers) {
  clearSteps();
  if (handlers.onLiqOnChart) handlers.onLiqOnChart();
  else stepLiqmap(handlers);
}

/* THE HYPERDISCIPLINE PAGE. A centred column: title, mark, one sentence, three cluster cards, a
   board of levels. No search field, no chip rail, no tabs - all of which is what he was describing
   when he said the thing looked generated. */
function stepLiqPage(handlers, coin) {
  clearSteps();
  if (handlers.onView) handlers.onView('Liquidation map');
  const want = coin || handlers.liqmapCoin || 'BTC';
  const paint = (map) => renderLiqPage(host, { coin: want, map });
  paint(null);
  const load = () => fetch(`/api/liqmap?coin=${encodeURIComponent(want)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => { if (m && Array.isArray(m.buckets)) paint(m); })
    /* A blip is not a market with no levels in it: the page it is already showing stays. */
    .catch(() => {});
  load();
  const t = setInterval(load, 20_000);
  liqPageTimers.push(t);
}

function stepLiqmap(handlers, coin) {
  clearSteps();
  if (handlers.onView) handlers.onView('Liq Map');
  renderLiqmap(host, { onBack: () => step1(handlers), coin: coin || handlers.liqmapCoin });
}

/* The Web directory. It replaces the page rather than opening a chart, because there is no
   instrument to choose: it is a list of other people's tools. */
function stepWeb(handlers) {
  clearSteps();
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  renderWebLinks(host);
}

function step2(handlers) {
  clearSteps();
  /* Slim, like the reference: a quiet prompt and a way back - no boxed tile standing in an
     empty room. The picker opens itself; CANCELLING it returns to the menu instead of
     stranding this page ("only a single box and Back underneath - I don't want that flow"). */
  const hint = el('div', 'newtab-hint', 'Please select an instrument…');
  host.appendChild(hint);
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  handlers.onInstrument({ onCancel: () => { if (newTabVisible()) step1(handlers); } });
}
