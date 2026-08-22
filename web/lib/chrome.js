import { lucide } from './icons.js';
import { claimHover, releaseHover } from './hover-guard.js';
/* Application chrome: menu bar, left rail, indicator toggles, status bar.
 *
 * Every control here is generated from the settings tree, so the same invariant that governs the
 * dialogs governs the chrome: nothing can appear without a value behind it. Left-click toggles,
 * right-click opens that item's own settings - which is how a desk tool behaves and is the
 * fastest path from "I can see it" to "I can change it".
 */

/** Indicator toggles in the toolbar, in the reference tool's order. */
/* What each indicator is called and what it is for.
 *
 * One table, read by the toolbar hover, the rail hover and the indicators window. It used to live
 * inside the indicators window, which meant the toolbar could only offer the abbreviation - and
 * "IM", "Oi" and "TSize" are not names, they are labels that fit. The note is the half that
 * matters: expanding FPBS to "Footprint Bar Statistics" tells you nothing you could not guess,
 * and saying it is a per-bar strip of volume, delta and CVD tells you whether you want it. */
export const INDICATOR_META = {
  fpbs: { name: 'Footprint Bar Statistics', cat: 'Panes',
    note: 'A per-bar strip: volume, delta, CVD, POC, range, trades' },
  tape: { name: 'Big Trades / Trades by Size', cat: 'Order flow',
    note: 'Individual prints on the chart, sized by notional' },
  dbars: { name: 'Delta Bars / CVD', cat: 'Panes',
    note: 'Buying minus selling, per bar or as a running total' },
  oi: { name: 'Open Interest', cat: 'Panes',
    note: 'Contracts outstanding. Rising with price is new longs' },
  nl: { name: 'Net Longs', cat: 'Panes',
    note: 'Long-side flow: price and open interest rising together' },
  ns: { name: 'Net Shorts', cat: 'Panes',
    note: 'Short-side flow: price falling while open interest rises' },
  vwap: { name: 'VWAP - Volume-Weighted Average Price', cat: 'Overlays',
    note: 'The average price weighted by size, from a chosen anchor' },
  im: { name: 'Imbalance Boxes', cat: 'Order flow',
    note: 'Cells where one side outsized the other by the set ratio' },
  cpl: { name: 'Composite Profile Left', cat: 'Profiles',
    note: 'A profile of the whole loaded window, in the left gutter' },
  cpr: { name: 'Composite Profile Right', cat: 'Profiles',
    note: 'The same composite, drawn against the price axis' },
  vp: { name: 'Volume Profile', cat: 'Profiles',
    note: 'Volume by price over the visible bars' },
  mrk: { name: 'Auto-Markers (day / week levels)', cat: 'Levels',
    note: 'Previous day and week high, low and close, drawn for you' },
  big: { name: 'Big Trades', cat: 'Order flow',
    note: 'Large prints as bubbles, sized and coloured by side' },
  rkt: { name: 'Rekt - Liquidations', cat: 'Order flow',
    note: 'Forced closes. Live only: no historical archive exists' },
  va: { name: 'Value Area', cat: 'Levels',
    note: 'The price band holding the set share of the volume' },
  poc: { name: 'Point of Control', cat: 'Levels',
    note: 'The single price that traded the most' },
  npoc: { name: 'Naked POC', cat: 'Levels',
    note: 'A point of control price has not returned to since' },
  sib: { name: 'Stacked Imbalances', cat: 'Order flow',
    note: 'Consecutive imbalanced levels, which is what makes them a wall' },
  tpo: { name: 'TPO - Time Price Opportunity', cat: 'Profiles',
    note: 'Profile by TIME at price rather than volume at price' },
  liq: { name: 'Liquidity Heatmap (Hyperliquid)', cat: 'Order flow',
    note: 'Resting order-book depth over time. Live only' },
  liqmap: { name: 'Liq Map - Hyperliquid liquidations', cat: 'Order flow',
    note: 'Where the biggest accounts get forced out. Longs below price, shorts above' },
  ofa: { name: 'OFA - Order Flow Analyzer', cat: 'Order flow',
    note: 'Named patterns: absorption, exhaustion, initiative' },
  grid: { name: 'Grid Lines', cat: 'Chart',
    note: 'The price and time rules behind the bars' },
  ma: { name: 'Moving Averages', cat: 'Classic',
    note: 'Up to three EMA / SMA / WMA lines on the price pane' },
  rsi: { name: 'RSI - Relative Strength', cat: 'Classic',
    note: 'Wilder RSI with 30/70 levels, in its own pane' },
  macd: { name: 'MACD', cat: 'Classic',
    note: 'Two-EMA momentum with signal line and histogram' },
  bb: { name: 'Bollinger Bands', cat: 'Classic',
    note: 'SMA basis with standard-deviation bands on the price pane' },
  stoch: { name: 'Stochastic', cat: 'Classic',
    note: '%K / %D over the range of recent bars, 20/80 levels' },
  vol: { name: 'Volume', cat: 'Classic',
    note: 'Per-bar traded volume in its own pane, coloured by candle direction' },
  tc: { name: 'Trade Count', cat: 'Order flow',
    note: 'Number of trades per candle, in its own pane' },
  cs: { name: 'Candle Statistics', cat: 'Order flow',
    note: 'Total volume and delta printed above each candle' },
  domw: { name: 'DOM & Tape', cat: 'Order flow',
    note: 'The order-book ladder and the tape, in their own window. Live only' },
};

export const INDICATORS = [
  { id: 'fpbs', label: 'FPBS', path: 'fpbs.show', group: 'fpbs' },
  { id: 'tape', label: 'TSize', path: 'tape.show', group: 'tape' },
  { id: 'dbars', label: 'DBars', path: 'dbars.show', group: 'dbars' },
  { id: 'vol', label: 'Vol', path: 'vol.show', group: 'vol' },
  { id: 'tc', label: 'TC', path: 'tc.show', group: 'tc' },
  { id: 'domw', label: 'DOM', path: 'domWin.show', group: 'domWin' },
  { id: 'oi', label: 'OI', path: 'oi.show', group: 'oi' },
  { id: 'nl', label: 'NL', path: 'nl.show', group: 'nl' },
  { id: 'ns', label: 'NS', path: 'ns.show', group: 'ns' },
  { id: 'vwap', label: 'VWAP', path: 'vwap.show', group: 'vwap' },
  { id: 'im', label: 'IM', path: 'va.showImbalanceBoxes', group: 'va' },
  { id: 'ma', label: 'MA', path: 'ma.show', group: 'ma' },
  { id: 'rsi', label: 'RSI', path: 'rsi.show', group: 'rsi' },
  { id: 'macd', label: 'MACD', path: 'macd.show', group: 'macd' },
  { id: 'bb', label: 'BB', path: 'bb.show', group: 'bb' },
  { id: 'stoch', label: 'Stoch', path: 'stoch.show', group: 'stoch' },
];

