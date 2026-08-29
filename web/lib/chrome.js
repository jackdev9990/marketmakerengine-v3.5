import { lucide, starGlyphs } from './icons.js';
import { drawIcon, hasDrawIcon } from './draw-icons.js';
import { claimHover, releaseHover } from './hover-guard.js';
import { softFocus } from './device.js';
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
    note: 'Profile by time spent at price rather than volume at price' },
  liq: { name: 'Heat - Order Book Heatmap', cat: 'Order flow',
    note: 'Resting limit orders drawn against time - a line while the size sits there, ending where it was filled or pulled. Bybit' },
  liqmap: { name: 'Liquidation Levels (Hyperliquid)', cat: 'Order flow',
    note: 'The liquidation heatmap drawn on the chart. Where the biggest accounts get forced out - longs below price, shorts above' },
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
    note: 'The depth ladder and the tape as their own panel, docked right or floating. Live only' },
  dbook: { name: 'Order book on chart', cat: 'Order flow',
    note: 'Depth bars on the price axis - the length of a bar is the size resting there. Live only' },
};

export const INDICATORS = [
  { id: 'fpbs', label: 'FPBS', path: 'fpbs.show', group: 'fpbs' },
  { id: 'tape', label: 'TSize', path: 'tape.show', group: 'tape' },
  { id: 'dbars', label: 'DBars', path: 'dbars.show', group: 'dbars' },
  { id: 'vol', label: 'Vol', path: 'vol.show', group: 'vol' },
  { id: 'tc', label: 'TC', path: 'tc.show', group: 'tc' },
  { id: 'domw', label: 'DOM', path: 'domWin.show', group: 'domWin' },
  { id: 'dbook', label: 'Book', path: 'dbook.show', group: 'dbook' },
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
  { id: 'liq', label: 'Heat', path: 'liq.show', group: 'liq', title: 'Order book heatmap - resting limit orders over time (Bybit)' },
  { id: 'liqmap', label: 'LiqM', path: 'liqmap.show', group: 'liqmap', title: 'Liquidation levels (Hyperliquid)' },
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
  /* THE ON/OFF SURFACE, not a shortcut to two of the settings.
   *
   * This offered "Show auto-markers" and "UTC day markers" - the second of which is a different
   * feature that happens to live in the same settings group - and nothing else. Anyone who wanted
   * yesterday's levels off and today's on had to open a window, find the right page of nine, and
   * flip a switch, for a decision that is made and unmade several times an hour.
   *
   * The six periods are the thing people actually turn on and off, so the six periods are what
   * the menu holds, in words rather than in prefixes. Presets sit under them for the case where
   * the answer is "not these, those", and the window is at the foot as it is on every rail menu. */
  mrk: {
    settings: 'markers',
    items: [
      { label: 'Show auto-markers', path: 'markers.show' },
      { head: 'Periods' },
      { label: 'Today', path: 'mrkDay.enable' },
      { label: 'Yesterday', path: 'mrkPrevDay.enable' },
      { label: 'This week', path: 'mrkWeek.enable' },
      { label: 'Last week', path: 'mrkPrevWeek.enable' },
      { label: 'This month', path: 'mrkMonth.enable' },
      { label: 'Last month', path: 'mrkPrevMonth.enable' },
      { head: 'Presets' },
      { label: 'Day trading', preset: 'intraday' },
      { label: 'Swing', preset: 'swing' },
      { label: 'Value areas only', preset: 'value' },
      { label: 'Clear every level', preset: 'none' },
    ],
  },
  big: {
    settings: 'btMarket',
    items: [
      { label: 'Show big trades: Market', path: 'btMarket.show' },
      { label: 'Show big trades: Limit', path: 'btLimit.show' },
      { label: 'Show big trades: Live', path: 'btLive.show' },
      { label: 'Tape panel (time & sales)', path: 'tape.show' },
      /* The one control worth reaching for without opening a window: what a circle's size MEANS.
         Day and Fixed hold still while the chart is zoomed, Visible does not - and which of the
         three is on is not visible from the marks themselves, which is exactly the case a ticked
         group in a menu exists for. Market's, because market is the panel this menu settles on. */
      { head: 'Size scale (market)' },
      { label: 'Day: the largest print of the day', set: 'btMarket.sizeBasis', value: 'Day' },
      { label: 'Fixed: a stated dollar range', set: 'btMarket.sizeBasis', value: 'Fixed (USD)' },
      { label: 'Visible: what is on screen', set: 'btMarket.sizeBasis', value: 'Visible' },
      /* The sentence people actually say. The precise controls are three numbers per panel and
         they stay where they are; this is the one click for "I cannot see them". */
      { head: 'Circle size' },
      { label: 'Small', preset: 'btSmall' },
      { label: 'Medium', preset: 'btMedium' },
      { label: 'Large', preset: 'btLarge' },
      { head: 'Market bubbles' },
      { label: 'Numbers on the bubbles', path: 'btMarket.showText' },
      { label: 'Size key in the corner', path: 'btMarket.sizeKey' },
      { label: 'Behind the candles', path: 'btMarket.behindCandles' },
    ],
  },
  rkt: {
    settings: 'rekt',
    items: [
      { label: 'Show Rekt (liquidations)', path: 'rekt.show' },
      /* Auto-size reads the whole recorded feed, not the visible slice - so this is a choice
         between "the biggest liquidation there was" and "this many dollars", and neither of them
         changes when the chart is zoomed. */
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
  /* The reference's quick-access menu, all eighteen of its rows that mean something here.
   *
   * It used to carry only the booleans, on the grounds that the four colour-scheme rows are one
   * pick in the full settings window. That is true and it was the wrong call: choosing how the
   * profile is coloured is the most-used TPO action there is - it is why the reference gives it
   * four of its eighteen rows - and sending it to a settings tree made the quick menu a menu that
   * does not do the quick thing. They are here as a one-of-four group. */
  tpo: {
    settings: 'tpo',
    items: [
      { label: 'Show TPO', path: 'tpo.show' },
      { label: 'TPO Chart mode', path: 'tpo.chartMode' },
      { head: 'Colour' },
      { label: 'Mono', set: 'tpoBlocks.colorMode', value: 'TPO Mono Color' },
      { label: 'Heat map', set: 'tpoBlocks.colorMode', value: 'TPO HeatMap' },
      { label: 'Candle up / down', set: 'tpoBlocks.colorMode', value: 'TPO Candle Up/Down' },
      { label: 'Delta per price', set: 'tpoBlocks.colorMode', value: 'TPO Delta Per Price' },
      { label: 'Use chart cluster mode', set: 'tpoBlocks.colorMode', value: 'Use Chart Cluster Mode' },
      { label: 'No fill', set: 'tpoBlocks.colorMode', value: 'None' },
      { head: 'Profile' },
      { label: 'Show TPO Letters', path: 'tpoBlocks.showLetters' },
      { label: 'Expand Blocks', path: 'tpoBlocks.expandBlocks' },
      { label: 'Expand Letters', path: 'tpoBlocks.expandLetters' },
      { label: 'Add cluster fading', path: 'tpoBlocks.clusterFading' },
      { head: 'Structure' },
      { label: 'Initial balance', path: 'tpoIb.show' },
      { label: 'Volume profile', path: 'tpoVp.show' },
      { label: 'Sell Tail', path: 'tpoTails.sellTail' },
      { label: 'Buy Tail', path: 'tpoTails.buyTail' },
      { label: 'Single prints', path: 'tpoSingle.show' },
      { label: 'POC ray', path: 'tpoPoc.timePocRay' },
      /* Item 17 of the reference's menu. A VERB, not a switch: it has no settings path behind it,
         it undoes something, and it is only offered when there is something to undo. Merging
         itself is a shift-click on a profile - there is no header row on a chart to click. */
      { label: 'Reset all merges', act: 'tpoResetMerges', when: 'tpoMerges' },
    ],
  },
  liqmap: {
    settings: 'liqmap',
    items: [
      { label: 'Show liquidation levels', path: 'liqmap.show' },
    ],
  },
  liq: {
    settings: 'liq',
    items: [{ label: 'Show the order book heatmap', path: 'liq.show' }],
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
    { label: 'Add widget…', action: 'shell:addWidget', shellOnly: true },
    /* Named for where THIS panel ends up, not where the new one is put - "Split right" moved the
       panel you were looking at to the left, which is the opposite of what the words suggest to
       everyone who has not read splitAt. Both directions are offered because half the reason to
       split a feed is to choose which side of the screen it lives on. */
    { label: 'Keep this on the left', action: 'shell:splitRight', shellOnly: true },
    { label: 'Keep this on the right', action: 'shell:splitLeft', shellOnly: true },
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
    { label: 'Tracked wallets…', action: 'trackedWallets' },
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

/* The toolbar's pinned-indicator chips: whatever has been starred in the Indicators window, in
 * the reference tool's order, and nothing when nothing has been starred. The host is still
 * guarded, because the phone hides the row entirely. */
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
      showTip(b, meta.name || ind.title || ind.label, 'right-click for settings', meta.note, true));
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
/* One glyph, from whichever of the two families owns the name.
 *
 * There are two on purpose. The chrome set (web/lib/icons.js) dresses menus, dialogs and the
 * status bar. The DRAWING set (web/lib/draw-icons.js) dresses the rail and the tool flyouts, and
 * it exists because a charting instrument - a pitchfork, a disjoint channel, a fixed-range volume
 * profile - is in no general icon set, and because the rail's glyphs have to be hairlines on the
 * 28 box or the column reads as a strip of small solid shapes instead of an instrument.
 */
function icon(name, size = 28) {
  /* THE DRAWING FAMILY FIRST. web/lib/draw-icons.js draws the instruments on the reference's own
     28 box as filled one-unit hairlines - see tools/gen-draw-icons.mjs for why that grid and that
     weight, both of which are measured off the running product rather than remembered. Anything
     the family does not have is chrome, and falls through to the chrome set at a size that
     matches: a 28-grid hairline and a 24-grid glyph are not the same number of pixels. */
  return hasDrawIcon(name) ? drawIcon(name, size) : lucide(name, Math.round(size * 0.75));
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
    /* Clear of the COLUMN, not of the button. A rail button is 34 wide inside a 52 wide rail with
       an 11px strip on its edge, so a tip placed three pixels off the button lands on top of the
       strip it is describing. The tip leaves from the rail's own right edge when there is one. */
    const host = anchor.closest ? anchor.closest('.rail') : null;
    const left = (host ? host.getBoundingClientRect().right : r.right) + 4;
    tipEl.style.left = left + 'px';
    tipEl.style.top = Math.min(r.top + (r.height - t.height) / 2, innerHeight - t.height - 4) + 'px';
  }
}

/* The same tooltip the rail and the toolbar toggles use, offered to anything else that wants one.
 *
 * A native `title` is the wrong tool for a chart toolbar: it takes about a second to appear, it
 * cannot show a shortcut on its own line, and it is styled by the operating system rather than by
 * the application. Every tool people already know draws its own - instantly, with the key beside
 * the name - and that immediacy is most of why their chrome feels responsive. */
/* `title` may be a FUNCTION, resolved at the moment the tip is shown rather than at the moment it
   is attached. A toolbar button whose label changes with the chart - the venue, which sheds its
   market type when the window narrows - has to be able to say the part it dropped, and a string
   captured once at startup can only ever say what was true then. */
export function attachTip(node, title, key, note, below = true) {
  if (!node) return node;
  node.removeAttribute('title');
  node.addEventListener('mouseenter', () => showTip(node, typeof title === 'function' ? title() : title, key, note, below));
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

/* Which INDICATORS get a chip in the toolbar - EMPTY, deliberately.
 *
 * Thirteen were pinned by default - fpbs, dbars, vol, tc, domw, oi, vwap, va, poc, cs, mrk, cpl,
 * cpr. That is 459px of abbreviation, longer than the rest of the toolbar put together, and on
 * its own enough to make the row scroll sideways at 1440. A default set of favourites is a
 * contradiction anyway: it is our list wearing the word "yours".
 *
 * The star on any row of the Indicators window decides membership, and one list drives BOTH
 * surfaces - the toolbar chips are the INDICATORS entries in it, the rail column is the RAIL
 * entries - so there is one answer to "why is this on my screen" rather than two.
 *
 * The key is v2 so the thirteen do not survive in anyone's localStorage as a choice they never
 * made. Nothing is lost: every indicator is one search away in the window, named in full, with
 * a sentence saying what it is for.
 */
const FAV_IND_KEY = 'orderflow.favIndicators.v2';
const FAV_IND_DEFAULT = [];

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

/* The rail's plugin column is GONE - "there should be less, like the reference" - and its
   entries live as toolbar chips instead: same favourites list, same star, same quick menus.
   Anyone who could see CPL or POC on the rail had them in favourites already, so the chips
   appear in the top strip for exactly those people with no migration at all. */
for (const r of RAIL) {
  if (!INDICATORS.some((i) => i.id === r.id)) INDICATORS.push(r);
}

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
/* Registered only where there is a document to register on. This module is reached in node by
   any gate that imports a panel - the control audit and the settings search both do - and a
   module-scope listener turns that into `document is not defined` in a check about something
   else entirely. It already had, and stopped verify:search dead. Same guard as menu.js. */
const onDocument = (type, fn, capture) => {
  if (typeof document !== 'undefined') document.addEventListener(type, fn, capture);
};
onDocument('pointerdown', (e) => {
  if (openFly && !openFly.contains(e.target)) closeToolFlyout();
}, true);
onDocument('keydown', (e) => {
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
      if (row.icon) r.appendChild(icon(row.icon, 24));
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
  row.appendChild(icon(t.icon, 24));
  row.appendChild(el('span', 'toolfly-name', t.title));
  if (t.key) row.appendChild(el('kbd', null, t.key.replace(' ', ' + ')));
  const star = el('span', 'toolfly-star' + (pinnedTools().includes(t.id) ? ' on' : ''));
  star.appendChild(starGlyphs(13));
  star.title = 'Pin to the toolbar';
  star.addEventListener('pointerdown', (e) => e.stopPropagation());
  star.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePinnedTool(t.id);
    star.classList.toggle('on');
    star.classList.toggle('pop', star.classList.contains('on'));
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
  softFocus(inp);
}

/* The reference's two-part slot: the SQUARE is the action, the skinny strip on its right edge
   opens the options - each half with its own hover label. The strip appears on slot hover. */
function slotWith(host, mainBtn, sideLabel, openSet) {
  const slot = el('div', 'slot');
  slot.appendChild(mainBtn);
  if (openSet) {
    const side = el('button', 'tool-side');
    side.setAttribute('aria-label', sideLabel || 'More');
    side.appendChild(icon('caretRight', 11));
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
    { sep: true },
    { label: 'Eraser', icon: 'eraserIcon', checked: api.cursorType() === 'eraser', act: pick('eraser') },
    { sep: true },
    { label: 'Values tooltip on long press', off: true, why: 'not built yet' },
  ]);
}

/* WHERE THE FLOATING PALETTE STANDS, because on a phone it stands on the chart.
 *
 * "You can also spawn a toolbar favourite tool set on the chart, so the user can move that
 * around and pick whatever drawing tool they favourite" - the reference's own palette, which he
 * sent a picture of: a rounded bar with a grip at one end, sitting over the plot, dragged
 * wherever the hand wants it.
 *
 * Ours had the grip and the favourites and could not be moved, which is the half that matters
 * on a 390-point screen: a palette pinned to the left edge covers the left edge, and the left
 * edge is where the oldest bars are. The grip does both jobs the reference's does - drag it and
 * the palette follows, tap it and it asks which tools live in it - and the two cannot be
 * confused, because a tap is a press that never travelled six points.
 *
 * The position is remembered per device, and clamped on every render and every rotation: a
 * palette parked in the bottom right of a landscape phone must not be off the screen when it
 * comes back up portrait. */
const PALETTE_POS_KEY = 'orderflow.palette.pos.v1';

function clampPalette(rail) {
  const r = rail.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const pad = 6;
  const x = Math.max(pad, Math.min(window.innerWidth - r.width - pad, r.left));
  const y = Math.max(pad, Math.min(window.innerHeight - r.height - pad, r.top));
  rail.style.left = `${Math.round(x)}px`;
  rail.style.top = `${Math.round(y)}px`;
  rail.style.right = 'auto';
  rail.style.bottom = 'auto';
  return { x: Math.round(x), y: Math.round(y) };
}

export function placePalette(rail) {
  if (!rail || !document.documentElement.hasAttribute('data-mobile')) return;
  const p = loadJson(PALETTE_POS_KEY, null);
  if (!p) return;
  rail.style.left = `${p.x}px`;
  rail.style.top = `${p.y}px`;
  rail.style.right = 'auto';
  rail.style.bottom = 'auto';
  clampPalette(rail);
}

function armPaletteDrag(grip, rail, onTap) {
  let press = null;
  grip.addEventListener('pointerdown', (e) => {
    const r = rail.getBoundingClientRect();
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false };
    try { grip.setPointerCapture(e.pointerId); } catch { /* a mouse that has already left */ }
  });
  grip.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    /* Six points of slack, so a thumb that rolls slightly on the way to a tap still taps. */
    if (!press.moved && Math.hypot(dx, dy) < 6) return;
    press.moved = true;
    e.preventDefault();
    rail.style.left = `${Math.round(press.left + dx)}px`;
    rail.style.top = `${Math.round(press.top + dy)}px`;
    rail.style.right = 'auto';
    rail.style.bottom = 'auto';
  });
  const end = (e) => {
    if (!press || (e.pointerId != null && e.pointerId !== press.id)) return;
    const moved = press.moved;
    press = null;
    if (moved) {
      const at = clampPalette(rail);
      if (at) saveJson(PALETTE_POS_KEY, at);
    } else if (onTap) {
      onTap();
    }
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  /* A keyboard reaches the picker; dragging is a pointer act and has no keyboard equivalent
     worth inventing. */
  grip.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && onTap) { e.preventDefault(); onTap(); }
  });
}


