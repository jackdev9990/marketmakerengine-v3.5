/* Per-indicator settings windows.
 *
 * Every indicator in the reference tool owns its settings: the gear on the pane opens a window
 * titled for that indicator, with its own tabs. That is not decoration. A single global settings
 * tree makes you hunt - "where does the CVD line width live?" - and the answer here used to be
 * genuinely absurd: the footprint statistics strip lived under a page called Font / Text.
 *
 * These windows read and write the SAME settings tree as the main dialog, so nothing forks. They
 * are a second way in, aimed at the thing you are already looking at.
 *
 * Each also carries a Template button, because a set of indicator settings someone has tuned is
 * worth keeping and re-applying to another chart - which is what the reference's own Template
 * control is for.
 */

import { saveSettings, defaults } from './settings.js';
import { openTemplates } from './templates.js';
import { askConfirm } from './ask.js';
import { renderPage } from './settings-dialog.js';
import { markerPages, markerActionValues, markerColorFollowers } from './settings-exo.js';
import { PAGES, GROUP_TO_PAGE } from './settings-layout.js';
import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** id -> window title and its tab pages. Rows are the same `group.key` paths used everywhere.
 *
 * PAGES CONTRACT (for anyone adding a multi-page indicator, DBars first): just add more entries
 * to `tabs`. One entry renders flat - no chrome at all. Two or more render as a LEFT-NAV page
 * list, the reference's own grammar for its per-indicator dialogs (DBars: Delta Bars / CVD Line
 * / Delta Divergence / ... down the left edge), reusing the main settings window's nav classes
 * so the two dialogs cannot drift apart visually. Nothing else to declare. */