/** Left rail: the plugin column. */
export const RAIL = [
  /* CPL and CPR are their own indicators with their own settings groups. These buttons used to
   * point at the volume profile's `flipSide` and `show`, which are valid paths to entirely the
   * wrong thing - so CPL flipped the volume profile instead of showing the left composite. A
   * path that resolves but targets the wrong feature is invisible to the settings audit, which
   * only asks whether a field is read. */
  { id: 'cpl', label: 'CPL', path: 'cpl.show', group: 'cpl', title: 'Composite profile left' },
  { id: 'cpr', label: 'CPR', path: 'cprSettings.show', group: 'cprSettings', title: 'Composite profile right' },
  { id: 'vp', label: 'VP', path: 'profile.show', group: 'profile', title: 'Volume profile (right edge)' },
  { id: 'mrk', label: 'Mrk', path: 'markers.show', group: 'markers', title: 'Auto-markers' },
  /* The chip means the BUBBLES. Its meta has always said "large prints as bubbles", and it
     toggled the tape PANEL - so the obvious click showed a sidebar and left the chart bare,
     which read as "big trades is broken". The panel keeps its door in the quick menu. */
  { id: 'big', label: 'Big', path: 'btMarket.show', group: 'btMarket', title: 'Big trades (bubbles)' },
  { id: 'rkt', label: 'Rkt', path: 'rekt.show', group: 'rekt', title: 'Rekt (liquidations)' },
  { id: 'ofa', label: 'OFA', path: 'ofa.showAbsorption', group: 'ofa', title: 'Order flow analyzer' },
  { id: 'va', label: 'VA', path: 'va.showVa', group: 'va', title: 'Value area' },
  { id: 'poc', label: 'POC', path: 'va.showPoc', group: 'va', title: 'Point of control' },
  { id: 'cs', label: 'CS', path: 'cs.show', group: 'cs', title: 'Candle statistics' },
  { id: 'npoc', label: 'nPOC', path: 'va.showNakedPoc', group: 'va', title: 'Naked POC' },
  { id: 'sib', label: 'SIB', path: 'va.showStackedImbalances', group: 'va', title: 'Stacked imbalances' },
  { id: 'tpo', label: 'TPO', path: 'tpo.show', group: 'tpo', title: 'Time price opportunity' },
  { id: 'liq', label: 'Liq', path: 'liq.show', group: 'liq', title: 'Liquidity heatmap (Hyperliquid)' },
  { id: 'liqmap', label: 'LiqM', path: 'liqmap.show', group: 'liqmap', title: 'Liq map (Hyperliquid liquidations)' },
  { id: 'grid', label: 'Grid', path: 'grid.showXGrid', group: 'grid', title: 'Grid' },
];

/* What a rail button opens.
 *
 * The reference puts a small menu behind each rail letter: the two or three toggles anyone
 * actually reaches for, then a Settings entry into the full panel. That is the right split - the
 * rail is for the frequent flips, the settings window is for the rest - and it beats a bare
 * toggle, because "CPL" tells you nothing about what CPL can do.
 *
 * Every path here is checked by verify:controls against the real settings tree, so this table
 * cannot drift into offering something that does not exist.
 */
export const RAIL_MENUS = {
  cpl: {
    settings: 'cpl',
    items: [
      { label: 'Show CPL', path: 'cpl.show' },
      { label: 'Show CPL value area', path: 'cpl.showVa' },
      { label: 'Show OHLC candle', path: 'cpl.showOhlcCandle' },
      { label: 'Show edge line', path: 'cpl.showEdgeLine' },
    ],
  },
  cpr: {
    settings: 'cprSettings',
    items: [{ label: 'Show CPR', path: 'cprSettings.show' }],
  },
  vp: {
    settings: 'profile',
    items: [
      { label: 'Show volume profile', path: 'profile.show' },
      { label: 'Show values', path: 'profile.showValues' },
      { label: 'Show POC', path: 'profile.showPoc' },
      { label: 'Show VA rays', path: 'profile.showVaRays' },
      { label: 'Flip to the left', path: 'profile.flipSide' },
    ],
  },
  mrk: {
    settings: 'markers',
    items: [
      { label: 'Show auto-markers', path: 'markers.show' },
      { label: 'UTC day markers', path: 'markers.utcDayLabel' },
    ],
  },
  big: {
    settings: 'btMarket',
    items: [
      { label: 'Show big trades: Market', path: 'btMarket.show' },
      { label: 'Show big trades: Limit', path: 'btLimit.show' },
      { label: 'Show big trades: Live', path: 'btLive.show' },
      { label: 'Tape panel (time & sales)', path: 'tape.show' },
    ],
  },
  rkt: {
    settings: 'rekt',
    items: [
      { label: 'Show Rekt (liquidations)', path: 'rekt.show' },
      { label: 'Circle auto-size', path: 'rekt.circleAutoSize' },
      { label: 'Keep inside candle range', path: 'rekt.mapToLastPrice' },
      { label: 'Show volume and price', path: 'rekt.showOrderVolumeAndPrice' },
      { label: 'Box behind text', path: 'rekt.boxBehindText' },
      { label: 'Short numbers', path: 'rekt.shortNumbers' },
    ],
  },
  cs: {
    settings: 'cs',
    items: [
      { label: 'Show candle statistics', path: 'cs.show' },
      { label: 'Show volume', path: 'cs.showVolume' },
      { label: 'Show delta', path: 'cs.showDelta' },
      { label: 'Short numbers', path: 'cs.shortNumbers' },
    ],
  },
  va: {
    settings: 'va',
    items: [
      { label: 'Show VA', path: 'va.showVa' },
      { label: 'Show VA lines', path: 'va.vaLines' },
      { label: 'Show imbalance boxes', path: 'va.showImbalanceBoxes' },
      { label: 'Show stacked imbalances', path: 'va.showStackedImbalances' },
    ],
  },
  poc: {
    settings: 'va',
    items: [
      { label: 'Show POC', path: 'va.showPoc' },
      { label: 'POC fill', path: 'va.pocFill' },
      { label: 'POC border', path: 'va.pocBorder' },
      { label: 'Show naked POC', path: 'va.showNakedPoc' },
      { label: 'Use raw POC', path: 'va.rawPoc' },
    ],
  },
  npoc: {
    settings: 'va',
    items: [{ label: 'Show naked POC', path: 'va.showNakedPoc' }],
  },
  sib: {
    settings: 'va',
    items: [{ label: 'Show stacked imbalances', path: 'va.showStackedImbalances' }],
  },
  ofa: {
    settings: 'ofa',
    items: [
      { label: 'Absorption', path: 'ofa.showAbsorption' },
      { label: 'Iceberg signatures', path: 'ofa.showIcebergs' },
      { label: 'Exhaustion', path: 'ofa.showExhaustion' },
    ],
  },
  /* The reference's quick-access menu, its items 1 and 7-16 - the ones that are booleans here.
     The colour-scheme rows of its menu are one pick (tpoBlocks.colorMode) in the full window. */
  tpo: {
    settings: 'tpo',
    items: [
      { label: 'Show TPO', path: 'tpo.show' },
      { label: 'TPO Chart mode', path: 'tpo.chartMode' },
      { label: 'Show TPO Letters', path: 'tpoBlocks.showLetters' },
      { label: 'Expand Blocks', path: 'tpoBlocks.expandBlocks' },
      { label: 'Expand Letters', path: 'tpoBlocks.expandLetters' },
      { label: 'Add cluster fading', path: 'tpoBlocks.clusterFading' },
      { label: 'Initial balance', path: 'tpoIb.show' },
      { label: 'Volume profile', path: 'tpoVp.show' },
      { label: 'Sell Tail', path: 'tpoTails.sellTail' },
      { label: 'Buy Tail', path: 'tpoTails.buyTail' },
      { label: 'Single prints', path: 'tpoSingle.show' },
      { label: 'POC ray', path: 'tpoPoc.timePocRay' },
    ],
  },
  liqmap: {
    settings: 'liqmap',
    items: [
      { label: 'Show liquidation map', path: 'liqmap.show' },
      { label: 'Label the largest clusters', path: 'liqmap.showLabels' },
    ],
  },
  liq: {
    settings: 'liq',
    items: [{ label: 'Show liquidity heatmap', path: 'liq.show' }],
  },
  grid: {
    settings: 'grid',
    items: [
      { label: 'Show X grid', path: 'grid.showXGrid' },
      { label: 'Show Y grid', path: 'grid.showYGrid' },
    ],
  },
};

