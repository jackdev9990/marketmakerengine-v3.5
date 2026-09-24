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
import { pulse } from './haptics.js';
/* THE VIEWS ARRIVE WHEN THEY ARE OPENED.
 *
 * Seven static imports here put 433 KB of source - the map, the wire, the feed, the profile
 * board, the wallet board, the watchlist, the book - on the critical path of every load,
 * including the overwhelmingly common one where somebody opens a chart and looks at a chart. On a
 * phone that is code fetched, parsed and compiled before the first bar can be drawn, for surfaces
 * that may never be opened in the session.
 *
 * They are dynamic now. Each step awaits its own module, and the chooser page - which is what is
 * on screen while the import is in flight - stays up until it lands, so nothing blinks.
 *
 * The promise is cached rather than the module: two doors pressed in the same tick would
 * otherwise start two imports. The browser deduplicates them anyway; caching the promise means
 * the second caller waits on the first rather than racing it.
 */
const pending = new Map();
const ready = new Map();
const VIEW_MODULE = {
  flows: () => import('./flows-view.js?v=20260907m'),
  wallet: () => import('./wallet-view.js?v=20260907m'),
  book: () => import('./book-view.js'),
  watchlist: () => import('./watchlist-view.js?v=20260907al'),
  news: () => import('./news-view.js?v=20260924b'),
};
/* What each one is closed with. hideNewTab has to close whatever is open without importing
   anything to find out - a view that was never opened has nothing to close, and importing it in
   order to call its no-op closer would undo the whole point. */
const VIEW_CLOSER = {
  flows: 'closeFlows',
  wallet: 'closeWalletView',
  book: 'closeBookView',
  watchlist: 'closeWatchlist',
  news: 'closeNews',
};

/* Null when it will not load, never a rejection: these are called from click handlers that
   nobody awaits, so a throw here is an unhandled rejection and a page that stays blank with the
   reason in a console nobody has open. A chunk that fails says so on the page and can be tried
   again - the cached promise is dropped, so the next press really does re-fetch. */
async function viewModule(name) {
  if (!pending.has(name)) {
    pending.set(name, VIEW_MODULE[name]().then((m) => { ready.set(name, m); return m; }));
  }
  try {
    return await pending.get(name);
  } catch {
    pending.delete(name);
    if (host) {
      clearSteps();
      host.appendChild(el('div', 'newtab-hint',
        'This view did not load. Check the connection and choose it again.'));
    }
    return null;
  }
}
import { lucide } from './icons.js';
import { viewIcon, viewLabel } from './views.js';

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
  close.addEventListener('pointerdown', () => pulse());
  close.addEventListener('click', () => { if (handlers.onClose) handlers.onClose(); });
  host.appendChild(close);

  /* `wallet:<address>` is the whole page; `wallet:<address>:<room>` is one of its tables as a
     widget. Split rather than sliced, because the room is optional and an address never contains
     a colon. */
  /* Which step was taken, so the drag handle can wait for it - see below. */
  let started;
  if (initial && initial.startsWith('wallet:')) {
    const parts = initial.split(':');
    started = stepWallet(handlers, parts[1] || '', parts[2] || '');
  }
  else if (initial === 'tpoflow') started = stepTpoFlow(handlers);
  else if (initial === 'liqmap') started = stepLiqmap(handlers);
  else if (initial === 'flows') started = stepFlows(handlers);
  else if (initial === 'book') started = stepBook(handlers, true);
  /* `bookPick` is the DOOR spelling (chromeApi.action('bookView') - the phone's view sheet and
     the hub's DOM row): the tab is brand new, so the instrument is asked, not inherited. */
  else if (initial === 'bookPick') started = stepBook(handlers);
  else if (initial === 'watchlist') started = stepWatchlist(handlers);
  /* `news` is the whole wire; `news:crypto` is the same view opened on one category, which is how
     a "Crypto News" cell differs from a "News" cell without being a second implementation. */
  else if (initial === 'news' || (initial && initial.startsWith('news:'))) {
    started = stepNews(handlers, initial.split(':')[1] || '');
  }
  else started = step1(handlers);
  document.body.appendChild(host);
  /* BELOW THE TAB STRIP, WHEN THERE IS ONE.
   *
   * This host is fixed and covers the whole panel, which is right when the strip is hidden - the
   * usual case for a bare view cell. A lone view now keeps its strip, so without this the view
   * paints straight over the tab: measured at strip y=0 height 33 with the feed's own header also
   * at y=0. The tab was there and invisible, which is worse than absent, because the one handle
   * for dragging the panel anywhere looked like it did not exist.
   *
   * Here rather than in app.js because this is where the host is CREATED: setting it from the
   * layout message or from paintTabs both ran before this element existed and silently did
   * nothing. Measured rather than derived from --h-tabs, since the strip is that token plus its
   * own padding and border and a guess leaves a sliver of tab showing. */
  const strip = document.querySelector('.tabstrip');
  const stripH = strip ? Math.round(strip.getBoundingClientRect().height) : 0;
  if (stripH > 0) {
    /* THE STRIP COUNTS ONLY WHEN IT SITS ABOVE THE PAGE. This override exists for the desktop
       lone-view cell, whose strip rides at the top. On the phone the strip is at the FOOT - the
       stage measurement above already ends at its top edge - and blindly re-pushing `top` by
       the strip's height shifted the whole page down over a stage-sized bottom edge: the new
       tab opened at the wrong size, a band of it clipped under the bar. Measured, not assumed:
       the override applies only when the strip is actually above the stage region. */
    const sr = strip.getBoundingClientRect();
    const stageTop = stage ? stage.getBoundingClientRect().top : 0;
    if (stage ? sr.bottom <= stageTop + 2 : true) host.style.top = `${stripH}px`;
  }
  /* AFTER THE STEP HAS FINISHED, because most of them are now async: the view module is fetched
     on demand, so the header this arms did not exist yet when the step returned. Armed on the
     promise instead - which for the synchronous chooser page is one microtask later and
     indistinguishable. */
  Promise.resolve(started).then(() => armPanelHandle(handlers)).catch(() => { /* the step said why */ });
}