export const INDICATORS = {
  /* THE VWAP WINDOW, page for page.
   *
   * Transcribed from the reference's own five pages so a reader moving across finds each control
   * where their hands expect it. Without a curated spec this group fell through to the synthesised
   * flat list - every field in one column, in declaration order - which is the same settings with
   * none of the shape.
   *
   * The TSize page is present and says why it is empty rather than being dropped: a window that
   * silently has four pages where the reference has five reads as an older version of it, and the
   * honest answer ("the stored grid is aggregated, the size bands cannot be separated after the
   * fact") is more useful than a page that is not there. */
  vwap: {
    title: 'VWAP',
    tabs: [
      { id: 'vwap', label: 'VWAP', rows: [
        'vwap.show',
        'vwap.anchor',
        { row: ['vwap.showLine', 'vwap.color'], label: 'Show VWAP line' },
        'vwap.lineWidth',
        { row: ['vwap.dash', 'vwap.lineCap'], label: 'Dash, line ends' },
        { row: ['vwap.customDash', 'vwap.customDashGap'], label: 'Custom dash' },
        { row: ['vwap.showNaked', 'vwap.extendRight'], label: 'Naked VWAP, extend to price' },
        'vwap.nakedWidth',
        'vwap.showAxisLabel',
        'vwap.labelFontSize',
      ] },
      { id: 'stdev', label: 'StDev', rows: [
        { row: ['vwap.stDev1', 'vwap.stDev1Fill'], label: 'StDev 1, fill' },
        { row: ['vwap.stDev2', 'vwap.stDev2Fill'], label: 'StDev 2, fill' },
        { row: ['vwap.stDev3', 'vwap.stDev3Fill'], label: 'StDev 3, fill' },
        { row: ['vwap.stDevUpColor', 'vwap.stDevDownColor'], label: 'Band colour up, down' },
        'vwap.fillBands',
        'vwap.bandOpacity',
        'vwap.stDevWidth',
        { row: ['vwap.stDevDashCustom', 'vwap.stDevDashGap'], label: 'Band dash' },
        'vwap.stDev1Mult',
        'vwap.stDev2Mult',
        'vwap.stDev3Mult',
      ] },
      { id: 'tsize', label: 'TSize VWAP', rows: [
        { head: 'VWAP split by trade size' },
        'vwap.tsizeSplit',
        { note: 'The reference draws seven VWAPs, one per trade-size band. That needs the notional of every individual trade at bar resolution; the stored grid is aggregated, so a cell holds bid and ask volume at a price rather than the trades behind it.' },
      ] },
      { id: 'vwap2', label: 'VWAP 2', rows: [
        { row: ['vwap.vwap2Show', 'vwap.vwap2Color'], label: 'Show VWAP 2' },
        'vwap.vwap2Mode',
        'vwap.vwap2Width',
        { row: ['vwap.vwap2Dash', 'vwap.vwap2DashCustom'], label: 'Dash, custom spacing' },
      ] },
      { id: 'vwap3', label: 'VWAP 3', rows: [
        { row: ['vwap.vwap3Show', 'vwap.vwap3Color'], label: 'Show VWAP 3' },
        'vwap.vwap3Mode',
        'vwap.vwap3Width',
        { row: ['vwap.vwap3Dash', 'vwap.vwap3DashCustom'], label: 'Dash, custom spacing' },
      ] },
    ],
  },
  liqmap: {
    title: 'Liquidation Map',
    tabs: [
      { id: 'settings', label: 'Settings', rows: [
        'liqmap.show',
        { row: ['liqmap.longColor', 'liqmap.shortColor'], label: 'Long, short colour' },
        { row: ['liqmap.width', 'liqmap.opacity'], label: 'Bar width, opacity' },
        'liqmap.minUsd',
      ] },
    ],
  },
  ma: {
    title: 'Moving Averages',
    tabs: [
      { id: 'settings', label: 'Settings', rows: [
        'ma.show',
        { head: 'MA 1' },
        'ma.ma1Show',
        { row: ['ma.ma1Type', 'ma.ma1Len'], label: 'Type, length' },
        { row: ['ma.ma1Color', 'ma.ma1Width'], label: 'Colour, width' },
        { head: 'MA 2' },
        'ma.ma2Show',
        { row: ['ma.ma2Type', 'ma.ma2Len'], label: 'Type, length' },
        { row: ['ma.ma2Color', 'ma.ma2Width'], label: 'Colour, width' },
        { head: 'MA 3' },
        'ma.ma3Show',
        { row: ['ma.ma3Type', 'ma.ma3Len'], label: 'Type, length' },
        { row: ['ma.ma3Color', 'ma.ma3Width'], label: 'Colour, width' },
      ] },
    ],
  },

  bb: {
    title: 'Bollinger Bands',
    tabs: [
      { id: 'settings', label: 'Settings', rows: [
        'bb.show',
        { row: ['bb.length', 'bb.mult'], label: 'Length, StdDev' },
        { row: ['bb.basisColor', 'bb.bandColor'], label: 'Basis, band colour' },
        'bb.fillOpacity',
        'bb.lineWidth',
      ] },
    ],
  },

  stoch: {
    title: 'Stochastic',
    tabs: [
      { id: 'settings', label: 'Settings', rows: [
        'stoch.show',
        'stoch.height',
        { row: ['stoch.kLen', 'stoch.kSmooth'], label: '%K length, smoothing' },
        'stoch.dLen',
        { row: ['stoch.kColor', 'stoch.dColor'], label: '%K, %D colour' },
        { row: ['stoch.levelHigh', 'stoch.levelLow'], label: 'Levels' },
        'stoch.fillZone',
        'stoch.lineWidth',
        'stoch.showLastValue',
      ] },
    ],
  },

  rsi: {
    title: 'RSI - Relative Strength',
    tabs: [
      { id: 'settings', label: 'Settings', rows: [
        'rsi.show',
        'rsi.height',
        'rsi.length',
        { row: ['rsi.lineColor', 'rsi.lineWidth'], label: 'Colour, width' },
        { row: ['rsi.levelHigh', 'rsi.levelLow'], label: 'Levels' },
        'rsi.fillZone',
        'rsi.showLastValue',
      ] },
    ],
  },

  macd: {
    title: 'MACD',
    tabs: [
      { id: 'settings', label: 'Settings', rows: [
        'macd.show',
        'macd.height',
        { row: ['macd.fast', 'macd.slow'], label: 'Fast, slow length' },
        'macd.signal',
        { row: ['macd.macdColor', 'macd.signalColor'], label: 'MACD, signal colour' },
        'macd.histogram',
        { row: ['macd.upColor', 'macd.downColor'], label: 'Histogram above, below zero' },
        'macd.lineWidth',
        'macd.showLastValue',
      ] },
    ],
  },

  avwap: {
    title: 'Anchored VWAP',
    tabs: [
      { id: 'settings', label: 'Settings', rows: [
        'vwap.show',
        { row: ['colors.vwap', 'vwap.lineWidth'], label: 'VWAP colour, line width' },
        'vwap.anchor',
        'vwap.showAxisLabel',
        'vwap.extendRight',
        'vwap.showNaked',
        'vwap.fillBands',
      ] },
      { id: 'stdev', label: 'StDev', rows: [
        { head: 'Standard Deviation' },
        'vwap.stDev1',
        'vwap.stDev2',
        'vwap.stDev3',
        'vwap.stDev1Mult',
        'vwap.stDev2Mult',
        'vwap.stDev3Mult',
      ] },
      { id: 'tsize', label: 'TSize VWAP', rows: [
        { note: 'A separate VWAP per trade-size bucket answers "where is the average price for the size that actually moves this market". It needs per-size volume kept alongside each price level, and the warehouse stores bid and ask volume only - so this is not built rather than shown as a control that does nothing. Re-aggregating the archive with size buckets is what would unlock it.' },
      ] },
    ],
  },

  vol: {
    title: 'Volume',
    tabs: [
      { id: 'vol', label: 'Volume', rows: [
        { note: 'Per-bar traded volume in its own pane, coloured by the candle direction. Colours follow the chart candle colours.' },
        'vol.show',
        'vol.showLastValue',
        'vol.shortNumbers',
        'vol.height',
      ] },
    ],
  },

  tc: {
    title: 'Trade Count',
    tabs: [
      { id: 'tc', label: 'Trade Count', rows: [
        { note: 'Number of trades per candle, in its own pane. The bar takes the candle colour: the warehouse keeps one count per bar, so a buy/sell split of the count is not available.' },
        'tc.show',
        'tc.showLastValue',
        'tc.shortNumbers',
        'tc.height',
      ] },
    ],
  },

  domWin: {
    title: 'DOM & Tape',
    tabs: [
      { id: 'domWin', label: 'DOM & Tape', rows: [
        { note: 'The resting order book and the tape - docked to the right of the chart, floating, or filling a cell of its own. Live only. Bybit and Hyperliquid publish aggregated depth (size per price), never order-by-order, so there is no level-3 view to build. How far it reaches is set by the venue, not by us: Bybit stops at 1000 levels a side - about three percent either way on inverse BTCUSD, only a third of one on a linear USDT perp - while Hyperliquid aggregates and reaches twenty-five percent. Fit shows whichever of those you actually have.' },
        'domWin.show',
        'domWin.dock',
        'domWin.range',
        'domWin.traded',
        'domWin.levels',
        'domWin.hideBelow',
        'domWin.rowHeight',
        'domWin.width',
        'domWin.showTape',
        'domWin.cumulative',
        'domWin.held',
        'domWin.flash',
        'domWin.combine',
        'domWin.sizeUnit',
        'domWin.shortNumbers',
      ] },
    ],
  },

  liq: {
    title: 'Order book heatmap',
    tabs: [
      { id: 'liq', label: 'Order book heatmap', rows: [
        { note: 'Resting limit orders drawn against TIME. The whole Bybit ladder is summed into price bins every few seconds; each bin is a cell, coloured by how much size is parked there. An order that sits at one price for hours comes out as a horizontal line, and the line STOPS where it was filled or pulled - which is the difference between a level somebody defended and a level somebody advertised. Different question to the order book ON the chart (that one is the book RIGHT NOW, drawn as bars along the price axis) and to the DOM and Tape panel (the ladder in its own column). It reaches back as far as depth has been recorded here: no venue publishes an archive of resting orders, so a window from before the recording started is honestly blank rather than filled in.' },
        'liq.show',
        { row: ['liq.showTopPct', 'liq.hotTopPct'], label: 'Show the biggest, full colour at' },
        'liq.scheme',
        'liq.opacity',
      ] },
    ],
  },

  dbook: {
    title: 'Order book on chart',
    tabs: [
      { id: 'dbook', label: 'Order book on chart', rows: [
        { note: 'The live order book drawn against the price axis of the chart itself: a solid bar at each resting level, and the LENGTH of the bar is the size - asks above price, bids below. Zoom out and the far walls stay visible, lined up with the candles that will hit them. Different question to the DOM & Tape panel (the ladder in its own column) and to the heatmap (where size has rested over time). Live only, Bybit only, and it does not draw during a replay or on a chart wound back to an earlier day - the book has no archive, so painting the current book over last Tuesday would be showing the future.' },
        'dbook.show',
        'dbook.source',
        'dbook.bin',
        'dbook.minPercent',
        'dbook.maxLines',
        'dbook.rangePercent',
        'dbook.barWidth',
        'dbook.opacity',
        'dbook.showLabels',
        'dbook.labelCount',
        'dbook.bidColor',
        'dbook.askColor',
      ] },
    ],
  },

  cs: {
    title: 'Candle Statistics',
    tabs: [
      { id: 'cs', label: 'Candle Statistics', rows: [
        { note: 'Total volume and delta printed above each candle. Figures that no longer fit the bar spacing are skipped rather than clipped.' },
        'cs.show',
        'cs.showVolume',
        'cs.showDelta',
        'cs.shortNumbers',
        'cs.fontSize',
        { path: 'colors.csVolume', label: 'Volume colour' },
      ] },
    ],
  },

  oi: {
    title: 'OI - Open Interest',
    tabs: [
      { id: 'oi', label: 'Open Interest', rows: [
        { info: 'Open interest is the total number of contracts in the market.\nPrice up, OI up = new longs.   Price down, OI up = new shorts.\nPrice down, OI down = long covering.   Price up, OI down = short covering.' },
        'oi.show',
        'oi.source',
        'oi.candles',
        'oi.histogram',
        'oi.lineType',
        'oi.textType',
        'oi.shortNumbers',
        'oi.showLastValue',
        { row: ['oi.fillSession', 'oi.fillOpacity'], label: 'Fill session histogram, opacity' },
        { row: ['colors.oiUp', 'colors.oiDown'], label: 'OI colour up, down' },
        'oi.height',
      ] },
      { id: 'zigzag', label: 'Zig-Zag', rows: ['oi.zigZag', 'oi.zigZagMinPct'] },
    ],
  },

  dbars: {
    title: 'DBars - Delta Bars',
    tabs: [
      { id: 'dbars', label: 'Delta Bars', rows: [
        'dbars.show',
        'dbars.mode',
        'dbars.cvdType',
        'dbars.cvdFullHeight',
        'dbars.fillSides',
        'dbars.fillOpacity',
        'dbars.height',
      ] },
      { id: 'cvd', label: 'CVD Line', rows: [
        'dbars.showCvdLine',
        'dbars.cvdLineWidth',
        { path: 'colors.cvd', label: 'CVD line colour' },
      ] },
      { id: 'divergence', label: 'Delta Divergence', rows: [
        { note: 'Marks where price and its delta disagree: per bar (D), or between swings against the delta (LH-D) or the cumulative delta line (LH-CVD). Signals tint the pane and, if enabled, connect the two swings on the main chart.' },
        'dbars.showDeltaDivergence',
        'dbars.divType',
        'dbars.divLoose',
        'dbars.divLookback',
        'dbars.divOnMain',
        'dbars.divLine',
        'dbars.divNoRepaint',
      ] },
      { id: 'tsize', label: 'TSize Divergence', rows: [
        { note: 'Divergence per trade-size bucket needs volume kept apart by order size, and the warehouse stores bid and ask volume only - so this is not built rather than shown as a control that does nothing. Re-aggregating the archive with size buckets is what would unlock it.' },
      ] },
      { id: 'legacy', label: 'Legacy Divergence', rows: [
        { note: 'The reference keeps its pre-rewrite divergence engine under this tab for old templates. There is no old engine here to keep - Delta Divergence is the one implementation.' },
      ] },
    ],
  },

  fpbs: {
    title: 'FPBS - Footprint Bar Statistics',
    tabs: [
      { id: 'fpbs', label: 'FPBS Settings', rows: [
        'fpbs.show',
        'fpbs.rowHeight',
        'fpbs.hideZeros',
        'fpbs.legendLeft',
      ] },
      { id: 'rows', label: 'Rows', rows: [
        { note: 'Rows are built in the FPBS window: each slot has its own type, source, colours, grading and filter.' },
        'fpbs.colorGradeSteps',
        'fpbs.colorGradeStopPct',
      ] },
    ],
  },

  /* Two entries, because they are two indicators. Both tabs appear in either window so the pair
     can be set up in one place, but each has its own title, its own toolbar toggle and its own
     pane - which is what makes them separable at all. */
  nl: {
    title: 'NL - Net Longs',
    tabs: [
      { id: 'nl', label: 'Net Longs', rows: ['nl.show', 'nl.fillOpacity', 'nl.height'] },
      { id: 'ns', label: 'Net Shorts', rows: ['ns.show', 'ns.fillOpacity', 'ns.height'] },
    ],
  },
  ns: {
    title: 'NS - Net Shorts',
    tabs: [
      { id: 'ns', label: 'Net Shorts', rows: ['ns.show', 'ns.fillOpacity', 'ns.height'] },
      { id: 'nl', label: 'Net Longs', rows: ['nl.show', 'nl.fillOpacity', 'nl.height'] },
    ],
  },

  rekt: {
    title: 'Rekt - Liquidations',
    tabs: [
      { id: 'rekt', label: 'Rekt', rows: [
        { head: 'Crypto futures show REKT (liquidations).' },
        'rekt.show',
        'rekt.mapToLastPrice',
        { row: ['colors.rektLong', 'colors.rektShort'], label: 'Rekt colour, long, short' },
        'rekt.backgroundColor',
        'rekt.circleAutoSize',
        'rekt.maxCircleRadius',
        'rekt.sizeKey',
        'rekt.maxRadiusUsd',
        'rekt.shortNumbers',
        'rekt.hideOrdersLessThan',
        'rekt.showOrderVolumeAndPrice',
        'rekt.boxBehindText',
        'rekt.textColor',
        { note: 'Long liquidations are market Sell orders. Short liquidations are market Buy orders.' },
      ] },
    ],
  },

  /* AUTO-MARKERS, from the same page list the settings browser's own tab is built from.
   *
   * This is the group that proved the fall-through matters. With no curated spec here, the gear
   * on the Auto Markers legend row - the obvious door, and the only one most people will ever
   * try - synthesised its window from `markers`, a group holding four fields about the UTC day
   * label. The nine levels, the six periods and every colour behind them were reachable from
   * exactly one place in the product, and it was not the one with the gear on it.
   *
   * markerPages() is the fix and the guarantee: one declaration, both doors, and a page added on
   * one of them cannot go missing on the other. */
  markers: { title: 'Auto-Markers', tabs: markerPages(), w: 780, h: 620 },
};