/** Menu bar contents. Actions are dispatched by name to the host. */
export const MENUS = {
  /* Cut to what people reach for.
   *
   * Settings used to list every indicator's own dialog - DBars, OI, FPBS, NL, NS, AVWAP, Rekt,
   * CPL, CPR, Big Trades, TPO, Auto-Markers - seventeen entries in one menu. Every one of them is
   * now reachable two better ways: the Indicators window puts a gear on the row beside the
   * indicator's full name and description, and the settings search finds any of eight hundred
   * fields by name, acronym or synonym. A menu that lists them as well is not a third route, it
   * is noise in front of the four entries anyone actually opens this menu for.
   *
   * The test applied to every line: is this the FASTEST way to do the thing, or merely a way? If
   * something else is faster and better labelled, the menu entry is weight.
   */
  file: [
    { label: 'New tab', action: 'newTab' },
    { label: 'Close tab', action: 'closeTab' },
    { sep: true },
    /* Panel layout lives in the SHELL - the parent document that owns the grid - so these are
       routed up with a shell: prefix. The shell once carried them in a menu bar of its own; that
       bar is gone, and entries no surface offered were entries that did not exist. The flat menu
       hides them when the chart runs outside the shell, where there is no grid to split. */
    { label: 'Split right', action: 'shell:splitRight', shellOnly: true },
    { label: 'Split down', action: 'shell:splitDown', shellOnly: true },
    { label: '2 x 2 grid', action: 'shell:grid2x2', shellOnly: true },
    { label: 'Close panel', action: 'shell:closePanel', shellOnly: true },
    { sep: true },
    { label: 'Workspaces…', action: 'workspaces' },
    { label: 'Re-centre all windows', action: 'recenterWindows', accel: 'Ctrl P' },
    { sep: true },
    { label: 'Reload chart', action: 'reload' },
  ],
  settings: [
    { label: 'Chart Settings…', dialog: 'chart' },
    { label: 'Indicators, metrics and profiles…', action: 'indicators' },
    { label: 'Session Manager…', dialog: 'data' },
    { sep: true },
    { label: 'Key Reference Card', action: 'shortcuts' },
    { sep: true },
    /* The two destructive ones, together and last, where a slip cannot reach them. */
    { label: 'Delete cached bars and reload', action: 'clearCache', danger: true },
    { label: 'Reset all settings', action: 'resetSettings', danger: true },
  ],
  data: [
    { label: 'Select Instrument…', action: 'symbol' },
    { label: 'Track a wallet…', action: 'trackWallet' },
    { label: 'Liquidation map…', action: 'liqmapView' },
    { label: 'Jump to now', action: 'now' },
    { sep: true },
    { label: 'Data coverage…', action: 'coverage' },
    { label: 'Refresh symbol catalogue', action: 'refreshCatalogue' },
    { sep: true },
    { label: 'Re-download this day', action: 'redownloadDay' },
    { label: 'Re-download this week', action: 'redownloadWeek' },
  ],
  help: [
    { label: 'Key Reference Card', action: 'shortcuts' },
    { label: 'Data coverage', action: 'coverage' },
    { sep: true },
    { label: 'Send feedback…', action: 'feedback' },
    { label: 'About', action: 'about' },
  ],
};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* The toolbar's indicator toggles. Restored alongside the rail, for the same reason: these are
 * the fast path for someone who already knows what they want. The host is still guarded, because
 * the phone hides the row entirely. */
export function renderToggles(host, api) {
  if (!host) return;
  host.innerHTML = '';
  hideTip();
  const favs = favouriteIndicators();
  for (const ind of INDICATORS.filter((i) => favs.includes(i.id))) {
    const b = el('button', api.get(ind.path) ? 'on' : '', ind.label);
    /* The same tooltip the rail uses, rather than a native title. These labels are abbreviations
     * chosen to fit the strip - "IM", "Oi", "TSize" - so the row is unreadable until something
     * names them, and a native title arrives after a second and cannot say two things. */
    const meta = INDICATOR_META[ind.id] || {};
    b.addEventListener('mouseenter', () =>
      showTip(b, meta.name || ind.label, 'right-click for settings', meta.note, true));
    b.addEventListener('mouseleave', hideTip);
    b.addEventListener('click', () => api.toggle(ind.path));
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      api.openSettings(ind.group);
    });
    host.appendChild(b);
  }
}

/* Tool glyphs as inline SVG paths in a 16x16 box. Drawn rather than typed for the same reason the
 * pane gear is: the symbol fonts render these at wildly inconsistent weights and some ship them as
 * colour emoji, which puts a cartoon in a monochrome rail. */
/* Tool glyphs: 16x16, one stroke weight, one idea each.
 *
 * Drawn rather than typed because the symbol fonts render these at wildly inconsistent weights and
 * some ship them as colour emoji, which puts a cartoon in a monochrome rail.
 *
 * Kept strictly geometric - a bare diagonal for a trend line, a bare rule for a horizontal - with
 * no end-caps, dots or flourishes. Decorated icons are the thing that makes a toolbar look
 * generated: the reference's rail is plain line geometry and reads instantly at 15px, which
 * ornamented versions of the same shapes do not.
 */