/*
 * THE HEADER IS THE HANDLE, when this page IS the panel.
 *
 * A view placed in the shell's grid boots bare - no tab strip - so there was nothing to take hold
 * of: moving a liquidation feed to the other side of the screen meant closing it and adding it
 * again, which threw away everything it had collected. Its own header starts the same drag a tab
 * does, so it lands on the same drop zones and the shell carries the pane across without
 * reloading it.
 *
 * Only in a bare cell. In an ordinary tab the strip is the handle, and a header that also dragged
 * would take the panel away from someone reaching for a filter.
 */
function armPanelHandle(handlers) {
  if (!host || !handlers.onHandleDrag) return;
  if (!document.body.classList.contains('bare-chart')) return;
  const head = host.querySelector('.panel-head');
  if (!head) return;
  head.draggable = true;
  head.classList.add('panel-handle');
  head.addEventListener('dragstart', (e) => {
    /* A control in the header is a control, not a grip: dragging from the filter button or the
       search box has to keep doing what that control does. */
    if (e.target.closest('input, textarea, select, button, a, [contenteditable]')) {
      e.preventDefault();
      return;
    }
    handlers.onHandleDrag(e);
  });
  head.addEventListener('dragend', (e) => handlers.onHandleDragEnd && handlers.onHandleDragEnd(e));
}

export function hideNewTab() {
  document.body.classList.remove('view-page');
  /* The feed holds a live stream and the map holds a refresh timer; leaving the page has to close
     both, or a tab that became a chart keeps working for a view nobody can see. Only the modules
     that have actually loaded: one that was never opened has nothing running. */
  for (const [name, mod] of ready) {
    const close = mod[VIEW_CLOSER[name]];
    if (typeof close === 'function') {
      try { close(); } catch { /* one view's teardown must not strand the others */ }
    }
  }
  if (host) {
    host.remove();
    host = null;
  }
}

export const newTabVisible = () => !!host;