export function renderRail(host, api) {
  host.innerHTML = '';
  hideTip();

  /* On a phone the rail IS the palette, so it shows favourites and carries a grip that opens the
     rest. On a desktop the column has room for everything and no grip is needed. */
  const palette = document.documentElement.hasAttribute('data-mobile');
  if (palette && api.toolPicker) {
    const grip = el('button', 'fav-grip');
    grip.title = 'Drag to move the palette; tap to choose which tools live in it';
    grip.setAttribute('aria-label', grip.title);
    armPaletteDrag(grip, host, () => api.toolPicker(grip));
    host.appendChild(grip);
    placePalette(host);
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
      /* The reference rules off its measurers and its zoom from the instruments above them, and
         it is right to: those two answer questions about the chart, the rest put marks on it. */
      if (g.id === 'gMeasure') host.appendChild(el('div', 'rail-sep'));
      const inGroup = g.tools.includes(active);
      const curId = inGroup ? active : (g.tools.includes(last[g.id]) ? last[g.id] : g.tools[0]);
      let t = specs.find((x) => x.id === curId);
      if (g.id === 'gCursor' && api.cursorType) {
        const ct = api.cursorType();
        /* the square wears the CHOSEN cursor - an eraser reading as an arrow is the same
           lie the painted cursors told */
        const face = { cross: 'cross', dot: 'dotCursor', demo: 'demoCursor', eraser: 'eraserIcon' };
        t = { ...t, icon: face[ct] || 'cursor' };
      }
      if (!t) continue;
      const b = el('button', 'tool' + (inGroup && active !== 'cursor' ? ' on' : '')
        + (g.id === 'gCursor' && active === 'cursor' ? ' on' : ''));
      b.setAttribute('aria-label', t.title);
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
      b.setAttribute('aria-label', t.title);
      b.appendChild(icon(t.icon));
      b.addEventListener('click', () => api.setTool(t.id));
      b.addEventListener('mouseenter', () => showTip(b, t.title, t.key));
      b.addEventListener('mouseleave', hideTip);
      slotWith(host, b, null, null);
    }

    /* anything the taxonomy misses still gets a row - a tool must never become unreachable */
    for (const t of specs) {
      if (grouped.has(t.id) || pins.includes(t.id) || t.legacy) continue;
      const b = el('button', 'tool' + (api.activeTool() === t.id ? ' on' : ''));
      b.setAttribute('aria-label', t.title);
      b.appendChild(icon(t.icon));
      b.addEventListener('click', () => api.setTool(t.id));
      b.addEventListener('mouseenter', () => showTip(b, t.title, t.key));
      b.addEventListener('mouseleave', hideTip);
      slotWith(host, b, null, null);
    }
  }

  if (palette) return;   // the palette is drawing tools only; the rest lives in the hub

  host.appendChild(el('div', 'rail-sep'));
  {
    const sr = el('button', 'tool');
    sr.setAttribute('aria-label', 'Search tools');
    sr.appendChild(icon('search'));
    sr.addEventListener('click', () => { hideTip(); openToolSearch(sr, api); });
    sr.addEventListener('mouseenter', () => showTip(sr, 'Search tools', '',
      'Every drawing tool by name - star one to pin it here'));
    sr.addEventListener('mouseleave', hideTip);
    slotWith(host, sr, null, null);
  }

  /* THE FOOT OF THE COLUMN: the switches that act ON drawings rather than making one.
   *
   * Magnet, stay-in-drawing-mode, lock all, hide all, the object tree and remove-all were all
   * BUILT - state, persistence, the lot - and none of them had a door. The magnet had a keyboard
   * path and a settings key and no button anywhere in the window; "stay in drawing mode" could
   * only be turned on by editing local storage. That is worse than missing: the work is paid for
   * and nobody can reach it.
   *
   * They live where the reference puts them, under a rule at the bottom of the rail, because they
   * are modes rather than instruments and mixing the two makes the column unreadable. */
  host.appendChild(el('div', 'rail-grow'));
  /* The foot is its own block so that it can STAY at the foot. In a short panel - a cell in a
     split grid, a laptop in a half-height window - the column scrolls, and a scrolling column
     with a hidden scrollbar quietly takes Remove drawings off the bottom of the screen. The
     instruments scroll; the switches do not move. */
  const foot = el('div', 'rail-foot');
  foot.appendChild(el('div', 'rail-sep'));
  host.appendChild(foot);

  const footBtn = (name, on, title, key, note, act) => {
    const b = el('button', 'tool' + (on ? ' on' : ''));
    b.setAttribute('aria-label', title);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.appendChild(icon(name));
    b.addEventListener('click', () => { hideTip(); act(); });
    b.addEventListener('mouseenter', () => showTip(b, title, key, note));
    b.addEventListener('mouseleave', hideTip);
    slotWith(foot, b, null, null);
    return b;
  };

  if (api.magnet) {
    const strong = api.magnetMode && api.magnetMode() === 'strong';
    const mg = el('button', 'tool' + (api.magnet() ? ' on' : ''));
    mg.setAttribute('aria-label', 'Magnet mode');
    mg.setAttribute('aria-pressed', api.magnet() ? 'true' : 'false');
    mg.appendChild(icon('magnet'));
    mg.addEventListener('click', () => { hideTip(); api.toggleMagnet(); });
    mg.addEventListener('mouseenter', () => showTip(mg, 'Magnet mode', '',
      strong ? 'Snaps every point to the nearest OHLC' : 'Snaps a point dropped near an OHLC'));
    mg.addEventListener('mouseleave', hideTip);
    slotWith(foot, mg, 'Magnet strength', api.setMagnetMode ? () => openRailFly(mg, () => [
      { label: 'Weak magnet', icon: 'magnet', checked: !strong,
        act: () => api.setMagnetMode('weak') },
      { label: 'Strong magnet', icon: 'magnet', checked: strong,
        act: () => api.setMagnetMode('strong') },
    ]) : null);
  }
  if (api.setKeepDrawing) {
    footBtn('keepTool', api.keepDrawing(), 'Stay in drawing mode', '',
      'The tool stays armed after a drawing is finished',
      () => api.setKeepDrawing(!api.keepDrawing()));
  }
  if (api.setAllLocked) {
    footBtn('lockTool', api.allLocked(), 'Lock all drawings', '',
      'Locked drawings cannot be moved or grabbed',
      () => api.setAllLocked(!api.allLocked()));
  }
  if (api.setDrawingsHidden) {
    footBtn('hideTool', api.drawingsHidden(), 'Hide all drawings', '',
      'They stay on the chart - they just stop being painted',
      () => api.setDrawingsHidden(!api.drawingsHidden()));
  }

  /* The object tree. It was reachable only by pressing "/", which is fine once you know and
     invisible until then - and it is not a plugin: it does not put anything on the chart, it
     lists what is already there. */
  if (api.objects) {
    footBtn('objects', api.objectsOpen && api.objectsOpen(), 'Objects', '/',
      'Everything drawn on this chart, by name', () => api.objects());
  }
  if (api.clearDrawings) {
    const total = api.drawingCounts ? (api.drawingCounts().drawings || 0) : 0;
    const rm = footBtn('trashTool', false, 'Remove drawings', '',
      total ? `${total} on this chart` : 'Nothing drawn yet', () => {
        if (!total) return;
        openRailFly(rm, () => [
          { label: 'Remove drawings', danger: true, act: () => api.clearDrawings() },
        ]);
      });
    if (!total) rm.disabled = true;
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
    if (!n) continue;
    /* A field is either a string, or a string WITH STATE - `{ html, on }` - for the chips that
       are toggles rather than readouts. A chip whose panel has nothing to say is HIDDEN rather
       than emptied: an empty button is still a button, and a gap in the bar that can be clicked
       is worse than no chip at all. */
    const html = value && typeof value === 'object' ? value.html : value;
    if (html === null || html === undefined || html === '') { n.hidden = true; continue; }
    n.hidden = false;
    n.innerHTML = html;
    if (value && typeof value === 'object') n.classList.toggle('on', !!value.on);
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