function icon(name) {
  /* Delegates to the Lucide set. The hand-drawn 16px table that lived here is gone: hand-authored
     glyphs - a cursor sketched as a triangle, a brush as one wobbly curve - are precisely what
     reads as machine-generated. A designed set carries the optical corrections a sketch cannot.

     21 on the reference's own scale: their rail draws 28-grid glyphs in 40px rows, and 15px in a
     28px column was the single loudest "too small" in the chrome. At 21 the 24-grid stroke lands
     at ~1.75px, which is their optical weight too. */
  return lucide(name, 21);
}

/* A tooltip that follows the rail rather than the OS title attribute: the native one takes a
 * second to appear and cannot show the shortcut on its own line, and a tool palette is exactly
 * where someone is hunting for a shortcut. */
let tipEl = null;

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const esc = (v) => String(v).replace(/[&<>]/g, (c) => ESCAPES[c]);

/* `below` places the tip under the anchor instead of beside it - the toolbar runs along the top,
 * where a tip to the RIGHT would sit on the next button along. */
function showTip(anchor, title, key, note, below) {
  hideTip();
  claimHover(hideTip);
  tipEl = el('div', 'railtip' + (note ? ' has-note' : ''));
  tipEl.innerHTML = `<span>${esc(title)}</span>`
    + (key ? `<b>${esc(key)}</b>` : '')
    + (note ? `<i>${esc(note)}</i>` : '');
  document.body.appendChild(tipEl);
  const r = anchor.getBoundingClientRect();
  const t = tipEl.getBoundingClientRect();
  if (below) {
    tipEl.style.left = Math.max(4, Math.min(r.left, innerWidth - t.width - 4)) + 'px';
    tipEl.style.top = r.bottom + 5 + 'px';
  } else {
    tipEl.style.left = r.right + 6 + 'px';
    tipEl.style.top = Math.min(r.top + (r.height - t.height) / 2, innerHeight - t.height - 4) + 'px';
  }
}

/* The same tooltip the rail and the toolbar toggles use, offered to anything else that wants one.
 *
 * A native `title` is the wrong tool for a chart toolbar: it takes about a second to appear, it
 * cannot show a shortcut on its own line, and it is styled by the operating system rather than by
 * the application. Every tool people already know draws its own - instantly, with the key beside
 * the name - and that immediacy is most of why their chrome feels responsive. */
export function attachTip(node, title, key, note, below = true) {
  if (!node) return node;
  node.removeAttribute('title');
  node.addEventListener('mouseenter', () => showTip(node, title, key, note, below));
  node.addEventListener('mouseleave', hideTip);
  node.addEventListener('mousedown', hideTip);
  return node;
}

function hideTip() {
  if (tipEl) {
    tipEl.remove();
    tipEl = null;
    releaseHover(hideTip);
}
}

/* Which drawing tools sit in the floating palette.
 *
 * Twenty icons is a strip that scrolls, and a strip that scrolls is one where the tool you want is
 * always just off the edge - slower than the menu it replaced. Six or seven, chosen by the person
 * using them, is a palette you aim at without reading.
 *
 * The default is the set anyone reaches for first; the grip opens the full list to change it. */
const FAV_KEY = 'orderflow.favTools.v1';
const FAV_DEFAULT = ['cursor', 'trend', 'hray', 'rect', 'position', 'frvp', 'measure'];

/* Which INDICATORS get a chip in the toolbar.
 *
 * All thirteen were shown, and thirteen abbreviations is a wall - the row was longer than the rest
 * of the toolbar put together and most of it was never touched. Removing the row entirely was
 * tried and was worse: the two or three anyone flips constantly became a trip through a search
 * window. So it is a CHOSEN few, like the drawing palette above, with the star in the Indicators
 * window deciding membership. Default is the handful that answer "what is the flow doing".
 */
const FAV_IND_KEY = 'orderflow.favIndicators.v1';
/* One list drives BOTH surfaces: the toolbar chips are the INDICATORS entries in it, the rail
 * column is the RAIL entries. So a star in the Indicators window pins a thing wherever that thing
 * lives, and there is one answer to "why is this on my screen" rather than two.
 *
 * The default is the handful that answer the two questions people open this for - what is the flow
 * doing, and where has price spent its time. Everything else is a search away and named in full. */
/* vp left the default set at the owner's word ("not a good tool") - still a star away in the
   Indicators menu for anyone who wants it back. */
const FAV_IND_DEFAULT = ['fpbs', 'dbars', 'vol', 'tc', 'domw', 'oi', 'vwap', 'va', 'poc', 'cs', 'mrk', 'cpl', 'cpr'];

export function favouriteIndicators() {
  try {
    const saved = JSON.parse(localStorage.getItem(FAV_IND_KEY) || 'null');
    if (Array.isArray(saved)) return saved;
  } catch { /* corrupt entry falls back to the default */ }
  return FAV_IND_DEFAULT;
}

export function setFavouriteIndicators(ids) {
  try {
    localStorage.setItem(FAV_IND_KEY, JSON.stringify(ids));
  } catch { /* private mode: the choice lasts the session */ }
}

export function toggleFavouriteIndicator(id) {
  const favs = favouriteIndicators();
  setFavouriteIndicators(favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id]);
}

export function favouriteTools() {
  try {
    const saved = JSON.parse(localStorage.getItem(FAV_KEY) || 'null');
    if (Array.isArray(saved) && saved.length) return saved;
  } catch { /* corrupt entry falls back to the default */ }
  return FAV_DEFAULT;
}

export function setFavouriteTools(ids) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(ids));
  } catch { /* private mode: the choice lasts the session */ }
}

/* ------------------------------------------------------- grouped drawing tools

   The reference's rail packs its dozens of tools into a handful of GROUP buttons: the icon
   shows the group's current tool, clicking arms it, and a small arrow opens a flyout listing
   the whole category - names, shortcut hints, star-to-pin. Ours had one flat row per tool,
   which is exactly the noise he asked to lose: "make it clean, no noise."

   A group button remembers its last-used tool, so the rail reads as YOUR six tools rather
   than our taxonomy. Starred tools get pinned as their own rows under the groups. */