/** Empty the page WITHOUT removing the close button, which lives outside the step flow. */
function clearSteps() {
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
      /* SUBTITLES: nine rows of compound names (TPO Flow, DOM, Liquidation map) each deserve
         half a sentence. A faint line under the label is where a first-time reader looks,
         without the regulars losing a pixel of speed. */
      { label: 'Chart', icon: 'candles', live: true, sub: 'Candles, footprint, clusters',
        go: () => step2(handlers) },
      { label: 'TPO Flow', view: 'tpoflow', live: true, sub: 'The chart in market-profile dress',
        go: () => stepTpoFlow(handlers) },
    ]],
    ['Order flow', [
      { label: 'DOM', view: 'book', live: true, sub: 'Depth-of-market ladder',
        go: () => stepBook(handlers) },
      /* THE LEVELS ON A CHART ARE AN INDICATOR, and they live in the Indicators menu with the
       * other thirty - "the liquidation heat map that is on top of the BTCUSD chart, that is
       * supposed to be an indicator in the indicator menu". A row here that quietly opened a
       * Bybit BTCUSD chart with an overlay switched on was a second liquidation heatmap in a
       * list that should offer one, and it was the only row that changed the tab into something
       * other than what it said. Indicators > Order flow > Liquidation Levels (chart overlay).
       */
      /* ONE ROW, because there is one instrument. His HyperDiscipline page is what it opens on;
         the time-by-price field and the resting stops are tabs inside it rather than a second
         entry in this list that reads as a second product. */
      /* The GLYPHS come from views.js, which is the one table every door reads. Named here by
         hand they had already drifted: the map and the feed both said `zap`, so two rows one
         under the other in a nine-row menu opened different places behind the same picture,
         while the table beside them said the map is `vwap`. That is the exact bug views.js was
         written to stop, committed by a fourth door that quietly kept its own copy. */
      { label: 'Liquidation map', view: 'liqmap', live: true, sub: 'Liquidation levels on the chart',
        go: () => stepLiqmap(handlers) },
      { label: 'Liquidations feed', view: 'flows', live: true, sub: 'The live liquidation wire',
        go: () => stepFlows(handlers) },
    ]],
    ['Watch', [
      /* First in this group because it is the one view here that needs nothing chosen: the wire is
         already running, and a cell given to it is useful the second it opens. */
      { label: 'News', view: 'news', live: true, sub: 'Headlines, prices, the calendar',
        go: () => stepNews(handlers, '') },
      { label: 'Watchlist', view: 'watchlist', live: true, sub: 'Symbols you follow',
        go: () => stepWatchlist(handlers) },
      { label: 'Wallets', view: 'wallet', live: true, sub: 'Positions, orders, fills',
        go: () => stepWallet(handlers, '') },
      /* Not a view in the table's sense - it opens a directory of links rather than a tab the
         hub and the phone's bar can also raise - so it names its own glyph. */
      { label: 'Web', icon: 'globe', live: true, sub: 'Directory of outside tools',
        go: () => stepWeb(handlers) },
    ]],
  ];

  /* ONE RUNNING COLUMN, groups stacked - the corner menu it was, at the owner's word. Laying the
   * groups out side by side gave the page a shape at desktop width, but it centred the block, and
   * a centred block of rows is a landing page. This is a panel waiting to be told what it is. */
  /* WHAT THE LAST TAB BECAME, QUIETLY. Every choice is remembered, and the row it led to wears a
     small "Last used" chip the next time this page opens - muscle memory that takes no decision
     away: the page still opens blank, because a new tab is a decision not yet made. Storage can
     refuse (private mode); then there is simply no memory and no chip, as before. */
  let last = null;
  try { last = localStorage.getItem('newtab.last'); } catch { /* no memory, no chip */ }

  for (const [title, views] of groups) {
    menu.appendChild(el('div', 'newtab-mgroup', title));
    for (const v of views) {
      const key = v.view || v.label;
      const row = el('button', 'newtab-mrow' + (v.live ? '' : ' off'));
      row.type = 'button';
      row.appendChild(lucide(v.icon || viewIcon(v.view), 16));
      /* The label with its one-line answer to "what is this?" under it - see the subtitles
         note in the groups above. */
      const text = el('span', 'newtab-mtext');
      text.appendChild(el('span', 'newtab-mlabel', viewLabel(v.view, v.label)));
      if (v.sub) text.appendChild(el('span', 'newtab-msub', v.sub));
      row.appendChild(text);
      if (v.live && last === key) row.appendChild(el('span', 'newtab-mlast', 'Last used'));
      if (!v.live) row.appendChild(el('span', 'newtab-mwhy', v.why));
      if (v.live)
        row.addEventListener('click', () => {
          try { localStorage.setItem('newtab.last', key); } catch { /* no memory, no harm */ }
          v.go();
        });
      else row.disabled = true;
      menu.appendChild(row);
    }
  }
  host.appendChild(menu);
}