/**
 * A button on a page, acted on.
 *
 * These were wired to `() => {}` - every `{ button }` in every curated spec rendered, hovered,
 * depressed and did nothing, which is the most expensive kind of dead control: it does not look
 * broken, it looks like the feature did not work.
 *
 * @param {string} action  the layout's action id, e.g. 'mrkPreset:intraday'
 * @param {() => void} repaint  redraw the page, because a preset moves controls the page is showing
 */
function onAction(action, S, api, repaint) {
  if (!action) return;

  /* The marker pages' own buttons - presets, and where the lines start. One function answers
     them for both dialogs; see markerActionValues. */
  {
    const values = markerActionValues(action);
    if (values) {
      for (const [path, value] of Object.entries(values)) {
        const [g, k] = path.split('.');
        if (S[g] && S[g].fields[k]) S[g].fields[k].value = value;
      }
      saveSettings(S);
      api.apply();
      repaint();
      return;
    }
  }

  /* Everything else is the host's to run - Manage Sessions opens a window this module does not
     own. A host without that door is told nothing rather than throwing at the click. */
  if (typeof api.action === 'function') api.action(action);
}

/* --------------------------------------------------------------- templates */

/** Every settings path a spec touches - the capture set for defaults restoration. */
function pathsOf(spec) {
  const out = new Set();
  for (const t of spec.tabs) {
    for (const row of t.rows) {
      if (typeof row === 'string') out.add(row);
      else if (row.row) for (const p of row.row) out.add(p);
      else if (row.path) out.add(row.path);
    }
  }
  return [...out];
}