const TOOL_GROUPS = [
  { id: 'gCursor', title: 'Cursor', tools: ['cursor'] },
  /* Sectioned flyouts, the reference's own taxonomy: uppercase section heads inside one menu.
     A group with `sections` derives its flat tool list below. The owner's brief, verbatim:
     "my user base is trading view people... make so they feel at home." Same sections, same
     order, and every row a working tool. (Vertical line stays out at his word.) */
  { id: 'gLines', title: 'Trend lines', sections: [
    { title: 'Trend lines', tools: ['trend', 'ray', 'infoline', 'extline', 'trendangle', 'hline', 'hray', 'crossline'] },
    { title: 'Channels', tools: ['pchannel', 'regtrend', 'flatchan', 'dchannel'] },
    { title: 'Pitchforks', tools: ['pitchfork', 'schiff', 'mschiff', 'insidefork'] },
  ] },
  { id: 'gFib', title: 'Fibonacci', tools: ['fib'] },
  { id: 'gProject', title: 'Forecasting and volume', sections: [
    { title: 'Forecasting', tools: ['plong', 'pshort'] },
    { title: 'Volume-based', tools: ['avwap', 'frvp'] },
  ] },
  { id: 'gShapes', title: 'Brushes and shapes', sections: [
    { title: 'Brushes', tools: ['brush', 'highlight'] },
    { title: 'Arrows', tools: ['arrow', 'amarkUp', 'amarkDown'] },
    { title: 'Shapes', tools: ['rect', 'rotrect', 'path', 'circle', 'ellipse', 'polyline', 'triangle', 'arc', 'curve', 'dcurve'] },
  ] },
  /* Text wears its own rail slot - the T every reference user reaches for without looking. */
  { id: 'gText', title: 'Text', tools: ['text'] },
  { id: 'gMeasure', title: 'Measurers', tools: ['measure', 'prange', 'drange', 'dprange'] },
  { id: 'gZoom', title: 'Zoom in', tools: ['zoomin'] },
];
for (const g of TOOL_GROUPS) if (g.sections) g.tools = g.sections.flatMap((sec) => sec.tools);

const LAST_TOOL_KEY = 'orderflow.toolGroups.v1';
const PIN_KEY = 'orderflow.railToolPins.v1';

const loadJson = (k, fall) => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || 'null');
    return v ?? fall;
  } catch {
    return fall;
  }
};
const saveJson = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch { /* private mode */ }
};

export const pinnedTools = () => loadJson(PIN_KEY, []);
export function togglePinnedTool(id) {
  const cur = pinnedTools();
  saveJson(PIN_KEY, cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
}

let openFly = null;
function closeToolFlyout() {
  if (openFly) {
    openFly.remove();
    openFly = null;
  }
}
document.addEventListener('pointerdown', (e) => {
  if (openFly && !openFly.contains(e.target)) closeToolFlyout();
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeToolFlyout();
});

/** The category flyout beside a rail group button. */
/* A small popover of action rows off a rail button - the trash and magnet menus. Reuses the
   toolfly dress. Rows: { label, checked, danger, keep, act }. `keep` rows do not close. */
function openRailFly(btn, build) {
  closeToolFlyout();
  const fly = el('div', 'toolfly');
  const paint = () => {
    fly.innerHTML = '';
    for (const row of build()) {
      if (row.head) { fly.appendChild(el('div', 'toolfly-head', row.head)); continue; }
      if (row.sep) { fly.appendChild(el('div', 'toolfly-sep')); continue; }
      const r = el('button', 'toolfly-row' + (row.danger ? ' danger' : '') + (row.off ? ' off' : ''));
      if (row.icon) r.appendChild(icon(row.icon));
      const name = el('span', 'toolfly-name', row.label);
      r.appendChild(name);
      if (row.off) {
        r.disabled = true;
        if (row.why) r.appendChild(el('span', 'toolfly-why', row.why));
      } else if (row.checked !== undefined) {
        const tick = el('span', 'toolfly-tick');
        if (row.checked) tick.appendChild(lucide('check', 13));
        r.appendChild(tick);
      }
      if (!row.off) r.addEventListener('click', () => {
        row.act();
        if (row.keep) paint();
        else closeToolFlyout();
      });
      fly.appendChild(r);
    }
  };
  paint();
  document.body.appendChild(fly);
  const r = btn.getBoundingClientRect();
  const fr = fly.getBoundingClientRect();
  fly.style.left = Math.round(r.right + 6) + 'px';
  fly.style.top = Math.round(Math.min(r.top, innerHeight - fr.height - 8)) + 'px';
  openFly = fly;
}

const REMOVE_LOCKED_KEY = 'orderflow.removeLocked.v1';

/* One tool row, shared by the group flyouts and the search panel: icon, name, chord, star. */
function toolRow(t, api, groupId) {
  const row = el('button', 'toolfly-row' + (api.activeTool() === t.id ? ' on' : ''));
  row.appendChild(icon(t.icon));
  row.appendChild(el('span', 'toolfly-name', t.title));
  if (t.key) row.appendChild(el('kbd', null, t.key.replace(' ', ' + ')));
  const star = el('span', 'toolfly-star' + (pinnedTools().includes(t.id) ? ' on' : ''));
  star.appendChild(lucide('star', 13));
  star.title = 'Pin to the toolbar';
  star.addEventListener('pointerdown', (e) => e.stopPropagation());
  star.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePinnedTool(t.id);
    star.classList.toggle('on');
    if (api.refreshChrome) api.refreshChrome();
  });
  row.appendChild(star);
  row.addEventListener('click', () => {
    if (groupId) {
      const last = loadJson(LAST_TOOL_KEY, {});
      last[groupId] = t.id;
      saveJson(LAST_TOOL_KEY, last);
    }
    closeToolFlyout();
    api.setTool(t.id);
  });
  return row;
}

function openToolFlyout(btn, group, api) {
  closeToolFlyout();
  const specs = api.tools();
  const fly = el('div', 'toolfly');
  /* A sectioned group speaks through its section heads alone, as the reference's flyout does;
     a plain group keeps its single title. */
  const sections = group.sections ?? [{ title: group.title, tools: group.tools }];
  for (const sec of sections) {
    fly.appendChild(el('div', 'toolfly-head', sec.title));
    for (const tid of sec.tools) {
      const t = specs.find((x) => x.id === tid);
      if (!t) continue;
      fly.appendChild(toolRow(t, api, group.id));
    }
  }
  document.body.appendChild(fly);
  const r = btn.getBoundingClientRect();
  const fr = fly.getBoundingClientRect();
  fly.style.left = Math.round(r.right + 6) + 'px';
  fly.style.top = Math.round(Math.min(r.top, innerHeight - fr.height - 8)) + 'px';
  openFly = fly;
}

/* Search across EVERY tool, the ask behind "how else are they gonna know what tool is what":
   type a few letters, see the matches under their section names, star or arm from the row. */