/* The DOM, given the whole cell. It needs an instrument the way the chart does, and it asks for
   one EVERY time the door opens it fresh - a new DOM tab must never spawn on whatever pair the
   chart it was born from was wearing: pick the pair, then the ladder mounts. (A tab RESTORED
   from a save arrives as `book` and renders straight away - its instrument was already chosen;
   re-asking would be a chooser in the way. The DOOR arrives as `bookPick` - see
   openNewTabPage - and that is the ask the owner asked for: venue pills first, then the pair.)
   Picking renames the tab to the instrument - "BTCUSD Bybit" - which is the name that sticks. */
async function stepBook(handlers, picked = false) {
  clearSteps();
  /* The view's name goes on the tab only while it is still ASKING - after the pick the tab
     wears the instrument (onInstrumentForView renames it), and an onView here would overwrite
     that with the category name again. */
  if (handlers.onView && !picked) handlers.onView(viewLabel('book', 'DOM'));
  if (!picked || !handlers.bookApi) {
    const hint = el('div', 'newtab-hint', 'Please select an instrument…');
    host.appendChild(hint);
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => step1(handlers));
    host.appendChild(back);
    handlers.onInstrumentForView('book', {
      onPicked: () => { if (newTabVisible()) stepBook(handlers, true); },
      onCancel: () => { if (newTabVisible()) step1(handlers); },
    });
    return;
  }
  const m = await viewModule('book');
  /* The page can be closed while the module is in flight - a fast Back, or a tab closed.
     Rendering into a host that has been removed leaves a live view attached to nothing. */
  if (!m || !host) return;
  m.renderBookView(host, { onBack: () => step1(handlers), api: handlers.bookApi() });
}

/* TPO FLOW: THE CHART, in market-profile dress.
 *
 * It used to be a board of its own - its own header, its own controls, its own price axis, its
 * own table - mounted over the stage with the chart's toolbar hidden. That made it a second,
 * lesser chart standing beside the real one, which is what "it feels AI and cheap" was about.
 * The reference has no TPO window either: it has a TPO chart TYPE on the tab.
 *
 * So this row does what the Chart row does - asks for an instrument and turns the tab into a
 * chart - and hands the picker one extra fact: this tab opens in TPO chart mode. Same toolbar,
 * same rail, same axis, same crosshair; profiles instead of candles.
 */
function stepTpoFlow(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView('TPO Flow');
  const hint = el('div', 'newtab-hint', 'Please select an instrument…');
  host.appendChild(hint);
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  handlers.onInstrument({ tpoMode: true, onCancel: () => { if (newTabVisible()) step1(handlers); } });
}

/* THE WIRE, as a view. It replaces the page the same way the map and the liquidation feed do, so
 * a split cell can BE the news - which is the layout this was asked for: "you can have half split
 * screen, so you can have this on the right side."
 *
 * A category is carried in the view string rather than in a second module, so `news:crypto` is
 * this same feed with the crypto chip already on and a tab that says Crypto News. */
async function stepNews(handlers, cat) {
  clearSteps();
  if (handlers.onView) handlers.onView(cat ? `${NEWS_NAMES[cat] || cat} News` : 'News');
  const m = await viewModule('news');
  /* The page can be closed while the module is in flight - a fast Back, or a tab closed.
     Rendering into a host that has been removed leaves a live view attached to nothing. */
  if (!m || !host) return;
  m.renderNews(host, {
    onBack: () => step1(handlers),
    cat: cat || '',
    /* A crypto pill is a door onto a chart: this is a charting application, and the obvious
       question about a coin a headline just named is what it is doing. */
    onSymbol: (sym) => handlers.onCoinPick && handlers.onCoinPick(sym),
    /* And a pill is a door onto the instrument itself, not the picker: the news view already knows
       which market it means, so it hands over a row rather than a word to search for. */
    onOpenMarket: (row) => handlers.onOpenInstrument && handlers.onOpenInstrument(row),
  });
}