/* ------------------------------------------------------------------ window */

const state = {};

/**
 * Open one indicator's settings window.
 * @param {string} id   key into INDICATORS
 * @param {object} api  { settings, apply }
 */
/**
 * Settings GROUPS that are one page of a curated window rather than a window of their own.
 *
 * `#settings/mrkPrevWeek` and the search results both address a group, and a group is where the
 * fall-through lives: `mrkPrevWeek` is a real group, so it synthesised its own flat window and the
 * deep link landed on a list of thirty rows with no siblings and no way back to the rest of the
 * feature. Naming the owner here sends it to the real window, on the page it asked for.
 */
const PAGE_OF_GROUP = Object.fromEntries(
  markerPages().map((p) => [p.id, ['markers', p.id]]).concat([['mrk', ['markers', 'mrkSettings']]]),
);

export function openIndicatorDialog(id, api) {
  const owned = PAGE_OF_GROUP[id];
  if (owned) {
    state[owned[0]] = owned[1];
    paint(owned[0], INDICATORS[owned[0]], api);
    return true;
  }
  const spec = INDICATORS[id];
  if (!spec) return false;
  paint(id, spec, api);
  return true;
}

/**
 * A window for ANY settings group, synthesised from the tree when no curated spec exists.
 *
 * The gears used to fall through to the ONE main settings window, which navigates rather than
 * stacks - so opening VWAP's settings and then anything else REPLACED it, and comparing two
 * indicators' settings side by side was impossible ("so hassle, it replaces it" - the report,
 * verbatim). A synthesised spec gives every group its own window id, so gear windows coexist
 * like the curated ones always did. The main settings window keeps its own door and its own
 * navigate-in-place behaviour - that is what a settings BROWSER should do; a gear is a request
 * for one indicator's panel.
 */