function openToolSearch(btn, api) {
  closeToolFlyout();
  const specs = api.tools();
  const fly = el('div', 'toolfly toolfly-searchwrap');
  const inp = el('input', 'toolfly-search');
  inp.type = 'text';
  inp.placeholder = 'Search tools';
  fly.appendChild(inp);
  const list = el('div', 'toolfly-list');
  fly.appendChild(list);
  const paint = () => {
    list.innerHTML = '';
    const q = inp.value.trim().toLowerCase();
    for (const g of TOOL_GROUPS) {
      const sections = g.sections ?? [{ title: g.title, tools: g.tools }];
      for (const sec of sections) {
        const hits = sec.tools
          .map((tid) => specs.find((x) => x.id === tid))
          .filter((t) => t && (!q || t.title.toLowerCase().includes(q)
            || sec.title.toLowerCase().includes(q)));
        if (!hits.length) continue;
        list.appendChild(el('div', 'toolfly-head', sec.title));
        for (const t of hits) list.appendChild(toolRow(t, api, g.id));
      }
    }
    if (!list.childElementCount) list.appendChild(el('div', 'toolfly-none', 'Nothing matches'));
  };
  inp.addEventListener('input', paint);
  paint();
  document.body.appendChild(fly);
  const r = btn.getBoundingClientRect();
  fly.style.left = Math.round(r.right + 6) + 'px';
  fly.style.top = Math.round(Math.max(8, Math.min(r.top, innerHeight - fly.getBoundingClientRect().height - 8))) + 'px';
  openFly = fly;
  inp.focus();
}

/* The reference's two-part slot: the SQUARE is the action, the skinny strip on its right edge
   opens the options - each half with its own hover label. The strip appears on slot hover. */
function slotWith(host, mainBtn, sideLabel, openSet) {
  const slot = el('div', 'slot');
  slot.appendChild(mainBtn);
  if (openSet) {
    const side = el('button', 'tool-side');
    side.appendChild(lucide('chevronRight', 8));
    side.addEventListener('pointerdown', (e) => e.stopPropagation());
    side.addEventListener('click', (e) => {
      e.stopPropagation();
      hideTip();
      openSet();
    });
    side.addEventListener('mouseenter', () => showTip(side, sideLabel));
    side.addEventListener('mouseleave', hideTip);
    slot.appendChild(side);
  }
  host.appendChild(slot);
  return slot;
}

/* The cursor SET as the reference offers it - and every row is real: Demonstration is the
   presenter's spotlight ring, Magic trails sparkles, Eraser deletes what it clicks. */
function openCursorFly(btn, api) {
  const pick = (t) => () => { api.setCursorType(t); api.setTool('cursor'); api.refreshChrome?.(); };
  openRailFly(btn, () => [
    { label: 'Cross', icon: 'cross', checked: api.cursorType() === 'cross', act: pick('cross') },
    { label: 'Dot', icon: 'dotCursor', checked: api.cursorType() === 'dot', act: pick('dot') },
    { label: 'Arrow', icon: 'cursor', checked: api.cursorType() === 'arrow', act: pick('arrow') },
    { label: 'Demonstration', icon: 'demoCursor', checked: api.cursorType() === 'demo', act: pick('demo') },
    { label: 'Magic', icon: 'wand', checked: api.cursorType() === 'magic', act: pick('magic') },
    { sep: true },
    { label: 'Eraser', icon: 'eraserIcon', checked: api.cursorType() === 'eraser', act: pick('eraser') },
    { sep: true },
    { label: 'Values tooltip on long press', off: true, why: 'not built yet' },
  ]);
}