/** What a category-scoped news tab calls itself. */
const NEWS_NAMES = { crypto: 'Crypto', stocks: 'Stocks', macro: 'Macro', world: 'World' };

async function stepWatchlist(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView('Watchlist');
  const m = await viewModule('watchlist');
  /* The page can be closed while the module is in flight - a fast Back, or a tab closed.
     Rendering into a host that has been removed leaves a live view attached to nothing. */
  if (!m || !host) return;
  m.renderWatchlist(host, {
    onBack: () => step1(handlers),
    onOpen: (row) => handlers.onOpenInstrument && handlers.onOpenInstrument(row),
    onOpenInTab: (row) => handlers.onOpenInstrumentTab && handlers.onOpenInstrumentTab(row),
    onAdd: (cb) => handlers.onPickInstrument && handlers.onPickInstrument(cb),
  });
}

/* The wallet tracker is a PAGE in the build this is ported from, not a floating window - a
   header, four tiles, a segmented tab bar and an eleven-column table do not fit in a panel, and
   trying was the reason it read as a different product. It is a view, like the map and the feed. */
export async function stepWallet(handlers, address, tab) {
  clearSteps();
  /* No address is the LIST: the tab says what it is standing on, and four cells called "Wallet"
     when one of them is the tracked board is a tab strip that tells you nothing. */
  if (handlers.onView) handlers.onView(tab ? ROOM_NAMES[tab] || 'Wallet' : (address ? 'Wallet' : 'Wallets'));
  /* A named room is the WIDGET shape: that table and nothing else. The page keeps its tiles and
     its segmented bar, because "show me everything about this account" is what the page is for
     and "did money move" is what a cell is for. */
  const m = await viewModule('wallet');
  /* The page can be closed while the module is in flight - a fast Back, or a tab closed.
     Rendering into a host that has been removed leaves a live view attached to nothing. */
  if (!m || !host) return;
  m.renderWalletView(host, {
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

async function stepFlows(handlers) {
  clearSteps();
  /* The name on the door, not the module's. It reported 'Flows', so a tab opened from a row
     marked Liquidations came back labelled something else. */
  if (handlers.onView) handlers.onView('Liquidations feed');
  /* A row names the wallet that took the liquidation, and the wallet inspector is already here -
     so the feed hands the address straight to it rather than making that a copy-paste. */
  const m = await viewModule('flows');
  /* The page can be closed while the module is in flight - a fast Back, or a tab closed.
     Rendering into a host that has been removed leaves a live view attached to nothing. */
  if (!m || !host) return;
  m.renderFlows(host, {
    onBack: () => step1(handlers),
    onWallet: (addr) => { if (handlers.onWallet) handlers.onWallet(addr); },
  });
}

/* THE LIQUIDATION MAP: THE CHART, with the ladder on its price pane.
 *
 * It used to be a view of its own - a hand-rolled canvas with its own candles, its own price
 * axis, its own timeframe pills and its own pan and zoom. "It's not the same chart or coordinates
 * as on the other chart. It's not the same template... just use the existing one." He is right,
 * and it is the same verdict the profile board got: a second, lesser chart drawing the same
 * market in a coordinate system of its own.
 *
 * So this row does what the Chart and TPO rows do - asks for an instrument and turns the tab into
 * a chart - and hands the picker one extra fact: this tab opens dressed as a liquidation map.
 * Same toolbar, same rail, same axes, same crosshair, same drawings.
 */
function stepLiqmap(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView(viewLabel('liqmap', 'Liquidation map'));
  const hint = el('div', 'newtab-hint', 'Please select an instrument…');
  host.appendChild(hint);
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  handlers.onInstrument({ liqMode: true, onCancel: () => { if (newTabVisible()) step1(handlers); } });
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