export function openGroupWindow(group, api) {
  if (openIndicatorDialog(group, api)) return true;

  /* THE PAGE THE SETTINGS BROWSER ALREADY HAS FOR THIS GROUP.
   *
   * The fallback below synthesises a window from the tree: every field of the group, one per
   * line, in declaration order. That is the same settings with none of the shape - no headings,
   * no pairs on one line, no note saying what a control means - and for a group like the cluster
   * it is twenty-four rows of wall. Meanwhile the browser has a laid-out page for that exact
   * group, written by hand, and the gear was ignoring it.
   *
   * Same principle the markers already follow: ONE page list, two doors. A layout maintained in
   * one place cannot drift, and the door somebody happens to open stops deciding what they see. */
  const deep = GROUP_TO_PAGE[group];
  const page = deep && (PAGES[deep[0]] || []).find((p) => p.id === deep[1]);
  if (page) {
    paint(group, {
      title: page.label,
      tabs: [{ id: page.id, label: page.label, rows: page.rows }],
    }, api);
    return true;
  }

  const g = api.settings[group];
  if (!g || !g.fields) return false;
  paint(group, {
    title: g.title || group,
    tabs: [{ id: 'settings', label: 'Settings', rows: Object.keys(g.fields).map((k) => `${group}.${k}`) }],
  }, api);
  return true;
}