export function renderRail(host, api) {
  host.innerHTML = '';
  hideTip();

  /* On a phone the rail IS the palette, so it shows favourites and carries a grip that opens the
     rest. On a desktop the column has room for everything and no grip is needed. */
  const palette = document.documentElement.hasAttribute('data-mobile');
  if (palette && api.toolPicker) {
    const grip = el('button', 'fav-grip');
    grip.title = 'Choose which tools live here';
    grip.addEventListener('click', (e) => { e.stopPropagation(); api.toolPicker(grip); });
    host.appendChild(grip);
  }

  /* Drawing tools first, then the plugin toggles, separated by a rule - the same split the
   * reference uses. The two halves behave differently: a tool ARMS the pointer, a plugin toggles
   * something on the chart, and mixing them without a divider makes the rail unreadable. */
  const favs = palette ? favouriteTools() : null;
  if (palette) {
    /* the floating palette keeps its flat, personally-picked row */
    const tools = api.tools().filter((t) => favs.includes(t.id)).sort((a, b) => favs.indexOf(a.id) - favs.indexOf(b.id));
    for (const t of tools) {
      const b = el('button', 'tool' + (api.activeTool() === t.id ? ' on' : ''));
      b.appendChild(icon(t.icon));
      b.addEventListener('click', () => api.setTool(t.id));
      b.addEventListener('mouseenter', () => showTip(b, t.title, t.key));
      b.addEventListener('mouseleave', hideTip);
      host.appendChild(b);
    }
  } else {
    /* THE RAIL: group buttons, the reference's grammar. The icon is the group's current tool,
       the click arms it, the arrow (or a right-click) opens the category. */
    const specs = api.tools();
    const last = loadJson(LAST_TOOL_KEY, {});
    const active = api.activeTool();
    const grouped = new Set();
    for (const g of TOOL_GROUPS) for (const tid of g.tools) grouped.add(tid);

    for (const g of TOOL_GROUPS) {
      const inGroup = g.tools.includes(active);
      const curId = inGroup ? active : (g.tools.includes(last[g.id]) ? last[g.id] : g.tools[0]);
      let t = specs.find((x) => x.id === curId);
      if (g.id === 'gCursor' && api.cursorType) {
        const ct = api.cursorType();
        t = { ...t, icon: ct === 'cross' ? 'cross' : ct === 'dot' ? 'dotCursor' : 'cursor' };
      }
      if (!t) continue;
      const b = el('button', 'tool grp' + (inGroup && active !== 'cursor' ? ' on' : '')
        + (g.id === 'gCursor' && active === 'cursor' ? ' on' : ''));
      b.appendChild(icon(t.icon));
      /* TWO-PART SLOT, his spec against the reference's own anatomy: "main button to click
         that icon itself. And then a small tiny button on the right side of it." The square
         ARMS the group's current tool; the strip - with its own hover label naming the set -
         opens the flyout. Right-click on the square is the same door as the strip. */
      const openSet = g.id === 'gCursor'
        ? () => openCursorFly(b, api)
        : (g.tools.length > 1 ? () => openToolFlyout(b, g, api) : null);
      b.addEventListener('click', () => {
        hideTip();
        api.setTool(curId);
      });
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideTip();
        if (openSet) openSet();
      });
      b.addEventListener('mouseenter', () => showTip(b, t.title, t.key));
      b.addEventListener('mouseleave', hideTip);
      slotWith(host, b, g.title, openSet);
    }

    /* pinned singles, the stars from the flyouts */
    const pins = pinnedTools().filter((id) => specs.some((x) => x.id === id));
    if (pins.length) host.appendChild(el('div', 'rail-sep'));
    for (const id of pins) {
      const t = specs.find((x) => x.id === id);
      const b = el('button', 'tool' + (api.activeTool() === t.id ? ' on' : ''));
      b.appendChild(icon(t.icon));
      b.addEventListener('click', () => api.setTool(t.id));
      b.addEventListener('mouseenter', () => showTip(b, t.title, t.key));
      b.addEventListener('mouseleave', hideTip);
      host.appendChild(b);
    }

    /* anything the taxonomy misses still gets a row - a tool must never become unreachable */
    for (const t of specs) {
      if (grouped.has(t.id) || pins.includes(t.id) || t.legacy) continue;
      const b = el('button', 'tool' + (api.activeTool() === t.id ? ' on' : ''));
      b.appendChild(icon(t.icon));
      b.addEventListener('click', () => api.setTool(t.id));
      b.addEventListener('mouseenter', () => showTip(b, t.title, t.key));
      b.addEventListener('mouseleave', hideTip);
      host.appendChild(b);
    }
  }

  if (palette) return;   // the palette is drawing tools only; the rest lives in the hub

  {
    const sr = el('button', 'tool');
    sr.appendChild(icon('search'));
    sr.addEventListener('click', () => { hideTip(); openToolSearch(sr, api); });
    sr.addEventListener('mouseenter', () => showTip(sr, 'Search tools', '',
      'Every drawing tool by name - star one to pin it here'));
    sr.addEventListener('mouseleave', hideTip);
    host.appendChild(sr);
  }

  host.appendChild(el('div', 'rail-sep'));

  /* The plugin column, restored.
   *
   * It was taken out for a while on the argument that a stack of three-letter codes is unreadable
   * to anyone who does not already know them. That argument is true and it was still the wrong
   * call: the people using this DO already know them, it is the reference tool's own grammar, and
   * routing every flip through a search window turned a one-click habit into a hunt. Discovery and
   * FREQUENCY are different problems - the Indicators window solves the first, and this column is
   * the second. A tooltip on hover gives every button its full name, which is the cheap half of
   * what removing it was trying to buy. */
  const railFavs = favouriteIndicators();
  for (const item of RAIL.filter((r) => railFavs.includes(r.id))) {
    const b = el('button', api.get(item.path) ? 'on' : '', item.label);
    /* Left-click opens the item's menu, as the reference does. A bare toggle is a worse
     * affordance: "CPL" says nothing about what CPL can do, and the two or three flips anyone
     * actually reaches for should not require a trip to a settings window. */
    b.addEventListener('click', () => {
      hideTip();
      const menu = RAIL_MENUS[item.id];
      if (menu && api.railMenu) api.railMenu(b, item, menu);
      else api.toggle(item.path);
    });
    b.addEventListener('mouseenter', () =>
      showTip(b, (INDICATOR_META[item.id] || {}).name || item.title, 'click for options',
        (INDICATOR_META[item.id] || {}).note));
    b.addEventListener('mouseleave', hideTip);
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideTip();
      api.openSettings(item.group);
    });
    host.appendChild(b);
  }

  /* The utility block, at the foot: things that act ON the drawings rather than making one.
   *
   * The reference charting tool people are switching FROM puts exactly this at the bottom of its
   * rail - magnet, then the destructive verbs - and a rail that ends in the last drawing tool
   * makes those look like features that do not exist. Separated by a rule because a toggle and a
   * tool behave differently: one arms the pointer, the other changes how it lands. */
  host.appendChild(el('div', 'rail-sep'));

  if (api.magnet) {
    const mag = el('button', 'tool' + (api.magnet() ? ' on' : ''));
    mag.appendChild(icon('magnet'));
    /* CLICK opens the set, as the reference does - choosing the armed strength again turns
       the magnet off, so on/off never needs a second control. */
    const magFly = () => {
      hideTip();
      openRailFly(mag, () => [
        { label: 'Weak magnet', checked: api.magnet() && api.magnetMode() === 'weak',
          act: () => {
            if (api.magnet() && api.magnetMode() === 'weak') api.toggleMagnet();
            else api.setMagnetMode('weak');
            api.refreshChrome?.();
          } },
        { label: 'Strong magnet', checked: api.magnet() && api.magnetMode() === 'strong',
          act: () => {
            if (api.magnet() && api.magnetMode() === 'strong') api.toggleMagnet();
            else api.setMagnetMode('strong');
            api.refreshChrome?.();
          } },
        { sep: true },
        { label: 'Snap to indicators', off: true, why: 'not built yet' },
      ]);
    };
    mag.addEventListener('click', () => { hideTip(); api.toggleMagnet(); api.refreshChrome?.(); });
    mag.addEventListener('contextmenu', (e) => { e.preventDefault(); magFly(); });
    mag.addEventListener('mouseenter', () => showTip(mag, 'Magnet', 'M',
      api.magnet()
        ? (api.magnetMode() === 'strong' ? 'Strong: every point lands on an extreme' : 'Weak: snaps only near an extreme')
        : 'Off - click to turn on'));
    mag.addEventListener('mouseleave', hideTip);
    slotWith(host, mag, 'Magnet mode', magFly);
  }

  /* The pencil-lock: a committed shape re-arms its tool instead of handing the pointer back. */
  if (api.keepDrawing) {
    const keep = el('button', 'tool' + (api.keepDrawing() ? ' on' : ''));
    keep.appendChild(icon('pencil'));
    keep.addEventListener('click', () => { hideTip(); api.setKeepDrawing(!api.keepDrawing()); });
    keep.addEventListener('mouseenter', () => showTip(keep, 'Keep drawing',
      '', 'Stay on the same tool after each drawing instead of returning to the cursor'));
    keep.addEventListener('mouseleave', hideTip);
    host.appendChild(keep);
  }

  /* The padlock: click opens the set, the reference's own grammar. Rows that need systems
     this product does not have yet say so instead of pretending. */
  if (api.allLocked) {
    const lk = el('button', 'tool' + (api.allLocked() ? ' on' : ''));
    lk.appendChild(icon(api.allLocked() ? 'lock' : 'unlock'));
    const lkFly = () => openRailFly(lk, () => [
      { label: 'Lock drawings', checked: api.allLocked(),
        act: () => { api.setAllLocked(!api.allLocked()); api.refreshChrome?.(); } },
      { label: 'Lock indicators', off: true, why: 'not built yet' },
      { label: 'Lock all', off: true, why: 'needs indicator locking' },
    ]);
    lk.addEventListener('click', () => {
      hideTip();
      api.setAllLocked(!api.allLocked());
      api.refreshChrome?.();
    });
    lk.addEventListener('contextmenu', (e) => { e.preventDefault(); lkFly(); });
    lk.addEventListener('mouseenter', () => showTip(lk,
      api.allLocked() ? 'Drawings locked' : 'Lock drawings', '',
      'Locked drawings stay visible but cannot be moved; new drawings still work'));
    lk.addEventListener('mouseleave', hideTip);
    slotWith(host, lk, 'Lock…', lkFly);
  }

  /* The eye: same set shape. Hiding drawings is real; the rest is named and dimmed until the
     systems behind them exist. */
  if (api.drawingsHidden) {
    const eye = el('button', 'tool' + (api.drawingsHidden() ? ' on' : ''));
    eye.appendChild(icon(api.drawingsHidden() ? 'eyeOff' : 'eye'));
    const eyeFly = () => openRailFly(eye, () => [
      { label: api.drawingsHidden() ? 'Show drawings' : 'Hide drawings', checked: api.drawingsHidden(),
        act: () => { api.setDrawingsHidden(!api.drawingsHidden()); api.refreshChrome?.(); } },
      { label: 'Hide indicators', off: true, why: 'not built yet' },
      { label: 'Hide positions and orders', off: true, why: 'no positions here' },
    ]);
    eye.addEventListener('click', () => {
      hideTip();
      api.setDrawingsHidden(!api.drawingsHidden());
      api.refreshChrome?.();
    });
    eye.addEventListener('contextmenu', (e) => { e.preventDefault(); eyeFly(); });
    eye.addEventListener('mouseenter', () => showTip(eye,
      api.drawingsHidden() ? 'Drawings hidden' : 'Hide drawings', '',
      'Hidden drawings are untouchable too - nothing to grab by accident'));
    eye.addEventListener('mouseleave', hideTip);
    slotWith(host, eye, 'Hide…', eyeFly);
  }

  if (api.clearDrawings) {
    const bin = el('button', 'tool');
    bin.appendChild(icon('trash'));
    /* The square REMOVES DRAWINGS - the reference's main-trash action - honouring the
       locked-drawings promise unless the set's own toggle says otherwise. The counting menu
       lives behind the side strip. */
    bin.addEventListener('click', () => {
      hideTip();
      api.clearDrawings({ includeLocked: localStorage.getItem(REMOVE_LOCKED_KEY) === '1' });
    });
    const binFly = () => {
      hideTip();
      /* A MENU, not a nuke: the reference counts what each row will take with it, and the
         locked-drawings promise is broken only by the explicit toggle at the foot. */
      openRailFly(bin, () => {
        const c = api.drawingCounts ? api.drawingCounts() : { drawings: 0, locked: 0 };
        const removeLocked = localStorage.getItem(REMOVE_LOCKED_KEY) === '1';
        const enabledInd = INDICATORS.filter((x) => {
          try { return !!api.get(x.path); } catch { return false; }
        });
        const nDraw = removeLocked ? c.drawings : c.drawings - c.locked;
        const nInd = enabledInd.length;
        const wipeInd = () => { for (const x of enabledInd) api.toggle(x.path); };
        return [
          { label: `Remove ${nDraw} drawing${nDraw === 1 ? '' : 's'}`, danger: true,
            act: () => api.clearDrawings({ includeLocked: removeLocked }) },
          { label: `Remove ${nInd} indicator${nInd === 1 ? '' : 's'}`, danger: true, act: wipeInd },
          { label: `Remove ${nDraw + nInd} drawings & indicators`, danger: true,
            act: () => { api.clearDrawings({ includeLocked: removeLocked }); wipeInd(); } },
          { sep: true },
          { label: 'Always remove locked drawings', checked: removeLocked, keep: true,
            act: () => localStorage.setItem(REMOVE_LOCKED_KEY, removeLocked ? '0' : '1') },
        ];
      });
    };
    bin.addEventListener('contextmenu', (e) => { e.preventDefault(); binFly(); });
    bin.addEventListener('mouseenter', () => showTip(bin, 'Remove drawings', '',
      'The side strip counts drawings and indicators before it takes them'));
    bin.addEventListener('mouseleave', hideTip);
    slotWith(host, bin, 'Remove…', binFly);
  }

  /* The object tree, at the foot of the rail rather than in the plugin block above it.
   *
   * It was reachable only by pressing "/", which is fine once you know and invisible until then -
   * and it is not a plugin: it does not put anything on the chart, it lists what is already
   * there. Bottom of the rail, under a rule, next to the panel it opens. */
  host.appendChild(el('div', 'rail-grow'));
  if (api.objects) {
    const ob = el('button', 'rail-obj' + (api.objectsOpen && api.objectsOpen() ? ' on' : ''));
    ob.appendChild(icon('layers'));
    ob.addEventListener('click', () => { hideTip(); api.objects(); });
    ob.addEventListener('mouseenter', () => showTip(ob, 'Objects', '/'));
    ob.addEventListener('mouseleave', hideTip);
    host.appendChild(ob);
  }
}