function paint(id, spec, api) {
  const S = api.settings;
  const winId = `ind:${id}`;
  if (!state[id]) state[id] = spec.tabs[0].id;

  /* One page renders FLAT - a row of one tab is chrome with nothing to say. Two or more render
     as the reference's left-nav page list, in the main settings window's own nav classes. */
  const paged = spec.tabs.length > 1;
  const page = spec.tabs.find((t) => t.id === state[id]) || spec.tabs[0];

  /* Which switches this page's other rows depend on. Flipping one has to redraw the page, or the
     rows it just released stay greyed out and the panel looks broken at the exact moment it
     started working. Only these repaint: rebuilding on every keystroke would take the focus out
     of the number field being typed into. */
  const gates = new Set((page.rows || []).map((r) => r && r.gate).filter(Boolean));

  const commit = (g, k, value, was) => {
    /* A period's colour is a default for its levels - see markerColorFollowers. `was` is what it
       held before the picker opened; the live preview has already overwritten the field. */
    const follow = k === 'color' ? markerColorFollowers(S, g, value, was) : null;
    S[g].fields[k].value = value;
    if (follow) {
      for (const [path, v] of Object.entries(follow)) {
        const [fg, fk] = path.split('.');
        if (S[fg] && S[fg].fields[fk]) S[fg].fields[fk].value = v;
      }
    }
    saveSettings(S);
    api.apply();
    if (follow || gates.has(`${g}.${k}`)) paint(id, spec, api);
  };

  const root = el('div', 'set-root ind-root');
  const pane = el('div', 'set-pane');
  pane.appendChild(renderPage(page, S, commit, api, (action) => onAction(action, S, api, () => paint(id, spec, api))));

  if (paged) {
    const split = el('div', 'set-split ind-split');
    const nav = el('nav', 'set-nav');
    for (const t of spec.tabs) {
      const b = el('button', 'set-navitem' + (t.id === page.id ? ' on' : ''), t.label);
      b.addEventListener('click', () => {
        state[id] = t.id;
        paint(id, spec, api);
      });
      nav.appendChild(b);
    }
    split.append(nav, pane);
    root.appendChild(split);
  } else {
    root.appendChild(pane);
  }

  /* --- footer: Template, then OK, as the reference lays it out --- */
  const foot = el('div', 'set-foot');
  const tpl = el('button', 'btn ghost', 'Template');
  tpl.appendChild(lucide('chevronDown', 12));
  tpl.style.display = 'inline-flex';
  tpl.style.alignItems = 'center';
  tpl.style.gap = '5px';
  /* The REAL templates window, scoped to this indicator. A prompt() flow lived here with its
     own store - which used THE SAME localStorage key as templates.js with a different shape,
     so each silently wrecked the other's data. One store, one window, one door. */
  tpl.addEventListener('click', () => openTemplates(api, 'indicator', id));

  const dflt = el('button', 'btn ghost', 'Defaults');
  dflt.title = 'Restore this indicator’s shipped defaults';
  dflt.addEventListener('click', () => {
    askConfirm('Restore defaults', `Reset every ${spec.title} setting to its shipped default?`, 'Restore')
      .then((yes) => {
        if (!yes) return;
        const base = defaults();
        for (const path of pathsOf(spec)) {
          const [g, k] = path.split('.');
          if (S[g]?.fields[k] && base[g]?.fields[k]) S[g].fields[k].value = base[g].fields[k].value;
        }
        saveSettings(S);
        api.apply();
        paint(id, spec, api);
      });
  });

  const ok = el('button', 'btn primary', 'Ok');
  ok.addEventListener('click', () => closeWindow(winId));
  foot.append(tpl, dflt, el('span', 'spacer'), ok);

  /* A page list needs the width it costs; a flat window keeps the compact frame. A spec may ask
     for more, which is what a nine-row panel carrying a sentence under every row needs to be read
     rather than scrolled. */
  openWindow({
    id: winId,
    title: spec.title,
    body: root,
    foot,
    w: spec.w || (paged ? 820 : 640),
    h: spec.h || 520,
  });
}