/** Connection state + health readouts. */
export function renderStatus(ids, api) {
  const conn = document.getElementById('conn');
  if (conn) {
    /* ONE readout, not one per venue.
     *
     * A lamp per feed is a monitoring dashboard, and this is a chart: the question is whether the
     * tape is live, and the answer is one word. The per-venue detail is still there on hover,
     * where it costs nothing to carry and is exactly what you want the moment the word changes.
     *
     * It also stops being a green dot when everything is fine. A permanently lit indicator tells
     * you nothing - the informative state is the broken one, so that is the only one that takes a
     * colour. */
    const venues = api.venues();
    const up = venues.filter((v) => v.up);
    conn.innerHTML = '';
    if (venues.length) {
      /* "Connected", with a lit dot, rather than "Live".
       *
       * Live is a claim about the DATA and it is the one thing a stale feed would also say. What
       * this readout actually knows is whether the socket is up, so it says that - and the dot
       * carries the state, which is how every desk tool marks a connection. */
      const ok = up.length === venues.length;
      const label = ok ? 'Connected'
        : up.length ? `${up.length}/${venues.length} feeds`
        : 'Disconnected';
      const i = el('i', ok ? 'up' : 'down', label);
      i.title = venues.map((v) => `${v.name}: ${v.up ? 'connected' : 'not connected'}`).join(', ');
      conn.appendChild(i);
    }
  }
  const set = (id, v) => {
    const n = document.getElementById(id);
    if (n) n.innerHTML = n.textContent.split(' ')[0] + ' <b>' + v + '</b>';
  };
  set('statFps', ids.fps);
  set('statBars', ids.bars);
  set('statLat', ids.lat);
}

export function renderStatusBar(fields) {
  for (const [id, value] of Object.entries(fields)) {
    const n = document.getElementById(id);
    if (n) n.innerHTML = value;
  }
}

/** Menu bar dropdowns, built from MENUS. */
/* The menu bar's wiring lived here.
 *
 * Both documents dropped their `.mi` buttons - the shell has no menu bar at all now, and the panel
 * reaches File / Settings / Data / Help / Workspaces through the single ⋯ at the right of its own
 * toolbar, which builds the same MENUS table into one flat menu. This function found no buttons to
 * bind and every handler it installed was unreachable, so it went with them. MENUS stays: it is
 * still the one table those menus are built from. */
