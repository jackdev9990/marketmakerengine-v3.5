/* Application wiring: state, data, layout, interaction.
 *
 * Rendering lives in lib/draw.js and lib/panes.js, the viewport model in lib/viewport.js, the
 * settings tree in lib/settings.js, the menus in lib/menu.js. Indicator maths lives in
 * lib/indicators.js, lib/levels.js and lib/profile.js and is imported defensively so the chart
 * still runs if one of them is missing.
 */

import { loadSettings, saveSettings, defaults as settingDefaults, v, setV, TIMEFRAMES, SPAN_OF_TF, fpbsRowDefaults } from './lib/settings.js?v=20261002t';
import * as SESS from './lib/session-time.js';
import { applyAppearance, loadAppearance, applyChromeTheme, applyUiType } from './lib/appearance.js';
import { openShortcuts, handleKey } from './lib/shortcuts.js';
import { openWindow, closeWindow } from './lib/window.js';
import { installTips } from './lib/tip.js';
import { acquireStream } from './lib/live-streams.js';
import { openDrawingDialog, setPriceDecimals, setChartTick } from './lib/drawing-dialog.js?v=20261002n';
import { openFpbsDialog } from './lib/fpbs-dialog.js';
import { showContextMenu, showMenuAt, openSettingsDialog, closeMenus } from './lib/menu.js';
import { openInstrumentPicker } from './lib/instrument-picker.js?v=20261001s';
import { setTicker } from './lib/ticker.js';
import {
  PALETTE, applyPalette, fontStack, short, full, shadeBasis, drawClusters, drawClusterText, drawCandle, drawPoc,
  drawStacks, drawSideProfile, drawVwap, drawLevels, drawTpo, drawVaLines, nakedPocs, drawNakedPocs,
  mergeCells, mergeFactor, inkSafeTintStop, snapTextOn, crispStroke, crispFont, lighten,
} from './lib/draw.js';
import { drawDBars, drawOi, drawNetSide, drawFpbs, drawBigPane, drawVol, drawTrades, fpbsMoving } from './lib/panes.js?v=20261002t';
import { openQuickSymbol, keyboardFreeForSearch } from './lib/quick-symbol.js?v=20261002z3c';
import { openDomTape, closeDomTape, syncDomTape } from './lib/dom-window.js';
import { drawBookLines } from './lib/booklines.js';
import { openDomPanel, closeDomPanel, syncDomPanel } from './lib/dom-panel.js';
import { maSeries, rsiSeries, macdSeries, bollingerSeries, stochSeries, drawRsi, drawMacd, drawStoch } from './lib/oscillators.js';
import { drawLucide, lucide } from './lib/icons.js';
import { cursorCss } from './lib/cursors.js';
import * as Tools from './lib/tools.js';
import { optOf as frvpOpt, sideProfilePalette as frvpSidePalette } from './lib/frvp.js?v=20261002y';
import { setPositionContext } from './lib/position-draw.js';
import { assetOf, tickerParts, hueOf } from './lib/ticker.js';
import { hasArt, wantArt, retryArt, artUrl, forgetArt, onArt } from './lib/logo-cache.js';
import * as DrawBar from './lib/drawing-bar.js';
import * as Replay from './lib/replay.js';
import * as TF from './lib/timefmt.js';
import { velocityOf, startGlide, startSpring, pinchAnchor, rubber } from './lib/kinetics.js';
import { createReplayBar } from './lib/replay-bar.js';
import { detect as detectPatterns } from './lib/patterns.js';
import { openTemplates } from './lib/templates.js';
import { openObjectTree, refreshObjectTree, isObjectTreeOpen } from './lib/object-tree.js?v=20260907m';
import { openFeedback } from './lib/feedback.js';
import { openIndicatorsMenu } from './lib/indicators-menu.js';
import { openHub } from './lib/hub.js';
import { openPeriodSheet } from './lib/period-sheet.js';
import { openWheelPicker, closeWheelPicker, isWheelOpen, wheelForward } from './lib/wheel-picker.js?v=20260918a';
import { renderMobileTabs, renderDock, openViewSheet, openListSheet } from './lib/mobile-chrome.js?v=20260907n';
import { PHONE, COARSE } from './lib/device.js';
import * as Alerts from './lib/alerts.js?v=20261001h';
import { openAlertList } from './lib/alert-list.js?v=20261001j';
import { openPeriodPicker } from './lib/period-picker.js';
import { openWorkspaces, activeName as workspaceName } from './lib/workspaces.js';
import { recenterWindows } from './lib/window.js';
/* The per-indicator settings windows and the searchable picker. These were dropped from the
   import list during a refactor and every call site kept compiling - the failure only appears
   when someone clicks, which is why it survived a full check run. */
import { withAlpha } from './lib/tpo-render.js';
import { openIndicatorDialog, openGroupWindow } from './lib/indicator-dialog.js';
import { showNewTab, hideNewTab } from './lib/newtab.js?v=20261001r';
import { openThemePanel } from './lib/theme-panel.js';
import { openAlertDialog } from './lib/alert-dialog.js?v=20260926m';
import { loadTabs, saveTabs, renderTabs, startRename, venueLabel, tabLabel, carryTo, flipReorder, stripSlotAt } from './lib/tabs.js';
import { renderToggles, renderRail, renderStatus, renderStatusBar, attachTip, MENUS, RAIL_MENUS, INDICATORS, RAIL, favouriteTools, setFavouriteTools } from './lib/chrome.js';
import {
  createViewport, slice, barWidth, zoom, pan, clamp, resetZoom, fitPrice, niceTicks,
  timeTicks, formatTick, autoFitClusters, ZOOM, maxCount, limits, glideViewport, cancelGlide, holdBarWidth,
} from './lib/viewport.js?v=20261002ae';

import { markerPresetValues, bigTradeSizeValues } from './lib/settings-exo.js';
import * as FB from './lib/fallbacks.js';
import * as Liq from './lib/heatmap.js';
import * as LiqMap from './lib/liqmap.js';
import {
  openLiqmapPanel, openLiqDock, closeLiqDock, paintLiqDock, liqDockOpen,
} from './lib/liqmap-panel.js?v=20260907m';
import { registerChartOpener, registerWalletOpener } from './lib/wallet-window.js?v=20260907m';

/* THE WALLET TRACKER IS A PAGE, not a panel.
 *
 * It was a floating window of three hundred lines against a reference page of six and a half
 * thousand - a header, four KPI tiles, a segmented tab bar and an eleven-column positions table -
 * and no amount of restyling closes that. It opens a fresh tab already standing on the tracker,
 * the same door the liquidation map uses, so the chart underneath stays a chart. */
function openWallet(address) {
  const addr = String(address || '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(addr)) return;
  pendingNewTabView = `wallet:${addr}`;
  pendingWalletView = `wallet:${addr}`;
  TABS.tabs.push({ fresh: true, name: 'Wallet', timeframe: '15m', tick: 10, followNow: true });
  TABS.active = TABS.tabs.length - 1;
  saveTabs(TABS, PANEL);
  tabToState();
}
registerWalletOpener(openWallet);
import { askText, askConfirm, notice } from './lib/ask.js';

installTips(document);

/* A thrown error used to leave the chart on "loading" with no explanation, which is the worst
 * possible failure for a tool someone is trying to trust. Surface it where they are already
 * looking.
 *
 * Registered HERE, directly after the imports, rather than at the foot of the file. A throw during
 * boot happens before the foot of the file ever runs, so the handler that exists to explain a
 * blank chart was itself never installed for the one failure that produces one - twice this
 * afternoon a black page carried no message at all because of it. */
addEventListener('error', (e) => {
  /* Also into the TAB TITLE. A blank canvas with a healthy-looking toolbar gives a screenshot no
     way to say what went wrong, and the window title is the one string a capture always carries. */
  const frame = (e.error?.stack || '').split('\n').slice(1, 3).join(' | ').replace(/https?:\/\/[^/]+\//g, '');
  document.title = 'ERR ' + String(e.message || e.error).slice(0, 60) + ' @ ' + frame.slice(0, 120);
  const el = document.getElementById('info');
  if (el) el.innerHTML = `<span class="neg">error: ${String(e.message || e.error).slice(0, 200)}</span>`;
});
addEventListener('unhandledrejection', (e) => {
  const el = document.getElementById('info');
  if (el) el.innerHTML = `<span class="neg">error: ${String(e.reason?.message || e.reason).slice(0, 200)}</span>`;
});


/* The richer modules are optional. Where one is missing, or is missing a specific export, the
 * fallback implementation is used - so no control in the settings tree is ever dead. */
const opt = async (p) => { try { return await import(`${p}?v=${globalThis.__REL ?? '0'}`); } catch { return null; } };
const pick = (mod, name) => (typeof mod?.[name] === 'function' ? mod[name] : FB[name]);

/* There is no lib/indicators.js: vwap, stacked imbalances and delta divergence live in
   fallbacks.js and always have. Probing for the richer module cost a 404 and a console error on
   every single page load, which is the first thing anyone opening devtools saw. */
const _ind = null;
const _lvl = await opt('./lib/levels.js');
const _pro = await opt('./lib/profile.js');
const TPO = (await opt('./lib/tpo-render.js')) || {};
const TPOM = (await opt('./lib/tpo-merge.js')) || {};
const MRK = (await opt('./lib/markers.js')) || {};
const BT = (await opt('./lib/bigtrades.js')) || {};
const CPR = (await opt('./lib/cpr.js')) || {};
const REKT = (await opt('./lib/rekt.js')) || {};

const IND = {
  vwap: pick(_ind, 'vwap'),
  stackedImbalances: pick(_ind, 'stackedImbalances'),
  deltaDivergence: pick(_ind, 'deltaDivergence'),
};
const LVL = { periodLevels: pick(_lvl, 'periodLevels'), mergeMarkerSeries: pick(_lvl, 'mergeMarkerSeries') };
/* The marker series is its own fetch, because a marker level is a claim about a PERIOD and the
   chart's bars are a claim about a VIEW - see marker-source.js. Optional like the rest: without
   it the markers fall back to the chart's own window, which is where they were. */
const MSRC = (await opt('./lib/marker-source.js')) || {};

/* What the marker pass produced, for the code that runs after it.
 *
 * These were `let` declarations in the middle of draw(), while the marker pass is a CALLABLE that
 * runs at whichever of three points "Marker rendering" names. Choosing "Behind Chart" ran it
 * before its own variables existed, so every frame threw a ReferenceError inside the marker
 * try/catch and the levels silently disappeared - a shipped setting that turned the feature off
 * and blamed nothing. A frame's worth of state that outlives the frame's own block scope belongs
 * out here, where the order the pass runs in cannot reach it. */
let markerTags = [];
let markerPartial = null;
/* Periods whose profile levels were withheld this frame, and how much of each was recorded.
   See markers.js PROFILE_FLOOR: a hole in the tape leaves the extremes exact and makes the
   distribution unknowable, so the POC and the value area are not drawn and this says why. */
let markerWithheld = null;
/* Does ANY period currently want more tape? Kept across frames on purpose: markerWithheld is
   cleared at the top of every draw, and the question "should the series be re-asked for" is not
   a question about this frame. See marker-source.js. */
let markerShort = false;
/* Markers are ON and not one level is switched on - a state one button reaches. */
let markerNone = false;

const PERIOD_WORDS = { d: 'today', pd: 'yesterday', w: 'this week', pw: 'last week', m: 'this month', pm: 'last month' };

/* What the legend was built with, so a frame that learns something after the legend is laid out
   can ask for one more. The rows are assembled before the markers are drawn - the levels are not
   known until then - so the very first paint of a chart would otherwise carry no note until
   something else happened to repaint it. */
let markerNoteShown = '';

/** The legend own words for a withheld profile, or empty when there is nothing to say. */
function markerShortfall() {
  if (markerNone) return ' - no levels chosen';
  if (!markerWithheld || !markerWithheld.size) return '';
  if (markerWithheld.size > 1) return ` - ${markerWithheld.size} periods short of tape, profiles withheld`;
  const [prefix, at] = [...markerWithheld.entries()][0];
  const pct = Math.round((at.coverage || 0) * 100);
  return ` - ${PERIOD_WORDS[prefix] || prefix} is ${pct}% recorded, profile withheld`;
}
const PRO = { volumeProfile: pick(_pro, 'volumeProfile'), tpo: pick(_pro, 'tpo') };

const axisWidth = () => {
  const want = cfg('grid.priceAxisWidth') || 74;
  return innerWidth < 520 ? Math.min(want, 60) : want;
};
/* THE TIME AXIS IS THE NAVIGATION CLUSTER'S FLOOR.
 *
 * "Those icons in the bottom right corner are very small - they're like micro. If you make the
 * time strip bigger they would also become bigger."
 *
 * Exactly right, and it is why they were small: the cluster tucks into the axis gutter so it
 * stops standing on the axis numbers, so the gutter's height IS the ceiling on the button. At
 * twenty a 13px glyph was all that fit. Twenty-four gives the buttons a 16px glyph and their own
 * hit box, costs the plot four pixels once, and the axis label is drawn from this number's own
 * middle so it re-centres itself. */
const TIME_H = 24;

const S = {
  settings: loadSettings(),
  vp: createViewport({ count: 55 }),
  venue: 'bybit',
  symbol: 'BTCUSD',
  market: 'inverse',
  date: null,
  bars: [],
  oi: [],
  catalogue: [],
  pairs: [],
  oiSets: [],
  big: { days: new Map(), limit: [], market: [], loading: false, error: null, have: 0, want: 0, onScreen: 0 },
  /* Every big trade and liquidation drawn on the last frame, and the key of the one the pointer is
     inside. Declared here rather than sprung into existence by the first pointer move, so a reader
     of this object can see the whole of what a frame publishes. */
  markHits: [],
  markHover: null,
  rektSizeKey: null,
  book: null,
  rekt: [],
  rektFrom: null,
  rektFrom: null,
  hover: null,
  cursor: null,
  loading: false,
  err: null,
  autofit: true,
  windowBack: 1,
  loadingMore: false,
  live: false,
  followNow: true,
  finestTick: 0,
  exchangeTick: 0,   // the venue's own price step for the current symbol; 0 until it answers
  historyDone: false,
  oiMeta: null,
  toolGeom: null,
  menuAt: null,
  barsSeq: 0,
  prevClose: NaN,
  barParam: 0,
  paneHover: null,
  navHover: null,
  srcLabel: '',
  windowNote: '',
};

/* --------------------------------------------------------------------- tabs
 * A tab owns symbol, venue, timeframe, tick and date; chart styling stays global. Switching a tab
 * writes its values into the settings tree so every existing cfg() call keeps working unchanged. */

/* THE PERIOD A PROFILE TAB OPENS ON.
 *
 * Thirty minutes, which is the half-hour letter every market-profile desk reads and the period
 * the TPO model itself defaults to (tpo.periodMinutes). It also sizes the window: the chart keeps
 * about 2,200 bars behind the screen, which at 30m is forty-six days - forty-six profiles, near
 * enough the reference's own sixty-four back. */
const TPO_MODE_TF = '30m';

/* How many profiles a market-profile tab opens showing. Twenty is what the reference's own board
   opens on, and on a 30m tab it is about a month.
   FIVE ON A PHONE, for the same reason the footprint opens on forty bars there rather than three
   hundred: twenty profiles across 390 points is a nineteen-pixel slot each, which is a row of
   smudges rather than twenty distributions. Five is a working week, and the pinch that gets you
   the month is one gesture. */
/* HOW WIDE A PROFILE HAS TO BE TO BE ONE, measured off the reference rather than picked.
 *
 * Its own TPO screenshot is 1,190 points across and carries four profiles - about three hundred
 * points each - and that is what a market profile looks like when it is being read: a shape with
 * a value area you can see the width of, not a smudge. This build opened on twenty of them,
 * which on a desktop is eighty points each: twenty-five tiny mosaics scattered over an empty
 * canvas, and no amount of colour work makes that read as a chart.
 *
 * So the count is not a constant - the WIDTH is, and the count follows the pane. A narrow split
 * cell gets three, a wide monitor gets six, and each one is legible in both. */
const TPO_PROFILE_PX = 300;
const TPO_MODE_PROFILES_MIN = 3;
const TPO_MODE_PROFILES_MAX = 12;

/* And how far OUT it may be zoomed, as a viewport ceiling rather than the global one. The wheel
   stopped dead two notches out of the opening view because ZOOM.max is 1,500 bars and twenty
   30m sessions are already 960 of them - a chart that refuses to zoom reads as a broken chart.
   A hundred and twenty profiles is deeper than the window ever loads, so in practice the limit
   becomes the history that is actually there, which is the honest one. */
const TPO_MODE_MAX_PROFILES = 120;

/* THE PROFILE BOARD BECAME THE CHART, so the tabs that were boards become chart tabs.
 *
 * A saved `view: 'tpoflow'` record used to mount a separate surface over the stage. There is no
 * such surface any more - market profile is a dress on the chart, which is what the reference
 * calls a TPO chart type - so a stored one is rewritten into the chart tab it should always have
 * been, on the instrument it already carried. One that never got as far as choosing an
 * instrument stays fresh and asks for one, which is what it was doing before. */
function migrateTpoTabs(state) {
  for (const t of state.tabs) {
    if (t.view !== 'tpoflow') continue;
    if (!t.symbol || !t.venue) continue;
    delete t.view;
    delete t.fresh;
    t.tpoMode = true;
    t.timeframe = t.timeframe || TPO_MODE_TF;
    t.name = `TPO ${t.symbol}`;
  }
  return state;
}

/* THE LIQUIDATION MAP IS THE CHART TOO, and for the same reason the profile board became one.
 *
 * "It's not the same chart or coordinates as on the other chart. It's not the same template. I
 * meant to use the same template. So it's not some reconstructed bullshit chart with some other
 * coordinate system. Just use the existing one."
 *
 * The map used to be a hand-rolled canvas: its own candles, its own price axis, its own
 * timeframe pills, its own crosshair, its own pan and zoom - a second, lesser chart standing
 * beside the real one, drawing the same market in a different coordinate system. Every hour spent
 * on it was an hour spent re-deriving something this application already does properly.
 *
 * So it is a DRESS on the chart, the way TPO is: same toolbar, same rail, same axes, same
 * crosshair, same drawings, same everything - with the liquidation ladder drawn on the price pane
 * by the overlay that was already there (lib/liqmap.js, Indicators > Order flow).
 *
 * ONE HOUR, because a liquidation level is a position rather than a print: it is put on over
 * hours and it sits there for days, so a one-minute window says nothing about it. */
const LIQ_MODE_TF = '1h';
/* And about a fortnight of them on screen, which is what the old view opened on at this period.
   FEWER ON A PHONE for the reason every other window is smaller there. */
const LIQ_MODE_BARS = PHONE ? 120 : 320;

/* A saved `view: 'liqmap'` record mounted the old canvas. There is no such surface any more, so a
   stored one is rewritten into the chart tab it should always have been, on the coin it carried.
   One that never chose a coin stays fresh and asks for an instrument. */
function migrateLiqTabs(state) {
  for (const t of state.tabs) {
    if (t.view !== 'liqmap') continue;
    if (!t.symbol || !t.venue) continue;
    delete t.view;
    delete t.fresh;
    t.liqMode = true;
    t.timeframe = t.timeframe || LIQ_MODE_TF;
    t.name = `Liq ${t.symbol}`;
  }
  return state;
}

/* PANEL is declared further down, so this reads the query itself rather than waiting for it. */
const BOOT_QS = new URLSearchParams(location.search);
/* A PANEL THE GRID JUST OPENED HAS NOT CHOSEN ANYTHING YET.
 *
 * The fallback below is what a panel shows when it has no saved tabs, and it was unconditionally a
 * BTCUSD chart - which is right for the first panel of a fresh install and wrong for the empty
 * half of a split somebody just made. Dragging the news feed to the edge produced a feed beside a
 * bitcoin chart nobody asked for. `?fresh=1` is set only by splitLonePane in shell.js, so this
 * changes nothing else. */
/* `fresh` REPLACES the stored tabs rather than standing in for them.
 *
 * It was passed as loadTabs' fallback, which only applies when a panel has nothing saved - and the
 * two cases that set it are exactly the cases where something IS saved. Closing the only view
 * rewrites the pane and re-points the frame at ?fresh=1, but the outgoing document saves its tabs
 * on the way out, so the incoming one read them straight back and the feed that had just been
 * closed returned. The url is the instruction here, not a hint for when storage is empty. */
/* WHAT A NEW CHART OPENS ON, in MULTIPLES of the instrument's own tick rather than in dollars.
 *
 * A tab stores `tick` as a row height in quote currency, which is the right thing to persist and
 * the wrong thing to default: ten dollars is a sane BTC row and nonsense on a coin that steps by
 * a thousandth, and the toolbar reads it as "x X of the exchange tick" anyway. So a fresh tab
 * carries a MULTIPLIER and resolves it the moment the venue's own step arrives with the first
 * bars - which is also why it cannot simply be written into the literal.
 *
 * Eight, because that is what the owner runs: "by default it should be tick eight, not on
 * override exchange" - and EIGHT OF WHAT is the whole of that sentence. His reference terminal
 * reads `[Tick (Override): 1, Bar: 8]`: its base row is a dollar and it stacks eight of them, so
 * "Tick 8" there is an $8 row on a $78,000 chart. Our base is the venue's real step, a tenth of a
 * dollar on that instrument, so eight of ours would be eighty cents - a hundred rows in a
 * fifteen-minute bar, the stripe wall the readable-tick guard exists to rescue people from.
 *
 * So it is eight of the STORED GRID, which on that instrument is the dollar his terminal counts
 * in - the same row height, arrived at from our own numbers rather than by copying his. The
 * toolbar still counts in exchange ticks, because that is what makes a sub-grid tick reachable at
 * all; this only decides where a chart STARTS.
 *
 * Declared HERE, above the tab record it seeds, and not beside the other tab constants further
 * down: `let TABS` is a module-level initialiser, so a const it reads that is written after it is
 * in its temporal dead zone and the whole module throws before a single pixel is drawn. */
const NEW_TAB_TICK_MULT = 8;

let TABS = BOOT_QS.get('fresh') === '1'
  ? { tabs: [{ fresh: true, name: 'New Tab', timeframe: '15m', tickMult: NEW_TAB_TICK_MULT, followNow: true, tpoMode: false, liqMode: false }], active: 0 }
  : loadTabs({
      venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp',
      timeframe: '15m', tickMult: NEW_TAB_TICK_MULT, date: null, name: '',
      /* Stated rather than left out: `tpo.chartMode` is one flag in a settings tree the whole
         panel shares, so a workspace opening on its default chart would otherwise come up wearing
         whatever mode the last profile tab switched on. */
      tpoMode: false, liqMode: false,
    }, BOOT_QS.get('panel') || null);
migrateTpoTabs(TABS);
migrateLiqTabs(TABS);

const activeTab = () => TABS.tabs[TABS.active];

/* THE PRICE THE CHART IS ACTUALLY SHOWING. Hyperliquid's own mark goes missing in bursts, and a
   panel that measures how far a level is from price needs something to measure from - the bars on
   screen are the honest answer when the venue is not answering. */
/* Replay: the "last price" is the cursor’s close - visible() is the identity when off. */
const chartLastPrice = () => Replay.visible(S.bars).at(-1)?.close;

function tabToState() {
  const t = activeTab();
  /* A fresh tab has no instrument yet - that is its entire point. Nothing loads, no feed opens,
     and the new-tab page covers the stage until the picker decides what this tab is. */
  if (t.fresh) {
    S.freshTab = true;
    S.bars = [];
    S.oi = [];
    /* The liquidation column belongs to a chart in liquidation dress. A tab with no instrument is
       neither, so the dress comes off before the new-tab page is drawn over the stage. */
    if (cfg('liqmap.chartMode')) {
      setV(S.settings, 'liqmap.chartMode', false);
      syncLiqMode();
    }
    /* A view can have an INSTRUMENT without being a chart - the order book is one - so a fresh
       tab that already chose one adopts it here. Without this the tab remembered which market
       it was for and the view opened on whatever the last chart happened to be looking at:
       the right title over the wrong book. ONLY A VIEW: a decision tab that carries an
       instrument is the record an old stateToTab stamp wrote under the chooser - the choice was
       never its - and records already in people's browsers heal here, on the tab's first open. */
    if (t.view && t.symbol && t.venue) {
      S.venue = t.venue;
      S.symbol = t.symbol;
      S.market = t.market;
    } else {
      delete t.symbol;
      delete t.venue;
      delete t.market;
      saveTabs(TABS, PANEL);
    }
    openNewTabPage();
    return;
  }
  S.freshTab = false;
  hideNewTab();
  S.venue = t.venue;
  S.symbol = t.symbol;
  S.market = t.market;
  S.followNow = t.followNow !== false;
  S.finestTick = 0; // re-learned from the next response; symbols have different base grids
  S.exchangeTick = 0; // and different price steps - a cent on one coin, a thousandth on the next
  /* A HAND-PICKED TICK IS STILL HAND-PICKED AFTER A RELOAD.
   *
   * This was cleared unconditionally on every tab load, and the tick itself is saved on the tab -
   * so the pair came back disagreeing: the tab restored the chosen tick, the flag came back false,
   * and the readable-tick guard then raised it on the very next autofit. Set Tick x20 to match
   * another tool, reload, and the chart is on x100 with nobody having touched it. That is the
   * hardest kind of difference to chase, because the control still SAYS what happened and the
   * user did not do it.
   *
   * It still belongs to the symbol it was picked on: the tab's tick does too, and switching
   * instrument writes a new tab record. */
  S.userTick = t.userTick === true;
  Tools.loadFor(`${S.venue}:${S.symbol}`); // a level on BTC means nothing on ETH
  Alerts.loadFor(`${S.venue}:${S.symbol}`); // and neither does an alert
  syncAlertBtn();
  S.date = S.followNow ? todayUtc() : t.date;
  /* A tab record that does not carry a value must not overwrite the saved setting with undefined -
     which is how a tab written before a field existed could wipe it on the next open. */
  if (t.timeframe != null) setV(S.settings, 'chart.timeframe', t.timeframe);
  if (t.tick != null) setV(S.settings, 'chart.tickSize', t.tick);
  /* TPO CHART MODE IS A PROPERTY OF THE TAB, like the timeframe and the tick.
   *
   * It is one flag in a settings tree the whole panel shares, so a market-profile tab used to
   * strip the candles off every OTHER tab in the panel the moment it was opened - switch back to
   * the footprint and the footprint was gone. The dress is restored by syncTpoMode on the way
   * out, which loadBars reaches through syncFeeds, so a tab switch puts each tab back the way it
   * was left. Absent means "this record predates the field": it must not overwrite the setting
   * with a false, or a panel where the mode was switched on by hand loses it on the next open. */
  /* A VIEW IS NEVER A CHART TYPE, whatever the stored record says. This is the repair half of the
     leak described in stateToTab: records already written with a chart mode on a feed tab are in
     people's browsers, and they must not keep turning the mode on. A view tab reads as neither
     profile nor ladder, full stop, and the two branches below only speak for chart tabs. */
  if (t.view) {
    setV(S.settings, 'tpo.chartMode', false);
    setV(S.settings, 'liqmap.chartMode', false);
    delete t.tpoMode;
    delete t.liqMode;
    commitView();
    return;
  }
  if (t.tpoMode != null) setV(S.settings, 'tpo.chartMode', t.tpoMode === true);
  /* A MODERN RECORD THAT DOES NOT SAY TPO MEANS NOT TPO.
   *
   * Without this a NEW tab inherited whatever mode the panel was last in: open a TPO chart, hit
   * plus, and the fresh tab came up as another TPO chart because nothing ever wrote the flag back
   * to false. `t.view` is the discriminator - a record carrying one was written by this build, so
   * a missing tpoMode on it is an answer rather than a gap, and only a record predating the field
   * entirely is left alone. liqmap has always done exactly this, one line below; the profile
   * simply never got the same treatment. */
  /* `t.view` alone was too narrow a discriminator, and that is how a chart came up as a profile
     nobody asked for. A view is carried by the non-chart tabs - news, watchlist, wallet - so an
     INSTRUMENT tab written by this build has none, and the reset never fired for the tabs it was
     written for: one dragged into a new pane, or handed an instrument from a row, kept whatever
     mode the panel was last left in. A record naming a SYMBOL is an instrument tab, and every
     path that writes one goes through commitView, which stamps tpoMode on it - so a symbol with
     no tpoMode is a record built this second (false is what it means) or one predating the field
     (false is what it should default to). Switching the mode on by hand is safe either way: that
     goes through commitView too, and comes back with the flag set. */
  else if (t.view || t.symbol) setV(S.settings, 'tpo.chartMode', false);
  /* Same contract as tpoMode above. */
  /* 20j: THE STASH BELONGS TO ONE TAB'S OWN TOGGLE. Going into map mode stashes the chart's
     dress so coming back out can restore it - but the stash is keyed to nothing, and arriving
     here on a NON-map tab after one means the off flip would paint the map's dress over the
     tab this is: his "closed the heatmap and it transferred to my other tab". This tab's own
     shown already restored what it wears; the stash may not overrule it. A same-tab toggle
     never passes through here, so its stash survives to do its job. Cleared BEFORE the mode
     setting below, in case a settings watcher fires the off flip synchronously. */
  if (t.liqMode !== true) { try { localStorage.removeItem(LIQ_STASH_KEY); } catch { /* private mode */ } }
  if (t.liqMode != null) setV(S.settings, 'liqmap.chartMode', t.liqMode === true);
  else if (t.view || t.symbol) setV(S.settings, 'liqmap.chartMode', false);
  /* THE TAB'S OWN DRESS, or the defaults when it has never had one - see the memo on TAB_SHOWN.
     A record written before this existed has no `shown`, and defaults is the right answer for it
     too: the alternative is inheriting whatever the panel was last left in, which is the bug. */
  if (!t.view) {
    const shown = t.shown && typeof t.shown === 'object' ? t.shown : null;
    for (const path of TAB_SHOWN) {
      setV(S.settings, path, shown && path in shown ? shown[path] === true : SHOWN_DEFAULTS[path]);
    }
  }
  commitView();   // whatever the tab was missing is now filled in from the settings, and written
}

/* WHAT IS SHOWN BELONGS TO THE TAB. WHAT IT LOOKS LIKE BELONGS TO THE PANEL.
 *
 * Every indicator was one flag in a settings tree the whole panel shares, so a chart was not a
 * chart of an instrument - it was a view onto whatever the last chart had been dressed as. Open
 * BTCUSD with open interest, CVD and the liquidation heatmap on, then open a second chart on the
 * same instrument or another one, and it arrived wearing all three. The owner's words: "it should
 * be default settings in that one."
 *
 * So the visibility flags - every indicator in the toolbar strip and every button in the left
 * rail - are stored ON THE TAB. A tab that has them uses them; a tab that has none gets the
 * DEFAULTS, which is what a new chart is. Closing a tab takes its dress with it, so reopening the
 * same instrument gives a clean chart rather than resurrecting a dead one's state.
 *
 * DELIBERATELY NOT THE WHOLE TREE. Colours, fonts, cluster style, number rules, sessions - the
 * things that make this look like one application - stay panel-wide. Nobody wants their theme
 * reset because they opened a second chart; they want the INDICATORS reset, which is this list. */
const TAB_SHOWN = [...new Set([...INDICATORS.map((i) => i.path), ...RAIL.map((r) => r.path)])];
/* Read once: the defaults tree is rebuilt on every call and this is read on every tab switch. */
const SHOWN_DEFAULTS = (() => {
  const d = settingDefaults();
  const out = {};
  for (const path of TAB_SHOWN) out[path] = v(d, path) === true;
  /* THE PHONE'S DRESS. The composite columns are desktop furniture: 180 of 390 points spent on
     CPL and CPR before the first candle is placed, which is the "too much stuff" review almost
     in one number. A new phone tab opens without them - both stay in the indicators list, one
     touch away - and a desktop dress is unchanged. Not a settings default: SHOWN_DEFAULTS is
     the tree the tab dress actually reads, so this is the one place a phone default can live. */
  if (PHONE) {
    out['cpl.show'] = false;
    out['cprSettings.show'] = false;
  }
  return out;
})();

/* The one place that persists view state, and the only correct time to call it: the moment
 * something that DEFINES the view changes.
 *
 * The instrument, timeframe, tick, date and follow flag live in two stores - the settings tree,
 * which localStorage keeps, and the tab record, which also persists and WINS on open because
 * tabToState runs after loadSettings. The tab half was only written at the end of loadBars, an
 * async function with four early returns: change the tick, have that load superseded by another,
 * and the settings tree had the new tick while the tab record still had the old one. Next open,
 * the stale tab record won and the tick "did not save".
 *
 * Both stores are written together, synchronously, from here. */
function commitView() {
  stateToTab();
  saveSettings(S.settings);
  /* And tell the shell, which keeps its own copy of this panel's instrument in the LAYOUT and
     replays it as URL params on reload. It was only told when an instrument was picked, so a
     timeframe or tick changed in the shell was stomped back to the stale layout copy on the next
     load - "my chart forgot the timeframe" - while standalone was fine. The shell learns about a
     view change at the same moment the stores do, or the three copies drift. */
  reportToShell();
}

/* The same commit, DEBOUNCED, for the callers that fire inside a frame.
 *
 * A window being dragged wider changes the view on every frame it moves, and commitView writes
 * both stores synchronously - localStorage on a paint path, sixty times a second, for as long as
 * the hand is on the edge. The view that matters is the one the drag ENDS on, so the write waits
 * for the movement to stop. */
let commitSoonTimer = 0;
function commitViewSoon() {
  clearTimeout(commitSoonTimer);
  commitSoonTimer = setTimeout(() => { commitSoonTimer = 0; commitView(); }, 250);
}

/* The shell shows the panel's name on its strip and remembers its instrument, so it is told
 * whenever either changes rather than polled. */
function reportToShell() {
  toShell({
    t: 'title',
    text: `${periodLabel()} ${S.symbol}`,
    src: { venue: S.venue, symbol: S.symbol, tf: cfg('chart.timeframe'), tick: cfg('chart.tickSize') },
  });
}

function stateToTab() {
  const t = activeTab();
  /* THE DECISION TAB HAS NO CHART STATE TO STAMP. This runs wherever a stream tick, a load tail
     or a settings apply happens to land - and while the chooser was up, that stamped the LAST
     chart's instrument onto a tab that had chosen nothing. The record then said BTCUSD under a
     tab named "New Tab", and the strip's tooltip said it out loud (his report, 21z.53). A tab
     still deciding - fresh, no view - reads as no instrument, full stop; a view tab (the book)
     keeps its instrument by design and goes on through. */
  if (t.fresh && !t.view) return;
  t.venue = S.venue;
  t.symbol = S.symbol;
  t.market = S.market;
  t.date = S.date;
  t.followNow = S.followNow;
  t.timeframe = cfg('chart.timeframe');
  t.tick = cfg('chart.tickSize');
  /* CHART DRESS BELONGS TO CHART TABS, and this is where it used to leak.
   *
   * tpoMode and liqMode are the per-tab halves of two CHART types. This function stamps the
   * panel's current settings onto whatever tab is active - and a news feed, a watchlist or a
   * liquidation feed is not a chart, so writing them there recorded a chart type on a tab that
   * has none. From that one stamp the mode travelled: tabToState read it back and turned the
   * setting ON while standing on the feed, and a new tab cloned from that record came up as a
   * liquidation map. His report, exactly: leave the liquidation map, open the liquidation feed,
   * ask for a new Bybit chart, get the liquidation map again.
   *
   * A view tab keeps whatever it already had rather than being cleaned here, because this
   * function runs constantly and its job is to record, not to repair. The repair is in
   * tabToState, which is the one place that decides what a tab MEANS. */
  if (!t.view) {
    t.tpoMode = cfg('tpo.chartMode') === true;
    t.liqMode = cfg('liqmap.chartMode') === true;
    /* Written on every view commit, which is every change that defines what this tab is - so a
       tab switched away from carries back exactly the indicators it was wearing, and a tab that
       never had any keeps having none. Charts only: a view tab has no indicators to dress. */
    t.shown = {};
    for (const path of TAB_SHOWN) t.shown[path] = cfg(path) === true;
  }
  /* The camera travels with the tab - see restoreTabView. It is only SAVED when it is actually
     this tab's: S.vpFor is set when a load finishes, so the stamp that runs mid-transition (while
     the outgoing tab's camera is still on screen) writes nothing - otherwise the switch itself
     overwrote the tab's own zoom with the neighbours' and the restore dutifully brought that
     back. followNow tabs keep their right edge on the live bar, so only the zoom and a manual
     price window, if one was set, are saved. */
  if (!t.view && S.vpFor === t) {
    t.vp = {
      count: S.vp.count,
      right: S.followNow ? null : (Number.isFinite(S.vp.right) ? S.vp.right : null),
      priceLo: S.vp.priceLo,
      priceHi: S.vp.priceHi,
      manualScale: !!S.vp.manualScale,
    };
  }
  /* Saved beside the tick it qualifies, because a tick and "who chose it" are one fact. */
  t.userTick = S.userTick === true;
  saveTabs(TABS, PANEL);
  paintTabs();
}

/* What a tab is called when it has not been renamed. */
/* The ACTIVE tab names what is actually running, including a non-time bar type; an inactive tab
 * only stores a timeframe, which is the best truth available for it. */
const tabLabelOf = (t) => {
  if (t.fresh) return 'New Tab';
  if (t === activeTab() && cfg('chart.barType') !== 'Time') return `${periodLabel()} ${t.symbol}`;
  return `${t.timeframe} ${t.symbol}`;
};

/* THE TAB CURRENTLY BEING CARRIED OUT, and the one place it is allowed to leave from.
 *
 * A successful drag ends twice - the shell posts `tab-taken` once it has built the new cell, and
 * this panel's own dragend sees that a target accepted the drop. Both are worth having: the
 * message is the shell confirming what it did, and dragend needs nothing from another document.
 * What is not worth having is both of them splicing the array, which took the dragged tab and its
 * neighbour. Arming an index at dragstart and clearing it on the first release makes the second
 * one a no-op, whichever order they arrive in.
 */
let dragOutAt = null;
/* The carried tab as an OBJECT, not an index. A live reorder (below) moves it
 * while the drag is up, so every index captured at dragstart - dragOutAt, the
 * shell's payload, a late `tab-taken` - is stale by the time it acts. The
 * object survives the whole drag and is where the truth is looked up. */
let carryTab = null;

function releaseDraggedTab(i) {
  if (dragOutAt === null || dragOutAt !== i) return;   // already released, or not the carried tab
  dragOutAt = null;
  /* The carried tab's position NOW - it may have been reordered live since the
     drag began, and splicing the armed index would take a neighbour instead. */
  const found = carryTab ? TABS.tabs.indexOf(carryTab) : -1;
  const at = found >= 0 ? found : i;
  /* Never empty the strip: the single-tab case is sent as a copy for exactly that reason, and the
     panel it came from is closed by the shell instead. */
  if (TABS.tabs.length < 2 || !TABS.tabs[at]) return;
  TABS.tabs.splice(at, 1);
  if (TABS.active >= TABS.tabs.length) TABS.active = TABS.tabs.length - 1;
  saveTabs(TABS, PANEL);
  tabToState();
  S.autofit = true;
  paintTabs();
  loadBars();
}

/* THE TAB DRAG, module level rather than a method on the strip's handler object: a bare view
 * cell has no tab strip at all, and its header has to be able to start exactly this drag.
 * Same payload, one implementation - see onHandleDrag in openNewTabPage. */
/* Dragging a tab out to the shell grid. The payload is everything a fresh panel needs to
   open the same thing; `single` tells the shell this is the LAST tab here, so the drop
   copies instead of moving - a panel cannot be left with no tabs at all.
 *
 * EVERY TAB CARRIES WHAT IT IS, not just charts. This refused any tab wearing `fresh` and
 * then sent a payload of venue/symbol/tf/tick - two separate reasons the liquidation map, the
 * feed, the book, the watchlist and the seven wallet rooms could not be dragged into a split.
 *
 * `fresh` does not mean undecided. It means no chart is running, which is true of every VIEW
 * for as long as it is open - a liquidation feed has no instrument by design. So the guard was
 * refusing the drag outright and a Liq Map tab pulled onto the grid did nothing at all. What
 * is genuinely undecided is a tab still sitting on the chooser, which is `fresh` AND has not
 * picked a view yet.
 *
 * And a view that got past the guard would still have arrived as a chart, because `view` was
 * not in the payload: the shell decides a cell is a view from `src.view` alone (see panelSrc
 * in shell.js), so dropping the map would have opened a bare chart on whatever venue and
 * symbol the tab happened to carry.
 *
 * Fixed once, for all of them, because the payload is built in one place. */
/* What a tab IS, in the fields a fresh cell can open it from. A VIEW carries its view and only
 * what that view can use: the order book is per instrument and keeps its market, the map keeps the
 * coin it is actually showing so dragging the BTC map into a split does not open somebody else's
 * default. A chart carries the chart fields, as it always did. */
function tabSrc(t) {
  return t.view
    ? {
      view: t.view,
      ...(INSTRUMENT_VIEWS.has(t.view)
        ? { venue: t.venue, symbol: t.symbol, market: t.market }
        : {}),
    }
    : { venue: t.venue, symbol: t.symbol, market: t.market, tf: t.timeframe, tick: t.tick };
}

function tabDragOut(i, e) {
  const t = TABS.tabs[i];
  if (t.fresh && !t.view) { e.preventDefault(); return; } // still on the chooser
  /* Arm the handover. TWO routes end a successful drag and both used to act: the shell posts
     `tab-taken` once it has built the new cell, and this panel's own dragend sees the drop was
     accepted. While the shell's message was being lost that was invisible; the moment the grid
     stopped reloading its frames the message arrived again and BOTH fired, so a drag out of a
     three-tab strip took the dragged tab and the one after it. Whichever route gets here first
     disarms this. */
  dragOutAt = i;
  carryTab = t;
  /* A compact chip as the drag image. The default ghost snapshots whatever the browser
     decides - reported as "it clones the chart and glitches at the top". A labelled chip
     the size of the tab says what is being carried and nothing else. */
  const ghost = document.createElement('div');
  ghost.className = 'tab-ghost';
  /* A view has no timeframe and, mostly, no symbol, so the chart's own label came out empty
     and every one of them was carried as the word "tab". The strip already knows what to call
     these - the same name it is showing. */
  ghost.textContent = (t.view ? (t.name || VIEW_NAMES[t.view] || 'view')
    : `${t.timeframe || ''} ${t.symbol || ''}`.trim()) || 'tab';
  document.body.appendChild(ghost);
  e.dataTransfer.setData('application/x-lc-tab', JSON.stringify({
    panel: PANEL,
    index: i,
    single: TABS.tabs.length === 1,
    /* A VIEW carries its view and only what that view can use. The order book is per
       instrument and keeps its market; the map keeps the coin it is actually showing, so
       dragging the BTC map into a split does not open somebody else's default. A chart
       carries the chart fields, as it always did. */
    src: tabSrc(t),
  }));
  e.dataTransfer.effectAllowed = 'copyMove';
  /* setDragImage only works inside a real drag - a synthetic dragstart (the probes)
     throws. The payload above is the part everything else reads; the picture is costume. */
  try { e.dataTransfer.setDragImage(ghost, 12, 14); } catch { /* synthetic drag */ }
  setTimeout(() => ghost.remove(), 0);
  /* The shell needs the strip's measured height: the strip is a drop target now (21z.32), and
     its band has to match what the panel is actually drawing. */
  toShell({ t: 'tab-drag', stripH: document.getElementById('tabs')?.offsetHeight ?? 28 });
}
/* THE SOURCE GIVES THE TAB UP ITSELF, on dragend, rather than waiting to be told.
 *
 * A drop is a move - "it shouldn't clone when I drag it" - and the shell says so by posting
 * `tab-taken` back to this panel after it has built the new cell. That message used to be lost -
 * the shell's render() re-appended every iframe, which reloads a document, so it arrived at a
 * panel that had not registered its listener yet and the tab stayed here as well, reading as a
 * drag that cloned it. The layout engine no longer re-parents anything, and the message arrives.
 *
 * This does not depend on any of it. dropEffect is 'move' only when a target accepted the
 * drop, and 'none' when the drag was abandoned - so the tab leaves exactly when it landed
 * somewhere, decided locally, with no cross-document message to lose. `tab-taken` is still
 * handled, and is a no-op once this has already run. */
function tabDragEnd(i, e) {
  toShell({ t: 'tab-drag-end' });
  if (e && e.dataTransfer?.dropEffect === 'move') releaseDraggedTab(i);
  /* A drag that was abandoned leaves nothing armed, or a `tab-taken` belonging to some later
     drag would find a live index waiting for it. */
  dragOutAt = null;
  carryTab = null;
}

/* THE VIEW SITS ON THE STAGE. EXACTLY THE STAGE.
 *
 * A view is hosted in `.newtab` - fixed, z-index 30 - and where its top edge goes had three
 * owners: this function, which set it from the TAB STRIP's height for a lone bare chart and set
 * it to nothing otherwise; showNewTab, which measures the stage and writes the same inline
 * property; and panel.css, whose fallback is a hard 123px from a layout that no longer exists.
 * This ran last, cleared what showNewTab had measured, and left the fallback standing: the picker
 * began 123px down while the stage began at 27, so a strip of live chart - the drawing rail, "no
 * data for this day" - showed above the view, which is the hole he was looking at.
 *
 * So there is one rule and one owner: the view covers the stage, on every edge, measured. The
 * stage is already the region below whatever chrome is showing, so this cannot fall out of step
 * with a toolbar that hides itself, a strip that appears for a lone panel, or a transport bar
 * that takes room at the foot - all of which have moved it before.
 *
 * Called from BOTH the layout message and paintTabs, because the first arrives before the panel
 * has painted the chrome the stage is measured against. */
function syncViewTop() {
  const stage = document.querySelector('.stage');
  const hosts = document.querySelectorAll('.newtab');
  if (!stage || !hosts.length) return;
  const r = stage.getBoundingClientRect();
  if (r.height <= 0) return;   // nothing painted yet; the next call has something to measure
  const top = `${Math.max(0, Math.round(r.top))}px`;
  const bottom = `${Math.max(0, Math.round(innerHeight - r.bottom))}px`;
  for (const host of hosts) {
    host.style.top = top;
    host.style.bottom = bottom;
  }
}

function paintTabs() {
  /* `one-tab` is gone. It hid the desktop strip on a phone whenever there was only one tab, so
     the one piece of navigation this device had appeared exactly when you no longer needed to be
     told it existed and was absent every time you did. The phone has its own bar now, drawn at
     every count - see renderMobileTabs below - and the desktop strip is not drawn there at all. */
  /* THE CLOSE CONFIRM. Closing a tab that carries a chart drops the tab's own configuration -
     instrument, tick, timeframe, camera - so the reference terminals ask first: a small centred
     window, OK or No, mid-screen. Never a native confirm(): it steals the page's thread and
     wears the browser's chrome, which is not ours. Cancel is focused - the safe default - Enter
     confirms, and Escape closes the window, which IS the cancel. The fresh chooser tab never
     asks: there is nothing in it to lose (owner: "on new tab, they shouldn't be one of those
     warnings"). */
  const openCloseConfirm = (t, onYes) => {
    const mk = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    const root = mk('div', 'cf-root');
    root.appendChild(mk('div', 'cf-text', `Close ${t.name || tabLabel(t)}?`));
    root.appendChild(mk('div', 'cf-sub', 'The chart, its tick and its camera go with it.'));
    const foot = mk('div', 'set-foot');
    const cancel = mk('button', 'btn ghost', 'Cancel');
    cancel.type = 'button';
    const close = mk('button', 'btn primary', 'Close');
    close.type = 'button';
    const go = () => { closeWindow('tab-close-confirm'); onYes(); };
    close.addEventListener('click', go);
    cancel.addEventListener('click', () => closeWindow('tab-close-confirm'));
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    foot.append(mk('span', 'spacer'), cancel, close);
    openWindow({
      id: 'tab-close-confirm',
      title: 'Close tab',
      body: root,
      foot,
      w: 360,
      h: 180,
      resizable: false,
      center: true,
    });
    setTimeout(() => cancel.focus(), 0);
  };
  const closeTabNow = (i) => {
    /* The LAST tab closes too: in a split it takes its PANEL with it - the only close there
       is ("only by the top tab thing") - and alone it becomes a fresh tab with the view page
       on the stage. The old unconditional splice left zero tabs and an active index of -1,
       and the throw that followed read as "it won't let me close the tab". */
    if (TABS.tabs.length <= 1 && inShell && (S.shellPanels || 1) > 1) {
      toShell({ t: 'shell-action', name: 'closePanel' });
      return;
    }
    if (TABS.tabs.length <= 1) {
      TABS.tabs[0] = { fresh: true, name: 'New Tab', timeframe: '15m', tickMult: NEW_TAB_TICK_MULT, followNow: true, tpoMode: false, liqMode: false };
      TABS.active = 0;
    } else {
      TABS.tabs.splice(i, 1);
      if (TABS.active >= TABS.tabs.length) TABS.active = TABS.tabs.length - 1;
    }
    saveTabs(TABS, PANEL);
    tabToState();
    S.autofit = true;
    paintTabs();
    loadBars();
  };
  const tabHandlers = {
    activePeriod: () => periodLabel(),
    onSelect(i) {
      if (i === TABS.active) return;
      TABS.active = i;
      saveTabs(TABS, PANEL);
      tabToState();
      S.autofit = true;
      paintTabs();
      loadBars();
    },
    onClose(i) {
      /* A TAB THAT CARRIES SOMETHING ASKS BEFORE IT GOES - see openCloseConfirm. The fresh
         chooser tab has nothing to lose, so it closes straight back to the view page. */
      const t = TABS.tabs[i];
      if (t && !t.fresh) { openCloseConfirm(t, () => closeTabNow(i)); return; }
      closeTabNow(i);
    },
    onAdd() {
      /* The reference flow, by the numbers: a fresh tab opens BLANK, offers the view types, then
         asks for an instrument - it becomes a chart only once one is chosen. Cloning the active
         tab here read as "it copied my chart" with a picker floated on top. */
      TABS.tabs.push({ fresh: true, name: 'New Tab', timeframe: '15m', tickMult: NEW_TAB_TICK_MULT, followNow: true, tpoMode: false, liqMode: false });
      TABS.active = TABS.tabs.length - 1;
      saveTabs(TABS, PANEL);
      tabToState();
      paintTabs();
      draw();
    },
    onRename(i, name) {
      TABS.tabs[i].name = name;
      saveTabs(TABS, PANEL);
      paintTabs();
    },
    /* 20j, the drop half of the long-press reorder: splice the order and keep the active index
       pointing at the same TAB - moving it with the tab when the dragged one was active, and
       shifting it one slot when the dragged tab jumped over it. No state reload: which tab is
       RUNNING has not changed, only where it sits in the strip. */
    onReorder(from, to) {
      if (from === to || from < 0 || to < 0 || from >= TABS.tabs.length || to >= TABS.tabs.length) return;
      const [moved] = TABS.tabs.splice(from, 1);
      TABS.tabs.splice(to, 0, moved);
      if (TABS.active === from) TABS.active = to;
      else {
        if (from < TABS.active) TABS.active -= 1;
        if (to <= TABS.active) TABS.active += 1;
      }
      saveTabs(TABS, PANEL);
      paintTabs();
    },

    onDragOut: tabDragOut,
    onDragEnd: tabDragEnd,

    /* Right-click on a tab. Clone Chart copies the ENTIRE tab record - instrument, timeframe,
     * tick, and every indicator and setting stored on it - because a clone that only carried the
     * symbol would be a new chart wearing an old name, which is the opposite of what cloning is
     * for: you clone to compare the same setup somewhere else. */
    onMenu(i, ev) {
      const t = TABS.tabs[i];
      showMenuAt({ x: ev.clientX, y: ev.clientY }, [
        { label: 'Rename Tab\u2026', action: 'rename' },
        { label: 'Clone Chart', action: 'clone' },
        { label: 'Reload Tab', action: 'reload' },
        { sep: true },
        { label: 'Select Instrument\u2026', action: 'instrument' },
        { sep: true },
        { label: 'Reset Tab\u2026', action: 'reset', tone: 'danger' },
        { label: 'Close Tab', action: 'close', tone: 'danger' },
      ], (action) => {
        if (action === 'rename') {
          startRename(i); // in place, on the tab itself - no operating-system prompt
        } else if (action === 'clone') {
          // a deep copy, so editing the clone cannot reach back into the original
          TABS.tabs.splice(i + 1, 0, JSON.parse(JSON.stringify({ ...t, name: '' })));
          TABS.active = i + 1;
          saveTabs(TABS, PANEL);
          tabToState();
          paintTabs();
          loadBars();
        } else if (action === 'reload') {
          TABS.active = i;
          saveTabs(TABS, PANEL);
          tabToState();
          paintTabs();
          loadBars();
        } else if (action === 'instrument') {
          TABS.active = i;
          tabToState();
          paintTabs();
          $('symBtn').click();
        } else if (action === 'reset') {
          askConfirm('Reset tab', 'Reset this tab to defaults? Its instrument and timeframe are kept.', 'Reset', true)
            .then((yes) => {
              if (!yes) return;
              TABS.tabs[i] = { ...activeTab(), symbol: t.symbol, venue: t.venue, name: '' };
              saveTabs(TABS, PANEL);
              tabToState();
              paintTabs();
              loadBars();
            });
        } else if (action === 'close') {
          if (TABS.tabs.length < 2) return;
          TABS.tabs.splice(i, 1);
          if (TABS.active >= TABS.tabs.length) TABS.active = TABS.tabs.length - 1;
          saveTabs(TABS, PANEL);
          tabToState();
          paintTabs();
          loadBars();
        }
      });
    },
  };
  renderTabs(document.getElementById('tabs'), TABS, tabHandlers);

  /* THE DOCK'S CHART DOOR: back to MY chart. Cloning the last real chart's instrument, period,
     tick and dress (chart type off, like the desktop picker's new-tab door) is right here - the
     dock means "where I was", and asking a question there would be friction. The + sheet is the
     door for something NEW, and it asks instead (sheetNewChart below).
     A phone that has never had a chart at all is the one case that still lands on the chooser. */
  function openChartTabNow() {
    let src = -1;
    for (let i = TABS.tabs.length - 1; i >= 0; i--) {
      if (!TABS.tabs[i].view && !TABS.tabs[i].fresh) { src = i; break; }
    }
    if (src >= 0) {
      TABS.tabs.push({ ...TABS.tabs[src], name: '', tpoMode: false, liqMode: false, view: undefined });
    } else if (S.symbol && S.venue) {
      TABS.tabs.push({
        name: '', symbol: S.symbol, venue: S.venue, market: S.market,
        timeframe: S.timeframe || '15m', tickMult: NEW_TAB_TICK_MULT, followNow: true,
      });
    } else {
      tabHandlers.onAdd();   // no chart anywhere and no instrument to inherit: the chooser's call
      return;
    }
    TABS.active = TABS.tabs.length - 1;
    saveTabs(TABS, PANEL);
    tabToState();
    S.autofit = true;
    paintTabs();
    loadBars();
  }

  /* "+ -> New chart" OPENS THE INSTRUMENTS MENU. The first cut of this cloned the running chart
     - one tap fewer than the chooser-page detour it replaced, but the market was still MY
     decision made FOR him: "it opens a new btcusd chart? instruments menu?". So the ask is back,
     in the picker he already knows - and what the pick returns is a REAL chart tab (the
     onOpenInstrumentTab dance: cloned for its period, openInstrumentRow writes the instrument,
     never a fresh chooser page). Two taps, both real decisions, zero pages. */
  async function sheetNewChart() {
    if (!S.pairs.length) await loadCatalogue();
    openInstrumentPicker(S.pairs, null, {
      onPick: (row) => {
        TABS.tabs.push({ ...activeTab(), name: '', fresh: true, tpoMode: false, liqMode: false, view: undefined });
        TABS.active = TABS.tabs.length - 1;
        saveTabs(TABS, PANEL);
        openInstrumentRow(row);
      },
      onFetch: instrumentFetch,
    });
  }

  /* THE SAME RECORD, THROUGH THE SAME HANDLERS, in the phone's own row.
   *
   * Not a second tab system: renderMobileTabs is a different DRAWING of `TABS`, and every verb it
   * offers is one of the four already defined above. A tab opened on a phone is the tab the
   * desktop comes back to, in the same order, on the same view - which is the whole reason this
   * is a render and not a feature. */
  renderMobileTabs(document.getElementById('mtabs'), TABS, {
    activePeriod: tabHandlers.activePeriod,
    onSelect: tabHandlers.onSelect,
    onClose: tabHandlers.onClose,
    onReorder: tabHandlers.onReorder,
    /* "+" asks WHAT, then opens it through the doors that already exist. 'chartTab' opens the
       instruments menu (sheetNewChart above) and the pick lands as a real chart tab - not a
       clone he never asked for, not the chooser page; everything else is a view action the hub
       already calls. */
    onAdd: () => openViewSheet((id) => {
      if (id === 'chartTab') sheetNewChart();
      else chromeApi.action(id);
    }),
    /* The same hub the thumb bar opens. The thumb bar belongs to the chart and stands down on a
       view, which left the theme, the shortcuts and feedback unreachable while a feed was open. */
    onMenu: () => openPhoneHub(),
  });

  /* THE DOCK, the second bottom row: watchlist, chart, menu - icon over name, white and plain.
     Watchlist opens the watchlist view tab (or returns to it if one exists); Chart hands the
     strip's own selection back the last chart tab, or makes one when the strip has none; Menu
     is the hub the strip's "..." opens. Rebuilt with the rest of the chrome so its lit door
     follows whichever of the two the owner is standing in. */
  renderDock(document.getElementById('dock'), {
    onWatchlist() {
      const existing = TABS.tabs.findIndex((t) => t.view === 'watchlist');
      if (existing >= 0) tabHandlers.onSelect(existing);
      else chromeApi.action('watchlistView');
    },
    onChart() {
      const cur = TABS.tabs[TABS.active];
      if (cur && !cur.view && !cur.fresh && !document.querySelector('.newtab')) return;
      let idx = -1;
      for (let i = TABS.tabs.length - 1; i >= 0; i--) {
        if (!TABS.tabs[i].view && !TABS.tabs[i].fresh) { idx = i; break; }
      }
      if (idx >= 0) tabHandlers.onSelect(idx);
      else openChartTabNow();   // no chart tab anywhere - the '+' door makes one, not the chooser
    },
    onMenu: () => openPhoneHub(),
    isChart: () => {
      const t = TABS.tabs[TABS.active];
      return !!(t && !t.view && !t.fresh);
    },
  }).update();
  /* The strip has just been drawn, so its height is knowable now. */
  syncViewTop();
}

/* Panel identity.
 *
 * A chart may be running standalone or inside the shell's grid. `PANEL` is the id the shell gave
 * it; when there is no shell the messaging below is inert, so the same file serves both cases
 * without a second code path to keep correct. */
const QS = new URLSearchParams(location.search);
const PANEL = QS.get('panel') || null;

/* BARE MODE: the chart, and nothing that owns it.
 *
 * The liquidation map drew its own candles - a small renderer with its own pan and zoom - and the
 * verdict was "I can't move around much, it has glitches". There is no reason for a second chart
 * engine to exist in this application: the real one already pans, zooms, scales its axis and
 * draws a crosshair, and all the map ever needed was that WITHOUT the rail, the toolbar and the
 * tab strip, which belong to a chart that owns its tab rather than one embedded in a view.
 *
 * A body class rather than a build flag, so the same page serves both and nothing forks. */
if (QS.get('bare') === '1') document.body.classList.add('bare-chart');


const inShell = PANEL != null && window.parent !== window;

const toShell = (msg) => {
  if (inShell) window.parent.postMessage({ ...msg, panel: PANEL }, '*');
};


/* PHONE and COARSE come from lib/device.js now - see the header there. Four modules had grown
 * their own copy of these two lines and they did not all ask the same question. */

const cv = document.getElementById('chart');

/* THE canvas cursor. Every idle path ends here rather than hard-coding 'crosshair', so the choice
   in the rail's cursor flyout is the pointer you actually get. An ARMED drawing tool keeps the
   crosshair whatever the choice: you are placing a point, and a point wants a cross. */
const pointerCursor = () => (Tools.active() !== 'cursor' ? 'crosshair' : cursorCss(S.cursorType || 'cross'));
const applyCursor = () => { cv.style.cursor = pointerCursor(); };
/* Text snaps to the device grid for the life of this context - see snapTextOn. The geometry
   stays sub-pixel while the view moves; the glyphs never do. */
const ctx = snapTextOn(cv.getContext('2d', { alpha: false }));
const $ = (id) => document.getElementById(id);
const cfg = (p) => v(S.settings, p);

/* Theme first, before anything draws. A repaint from one palette to the other on load is the
   kind of flash that makes an application feel like a web page. */
/* One-shot migration: 'binance-cm' was the shipped OI default before the venue-aware source
   existed, so every saved install is pinned to Binance and shows a different book than the chart.
   Move that old default to 'venue' exactly once; someone who re-picks Binance afterwards keeps it. */
try {
  if (!localStorage.getItem('orderflow.migrated.oiVenue')) {
    if (v(S.settings, 'oi.source') === 'binance-cm') setV(S.settings, 'oi.source', 'venue');
    localStorage.setItem('orderflow.migrated.oiVenue', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* 20c, TICKS AT EVERY ZOOM ON A PHONE (owner: "on mobile it's very hard to read ticks as an
   orderflow reader - I keep zooming in until I'm only viewing a small part of the price action,
   while on PC I'm zoomed out and still see ticks"). The mechanism already existed: rows merge
   until they clear the text floor and the printed figure is the honest sum over the merged
   band - the same answer the reference gives by raising its tick, stated in the toolbar and
   the status bar. But both switches shipped OFF, so a phone overview fell back to three-pixel
   colour-only rows and the only way to read it was to pinch into a sliver of the session.
   One-time, phone-only: auto-merge + merge-numbers on. Desktop untouched; either switch can
   still be turned off on the Cluster settings page. */
try {
  if (PHONE && !localStorage.getItem('orderflow.migrated.phoneMergeText')) {
    setV(S.settings, 'chart.clusterAutoMerge', true);
    setV(S.settings, 'chart.clusterMergeText', true);
    localStorage.setItem('orderflow.migrated.phoneMergeText', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the switches stay where they are */ }

/* THE CELL NUMBERS NEED TALLER ROWS (owner, 2026-10-02: "you didn't fix the cell numbers ...
   taller rows"). The pair that builds them shipped OFF on desktop: zoomed out, a one-tick row
   fell under the text floor, the figures were the first thing dropped, and the only way to read
   the ladder was the way he will not use - zooming into a sliver of the session. One-time, every
   install: rows merge until a figure fits, and the figure printed is the sum over the merged
   band - the taller rows the numbers were asking for. The Cluster settings page still owns both
   switches; a turn off sticks. */
try {
  if (!localStorage.getItem('orderflow.migrated.mergeText')) {
    setV(S.settings, 'chart.clusterAutoMerge', true);
    setV(S.settings, 'chart.clusterMergeText', true);
    localStorage.setItem('orderflow.migrated.mergeText', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the switches stay where they are */ }

/* AND THE DIAGONAL GOES (owner, same report: "remove the diagonal horizontal line that sometimes
   gets placed on the last candle"). The divergence marks shipped ON, so every stored install is
   carrying a true this build now defaults to false - flip the stored one once, the same way the
   OI verdict chip was unwound. The setting remains; ON is now a choice somebody makes. */
try {
  if (!localStorage.getItem('orderflow.migrated.divMainOff')) {
    setV(S.settings, 'dbars.divOnMain', false);
    localStorage.setItem('orderflow.migrated.divMainOff', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the switch stays where it is */ }

/* The two TPO statistics strips swapped which one ships on. Anyone still carrying the old pair -
   the volume block under the profile, no caption above it - is moved to the new one; anyone who
   has already picked either keeps their pick, because only the exact old combination is touched. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoCaption')) {
    if (v(S.settings, 'tpoMp.show') === true && v(S.settings, 'tpoMp2.show') === false) {
      setV(S.settings, 'tpoMp.show', false);
      setV(S.settings, 'tpoMp2.show', true);
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.tpoCaption', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* 21y, TWO ONE-SHOTS, each moving only the value it shipped with. (1) The ladder's colour
   presets stopped writing the SHARED market colours - picking one repainted the volume pane and
   the rest of the chart with the book - so the pair the screen currently shows is copied into the
   two ladder-private fields; nothing moves, and the next ladder pick stays in the ladder. (2) The
   marker name tags' placement moves from the dash's left tip to the last candle - the owner: the
   labels "should stay glued to the last candle positions so they don't move with me". */
try {
  if (!localStorage.getItem('orderflow.migrated.ladderColors21y')) {
    setV(S.settings, 'domWin.bidColor', v(S.settings, 'colors.buy'));
    setV(S.settings, 'domWin.askColor', v(S.settings, 'colors.sell'));
    localStorage.setItem('orderflow.migrated.ladderColors21y', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the ladder falls back to the chart colours */ }
try {
  if (!localStorage.getItem('orderflow.migrated.mrkLabelTip21y')) {
    if (v(S.settings, 'mrk.labelSide') === 'Left end') setV(S.settings, 'mrk.labelSide', 'Last candle');
    localStorage.setItem('orderflow.migrated.mrkLabelTip21y', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the old placement simply stays */ }

/* One-shot migration: THE AUTO PROFILE TAKES THE TRADINGVIEW LOOK (21z.76, owner: "I'm trying
 * to have a good volume profile like the one that you can add on TradingView. Not the fixed
 * range, the other one."). The right-hand profile's Type shipped as the Bid-Ask split, whose
 * two dimmed columns read as grey furniture; the four-colour up/down histogram inside the
 * value area is the Volume Profile type, and it is the picture both his references draw.
 * Installs holding the OLD default walk across - which is every install that never visited
 * this dropdown, his among them. A Type chosen on purpose after this runs sticks, as with
 * every migration; the settings tree carries the same answer as its own default now. */
try {
  if (!localStorage.getItem('orderflow.migrated.vpFourColour21z64')) {
    if (v(S.settings, 'profile.mode') === 'Bid-Ask Profile') setV(S.settings, 'profile.mode', 'Volume Profile');
    localStorage.setItem('orderflow.migrated.vpFourColour21z64', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the old type simply stays */ }

/* The TPO overlay's furniture, aligned with the reference install now that a whole tab opens on
   it: the POC is marked on its own profile rather than rayed across the chart (POC Ray is off
   there), and poor highs are something you go looking for rather than a dotted cap on every
   session. Each field moves only from the exact value it shipped with, so anything anyone has
   touched is left alone. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoQuiet')) {
    if (v(S.settings, 'tpoPoc.timePocRay') === true && v(S.settings, 'tpoPoc.timePoc') === false) {
      setV(S.settings, 'tpoPoc.timePocRay', false);
      setV(S.settings, 'tpoPoc.timePoc', true);
    }
    if (v(S.settings, 'tpoPoor.poorHigh') === true) setV(S.settings, 'tpoPoor.poorHigh', false);
    localStorage.setItem('orderflow.migrated.tpoQuiet', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the defaults simply stay */ }

/* THE CAPTION COMES OFF EVERY PROFILE. Both of the reference install's statistics strips are
   off - TPO_ShowSessStats and TPO_ShowSessStats2, across all twenty-five of his chart tabs - and
   ours shipped the second one on. On twenty profiles that is sixty lines of small grey text
   scattered over the plot. Only the value this shipped with moves. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoCaptionOff')) {
    if (v(S.settings, 'tpoMp2.show') === true) setV(S.settings, 'tpoMp2.show', false);
    localStorage.setItem('orderflow.migrated.tpoCaptionOff', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* THE PROFILE GOES MONOCHROME, which is what the reference measures as.
 *
 * Sampled off its own TPO chart, every colour covering a profile there is a pure grey and the
 * only saturated thing in the region is the red POC line. Ours came back with every entry
 * between 17% and 55% saturation - the value area in the VWAP blue, the ground outside it in a
 * blue-grey - which is why it read as designed rather than as a chart. Only the exact shipped
 * pair moves, so a colour anyone has picked stays picked.
 */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoMono')) {
    if (v(S.settings, 'tpoBlocks.monoColor') === '#7aa2f7'
      && v(S.settings, 'tpoBlocks.outsideVaColor') === '#4d5666') {
      setV(S.settings, 'tpoBlocks.monoColor', '#d1d4dc');
      setV(S.settings, 'tpoBlocks.outsideVaColor', '#7a7e85');
    }
    /* The profile candle with them - a blue-grey bar the height of the session beside every
       profile is the loudest tinted mark left once the blocks are grey. */
    if (v(S.settings, 'tpoSet.profileCandleColor') === '#7c8798') {
      setV(S.settings, 'tpoSet.profileCandleColor', '#8a8f98');
    }
    /* The value-area lines with them: a dark blue-grey dash over a light grey block is the one
       mark on the profile that could not be seen at all. */
    if (v(S.settings, 'tpoVa.vaLineColor') === '#3a4657') {
      setV(S.settings, 'tpoVa.vaLineColor', '#9da1a8');
    }
    localStorage.setItem('orderflow.migrated.tpoMono', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the defaults simply stay */ }

/* And the ink OUTSIDE the value area follows its ground. That block is the reference install's
   blue now rather than a mid grey, and the near-black chosen for the grey reads at 3.45:1 on it -
   under the 4.5 a small character needs. Only the exact value this shipped with moves. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoOutsideInk')) {
    if (v(S.settings, 'tpoBlocks.letterOutsideVaColor') === '#1b1f28'
      || v(S.settings, 'tpoBlocks.letterOutsideVaColor') === '#cfd6e2') {
      setV(S.settings, 'tpoBlocks.letterOutsideVaColor', '#ffffff');
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.tpoOutsideInk', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* The TPO letters take ink chosen for the block they are printed on: they shipped as the block
   colours themselves, which at the zoom where letters appear is a character the same colour as
   its own background. Only the exact old pair moves. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoLetterInk')) {
    if (v(S.settings, 'tpoBlocks.letterVaColor') === '#7aa2f7'
      && v(S.settings, 'tpoBlocks.letterOutsideVaColor') === '#4d5666') {
      setV(S.settings, 'tpoBlocks.letterVaColor', '#10141f');
      setV(S.settings, 'tpoBlocks.letterOutsideVaColor', '#ffffff');
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.tpoLetterInk', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* The tick badge comes off the canvas with the width stepper, and for the same reason: floating
   furniture on the plot, which no other chart here has, and on a phone it printed over the newest
   profile. Its own key, because the stepper's has already run wherever this is read. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoTickBadge')) {
    if (v(S.settings, 'tpoSet.showTicksMultTop') === true) {
      setV(S.settings, 'tpoSet.showTicksMultTop', false);
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.tpoTickBadge', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* The width stepper comes off the canvas - "I don't like the thing at the bottom that says minus
   one x plus, it should just be a normal chart". Its OWN key rather than a line inside the
   migration above, because that one has already run wherever this is being read: a stamped
   migration never fires again, so a field added to a spent block reaches nobody who had the
   build before it. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoStepper')) {
    if (v(S.settings, 'tpoSet.showWidthMultChart') === true) {
      setV(S.settings, 'tpoSet.showWidthMultChart', false);
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.tpoStepper', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* The statistics strip centres its figures now - "it's kinda not centered in them". Only the
   exact old shipped value moves; a side anyone chose themselves is theirs. */
try {
  if (!localStorage.getItem('orderflow.migrated.fpbsCenter')) {
    if (v(S.settings, 'fpbs.textAlign') === 'Right') {
      setV(S.settings, 'fpbs.textAlign', 'Center');
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.fpbsCenter', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* The profile opacity ships at full strength, as the reference install runs it. Anyone still
   carrying the old shipped 50 is moved; a number anyone typed themselves is left alone, because
   only the exact old default is touched. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoSolid')) {
    if (v(S.settings, 'tpoBlocks.profileOpacity') === 50) {
      setV(S.settings, 'tpoBlocks.profileOpacity', 100);
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.tpoSolid', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the DEFAULT theme becomes Dark - the plain near-black the owner
 * canonised, not TradingView's blue-black, which a fresh profile landed on ("it sent me to the
 * blue one"). Only the old shipped default moves; a palette anyone picked on purpose stays. */
try {
  if (!localStorage.getItem('orderflow.migrated.darkDefault')) {
    if (v(S.settings, 'appearance.chromeTheme') === 'TradingView Dark') {
      setV(S.settings, 'appearance.chromeTheme', 'Dark');
    }
    localStorage.setItem('orderflow.migrated.darkDefault', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* The pencil-lock and the magnet's strength survive the session. */
try {
  const ct = localStorage.getItem('orderflow.cursorType.v1');
  if (['cross', 'dot', 'arrow', 'demo', 'eraser'].includes(ct)) { S.cursorType = ct; applyCursor(); }
  /* One-shot reset: "I click once to place the ray, and then I click again... it places one
     more." The pencil-lock had been left ON, so every line tool re-armed after placing - his
     spec is one line per arm, brush excepted (the brush always keeps, in pointerUp). Clears
     the stored flag ONCE; anyone who wants keep-drawing turns it back on knowingly. */
  /* FPBS rows were a list of NAMES; they are slots now. Anyone's chosen set carries over once
     as slots with the shipped per-row defaults, Delta Max/Min becoming Delta rows on the
     max/min source. The raw saved tree is read because loadSettings no longer knows `rows`. */
  if (!localStorage.getItem('orderflow.migrated.fpbsRowSpec')) {
    try {
      const raw = JSON.parse(localStorage.getItem('orderflow.settings.v7') || 'null');
      const names = raw && raw.fpbs && Array.isArray(raw.fpbs.rows) ? raw.fpbs.rows : null;
      if (names && names.length) {
        const spec = names.map((n) => (
          n === 'Delta Max' ? fpbsRowDefaults('Delta', { source: 'Max. delta' })
            : n === 'Delta Min' ? fpbsRowDefaults('Delta', { source: 'Min. delta' })
              : fpbsRowDefaults(n)));
        setV(S.settings, 'fpbs.rowSpec', spec);
        saveSettings(S.settings);
      }
    } catch { /* nothing stored, the shipped rows apply */ }
    localStorage.setItem('orderflow.migrated.fpbsRowSpec', '1');
  }
  /* The footprint comes ON for the people who arrived while it shipped OFF.
   *
   * Defaults only ever reach a browser that has stored nothing, so changing the shipped cluster
   * type would have left every existing visitor on the Void they were given rather than chose -
   * which is precisely the audience the change is for. Bumping the settings key would have
   * carried it, and thrown away everyone's colours, theme and layout to do it.
   *
   * So: one shot, one field. Anyone still sitting on Void gets the shipped pair once, and anyone
   * who genuinely wants a plain candle chart sets it back and is never asked again. */
  if (!localStorage.getItem('orderflow.migrated.clusterDefault')) {
    if (cfg('chart.clusterMode') === 'Void') {
      setV(S.settings, 'chart.clusterMode', 'Delta Cluster');
      if (cfg('chart.textMode') === 'None') setV(S.settings, 'chart.textMode', 'Delta');
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.clusterDefault', '1');
  }
  if (!localStorage.getItem('orderflow.migrated.exoText2')) {
    /* ONE NUMBER ON THE TICK, once. The previous migration (exoText) pushed everyone to Bid-Ask
       pairs ("29k 0k"); he wants the single centred figure back - Delta reads as ONE number in
       the middle of the cell. Anyone sitting on Volume, Imbalance or None keeps it; only the
       pushed Bid-Ask moves, and only once. */
    if (cfg('chart.textMode') === 'Bid-Ask') {
      setV(S.settings, 'chart.textMode', 'Delta');
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.exoText2', '1');
  }
  if (!localStorage.getItem('orderflow.migrated.chainOpens')) {
    /* THE EXCHANGE CHAINS ITS OPENS, once. Diffed every 15m bar of the day against Bybit's own
       klines: closes and volumes agree to the contract on every bar, and the only field that
       ever disagreed was the open - because the venue publishes each bar opening at the previous
       close, and we printed the first trade instead. That is a number the exchange itself would
       never show, so chained opens become the default; anyone who deliberately turned chaining
       off kept their choice. */
    if (cfg('data.timeCandleOpensWithPrevClose') === false) {
      setV(S.settings, 'data.timeCandleOpensWithPrevClose', true);
      saveSettings(S.settings);
    }
    localStorage.setItem('orderflow.migrated.chainOpens', '1');
  }
  if (!localStorage.getItem('orderflow.migrated.keepOnce')) {
    localStorage.setItem('orderflow.keepDrawing.v1', '0');
    localStorage.setItem('orderflow.migrated.keepOnce', '1');
  }
  Tools.setKeepDrawing(localStorage.getItem('orderflow.keepDrawing.v1') === '1');
  Tools.setAllLocked(localStorage.getItem('orderflow.lockDrawings.v1') === '1');
  const mm = localStorage.getItem('orderflow.magnetMode.v1');
  if (mm === 'strong' || mm === 'weak') {
    const wasOn = Tools.magnet();
    Tools.setMagnetMode(mm);
    if (!wasOn) Tools.selectTool('magnet'); // setMagnetMode arms it; keep the boot state honest
  }
} catch { /* defaults stand */ }

/* One-shot migration: vp leaves saved favourite lists too - it was in the shipped default,
   so every install carries it without having chosen it. Starring it again sticks. */
try {
  if (!localStorage.getItem('orderflow.migrated.vpUnpin')) {
    const raw = JSON.parse(localStorage.getItem('orderflow.favIndicators.v1') || 'null');
    if (Array.isArray(raw) && raw.includes('vp')) {
      localStorage.setItem('orderflow.favIndicators.v1', JSON.stringify(raw.filter((x) => x !== 'vp')));
    }
    localStorage.setItem('orderflow.migrated.vpUnpin', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: marker labels take the axis-tag box, and the markers' own last-price
   line goes dark. Only shipped defaults move; explicit choices stay. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkMatch')) {
    for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
      if (v(S.settings, `${g}.labelsBordered`) === false) setV(S.settings, `${g}.labelsBordered`, true);
    }
    if (v(S.settings, 'mrk.lastPrice') === true) setV(S.settings, 'mrk.lastPrice', false);
    localStorage.setItem('orderflow.migrated.mrkMatch', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the auto-markers' value area holds 60% of the day, not 68%.
 *
 * Not a preference - a measurement. Its window was captured while it drew BTCUSD Bybit and its
 * pdVAH read 77,093; the same completed day out of its own tape gives 77,092 at 60% and 77,179 at
 * the 68% we shipped. Eighty-six dollars of a level that had already stopped moving, and the only
 * setting in the feature that cannot be derived from the tape.
 *
 * Only the shipped 68 moves; anyone who set their own percentage keeps it. See settings-exo.js
 * for the measurement and `npm run verify:va` for the gate that holds it. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkVa60')) {
    if (v(S.settings, 'mrk.vaPercent') === 68) setV(S.settings, 'mrk.vaPercent', 60);
    localStorage.setItem('orderflow.migrated.mrkVa60', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the TPO profile to the values his own TPO Flow dialogs run.
 *
 * Read off screenshots of the reference tool's settings rather than inferred - value area 70 not
 * 68, letters down to a font size of one, VA lines off, initial balance over two candles, blocks
 * padded, and the ground outside the value area in his blue. Each one only moves if it is still
 * on the value we shipped: anything chosen on purpose stays chosen. Defaults alone would reach
 * nobody who has already opened the chart, which is everybody. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpoRef2')) {
    if (v(S.settings, 'tpo.vaPerc') === 68) setV(S.settings, 'tpo.vaPerc', 70);
    if (v(S.settings, 'tpoBlocks.minFontForLetters') === 3) setV(S.settings, 'tpoBlocks.minFontForLetters', 1);
    if (v(S.settings, 'tpoVa.showVaLines') === true) setV(S.settings, 'tpoVa.showVaLines', false);
    if (v(S.settings, 'tpoIb.candles') === 1) setV(S.settings, 'tpoIb.candles', 2);
    if (v(S.settings, 'tpoBlocks.outsideVaColor') === '#7a7e85') setV(S.settings, 'tpoBlocks.outsideVaColor', '#4a72b8');
    if (v(S.settings, 'tpoBlocks.blockPadding') === undefined) setV(S.settings, 'tpoBlocks.blockPadding', true);
    localStorage.setItem('orderflow.migrated.tpoRef2', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the defaults simply stay */ }

/* One-shot migration: alerts turn white and dashed. Only the shipped amber-and-solid moves;
   a colour or style picked on purpose stays. */
try {
  if (!localStorage.getItem('orderflow.migrated.alertLook')) {
    if (v(S.settings, 'alerts.color') === '#d0a05a') setV(S.settings, 'alerts.color', '#ffffff');
    if (v(S.settings, 'alerts.dash') === 'Solid') setV(S.settings, 'alerts.dash', 'Dashed');
    localStorage.setItem('orderflow.migrated.alertLook', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration, the second word on OI colours: the owner tried the price pair for an
   evening and called it back - "red and blue candles, like Exocharts." Installs the first
   migration moved to teal/coral return to the reference pair; anything else stays. */
try {
  if (!localStorage.getItem('orderflow.migrated.oiPalette2')) {
    if (v(S.settings, 'colors.oiUp') === '#26a69a') setV(S.settings, 'colors.oiUp', '#3f7fd4');
    if (v(S.settings, 'colors.oiDown') === '#ef5350') setV(S.settings, 'colors.oiDown', '#d8483c');
    localStorage.setItem('orderflow.migrated.oiPalette2', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the watermark turns ON. It shipped default-off; the two-line symbol-over-
   venue mark is part of reading like the reference, so an install still holding the old default
   moves once. Turning it off afterwards sticks. */
try {
  if (!localStorage.getItem('orderflow.migrated.watermarkOn')) {
    if (v(S.settings, 'chart.showWatermark') === false) setV(S.settings, 'chart.showWatermark', true);
    localStorage.setItem('orderflow.migrated.watermarkOn', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the wheel becomes the microscope. The wheel mode shipped defaulting to
   'Zoom time axis', which freezes the price scale and reads as a linear horizontal stretch -
   the owner went to XO and back to name the difference ("an even field, like a microscope").
   Anyone still holding the old default moves to 'Zoom both axis' exactly once; cycling the
   wheel-mode button afterwards sticks, in either direction. */
try {
  if (!localStorage.getItem('orderflow.migrated.wheelMicroscope21z40')) {
    if (v(S.settings, 'grid.wheelMode') === 'Zoom time axis') setV(S.settings, 'grid.wheelMode', 'Zoom both axis');
    localStorage.setItem('orderflow.migrated.wheelMicroscope21z40', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: market big-trade bubbles become VISIBLE. They shipped with near-black
 * bodies and a 10px radius cap - "I can't see them" was the whole bug report - so fields still
 * holding those shipped values move to the Rekt-class look exactly once. Anything the person
 * changed themselves is left alone, and changing anything back afterwards sticks. */
try {
  if (!localStorage.getItem('orderflow.migrated.btRektLook2')) {
    const move = (path, from, to) => {
      if (v(S.settings, path) === from) setV(S.settings, path, to);
    };
    move('btMarket.bodyBuy', '#1a2b24', '#21a179');
    move('btMarket.bodySell', '#2b1c1b', '#cf4a45');
    move('btMarket.minRadius', 2, 3);
    move('btMarket.maxRadius', 10, 22);
    move('btMarket.hardCap', 15, 30);
    move('btMarket.hideTextBelowRadius', 15, 12);
    /* Round two of the same decree ("exactly the same as rekt"): the sphere look and the solid
       75% disc stop being the DEFAULT and become choices. Only shipped values move. */
    move('btLimit.look3d', true, false);
    move('btLive.look3d', true, false);
    localStorage.setItem('orderflow.migrated.btRektLook2', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the defaults simply stay */ }

/* One-shot migration: CPL, CPR and the new Volume pane join the favourites, so their buttons
   exist on installs whose favourite list was saved before these were defaults. A saved list is a
   choice about what existed then, not a veto on what did not; unstarring any of them afterwards
   sticks. The literal keys, not the constants - those are declared further down and this runs at
   module load. */
try {
  if (!localStorage.getItem('orderflow.migrated.favCplCprVol')) {
    const K = 'orderflow.favIndicators.v1';
    const saved = JSON.parse(localStorage.getItem(K) || 'null');
    if (Array.isArray(saved)) {
      for (const id of ['cpl', 'cpr', 'vol']) if (!saved.includes(id)) saved.push(id);
      localStorage.setItem(K, JSON.stringify(saved));
    }
    /* The volume pane belongs on TOP of the pane stack, right under price. A saved pane order
       predates it, so it is placed there once; dragging it elsewhere afterwards sticks. */
    const order = JSON.parse(localStorage.getItem('orderflow.paneOrder.v1') || 'null');
    if (Array.isArray(order) && !order.includes('vol')) {
      localStorage.setItem('orderflow.paneOrder.v1', JSON.stringify(['vol', ...order]));
    }
    localStorage.setItem('orderflow.migrated.favCplCprVol', '1');
  }
} catch { /* private mode: the defaults simply stay */ }

/* One-shot migration: Trade Count and Candle Statistics join the favourites - the last two of
   the reference's left-toolbar plug-ins we were missing. Same rule as above: membership is
   injected once, removing them afterwards sticks. */
try {
  if (!localStorage.getItem('orderflow.migrated.favTcCs')) {
    const K = 'orderflow.favIndicators.v1';
    const saved = JSON.parse(localStorage.getItem(K) || 'null');
    if (Array.isArray(saved)) {
      for (const id of ['tc', 'cs']) if (!saved.includes(id)) saved.push(id);
      localStorage.setItem(K, JSON.stringify(saved));
    }
    localStorage.setItem('orderflow.migrated.favTcCs', '1');
  }
} catch { /* private mode: the defaults simply stay */ }

/* One-shot migration: the DOM & Tape chip joins saved favourite lists, same contract as the
   others - injected once, unstarring it afterwards sticks. */
try {
  if (!localStorage.getItem('orderflow.migrated.favDomw')) {
    const K = 'orderflow.favIndicators.v1';
    const saved = JSON.parse(localStorage.getItem(K) || 'null');
    if (Array.isArray(saved) && !saved.includes('domw')) {
      saved.push('domw');
      localStorage.setItem(K, JSON.stringify(saved));
    }
    localStorage.setItem('orderflow.migrated.favDomw', '1');
  }
} catch { /* private mode: the defaults simply stay */ }

/* One-shot migration: the DOM column joins the chart's price axis. It shipped on its own scale,
   which is what made it sit still while the chart zoomed and refuse to line up with the candles
   beside it. Only installs still holding the shipped value move; turning it back on afterwards
   sticks.

   The key is `2` because the first attempt wrote to `cprDisplay.domOwnScale` and the field lives
   at `cprSettings.domOwnScale` - so it moved nothing, and burned its own key doing it. Anyone who
   loaded that build would have been skipped forever by a one-shot that never fired. */
try {
  /* Anyone who already opened the feed has 'liq,close' stored; the new default cannot reach them,
     so the one-shot moves them to liquidations only. Turning closes back on afterwards sticks. */
  if (!localStorage.getItem('orderflow.migrated.flowsLiqOnly')) {
    try {
      const raw = JSON.parse(localStorage.getItem('orderflow.flows.kinds.v1') || 'null');
      if (Array.isArray(raw) && raw.includes('close')) {
        localStorage.setItem('orderflow.flows.kinds.v1', JSON.stringify(['liq']));
      }
    } catch { /* private mode: the new default simply applies */ }
    localStorage.setItem('orderflow.migrated.flowsLiqOnly', '1');
  }
  if (!localStorage.getItem('orderflow.migrated.domChartScale2')) {
    if (v(S.settings, 'cprSettings.domOwnScale') === true) setV(S.settings, 'cprSettings.domOwnScale', false);
    localStorage.setItem('orderflow.migrated.domChartScale2', '1');
    saveSettings(S.settings);
  }
  /* ONE SHOT, 21b: the CPL/CPR edge lines go dark. Both shipped defaulting ON - a grey hairline
     standing between each profile and the candles - and the owner read the CPR's as a bug:
     "there shouldn't be a line, it should just have the candles there". Only installs still
     holding the old default move, so anyone who deliberately turned the line OFF stays OFF and
     anyone who turns it back ON afterwards sticks. */
  if (!localStorage.getItem('orderflow.migrated.edgeLineOff21b')) {
    if (v(S.settings, 'cprDisplay.showEdgeLine') === true) setV(S.settings, 'cprDisplay.showEdgeLine', false);
    if (v(S.settings, 'cpl.showEdgeLine') === true) setV(S.settings, 'cpl.showEdgeLine', false);
    localStorage.setItem('orderflow.migrated.edgeLineOff21b', '1');
    saveSettings(S.settings);
  }
  /* ONE SHOT, PHONE ONLY: the CPR column comes alive. Accumulate is what makes the ladder
     READ as live - each resting order visibly GROWS its row instead of the whole column
     flickering between snapshots - and the column's own scale keeps it a ladder rather than
     one dominant slab, which is the "cheap" look he described. Only where he never chose:
     an install that set these itself is untouched. */
  if (PHONE && !localStorage.getItem('orderflow.migrated.cprPhoneLive')) {
    localStorage.setItem('orderflow.migrated.cprPhoneLive', '1');
    if (v(S.settings, 'cprSettings.show') === true
      && v(S.settings, 'cprSettings.domAccumulate') !== true) {
      setV(S.settings, 'cprSettings.domAccumulate', true);
      setV(S.settings, 'cprSettings.domOwnScale', true);
      saveSettings(S.settings);
    }
  }
  /* One-shot migration: the CPR goes back to the live book. The period is persisted, so changing
     the shipped default alone would never reach an install that never opened the picker - and the
     owner's word is explicit: the blue-and-red live DOM column is the one he reads. One shot, so
     picking another period afterwards sticks. */
  if (!localStorage.getItem('orderflow.migrated.cprLiveDom')) {
    setV(S.settings, 'cprSettings.period', 'Live DOM');
    localStorage.setItem('orderflow.migrated.cprLiveDom', '1');
    saveSettings(S.settings);
  }
  /* One-shot migration: THE PHONE OPENS CLEAN. On a 390pt plot the CPL column (90px) plus the
     CPR column (90px) plus the profile gutter and the live-edge pad left the candles about a
     third of the width, with the watermark printed over what remained - three indicators and a
     monogram dressed the chart before anybody touched a setting, and "too much stuff" is the
     only honest review of that. A phone starts with the ladder, the candles, the profile
     gutter and a slim volume pane; every column is one switch away in Chart settings. One
     shot, so re-arming them sticks - and PHONE-gated, so a desktop opens exactly as it did. */
  if (!localStorage.getItem('orderflow.migrated.phoneClean')) {
    if (PHONE) {
      setV(S.settings, 'chart.showWatermark', false);
      setV(S.settings, 'vol.height', 64);
      saveSettings(S.settings);
      /* The composite columns are NOT settings - they live on each tab's dress (TAB_SHOWN), and
         the dress is re-applied over the settings tree on every open. So the migration has to
         reach the tabs themselves or an install that already has tab records would keep both
         columns however many defaults said otherwise. */
      try {
        const tv = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || 'null');
        if (tv && Array.isArray(tv.tabs)) {
          for (const t of tv.tabs) {
            if (t.shown && typeof t.shown === 'object') {
              t.shown['cpl.show'] = false;
              t.shown['cprSettings.show'] = false;
            }
          }
          localStorage.setItem('orderflow.tabs.v2', JSON.stringify(tv));
        }
      } catch { /* a record we cannot read is left alone */ }
    }
    localStorage.setItem('orderflow.migrated.phoneClean', '1');
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: delta divergence defaults OFF now that it actually draws. It shipped
   default-on but DEAD - the renderer read `series.divergence` and nothing ever attached it -
   so every install holds true while having chosen nothing. Left at true, the first frame after
   this update would sprinkle marks nobody asked for over every chart. Anyone who flips it on
   afterwards keeps it. */
try {
  if (!localStorage.getItem('orderflow.migrated.divergenceOff')) {
    if (v(S.settings, 'dbars.showDeltaDivergence') === true) setV(S.settings, 'dbars.showDeltaDivergence', false);
    localStorage.setItem('orderflow.migrated.divergenceOff', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the TradingView look becomes the default.
 *
 * Win32 with Windows chrome was the shipped pair, so every saved install is holding it whether or
 * not anyone chose it - and a saved preference beating a new default is exactly right, which is
 * why changing the default alone moved nobody. This moves installs still holding the OLD SHIPPED
 * PAIR, once. Both halves have to match it: someone who picked Win32 chrome deliberately and left
 * the appearance alone is not on the shipped pair and is left where they are.
 *
 * It also clears the theme-boot recording, or the next load would paint the old palette before the
 * first frame and flash - the very thing that recording exists to prevent, working against a
 * change it does not know about. */
try {
  if (!localStorage.getItem('orderflow.migrated.tvDefault')) {
    const onShipped = v(S.settings, 'appearance.theme') === 'Win32'
      && v(S.settings, 'appearance.chromeTheme') === 'Windows';
    if (onShipped) {
      setV(S.settings, 'appearance.theme', 'TradingView');
      setV(S.settings, 'appearance.chromeTheme', 'TradingView Dark');
      localStorage.removeItem('orderflow.chromeVars');
      localStorage.removeItem('orderflow.appearance.attr');
      localStorage.removeItem('orderflow.chromeNative');
    }
    localStorage.setItem('orderflow.migrated.tvDefault', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration, second round: the shipped pair moved again ('Own identity' + 'Dark') before
 * the TradingView look became the default for good. Same rule as every migration here: only an
 * install still holding BOTH halves of the old shipped pair moves - either half hand-picked means
 * the person chose it, and re-picking the old pair after this sticks. */
try {
  if (!localStorage.getItem('orderflow.migrated.tvDefault2')) {
    const onShipped = v(S.settings, 'appearance.theme') === 'Own identity'
      && v(S.settings, 'appearance.chromeTheme') === 'Dark';
    if (onShipped) {
      setV(S.settings, 'appearance.theme', 'TradingView');
      setV(S.settings, 'appearance.chromeTheme', 'TradingView Dark');
      localStorage.removeItem('orderflow.chromeVars');
      localStorage.removeItem('orderflow.appearance.attr');
      localStorage.removeItem('orderflow.chromeNative');
      localStorage.removeItem('orderflow.appearance.v1');
    }
    localStorage.setItem('orderflow.migrated.tvDefault2', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration, third round: the owner called the direction on 2026-10-02 - the terminal
 * look leads ("more in the looks of exo charts ... more like an instrumental tool and not clean
 * like mmt"), so the shipped pair is Familiar + Exo Dark. Installs still holding the OLD shipped
 * pair ('TradingView' + 'TradingView Dark') move once, by the same both-halves rule as the rounds
 * above: either half hand-picked means the person chose it and stays where they are.
 * TradingView Light is a deliberate pick and never moves. The theme's own store goes with the
 * move, or it wins on the next boot - the lesson the win32 round recorded. */
try {
  if (!localStorage.getItem('orderflow.migrated.familiarDefault')) {
    /* TWO old shipped chrome states move: 'TradingView Dark' (the pair the first two rounds
       installed) and plain 'Dark' - the chrome default nobody picks, which is what installs booted
       since the TradingView rounds carry. Only an explicit Light or a non-default chrome counts as
       a hand-pick and stays. */
    const theme = v(S.settings, 'appearance.theme');
    const chromeTheme = v(S.settings, 'appearance.chromeTheme');if (PHONE) {

      /* THE PHONE KEEPS ITS OWN LOOK (owner, 2026-10-02: the mobile app website gets "not that

         terminal look there"). The mobile was designed around the soft pair: phones on the

         shipped pair stay on it, and phones a previous round moved to Familiar go back - only

         the DESKTOP takes the terminal direction. */

      if (theme === 'Familiar' && chromeTheme === 'Exo Dark') {

        setV(S.settings, 'appearance.theme', 'TradingView');

        setV(S.settings, 'appearance.chromeTheme', 'TradingView Dark');

      }

    } else {

    const onShipped = theme === 'TradingView'
      && (chromeTheme === 'TradingView Dark' || chromeTheme === 'Dark');
    if (onShipped) {
      setV(S.settings, 'appearance.theme', 'Familiar');
      setV(S.settings, 'appearance.chromeTheme', 'Exo Dark');
      localStorage.removeItem('orderflow.chromeVars');
      localStorage.removeItem('orderflow.appearance.attr');
      localStorage.removeItem('orderflow.chromeNative');
      localStorage.removeItem('orderflow.appearance.v1');
    }
    } /* phone branch */

/* One-shot migration: THE CLOCK AUTO-DETECTS (owner, 2026-10-02: "make so the system auto
   detects users time zone and places the correct one"). Every install still holding the
   shipped 'UTC' default moves to the zone the BROWSER reports - by name when it is one the
   dropdown keeps (America/Chicago, Europe/Berlin, ...), as 'Local' when it is not. A
   hand-picked zone - anything but the shipped default - is untouched: someone who
   deliberately charts in UTC stays in UTC. The Session setting is untouched: the day
   boundaries are venue facts, not a display preference. */
try {
  if (!localStorage.getItem('orderflow.migrated.tzDetect')) {
    if (v(S.settings, 'data.chartTimezone') === 'UTC') {
      let detected = '';
      try { detected = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* no Intl: stay */ }
      if (detected && detected !== 'UTC') {
        setV(S.settings, 'data.chartTimezone', TF.ZONES.includes(detected) ? detected : 'Local');
      }
    }
    localStorage.setItem('orderflow.migrated.tzDetect', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }
    localStorage.setItem('orderflow.migrated.familiarDefault', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: marker levels stop being rounded off their own row.
 *
 * The three tick controls round the POC and value-area edges to a multiple of the chart's row
 * height, and they shipped OFF with multipliers of 2, 4 and 10 - transcribed from an install whose
 * instrument tick is half a dollar, where doubling it is invisible. On a chart with $10 rows the
 * same "2" is $20: a POC measured on one row, drawn on another, and reported on the axis as the
 * rounded number. Rounding never made a level more accurate. Installs still holding all three
 * shipped values move together; anything already switched on stays. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkExact')) {
    const syncs = ['mrk.dailyTickSync', 'mrk.weeklyTickSync', 'mrk.monthlyTickSync'];
    if (syncs.every((path) => v(S.settings, path) === false)) {
      for (const path of syncs) setV(S.settings, path, true);
    }
    localStorage.setItem('orderflow.migrated.mrkExact', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the marker tick controls change meaning.
 *
 * They used to multiply the CHART's row height and round the answer afterwards; they now name the
 * row size the period's profile is MEASURED on, in multiples of the instrument's own tick. A
 * stored 2/4/10 against the old meaning is not the same request against the new one, so installs
 * still holding the shipped set move to the new shipped set. Anything already edited stays, and
 * the mrkExact migration that flipped these on is superseded - it was solving the rounding
 * problem, and there is no longer a rounding to do. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkGrid')) {
    const shipped = { daily: 2, weekly: 4, monthly: 10 };
    const untouched = Object.entries(shipped).every(([k, n]) => v(S.settings, `mrk.${k}Tick`) === n);
    if (untouched) {
      setV(S.settings, 'mrk.dailyTick', 1);
      setV(S.settings, 'mrk.weeklyTick', 5);
      setV(S.settings, 'mrk.monthlyTick', 10);
    }
    for (const k of ['daily', 'weekly', 'monthly']) setV(S.settings, `mrk.${k}TickSync`, false);
    localStorage.setItem('orderflow.migrated.mrkGrid', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the markers take the reference's own look.
 *
 * Name tags move to the LEFT end of the line and sit astride it, the boxes round, the type goes to
 * 13, and yesterday goes back to teal against today's green. Every one of these is read off the
 * reference install's own settings panel rather than guessed at from a chart - "Markers font size
 * 13", "All markers with Rounded Borders" ticked - and the right-hand edge was never a good home
 * for a name tag anyway: the price axis and its tags are already there, and the left end of a
 * level line is empty on every chart.
 *
 * Only the shipped values move. Anyone who has already placed their tags keeps them. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkExoLook')) {
    if (v(S.settings, 'mrk.labelSide') === 'Right end') setV(S.settings, 'mrk.labelSide', 'Left end');
    if (v(S.settings, 'mrk.labelAlign') === 'Above the line') setV(S.settings, 'mrk.labelAlign', 'On the line');
    if (v(S.settings, 'mrk.roundedBorders') === false) setV(S.settings, 'mrk.roundedBorders', true);
    if (v(S.settings, 'mrk.fontSize') === 11) setV(S.settings, 'mrk.fontSize', 13);
    if (v(S.settings, 'mrkPrevDay.color') === '#1f8f6b') setV(S.settings, 'mrkPrevDay.color', '#4a9ba5');
    /* the per-level line and label colours were generated from the period colour, so they moved
       with it and have to move back together or the panel and the chart disagree */
    for (const k of ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']) {
      for (const which of ['Line', 'Label']) {
        if (v(S.settings, `mrkPrevDay.${k}${which}`) === '#1f8f6b') {
          setV(S.settings, `mrkPrevDay.${k}${which}`, '#4a9ba5');
        }
      }
    }
    /* and every period's line spans the same way, so the tags form one column against one edge
       instead of a staircase of six different left edges */
    for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
      if (v(S.settings, `${g}.extendLeft`) === false) setV(S.settings, `${g}.extendLeft`, true);
    }
    localStorage.setItem('orderflow.migrated.mrkExoLook', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the markers open on a chart somebody can read.
 *
 * TWO THINGS, both of them "the default was never a preference".
 *
 * Every period starts at the same point, and that point is not the left edge.
 *
 * A line that starts where its period started is correct and is not uniform - today begins at
 * today s open, last month begins off the left of the window - so six periods drew six left
 * edges and the tags stepped down the screen in a staircase. Edge to edge fixes the staircase
 * and goes too far: "they are all the way to the left", which is a rule crossing the whole
 * window where a level wants to be furniture. One column part of the way across is uniform and
 * quiet. The three buttons on the Markers page set any of the three afterwards.
 *
 * And the week and the month ship switched off. Seventeen lines the moment somebody ticks the
 * master switch is a wall rather than a feature. Only an install still holding the shipped
 * level set for those periods is moved: anyone who chose their own levels there chose them.
 */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkStarter')) {
    /* The level sets these four shipped with, before the master switch was turned off. */
    const SHIPPED = {
      mrkWeek: ['high', 'low', 'vah', 'val'],
      mrkPrevWeek: ['open', 'high', 'low'],
      mrkMonth: ['open'],
      mrkPrevMonth: ['open', 'high', 'low'],
    };
    const LEVELS = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
    for (const [g, on] of Object.entries(SHIPPED)) {
      const untouched = LEVELS.every((k) => v(S.settings, `${g}.${k}`) === on.includes(k));
      if (untouched && v(S.settings, `${g}.enable`) === true) setV(S.settings, `${g}.enable`, false);
    }
    localStorage.setItem('orderflow.migrated.mrkStarter', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: PUT THE TAGS BACK. All of them, wherever they have been left.
 *
 * "The labels are on the right side and now on the left side, it is weird, can you reset it" -
 * and it was weird, because a level can carry its OWN position, one of six, and a stray click on
 * one of the little position grids on a level row leaves that one level pointing somewhere else
 * for good. Six periods times nine levels is a hundred and eight of those grids, and nothing
 * anywhere said which of them had been touched.
 *
 * So this is a reset, not a nudge: the chart-wide answer goes back to the shipped one astride the
 * line, every line starts at the one column part way across rather than crossing the whole
 * window, and every per-level override goes back to Default - which means "follow the chart".
 * Nothing is lost that cannot be set again in one place.
 *
 * The migration it replaces put the tags at the scale. That was tried, seen on a real chart and
 * rejected in the same breath as the ray across the window; its key is planted so it can never
 * run on an install that has not seen it. The reset target is the SHIPPED answer, which moved to
 * the last candle in 21y - an install that has already run this keeps what it landed on. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkTagsReset')) {
    const GROUPS = ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth'];
    const LEVELS = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
    setV(S.settings, 'mrk.labelSide', 'Last candle');
    setV(S.settings, 'mrk.labelAlign', 'On the line');
    setV(S.settings, 'mrk.lineStart', 'The same point on every line');
    for (const g of GROUPS) {
      setV(S.settings, `${g}.extendLeft`, false);
      for (const k of LEVELS) {
        setV(S.settings, `${g}.${k}LabelPos`, 'Default');
        setV(S.settings, `${g}.${k}PricePos`, 'Default');
      }
    }
    localStorage.setItem('orderflow.migrated.mrkTagsReset', '1');
    localStorage.setItem('orderflow.migrated.mrkRightTags', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: every level line starts at the same point, part way across.
 *
 * Its own key rather than a change to mrkStarter, which has already run on any install that saw
 * the full-span version - including the owner s, which is where "they are all the way to the
 * left" came from. Total, not conditional: the staircase and the full span are both being
 * replaced by the column, and the three buttons on the Markers page set any of them afterwards. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkColumn')) {
    for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
      setV(S.settings, `${g}.extendLeft`, false);
    }
    setV(S.settings, 'mrk.lineStart', 'The same point on every line');
    localStorage.setItem('orderflow.migrated.mrkColumn', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: THE DAILY OPEN'S TAG GOES TO THE SCALE (owner: "the price label of the
 * dOpen marker ... it should be in the right side price axis", sitting mangled and un-centred
 * on the candles). The daily open is the one level a session trader reads against all day, and
 * its tag rode the same mid-chart column as every other level's - a plate parked on the price
 * action. Its own seat, per level: docked at the RIGHT end, centred ON the line - at the axis,
 * hard against the scale, the same seat the reference gives the level you trade against. Total,
 * not conditional (the mrkTagsReset reset wrote 'Default' literally onto every install, so a
 * settings-file default could never reach them); the Markers page grid still rules afterwards. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkDOpenRight')) {
    setV(S.settings, 'mrkDay.openLabelPos', 'Right on');
    setV(S.settings, 'mrkDay.openPricePos', 'Right on');
    localStorage.setItem('orderflow.migrated.mrkDOpenRight', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: EVERY MARKER TAG GOES TO THE SCALE (owner: the automarkers' price labels
 * sat in a column INSIDE the plot, adjacent-left of the axis - "it should be where it says
 * 2,445 on the right side" - and mangled against the bars whenever the view scrolled). dOpen
 * led in 19u; the rest follow: all six periods, all nine levels, both the name box and the
 * price box, docked at the RIGHT end centred ON the line - the same seat the axis tags wear,
 * which is the answer to "should the other levels dock too". Total, not conditional (the
 * spent-flag lesson again); the Markers page grid still rules afterwards. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkTagsRight')) {
    for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
      for (const lv of ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']) {
        setV(S.settings, `${g}.${lv}LabelPos`, 'Right on');
        setV(S.settings, `${g}.${lv}PricePos`, 'Right on');
      }
    }
    localStorage.setItem('orderflow.migrated.mrkTagsRight', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: THE NAMES GO BACK TO THE LINE'S LEFT END. mrkTagsRight (above) docked
 * BOTH of a level's boxes at the axis, so the name plate and the price chip sat merged against
 * the scale - the standing "still merged" report. The split he actually wants: a dashed line,
 * the NAME at its left end, the PRICE alone on the axis. So the name boxes return to 'Default'
 * (they follow mrk.labelSide, Left end) while the price boxes keep their axis docking. Total,
 * not conditional (spent-flag lesson); the Markers page grid still rules afterwards. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkNamesLeft')) {
    for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
      for (const lv of ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']) {
        setV(S.settings, `${g}.${lv}LabelPos`, 'Default');
      }
    }
    localStorage.setItem('orderflow.migrated.mrkNamesLeft', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: marker labels get their boxes BACK.
/* One-shot migration: marker labels get their boxes BACK.
 *
 * They were taken away because a column of hairline boxes stacked against the price axis read as
 * clutter - which it was, when every label was pinned to the right-hand edge two pixels from the
 * axis tag saying the same thing. Labels now sit at either end of the line, above it, astride it
 * or below it, and they meet the line flush; a bordered tag in that position is what the
 * reference terminal draws and what this is measured against. Installs still holding the
 * all-off state from that migration come back; anything since edited stays.
 *
 * DO NOT re-add the removal. The boxes were a symptom of the placement, and the placement is
 * fixed. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkBoxesBack')) {
    const groups = ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth'];
    if (groups.every((g) => v(S.settings, `${g}.labelsBordered`) === false)) {
      for (const g of groups) setV(S.settings, `${g}.labelsBordered`, true);
    }
    localStorage.setItem('orderflow.migrated.mrkBoxesBack', '1');
    /* and the old flag is planted so the removal cannot run again on an install that never saw it */
    localStorage.setItem('orderflow.migrated.mrkBorders', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: THE LABELS ARE THE LABELS - name plates ON, boxed, every period.
 *
 * Installs are still out there (his phone among them) holding the bare-text era: labels off,
 * or on but unbordered, stuck behind one-shot flags this migration can no longer reach because
 * they were conditional and already spent. He asked for the labels back - "they aren't there on
 * mobile, it's just white text, no label" - and the shipped default for both is ON. This one
 * moves unconditionally, so whatever halfway state a device froze in, it lands on the default;
 * anything chosen AFTER this runs sticks as always. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkLabelsBack')) {
    const groups = ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth'];
    for (const g of groups) {
      setV(S.settings, `${g}.labels`, true);
      setV(S.settings, `${g}.labelsBordered`, true);
    }
    localStorage.setItem('orderflow.migrated.mrkLabelsBack', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: LABELS BACK, AGAIN - and this time nothing behind it can undo it. 19m's
 * mrkLabelsBack already spent its flag on every install that saw it, so a device that has slid
 * back into bare text since (any path that wrote labels off after the flag was planted) has no
 * migration left to save it - which is exactly the "still glitched, doesn't show by default"
 * report. New flag, total sweep: every period's name plates on and bordered. And the previous
 * day gains its high and low - the reference shows both, and the defaults never carried them.
 * Re-picking anything afterwards sticks, as with every migration. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkLabelsBack2')) {
    for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
      setV(S.settings, `${g}.labels`, true);
      setV(S.settings, `${g}.labelsBordered`, true);
    }
    setV(S.settings, 'mrkPrevDay.high', true);
    setV(S.settings, 'mrkPrevDay.low', true);
    localStorage.setItem('orderflow.migrated.mrkLabelsBack2', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the ladder goes PALE - the reference's documented model, where a cell runs
 * from near-white toward the base colour and opacity carries nothing. Installs still holding the
 * short-lived dark-wash low (#232838) move to the pale table with the owner's POC-border style;
 * the fadeToOpacity flip applies to everyone still on its old shipped default of true. Re-picking
 * either afterwards sticks. */
try {
  if (!localStorage.getItem('orderflow.migrated.exoLadder')) {
    if (v(S.settings, 'cluster.colorLow') === '#232838') {
      setV(S.settings, 'cluster.colorLow', '#eef0f4');
      setV(S.settings, 'va.pocFill', false);
      setV(S.settings, 'va.pocBorder', true);
      setV(S.settings, 'va.pocBorderFullSpan', true);
      setV(S.settings, 'va.outsideVaOpacity', 80);
    }
    if (v(S.settings, 'cluster.fadeToOpacity') === true) setV(S.settings, 'cluster.fadeToOpacity', false);
    localStorage.setItem('orderflow.migrated.exoLadder', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the POC rectangle and the value area go ON, and the ends actually dim.
 * Both shipped off, so every install renders a footprint with no POC box and no dimmed ends -
 * the two landmarks the owner's install (and every reference tool) leads with. Installs still
 * holding BOTH off move together; either one hand-enabled means a choice was made and stands.
 * The POC style also moves fill->border wherever the old shipped fill pair is still stored. */
try {
  if (!localStorage.getItem('orderflow.migrated.vaPoc')) {
    if (v(S.settings, 'va.showPoc') === false && v(S.settings, 'va.showVa') === false) {
      setV(S.settings, 'va.showPoc', true);
      setV(S.settings, 'va.showVa', true);
    }
    const dim = v(S.settings, 'va.outsideVaOpacity');
    if (dim === 100 || dim === 80) setV(S.settings, 'va.outsideVaOpacity', 60);
    if (v(S.settings, 'va.pocFill') === true && v(S.settings, 'va.pocBorder') === false) {
      setV(S.settings, 'va.pocFill', false);
      setV(S.settings, 'va.pocBorder', true);
      setV(S.settings, 'va.pocBorderFullSpan', true);
    }
    localStorage.setItem('orderflow.migrated.vaPoc', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the toolbar's mode buttons became icons, so the info row must state the
 * modes in words - installs still holding the old shipped false move to true once. */
try {
  if (!localStorage.getItem('orderflow.migrated.clusterInfo')) {
    if (v(S.settings, 'chart.showTopInfoClusterType') === false) {
      setV(S.settings, 'chart.showTopInfoClusterType', true);
    }
    localStorage.setItem('orderflow.migrated.clusterInfo', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: the tPOC ray shipped at width 4, which painted a red band across the chart
 * and was read as a bug by the first person who turned TPO on. Anyone still holding that old
 * default moves to the new one exactly once; a hand-picked width stays. */
try {
  if (!localStorage.getItem('orderflow.migrated.tpocRay')) {
    if (v(S.settings, 'tpoPoc.timePocRayWidth') === 4) setV(S.settings, 'tpoPoc.timePocRayWidth', 1);
    localStorage.setItem('orderflow.migrated.tpocRay', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: OI's line type shipped as 'Full data', which scales the pane against the
 * whole archive and renders a session's candles one pixel tall. Installs still on that shipped
 * value move to 'Visible range' once; a hand-picked Full data stays. */
try {
  if (!localStorage.getItem('orderflow.migrated.oiScale')) {
    if (v(S.settings, 'oi.lineType') === 'Full data') setV(S.settings, 'oi.lineType', 'Visible range');
    localStorage.setItem('orderflow.migrated.oiScale', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode */ }

/* One-shot migration to the Win32 default.
 *
 * Changing a default only reaches a NEW install: every existing one has the old value written to
 * localStorage, so the person who has been using the tool is the one person who never sees the
 * change. This moves an install that was still on the shipped defaults, and only that - a theme
 * someone actually picked is left alone, and re-picking the old one after the migration sticks. */
try {
  /* NL and NS became two indicators. An install carrying the merged pane has its old toggle moved
     onto both, so a chart that showed the combined series keeps showing both halves of it rather
     than silently losing a pane. */
  if (!localStorage.getItem('orderflow.migrated.nlSplit')) {
    const old = localStorage.getItem('orderflow.settings.v6');
    if (old && old.includes('"nlns"')) {
      try {
        const wasOn = JSON.parse(old).nlns?.show !== false;
        setV(S.settings, 'nl.show', wasOn);
        setV(S.settings, 'ns.show', wasOn);
      } catch { /* unreadable store: the defaults stand */ }
    }
    localStorage.setItem('orderflow.migrated.nlSplit', '1');
    saveSettings(S.settings);
  }
  /* RETIRED 2026-10-02, the direction is Familiar again: this round used to rewrite
     Familiar -> Win32 and 'Exo Dark' -> 'Windows', which now fights the shipped look - an install
     that picks Familiar would be dragged off it on the next boot. The key stays set so the round
     still counts as run and none of it re-fires. */
  if (!localStorage.getItem('orderflow.migrated.win32')) {
    localStorage.setItem('orderflow.migrated.win32', '1');
    localStorage.removeItem('orderflow.appearance.v1');   // the theme's own store, or it wins on the next boot
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: THE SOLID PAIR. The shipped green/red was TradingView's teal #26a69a and
 * coral #ef5350, which the owner now reads as generic dashboard chrome - his words were "more
 * solid, not AI default, like my Exocharts". The pair his Exo wears was measured off his own
 * running 3.7.0 (the Familiar theme's histogram) and is what the defaults ship now. Every install
 * still holding an OLD shipped value moves in one step; any colour actually hand-picked - any
 * other value - stays exactly as it was left. POC rides along amber -> the reference's yellow
 * #fff978, because "the yellow outline POC" is how he names that line. */
try {
  if (!localStorage.getItem('orderflow.migrated.solidPair21u')) {
    const MOVE = {
      buy: [['#26a69a', '#22c55e']],
      sell: [['#ef5350', '#ef4444']],
      candleUp: [['#26a69a', '#22c55e']],
      candleDown: [['#ef5350', '#ef4444']],
      volUp: [['#26a69a', '#22c55e']],
      volDown: [['#ef5350', '#ef4444']],
      imbBuy: [['#26a69a', '#22c55e']],
      imbSell: [['#ef5350', '#ef4444']],
      poc: [['#e3b341', '#fff978']],
      pocFill: [['#e3b341', '#fff978']],
      oiDown: [['#d8483c', '#ef4444']],
      /* The liquidation and big-trades pairs shipped under three different almost-reds and
         almost-greens; all of them fold into the one pair. */
      rektLong: [['#ef5350', '#ef4444'], ['#c2382f', '#ef4444']],
      rektShort: [['#26a69a', '#22c55e'], ['#21924f', '#22c55e']],
      btPaneBuy: [['#35c46f', '#22c55e']],
      btPaneSell: [['#e85449', '#ef4444']],
    };
    const fields = S.settings?.colors?.fields;
    if (fields) {
      let touched = false;
      for (const [key, pairs] of Object.entries(MOVE)) {
        const f = fields[key];
        if (!f) continue;
        const hit = pairs.find(([old]) => f.value === old);
        if (hit) { f.value = hit[1]; touched = true; }
      }
      localStorage.setItem('orderflow.migrated.solidPair21u', '1');
      if (touched) saveSettings(S.settings);
    }
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: THE SOFT PAIR (21z.49). The owner ran the whole chart and asked for a
 * lighter, blander read - "make it a lighter red, lighter green... same on indicator and CPR and
 * all... all, all colours" - and the volume blues "too blue". The shipped pair moves one step up
 * the lightness dial and a third off the saturation (#22c55e/#ef4444 -> #4fc08d/#e2857f), the
 * OI/VWAP/CVD accents and both volume-cluster blues with it, and the FPBS volume row and the
 * oscillator lines follow. Every install still holding an OLD shipped value moves in one step;
 * anything actually hand-picked - any other value - stays exactly as it was left. The theme
 * tables finish the job for the values they own (Familiar and Own identity still state the 21u
 * pair, which is what makes a stored default "not hand-picked" to the untouched rule). */
try {
  if (!localStorage.getItem('orderflow.migrated.softPair21z49')) {
    const MOVE = {
      buy: [['#22c55e', '#4fc08d']],
      sell: [['#ef4444', '#e2857f']],
      candleUp: [['#22c55e', '#4fc08d']],
      candleDown: [['#ef4444', '#e2857f']],
      volUp: [['#22c55e', '#4fc08d']],
      volDown: [['#ef4444', '#e2857f']],
      imbBuy: [['#22c55e', '#4fc08d']],
      imbSell: [['#ef4444', '#e2857f']],
      rektLong: [['#ef4444', '#e2857f']],
      rektShort: [['#22c55e', '#4fc08d']],
      btPaneBuy: [['#22c55e', '#4fc08d']],
      btPaneSell: [['#ef4444', '#e2857f']],
      oiDown: [['#ef4444', '#e2857f']],
      oiUp: [['#3f7fd4', '#7ba3e0']],
      vwap: [['#7f93ad', '#93a4ba']],
      cvd: [['#c99a3c', '#d9b56a']],
      oi: [['#5b8299', '#7f95a8']],
      csVolume: [['#c9a227', '#d4b45f']],
      /* Off the colours page, same sweep: the cluster ramp's signed high end, the volume-cluster
         blues, the oscillator lines. Paths, because these groups are not `colors`. */
      'cluster.colorHighPos': [['#22c55e', '#4fc08d']],
      'cluster.colorHighNeg': [['#ef4444', '#e2857f']],
      'cluster.volumeColor': [['#3f74ee', '#7d9bf0']],
      'cluster.filterColorVolume': [['#3f74ee', '#7d9bf0']],
      'rsi.lineColor': [['#7aa2f7', '#93b1f2']],
      'stoch.kColor': [['#5aa9e6', '#7fb9e8']],
      'stoch.dColor': [['#e08a4a', '#e6a468']],
      'macd.macdColor': [['#5aa9e6', '#7fb9e8']],
      'macd.signalColor': [['#e08a4a', '#e6a468']],
      'macd.upColor': [['#21a179', '#4fba96']],
      'macd.downColor': [['#cf4a45', '#dd7a74']],
    };
    const fields = S.settings?.colors?.fields;
    if (fields) {
      let touched = false;
      for (const [key, pairs] of Object.entries(MOVE)) {
        const target = key.includes('.')
          ? (() => { const [g, k] = key.split('.'); return S.settings?.[g]?.fields?.[k]; })()
          : fields[key];
        if (!target) continue;
        const hit = pairs.find(([old]) => target.value === old);
        if (hit) { target.value = hit[1]; touched = true; }
      }
      /* The FPBS volume row's blue rode IN each row slot, not in a named field: rowSpec is a
         list of records, so the old shipped bgUp/bgDown move there, one row at a time. */
      const rows = S.settings?.fpbs?.fields?.rowSpec?.value;
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (row?.bgUp === '#3452d8') { row.bgUp = '#7d9bf0'; touched = true; }
          if (row?.bgDown === '#f08080') { row.bgDown = '#eb9a94'; touched = true; }
        }
      }
      localStorage.setItem('orderflow.migrated.softPair21z49', '1');
      if (touched) saveSettings(S.settings);
    }
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: THE VIVID PAIR, BACK (2026-10-02). The owner ran the chart beside his
 * reference and reversed 21z.49 in his own words: "candles color up, down, mono 22C55EFF /
 * EF4444FF ... candle border up, down, mono 22C55EFF / F04132FF - can u do this on candles
 * colors and vol indicators and all other ones that we run red green on, don't do the faded".
 * Every value the soft pass shipped (by default OR through the softPair21z49 migration) moves
 * back to the vivid pair, and the borders take his second pair. FPBS rows take the reference's
 * own stat colours (his quote, verbatim, in fpbsRowDefaults), the limit prints stand down so
 * the bubbles are the market sweeps his reference draws, and the bubble readout is gone -
 * those three live in app.js's own groups below. Anything genuinely hand-picked stays. */
try {
  if (!localStorage.getItem('orderflow.migrated.vividPair21z68')) {
    const MOVE = {
      buy: [['#4fc08d', '#22c55e']],
      sell: [['#e2857f', '#ef4444']],
      candleUp: [['#4fc08d', '#22c55e']],
      candleDown: [['#e2857f', '#ef4444']],
      volUp: [['#4fc08d', '#22c55e']],
      volDown: [['#e2857f', '#ef4444']],
      imbBuy: [['#4fc08d', '#22c55e']],
      imbSell: [['#e2857f', '#ef4444']],
      rektLong: [['#e2857f', '#ef4444']],
      rektShort: [['#4fc08d', '#22c55e']],
      btPaneBuy: [['#4fc08d', '#22c55e']],
      btPaneSell: [['#e2857f', '#ef4444']],
      oiDown: [['#e2857f', '#ef4444']],
      'cluster.colorHighPos': [['#4fc08d', '#22c55e']],
      'cluster.colorHighNeg': [['#e2857f', '#ef4444']],
      'macd.upColor': [['#4fba96', '#22c55e']],
      'macd.downColor': [['#dd7a74', '#ef4444']],
    };
    const fields = S.settings?.colors?.fields;
    if (fields) {
      let touched = false;
      for (const [key, pairs] of Object.entries(MOVE)) {
        const target = key.includes('.')
          ? (() => { const [g, k] = key.split('.'); return S.settings?.[g]?.fields?.[k]; })()
          : fields[key];
        if (!target) continue;
        const hit = pairs.find(([old]) => target.value === old);
        if (hit) { target.value = hit[1]; touched = true; }
      }
      /* THE FPBS ROWS, recoloured in place by what they show: volume and the candle delta in
         the reference's blue-over-salmon, a Max. delta source in green-over-grey, a Min. delta
         source in grey-over-red, anything else in the vivid pair. */
      const rows = S.settings?.fpbs?.fields?.rowSpec?.value;
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (!row) continue;
          if (row.type === 'Volume') { row.bgUp = '#3c4cd1'; row.bgDown = '#3c4cd1'; touched = true; }
          else if (row.type === 'Delta' && row.source === 'Max. delta') { row.bgUp = '#3bcd3b'; row.bgDown = '#bebebe'; touched = true; }
          else if (row.type === 'Delta' && row.source === 'Min. delta') { row.bgUp = '#b5b5b5'; row.bgDown = '#c22c2c'; touched = true; }
          else if (row.type === 'Delta') { row.bgUp = '#3c4cd1'; row.bgDown = '#fd8484'; touched = true; }
          else if (row.bgUp === '#7ed3a0' || row.bgUp === '#7d9bf0') { row.bgUp = '#22c55e'; touched = true; }
          else if (row.bgDown === '#eb9a94') { row.bgDown = '#ef4444'; touched = true; }
        }
      }
      /* THE BUBBLES ARE MARKET ORDERS. The limit-print panel was this product's own invention -
         the reference draws aggregated market sweeps - and the owner read the word LIMIT off a
         bubble and called it wrong. One panel shows what his reference shows; the other stays a
         switch away. */
      const bt = S.settings?.btLimit?.fields;
      if (bt?.show && bt.show.value === true) { bt.show.value = false; touched = true; }
      const bm = S.settings?.btMarket?.fields;
      if (bm?.show && bm.show.value === false) { bm.show.value = true; touched = true; }
      /* AND THE ZOOM ANCHOR: "zoom in and out is locking onto the candle and jumping... it
         tracks left to right" is the edge-anchored zoom, and the C key sits one accidental
         press away from it. Cursor anchoring is how both references zoom; the toggle cost a
         hand a smooth chart without it knowing. One move back, once. */
      const zc = S.settings?.grid?.fields?.zoomToCursor;
      if (zc && zc.value === false) { zc.value = true; touched = true; }
      localStorage.setItem('orderflow.migrated.vividPair21z68', '1');
      if (touched) saveSettings(S.settings);
    }
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: THE COLUMNS COME BACK (2026-10-02, owner: "cpl is not even there"). The
   seam drag had left his stored CPL width at the wall and the per-tab switch at off, so the
   column was on paper present and on screen absent. CPL returns on every tab, at a width a
   ladder can be read at; anything deliberately widened stays wide. */
try {
  if (!localStorage.getItem('orderflow.migrated.columns21z85')) {
    const cpl = S.settings?.cpl?.fields;
    if (cpl?.show) cpl.show.value = true;
    if (cpl?.width && Number(cpl.width.value) < 90) cpl.width.value = 90;
    try {
      const store = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || 'null');
      if (store && Array.isArray(store.tabs)) {
        for (const tb of store.tabs) {
          tb.shown = tb.shown || {};
          tb.shown['cpl.show'] = true;
        }
        localStorage.setItem('orderflow.tabs.v2', JSON.stringify(store));
      }
    } catch { /* tabs store unreadable: the settings side still applies */ }
    localStorage.setItem('orderflow.migrated.columns21z85', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

applyAppearance(v(S.settings, 'appearance.theme') || loadAppearance(), S.settings);
applyChromeTheme(v(S.settings, 'appearance.chromeTheme'));
    applyUiType(v(S.settings, 'appearance.uiScale'), v(S.settings, 'appearance.uiFont'));
applyPalette(S.settings.colors.fields);
const todayUtc = () => new Date().toISOString().slice(0, 10);
const tfMinutes = () => (TIMEFRAMES.find((t) => t.label === cfg('chart.timeframe')) || { minutes: 15 }).minutes;

/* What closes a bar, as one printable phrase. Every label that names the period - the info row,
 * the watermark, the tab strip, the status bar, the shell title - reads THIS, because five sites
 * each deciding for themselves is how four of them kept saying "15m" while Range bars ran. */
function periodLabel() {
  if (cfg('chart.barType') === 'Time') return cfg('chart.timeframe');
  return `${cfg('chart.barType')} ${short(S.barParam || cfg('chart.barParam') || 0) || 'auto'}`;
}

/* ------------------------------------------------------------------- data */

async function loadCatalogue() {
  /* THE CATALOGUE IS A DAY OLD, NOT A SECOND OLD - the venues list their markets a few times a
   * week, not a few times a minute. So it lives in localStorage once fetched, and a picker door
   * opens on the CACHED copy the instant it is asked: the 1.3MB download plus its phone-CPU
   * parse was a three-second blank where an instant used to be (his report, verbatim). A fresh
   * cache answers synchronously and the network only revalidates behind it; a stale or absent
   * one fetches as before and writes what it got. */
  try {
    const hit = JSON.parse(localStorage.getItem('orderflow.catalogue.v1') || 'null');
    if (hit && Array.isArray(hit.pairs) && hit.pairs.length && Date.now() - hit.at < 45 * 60_000) {
      S.pairs = hit.pairs;
      return;
    }
  } catch { /* a corrupt cache is the same as no cache */ }
  const r = await fetch('/api/catalogue').then((x) => x.json()).catch(() => null);
  S.pairs = r?.pairs ?? [];
  /* Write what we got, so the NEXT picker door - this session or tomorrow's - opens instantly. */
  if (S.pairs.length) {
    try { localStorage.setItem('orderflow.catalogue.v1', JSON.stringify({ at: Date.now(), pairs: S.pairs })); }
    catch { /* quota: the cache is a garnish, the fetch path still works */ }
  }
}

async function loadSymbols() {
  const r = await fetch('/api/symbols').then((x) => x.json()).catch(() => null);
  if (!r) return;
  S.catalogue = (r.symbols || []).sort((a, b) => b.days - a.days);
  S.oiSets = r.oi || [];
  /* NEVER fall back to catalogue[0]. That line silently swapped the chart to whichever symbol
   * happens to have the most days on disk whenever the current one was missing from a refresh -
   * which is "it reset my pair and I had to click it again". The user's choice of instrument is
   * not ours to change: if it is absent from a listing, keep it and let the chart say "no data"
   * honestly rather than showing the right data for the wrong symbol. catalogue[0] remains only
   * for FIRST boot, when there is no choice to preserve. */
  const cur =
    S.catalogue.find((c) => c.symbol === S.symbol && c.venue === S.venue) ||
    S.catalogue.find((c) => c.symbol === S.symbol) ||
    (S.symbol ? null : S.catalogue[0]);
  if (cur) {
    S.venue = cur.venue;
    S.symbol = cur.symbol;
    S.market = cur.market;
    if (!S.date) S.date = todayUtc();
    if (S.followNow) S.date = todayUtc();
  }
  stateToTab();
  chrome();
  reportToShell();
}

/** How many days to pull so the window holds a useful number of bars at this timeframe. */
function windowDays() {
  /* An explicit Look Back wins. It is still floored at three days: the archive lags about a day,
     so a two-day window ending today can sit entirely inside the unpublished gap and return
     nothing, which looks like a broken instrument rather than a window that was too short. */
  const asked = cfg('data.lookBackDays') || 0;
  if (asked > 0) return Math.max(3, Math.min(1825, Math.round(asked)));
  /* HOW MANY BARS TO KEEP BEHIND THE ONES ON SCREEN.
   *
   * 2,200 is about fifteen screens of pan headroom on a desktop, which shows around 150 bars. A
   * phone shows about forty - so the same number is fifty-five screens, and on a footprint that
   * is 2.7 MB of price ladders, 730 KB on the wire, fetched to draw forty bars of it. Measured on
   * a cold load of the production host it was the largest single thing a phone downloaded.
   *
   * 700 is the same fifteen screens at the phone's own opening count, and the window doubles on
   * its own the moment a drag comes within twenty bars of the old edge - see maybeLoadMore, which
   * has always been the way this window grows. Nothing is unreachable; it is fetched when it is
   * asked for rather than in the second the chart is trying to appear in. */
  const perDay = 1440 / tfMinutes();
  const target = PHONE ? 700 : 2200;
  return Math.max(3, Math.min(420, Math.ceil(target / perDay)));
}

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

let loadSeq = 0;

/**
 * Big trades for the visible day.
 *
 * The server caches at a $50k floor per symbol-day, so this asks for the lower of the two panel
 * thresholds and filters the rest client-side - one archive read serves every threshold above it.
 * Only fetched when a panel is actually on: a cold day is a real archive read, not a cheap query.
 */
/**
 * Draw the three big-trade panels.
 *
 * Called twice per frame: once before the clusters for panels with "Behind Candles" on, once
 * after for the rest. The live flow always draws last, because it is the only one that moves.
 */
function drawBigTradePanels(behind, geomBase, barsW, lastVisibleIdx) {
  if (!BT.drawBigTrades) return;
  const font = fontStack(cfg('chart.font'));
  /* barX indexes the VISIBLE slice, and this asked it for S.bars.length - 1: the length of the
     whole loaded window, hundreds of bars past the end of the slice. The anchor it produced was
     always off the right-hand edge and always clamped there, which is why the live flow started
     at the price axis and marched back across the entire chart. */
  const geom = { ...geomBase, barsW, lastBarX: geomBase.barX(Math.max(0, lastVisibleIdx)) };

  const keys = [];
  for (const [group, list] of [['btLimit', S.big.limit], ['btMarket', S.big.market]]) {
    if (!cfg(`${group}.show`)) continue;
    const c = BT.buildBigTradeConfig(cfg, group, font);
    if (!!c.behindCandles !== behind) continue;
    try {
      keys.push(BT.drawBigTrades(ctx, list, geom, c));
    } catch (e) { overlayError(`Big trades (${group})`, e); }
  }
  /* The size key states the scale the circles were drawn from, and a scale is only worth stating
     over the marks it belongs to - so it goes on the pass that draws in front. */
  if (!behind && BT.drawSizeKeys) {
    /* The liquidation layer's key rides along, in the shape drawSizeKeys understands: one
       language for every mark on the chart rather than a second legend that looks nearly the
       same. Published on S because that layer draws in a different function from this one. */
    try { BT.drawSizeKeys(ctx, geom, keys.concat(S.rektSizeKey || [])); } catch { /* never take the chart down */ }
  }

  // the live tape is the present, and the present is exactly what a replay is withholding
  if (!behind && cfg('btLive.show') && !Replay.isOn() && BT.drawLiveFlow) {
    try {
      BT.drawLiveFlow(ctx, liveTrades, geom, BT.buildBigTradeConfig(cfg, 'btLive', font),
        BT.buildFlowConfig(cfg), Date.now());
    } catch { /* optional */ }
  }
}

/* ONE DAY IS NOT THE WINDOW.
 *
 * The archive is stored per day and the chart holds up to eight of them, so a loader that read
 * `S.date` alone drew big trades over the last day on screen and nothing at all over the rest -
 * a night of BTC with no print above $100k, which is not a quiet night, it is a missing feed.
 * Every day the loaded bars touch is fetched, one at a time, newest first, and the marks appear
 * as each lands. A cold day is a real archive read of five seconds or so; a day already on the
 * server's disk comes back at once, which is what makes streaming them in acceptable at all.
 */
const bigDayKey = (venue, symbol, date) => `${venue}:${symbol}:${date}`;

/**
 * The UTC days ON SCREEN, newest first - which is the order they are wanted in.
 *
 * The VISIBLE span, not the loaded one. The loaded window is eight days at five minutes and a
 * cold day is a real pass over the venue's archive; asking for all eight the moment a panel is
 * switched on spends most of a minute of the same CPU the live tape is recording on, to draw
 * marks over six days nobody is looking at. Panning is what asks for the next day.
 */
const BIG_MAX_DAYS = 4;

function loadedDays() {
  const span = S.visSpan && S.visSpan.to ? S.visSpan : (S.bars.length
    ? { from: S.bars[0].timeStart, to: S.bars[S.bars.length - 1].timeStart }
    : null);
  if (!span) return [];
  const out = [];
  const last = new Date(span.to);
  const d = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate()));
  const first = new Date(span.from);
  const floor = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate());
  /* HOW MANY DAYS ARE ACTUALLY ON SCREEN, as well as how many will be fetched. On a month chart
     the window spans a year and the cap fetches four days of it: "4 of 4 days loaded" would be
     true of the fetch and a lie about the chart, so the row counts the days it can SEE. */
  let onScreen = 0;
  const walk = new Date(d.getTime());
  while (walk.getTime() >= floor && onScreen < 400) {
    onScreen++;
    walk.setUTCDate(walk.getUTCDate() - 1);
  }
  S.big.onScreen = onScreen;
  while (d.getTime() >= floor && out.length < BIG_MAX_DAYS) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

/** Merge the days that HAVE arrived into the two flat lists the renderers read. */
function rebuildBig(days) {
  const limit = [];
  const market = [];
  let have = 0;
  for (const date of days) {
    const day = S.big.days.get(bigDayKey(S.venue, S.symbol, date));
    if (!day || day === 'failed') continue;
    have++;
    /* Loops, not push(...spread): a day of big prints is thousands of elements, and a spread
       puts every one of them on the call stack at once - the exact overflow verify:hazards
       exists to keep out. */
    for (const p of day.limit) limit.push(p);
    for (const p of day.market) market.push(p);
  }
  limit.sort((a, b) => a.t - b.t);
  market.sort((a, b) => a.t - b.t);
  /* New ARRAYS every time, deliberately: the renderer caches the day's filtered population
     against the array it was handed, so a fresh array is how it learns the population changed. */
  S.big.limit = limit;
  S.big.market = market;
  S.big.have = have;
  S.big.want = days.length;
}

/* WHAT THE ROW ADMITS. The window can hold eight days and the archive arrives one day at a time,
 * so a chart can legitimately be showing prints over the last two days and none over the six
 * before them. Said out loud on the legend row, that is a load in progress; unsaid, it is a chart
 * quietly claiming nothing large traded on Tuesday. */
function bigDayNote() {
  const total = Math.max(S.big.want || 0, S.big.onScreen || 0);
  if (!total || S.big.have >= total) return '';
  return ` - ${S.big.have} of ${total} days loaded${S.big.loading ? ', reading' : ''}`;
}

async function loadBigTrades() {
  const want = cfg('btLimit.show') || cfg('btMarket.show') || cfg('btPane.show');
  if (!want || !S.date) {
    S.big = { days: S.big.days ?? new Map(), limit: [], market: [], loading: false, error: null, have: 0, want: 0, onScreen: 0 };
    return;
  }
  const days = loadedDays();
  if (!days.length) return;
  rebuildBig(days);

  /* TODAY GOES STALE. Every other day is finished and cached forever; today's archive is the
     recorder's own journal and it grows while you watch it, so a copy fetched an hour ago is an
     hour short. Re-asked once a minute, which is the same order as the bar it is drawn over. */
  const todayStr = new Date().toISOString().slice(0, 10);
  const stale = (d) => {
    const rec = S.big.days.get(bigDayKey(S.venue, S.symbol, d));
    if (!rec) return true;
    return d === todayStr && rec !== 'failed' && Date.now() - (rec.at ?? 0) > 60_000;
  };
  const missing = days.filter(stale);
  if (!missing.length || S.big.loading) { chrome(); return; }

  S.big.loading = true;
  chrome();
  /* TWO PASSES, and the order is the point. Everything already on the server's disk is collected
     first, at a few milliseconds each, so a chart that has been opened before fills instantly.
     Only when nothing is free left does one archive read get started, and only one. */
  let date = null;
  for (const d of missing) {
    const q = new URLSearchParams({ symbol: S.symbol, venue: S.venue, date: d, cachedOnly: '1' });
    const r = await fetch('/api/bigtrades?' + q).then((x) => x.json()).catch((e) => ({ error: String(e) }));
    if (r.pending) { date = date ?? d; continue; }
    S.big.days.set(bigDayKey(S.venue, S.symbol, d),
      r.error ? 'failed' : { limit: r.limit ?? [], market: r.market ?? [], at: Date.now() });
    rebuildBig(loadedDays());
    chrome();
    draw();
  }
  if (!date) { S.big.loading = false; chrome(); return; }

  const q = new URLSearchParams({ symbol: S.symbol, venue: S.venue, date });
  const r = await fetch('/api/bigtrades?' + q).then((x) => x.json()).catch((e) => ({ error: String(e) }));
  S.big.loading = false;
  /* A day the archive does not have is remembered as absent rather than retried: without that
     mark the loader asks for the same missing day on every frame that calls it. */
  S.big.days.set(bigDayKey(S.venue, S.symbol, date),
    r.error ? 'failed' : { limit: r.limit ?? [], market: r.market ?? [], at: Date.now() });
  /* A bounded cache. Days are kept across symbol switches so going back to a chart is instant,
     but a session that walks the calendar would otherwise hold every day it ever opened - eight
     thousand prints each. Oldest fetched, first evicted. */
  while (S.big.days.size > 24) S.big.days.delete(S.big.days.keys().next().value);
  S.big.error = r.error && S.big.have === 0 ? r.error : null;
  rebuildBig(loadedDays());
  chrome();
  draw();
  // the next cold day, once this one has painted - the guard above stops when none are left
  if (loadedDays().some((d) => !S.big.days.has(bigDayKey(S.venue, S.symbol, d)))) loadBigTrades();
  /* Deliberately NOT re-entered for a stale today: this returns after one read, and the next
     view change or the next minute's call picks it up. A tail call on staleness alone is a loop
     that never ends. */
}

/* THE VIEW BELONGS TO THE TAB, not to the panel.
 *
 * The viewport - zoom, price window, right edge - was one shared state per panel, so a
 * market-profile tab's session-wide fit stayed behind on every other tab the panel holds: close a
 * TPO chart and the footprint came back squatted to a fortnight of 30-minute bars, and a fresh
 * tab's first fit landed wherever the last mode had left the camera - which at the wrong moment
 * reads as "no chart at all" (his report: TPO closed, a new BTCUSD tab picked, nothing on the
 * stage; and "it syncs and then deletes stuff when I delete it and add it back").
 *
 * Every chart tab therefore saves its own camera on every commit (see stateToTab), and a load that
 * would autofit restores that camera instead. TPO and liquidation tabs keep their own opening
 * spans, and a tab with no saved camera - its first open - fits the way it always has. */
function restoreTabView() {
  const t = activeTab();
  const v = t && t.vp;
  if (!v || !Number.isFinite(v.count)) return false;
  if (cfg('tpo.chartMode') || cfg('liqmap.chartMode')) return false;
  S.vp.count = Math.max(ZOOM.min, v.count);
  if (v.manualScale && Number.isFinite(v.priceLo) && Number.isFinite(v.priceHi)) {
    S.vp.priceLo = v.priceLo;
    S.vp.priceHi = v.priceHi;
    S.vp.manualScale = true;
  } else {
    S.vp.manualScale = false;   // the price range refits to what is on screen
  }
  if (!S.followNow && Number.isFinite(v.right)) S.vp.right = v.right;
  else setRight(null, 'restore');
  return true;
}

async function loadBars(extraDaysBack = 0) {
  if (S.freshTab) return;   // a tab without an instrument has nothing to load
  if (!S.date) return;
  if (extraDaysBack === 0) S.historyDone = false;
  const seq = ++loadSeq;
  // the dialog writes tick directly, bypassing setTick's snap - normalise here so a hand-typed
  // 2 on a $5 base becomes 5 instead of a 404
  {
    const ex = exchangeTick();
    const cur = cfg('chart.tickSize');
    const snapped = +Math.max(ex, Math.round(cur / ex) * ex).toFixed(6);
    if (snapped !== cur) setV(S.settings, 'chart.tickSize', snapped);
  }
  S.loading = true;
  S.err = null;
  chrome();
  /* The reload FADES instead of blanking: the old frame sinks to a dim glow while the fetch
     runs, the new frame paints underneath it - already fitted - and then rises through. The
     hard blank-and-pop read as a glitch; a graded fade reads as the chart breathing. The class
     comes off in endLoadFade(), on the frame after the new bars have drawn. */
  document.body.classList.add('chart-loading');
  /* A plain loadBars() used to shrink the window back to the base size, throwing away history
   * that earlier drags had grown - and the position pointing into the discarded part snapped to
   * the edge. The window only ever grows for a given instrument; switching instruments resets it
   * through loadSymbols. */
  S.windowBack = Math.max(S.windowBack || 0, windowDays() + extraDaysBack);
  const from = addDays(S.date, -(S.windowBack - 1));
  const q = new URLSearchParams({
    symbol: S.symbol, venue: S.venue, tf: tfMinutes(), tick: cfg('chart.tickSize'),
    from, to: S.date,
  });
  /* A calendar bucket cannot be expressed as a number of minutes, so it travels by NAME, with
     the session boundary it is cut on. The minutes still go too: they size the window and space
     the bars on this side. */
  const span = SPAN_OF_TF[cfg('chart.timeframe')];
  if (span) {
    q.set('span', span);
    if (span === 'session') q.set('session', sessionName());
  }
  /* Non-time bars are built server side from the 1m grid, so the timeframe becomes irrelevant and
   * the threshold takes over. Sent only when in use, so the ordinary request is unchanged. */
  if (cfg('chart.barType') !== 'Time') {
    q.set('type', cfg('chart.barType').toLowerCase());
    q.set('param', String(cfg('chart.barParam') || 0));
  }
  const r = await fetch('/api/bars?' + q).then((x) => x.json()).catch((e) => ({ error: String(e) }));
  if (seq !== loadSeq) return; // a newer request superseded this one
  S.loading = false;
  if (r.error) {
    /* The message goes on the CANVAS, where draw() already prints S.err in the middle of an
       empty plot. It used to be written into the readout band as well, which is now the legend -
       two copies of one error, one of them in a band that no longer exists. */
    S.err = r.error;
    chrome();
    draw(); // keep the previous bars on screen rather than blanking the chart
    endLoadFade();
    return;
  }
  /* A response without a bars array is a malformed response, not an empty day. Assigning it
     straight through used to take the whole boot down inside autoFitClusters, and a crash during
     module evaluation stops everything after it - the chart never gets a date and sits on
     "no data for this day", which looks like missing data rather than a dead app. */
  const anchorTs = S.vp.rightTs; // where the eye is, in TIME, before the array changes
  S.bars = Array.isArray(r.bars) ? r.bars : [];
  S.barsSeq++; // invalidates every memo derived from the loaded window
  /* The held TPO row rung belongs to the window it was chosen for: a rung that draws a readable
     row on BTC at $100 ticks is nonsense on a twenty-cent coin, and holding it across the switch
     would be the hysteresis above outliving its own premise. */
  S.tpoAutoMult = 0;
  S.vpAnchored = false;
  if (anchorTs != null && S.vp.right != null && S.bars.length) {
    // re-derive the index for the remembered time; found or not, the view stays where it LOOKED
    let at = S.bars.length - 1;
    while (at > 0 && S.bars[at].timeStart > anchorTs) at--;
    setRight(at + (S.vp.rightFrac || 0), 'time-anchor');
    S.vpAnchored = true;
  }
  /* THE INSTRUMENT'S OWN TICK, from the venue rather than from a number somebody typed in
     Settings once. The Tick control is a multiplier of it - "x20" is twenty of the instrument's
     steps - which is only true if the base is the instrument's. One hand-set 0.10 for all 8,441
     symbols made x20 mean two dollars on BTCUSD and two cents' worth of steps on a coin that
     ticks by 0.001, so the same number in this chart and in another tool drew different ladders.
     Absent (an older server, a venue with no table) leaves the configured value in charge. */
  if (r.exchangeTick > 0) S.exchangeTick = r.exchangeTick;
  // the ladder is built from the finest grid AVAILABLE, not the one that answered
  if (r.source && r.source.tick > 0) S.finestTick = r.source.finest || r.source.tick;
  if (S.finestTick > 0) setPriceDecimals(Math.max(0, -Math.floor(Math.log10(S.finestTick))));
  /* The Row Size note names the unit Ticks Per Row actually counts - the venue's tick when
     the venue answers, the recorded grid when it does not. The same chain rowStepFor walks. */
  setChartTick(S.exchangeTick > 0 ? S.exchangeTick
    : S.finestTick > 0 ? S.finestTick : cfg('chart.tickSize'));
  /* A FRESH TAB ASKED FOR A MULTIPLE, and this is the first moment it can be turned into one.
     AFTER finestTick is read, not beside exchangeTick: the multiple is counted in stored grid
     rows, and reading gridMult() before this response has named the grid counts in the venue's
     step instead - eight tenths of a dollar on an instrument whose rows are dollars, which the
     readable-tick guard then quietly raises to something else entirely.
     Cleared before it is applied, because setTickMult commits and reloads - leaving the field set
     would ask for the same thing again on the answer to that load, for ever. */
  {
    const at = activeTab();
    if (at && at.tickMult > 0 && S.exchangeTick > 0) {
      const want = at.tickMult;
      delete at.tickMult;
      saveTabs(TABS, PANEL);
      /* Eight of the STORED GRID - see the memo on NEW_TAB_TICK_MULT. gridMult is 1 on an
         instrument whose finest grid IS the venue tick, so this is a no-op there. */
      /* UNLESS THE HAND HAS ALREADY SPOKEN. The blank-chart multiple is why every new tab and
         instrument switch landed on x80 on bitcoin: 8 grid rows of a dollar grid, counted in the
         0.1 venue ticks the toolbar speaks. A multiplier the user set anywhere outranks it, so
         the chart they open is the chart they were reading - see lastTickMult. */
      setTickMult(lastTickMult() || want * gridMult());
      /* AND IT COUNTS AS A CHOICE, so the readable-tick guard stands down for this chart.
         That guard raises any tick that would put more than forty-five rows in the median bar,
         which on bitcoin at fifteen minutes is a live disagreement: his eight-dollar row is about
         fifty on a volatile afternoon, so the rescue quietly moved him to ten. The guard's own
         rule is that his hand wins - and a default he asked for by name is his hand. It clears on
         the next symbol switch, where the rescue is free again for a market nobody has chosen a
         tick for. */
      S.userTick = true;
    }
  }
  /* The server serves the nearest tick a grid can produce when the asked-for one divides into
     nothing. ADOPT it: keeping 1.5 in settings while drawing 1.0 rows makes every readout lie,
     and re-asks the impossible on the next load. */
  if (r.tick > 0 && Math.abs(r.tick - cfg('chart.tickSize')) > 1e-9) {
    setV(S.settings, 'chart.tickSize', r.tick);
    chrome();
  }
  if (r.source && r.source.barParam) S.barParam = r.source.barParam;
  S.srcLabel = r.source
    ? `source $${r.source.tick}/${r.source.tfMinutes}m${r.source.stitched ? ' stitched ' + r.source.stitched.join(' + ') : ''}`
    : '';

  /* The archive does not reach the day that was asked for, and these bars are from another one.
   *
   * The server clamps the window rather than returning nothing - correct, since a two-day window
   * ending today lies entirely past the newest published day and an empty chart helps nobody - but
   * it used to do it silently. Asking for the 20th showed the 19th under a date control still
   * reading the 20th, and the only way to catch it was to compare timestamps by hand. Whatever
   * else is true, the chart must not claim to be showing a day it is not. */
  S.windowNote = r.window && r.window.clamped
    ? `showing ${r.window.servedFrom === r.window.servedTo
      ? r.window.servedTo
      : `${r.window.servedFrom} to ${r.window.servedTo}`} - the archive ends ${r.window.newestArchived || 'earlier'}`
    : '';
  if (cfg('data.syntheticVolume')) applySyntheticVolume(S.bars);
  applyCandleOpens(S.bars);
  if (S.autofit && !S.loadingMore && restoreTabView()) {
    S.autofit = false;   // the tab's own camera is back; the generic fit stands down
  } else if (S.autofit && !S.loadingMore) {
    const H = cv.clientHeight || 700;
    const priceH = Math.max(140, H - TIME_H - paneHeight());
    /* A phone needs FEWER, FATTER bars. Not a preference: the numbers inside a cluster need width
       to exist at all, and 400 points divided by the desktop's happy three hundred bars is one and
       a third pixels per bar. Twenty-two points per bar is about where a two-digit number starts
       fitting, which is the whole reason anyone is looking at a footprint rather than a candle. */
    // guarded: the boot check runs the real module graph under a minimal DOM, and a renderer that
    // needs a full Element to decide a bar count is a renderer that cannot be smoke-tested
    const root = document.documentElement;
    const phone = !!(root && root.hasAttribute && root.hasAttribute('data-mobile'));
    /* Fit for what was ASKED FOR, not for the cheapest thing that draws.
     *
     * minCellPx is the floor at which a cell is still worth painting - four pixels of wash. The
     * NUMBERS need minClusterHeightForText, which is seven. Fitting to the lower of the two meant
     * the autofit did its job perfectly and still landed on rows too short to print into: a
     * footprint of coloured bands with no digits, which is the whole complaint. If a text mode is
     * on, the text floor is the floor. */
    const wantsText = cfg('chart.textMode') !== 'None' && cfg('chart.clusterMode') !== 'Void';
    /* A PHONE OPENS ON AN OVERVIEW, and this is the single biggest thing that made the phone build
     * unusable. Fitting a phone to the width a two-column footprint needs is arithmetically
     * correct - fifty-eight points a bar - and it puts FOUR BARS on a 390pt screen. Four bars is
     * not a chart: you cannot see where price has been, you cannot find the level you came to
     * look at, and every gesture lands on a wall of digits. That is the "I can't navigate" report
     * almost verbatim.
     *
     * So the opening fit on a phone is about forty bars, the way every chart on a phone opens, and
     * the numbers come back on the way IN: the per-cell text gates each measure their own string,
     * so pinching progressively reveals bid-ask, then delta, then the full ladder. Nothing is
     * taken away - the footprint is one pinch from the overview instead of being the only thing
     * you are ever shown. Autofit runs on load and on a dataset change, never after a gesture, so
     * this is the OPENING view and not a cap on what a phone can display. */
    const phoneOverview = phone;
    /* READABLE, not merely possible.
     *
     * Seven pixels is the floor at which a digit can be drawn at all, and fitting to it produced
     * exactly that: numbers, touching, in rows too tight to scan. The reference manual recommends
     * a row height of twenty for the statistics strip and its own footprints run around fifteen.
     * Twelve is the compromise - comfortably readable, and coarse enough that the tick it implies
     * is still a tick anyone would have chosen. */
    const twoCol = cfg('chart.textMode') === 'Bid-Ask' || cfg('chart.textMode') === 'Imbalance';
    const cellFloor = wantsText && !phoneOverview
      ? Math.max(cfg('appearance.minCellPx'), cfg('chart.minClusterHeightForText'), 12)
      : cfg('appearance.minCellPx');

    /* The SAME readable-tick guard the toolbar picker runs at enable time, at fit time: an
     * install that LOADS with a cluster mode stored - which after the first session is every
     * install - never passed the enable-time check, so a wide-range day still opened as a stripe
     * wall with amber advice. This runs only on autofit loads, never per render or scale, which
     * is the line the killed auto-raise crossed; and only ever RAISES. */
    if (wantsText && !phoneOverview && readableTickRung()) {
      return; // setTickMult inside the guard has already kicked off the replacement load
    }
    S.vp.count = autoFitClusters(
      S.bars, priceH, cfg('chart.tickSize'), cellFloor,
      /* 26 rather than 22: the statistics strip prints values like "1.2M", which needs about
         twenty-four pixels at the 10px monospace it uses, and a default that lands just under
         that shows a strip of coloured cells with no numbers in them. Reading a full footprint
         needs about forty-five, which is nine bars on a phone - so the default is an overview and
         pinching in now REVEALS the numbers progressively, because every text gate measures its
         own string instead of guessing at a bar width. */
      /* And a bar has to be WIDE enough for the string it is being asked to print. Two columns of
         bid and ask need about forty-five pixels; one column about thirty. Below that the fitter
         drops the text per cell and the footprint silently becomes a wash again. */
      /* And a bar has to be WIDE enough for the string it is being asked to print. The floor is
         the plot width divided by the bar count, so it has to carry the inter-bar gap as well as
         the glyphs: the two-column text gate wants about fifty drawn pixels, which is fifty-eight
         of budget. Ask for exactly fifty and the fit lands at forty and the numbers vanish for
         the sake of eight pixels. */
      /* Nine points a bar on a phone: about forty bars on a 390pt screen, which is the density
         every phone chart opens at and enough market to orient in. Desktop keeps the width the
         text it is drawing actually needs. */
      cv.clientWidth || 0, phoneOverview ? 9 : (wantsText ? (twoCol ? 58 : 36) : 5),
    );
    /* The tick is NOT auto-raised any more.
     *
     * It was, and the result was the complaint that killed it: forty-dollar rows, six of them to a
     * bar, which is a block diagram rather than a footprint. Coarsening the tick trades away the
     * exact thing the footprint is for - seeing WHERE inside the candle the trading happened - to
     * buy room for the digits, and past a certain point the digits are labelling nothing.
     *
     * The bar COUNT is the honest lever, and it is enough: fewer bars on screen means a narrower
     * price range, which makes the rows taller at the same tick. Only when no bar count can get
     * there does the chart say so, in amber, and name the control - which is the right division,
     * because how coarse a grid you want to read is a judgement about the instrument, not
     * something a fitter can infer.
     */
    /* A PROFILE CHART OPENS ON PROFILES.
     *
     * autoFitClusters answers "how many bars fit at a readable cluster cell", which is the right
     * question for a footprint and the wrong one for market profile: it opened a TPO tab on one
     * session and a half. A profile is read against the profiles behind it - where value was
     * yesterday, and the day before, and whether today accepted it - so a tab that shows one is
     * a tab that cannot be read. Twenty sessions, which is the span the reference's own profile
     * board opens on and about a month of trading on a 30m tab. */
    applyZoomCeiling();
    if (cfg('tpo.chartMode')) {
      const perSession = Math.max(1, Math.round(1440 / tfMinutes()));
      const room = cv.clientWidth || 0;
      const profiles = Math.max(TPO_MODE_PROFILES_MIN,
        Math.min(TPO_MODE_PROFILES_MAX, Math.round(room / TPO_PROFILE_PX) || TPO_MODE_PROFILES_MIN));
      S.vp.count = Math.max(ZOOM.min, Math.min(maxCount(S.vp), perSession * profiles));
    }
    /* AND A LIQUIDATION TAB OPENS ON A FORTNIGHT, for the mirror of that reason: the ladder is
       read against where price has been while it was being built, and forty bars of it is a
       vertical slice with no story in it. */
    if (cfg('liqmap.chartMode')) {
      S.vp.count = Math.max(ZOOM.min, Math.min(ZOOM.max, LIQ_MODE_BARS));
    }
    setRight(null, 'autofit');
    S.vp.manualScale = false; // a new dataset at a different price range must not stay off-screen
    S.autofit = false;
  }
  /* From here the camera on screen is THIS tab's - the stamp in stateToTab waits for this. */
  S.vpFor = activeTab();
  clampTraced('app');
  await loadOi();
  if (seq !== loadSeq) return;
  loadBigTrades();          // fire and forget: the first read of a day streams the archive
  if (seq !== loadSeq) return;
  stateToTab();
  syncFeeds();
  lastDataKey = dataKey();
  lastOiKey = oiKey();
  chrome();
  draw();
  endLoadFade();
}

/* Lift the reload dim on the frame AFTER the new bars have painted, so the fade-up reveals a
 * finished chart rather than racing it. Also called from the error path: a failed load keeps the
 * old bars on screen, and those must not stay stuck at a glow. */
function endLoadFade() {
  requestAnimationFrame(() => document.body.classList.remove('chart-loading'));
}

/* Open or close every live connection to match the current settings.
 *
 * There are four - the trade tape that builds the forming bar, the printed tape panel, the order
 * book and the liquidation stream - and each is keyed so it is only torn down when something it
 * depends on actually changed. They used to be started in two places that had drifted: after a
 * load only the first two were started, so the order book and the liquidations did not connect
 * until the user happened to change a setting. That is why the CPR column sat there looking like
 * a second, stationary volume profile, and why REKT was "on but not showing". One function, both
 * call sites, no room for a fifth feed to be forgotten the same way. */
/* WHAT A CHART-MODE TAB STANDS DOWN, and gives back on the way out.
 *
 * "It shouldn't transfer the auto markers I had on the other charts to this one too when I open
 * up a new TPO flow chart - it should just be a normal chart, like a fresh new chart spawning
 * in", and the same of the liquidation map tab. He is right, and the cause is structural: the
 * indicator toggles live in a settings tree the whole PANEL shares, so a new tab inherits
 * whatever the last chart was wearing - day and week markers, VWAP, big-trade bubbles, four
 * indicator panes - and a market-profile tab opened underneath somebody else's chart.
 *
 * The two chart modes already stash the cluster, candle and text settings and put them back; the
 * indicator row is the rest of the same dress. INDICATORS and RAIL are the one table the toolbar
 * and the rail are both generated from, so this cannot drift from what the chrome offers: a
 * plugin added there is stood down here on the day it is added.
 *
 * The grid stays - it is furniture, not a reading - and so does whatever the mode itself needs.
 */
const DRESS_PATHS = [...new Set([...INDICATORS, ...RAIL].map((i) => i.path))]
  .filter((p) => p !== 'grid.showXGrid');

/* The zoom ceiling belongs to the MODE, and the mode can change without a load - the quick menu
   flips it - so it is applied from both places rather than only where the view is fitted. */
function applyZoomCeiling() {
  const perSession = Math.max(1, Math.round(1440 / tfMinutes()));
  /* A phone caps the TPO zoom-out at FOUR sessions, not twelve. Twelve sessions in 390 points
     is eight points a session; every profile collapses to a sub-pixel sliver and the chart
     reads as EMPTY - the "no historical data" report over a field that had days of it. Four is
     the most that stays legible at that width; the older days come back as the view gives them
     room, one pan at a time. */
  S.vp.maxCount = cfg('tpo.chartMode') ? perSession * (PHONE ? 4 : TPO_MODE_MAX_PROFILES) : 0;
  /* The deep-zoom latch is a SETTING, and the viewport reads the ceiling from the flag - so the
     flag has to ride along wherever the ceiling is applied, which covers every load and mode
     change without a second place to forget. */
  S.vp.deepZoom = !!cfg('grid.deepZoom');
}

function standDownIndicators(keep) {
  const was = {};
  for (const path of DRESS_PATHS) {
    if (keep.includes(path)) continue;
    const value = cfg(path);
    if (typeof value !== 'boolean') continue;
    was[path] = value;
    if (value) setValidated(path, false);
  }
  return was;
}

function restoreIndicators(was) {
  if (!was || typeof was !== 'object') return;
  for (const [path, value] of Object.entries(was)) {
    if (typeof value === 'boolean') setValidated(path, value);
  }
}

/* Standing an indicator down can close a feed - the DOM window, the book column, the tape - and
   the feed keys were read at the top of syncFeeds, before the dress changed. One more pass makes
   the sockets agree with the toggles; it terminates, because the mode flag and its `last` have
   already been reconciled by the time this runs, so the second pass changes nothing. */
let dressing = false;
function resyncAfterDress() {
  if (dressing) return;
  dressing = true;
  try { syncFeeds(); } finally { dressing = false; }
}

function syncFeeds() {
  if (liveKey() !== lastLiveKey) { lastLiveKey = liveKey(); startLive(); }
  if (tapeKey() !== lastTapeKey) { lastTapeKey = tapeKey(); startTape(); }
  if (domKey() !== lastDomKey) { lastDomKey = domKey(); startDom(); }
  if (rektKey() !== lastRektKey) { lastRektKey = rektKey(); startRekt(); }
  if (domWinKey() !== lastDomWinKey) { lastDomWinKey = domWinKey(); syncDomWindow(); } else refreshDomLadder();
  syncTpoMode();   // not a feed, but it rides the same "every settings door passes here" contract
  syncLiqMode();   // and so does the liquidation map's own dress
}

/* TPO CHART mode: the reference's dedicated TPO view, as a preset over the one settings tree.
 * Flipping it ON remembers how the chart is dressed and strips it to letters - candles None,
 * clusters Void, cell text None, TPO on. Flipping it OFF puts the remembered dress back. The
 * stash lives in localStorage so the OFF flip still restores after a reload; a stashed value
 * that fails the field's own validation is simply not applied. */
const TPO_STASH_KEY = 'orderflow.tpoMode.stash.v1';
let lastTpoMode = null;

function setValidated(path, value) {
  const [g, k] = path.split('.');
  const f = (S.settings[g] || { fields: {} }).fields[k];
  if (!f) return;
  if (f.kind === 'pick' && !f.options.includes(value)) return;
  if (f.kind === 'bool' && typeof value !== 'boolean') return;
  setV(S.settings, path, value);
}

function syncTpoMode() {
  const on = !!cfg('tpo.chartMode');
  /* IS THE CHART ACTUALLY DRESSED, or does it only say it is? The flag and the four fields it
     drives are separate values in one tree, and they can disagree - which is precisely what
     happens on the first load of a profile tab. */
  const dressed = cfg('chart.clusterMode') === 'Void' && cfg('chart.candleMode') === 'None'
    && cfg('chart.textMode') === 'None' && cfg('tpo.show') === true;
  if (lastTpoMode === null) {
    /* Boot. The persisted settings usually already reflect the mode, and then there is nothing
       to do - but the mode now arrives on the TAB as well, and a tab record that says profile
       lands in a settings tree that says footprint. Skipping on that combination is how a TPO
       tab opened as an ordinary chart with the flag quietly set: the flip never happened, so
       neither did the dress. Fall through and dress it. */
    lastTpoMode = on;
    if (!on || dressed) return;
  } else if (on === lastTpoMode) return;
  lastTpoMode = on;
  if (on) {
    try {
      localStorage.setItem(TPO_STASH_KEY, JSON.stringify({
        clusterMode: cfg('chart.clusterMode'),
        candleMode: cfg('chart.candleMode'),
        textMode: cfg('chart.textMode'),
        tpoShow: cfg('tpo.show'),
        /* The indicator row is part of the dress - see standDownIndicators. Stashed inside the
           same record so the OFF flip gives back exactly one thing. */
        indicators: standDownIndicators(['tpo.show']),
      }));
    } catch { /* private mode: the OFF flip falls back to leaving things as they are */ }
    setV(S.settings, 'tpo.show', true);
    setValidated('chart.clusterMode', 'Void');
    setValidated('chart.candleMode', 'None');
    setValidated('chart.textMode', 'None');
    applyZoomCeiling();
    resyncAfterDress();
  } else {
    let stash = null;
    try {
      stash = JSON.parse(localStorage.getItem(TPO_STASH_KEY) || 'null');
    } catch { /* corrupt stash restores nothing */ }
    if (stash && typeof stash === 'object') {
      setValidated('chart.clusterMode', stash.clusterMode);
      setValidated('chart.candleMode', stash.candleMode);
      setValidated('chart.textMode', stash.textMode);
      setValidated('tpo.show', !!stash.tpoShow);
      restoreIndicators(stash.indicators);
      applyZoomCeiling();
      resyncAfterDress();
    }
  }
  saveSettings(S.settings);
  /* AND THE TAB REMEMBERS, because the tab is where this flag lives.
   *
   * The mode is reachable from the legend's quick menu and from TPO settings as well as from the
   * door that opens a profile tab, and those two write the settings tree and nothing else. So
   * turning it off on a profile tab restored the candles and left tpoMode true on the record -
   * and the next tab switch, or the next reload, put the profiles back over a chart somebody had
   * just undressed. Writing the record here covers every door at once, and it writes the value
   * that was just applied, so the load path's own stateToTab is a no-op after it. */
  stateToTab();
  chrome();
  schedule();
}

/* LIQUIDATION MAP mode: the same idea as TPO mode, for the other instrument that used to be its
 * own canvas. On, the chart is stripped to a price chart and the liquidation ladder is drawn on
 * its price pane; off, the dress it had comes back.
 *
 * Clusters go to Void and cell text to None because a footprint is a reading of what traded in a
 * bar and this window is about where positions are FORCED out - two readings at once is what the
 * map was rebuilt to stop. The candles stay: the ladder means nothing without the price path it
 * is measured from.
 *
 * fitAxis comes on with it. A liquidation ladder runs tens of per cent either way and the chart
 * pins its axis to the candles, so without it the ladder is off-screen and the tab opens on an
 * ordinary chart with two little off-range totals in the corners.
 */
const LIQ_STASH_KEY = 'orderflow.liqMode.stash.v1';
let lastLiqMode = null;
/* THE COLUMN THE OLD VIEW DOCKED, which is the half of it worth keeping: how big each side is,
   how far away, and whose. It is docked rather than floated because the ladder is drawn flush to
   the right edge of the plot, so a window there covers what it is describing. */

function syncLiqMode() {
  const on = !!cfg('liqmap.chartMode');
  const dressed = cfg('chart.clusterMode') === 'Void' && cfg('chart.textMode') === 'None'
    && cfg('liqmap.show') === true;
  if (lastLiqMode === null) {
    lastLiqMode = on;
    if (!on || dressed) return;
  } else if (on === lastLiqMode) return;
  lastLiqMode = on;
  if (on) {
    try {
      localStorage.setItem(LIQ_STASH_KEY, JSON.stringify({
        clusterMode: cfg('chart.clusterMode'),
        candleMode: cfg('chart.candleMode'),
        textMode: cfg('chart.textMode'),
        liqShow: cfg('liqmap.show'),
        /* 20j: the heat overlay is the OTHER liquidation switch this mode forces - and the one
           the off path forgot, which is how closing the map left it glued to the chart: his
           "closed it and it transferred to my other tab". Saved beside the rest so the off
           flip can put it back exactly as the chart was wearing it. */
        heatShow: cfg('liq.show'),
        fitAxis: cfg('liqmap.fitAxis'),
        /* A map tab opens on the map, not on top of whatever the last chart was wearing. */
        indicators: standDownIndicators(['liqmap.show']),
      }));
    } catch { /* private mode: the OFF flip leaves things as they are */ }
    /* THE HEAT IS THE MAP. `liq.show` drives the liquidation heat columns - on this tab they are
       not a competing overlay, they are the map's own data layer, so they ride the keep list
       beside liqmap.show. They shipped stood down here: a new map tab opened with its heatmap
       off and an empty ladder under the price - "liq heatmap is non working". */
    setV(S.settings, 'liqmap.show', true);
    setV(S.settings, 'liq.show', true);
    setV(S.settings, 'liqmap.fitAxis', true);
    openLiqDock({ mark: chartLastPrice(), onResize: () => schedule() });
    setValidated('chart.clusterMode', 'Void');
    setValidated('chart.textMode', 'None');
    /* A candle a trader recognises, not the footprint's bordered box: this tab is read at a
       fortnight of hourly bars, where a bordered candle is a smudge with an outline. */
    setValidated('chart.candleMode', 'Color Candle');
    resyncAfterDress();
  } else {
    let stash = null;
    try { stash = JSON.parse(localStorage.getItem(LIQ_STASH_KEY) || 'null'); } catch { /* none */ }
    closeLiqDock();
    if (stash && typeof stash === 'object') {
      setValidated('chart.clusterMode', stash.clusterMode);
      setValidated('chart.candleMode', stash.candleMode);
      setValidated('chart.textMode', stash.textMode);
      setValidated('liqmap.show', !!stash.liqShow);
      /* The heat goes back to what the chart wore before the map took it over. An old stash
         without the field means off - today's true is the leak, not a preference. */
      setValidated('liq.show', stash.heatShow === true);
      setValidated('liqmap.fitAxis', !!stash.fitAxis);
      restoreIndicators(stash.indicators);
      resyncAfterDress();
    }
  }
  saveSettings(S.settings);
  stateToTab();
  chrome();
  schedule();
}

/* The DOM is a feed like the others: keyed on its toggle, where it is docked and the instrument,
 * so a symbol switch re-points its streams and turning it off actually closes them.
 *
 * The dock belongs in the key rather than in a separate watcher. Moving the book from the docked
 * column to the floating window is a teardown and a rebuild of the same thing, which is exactly
 * what this function already does for a symbol change - a second mechanism for it would be a
 * second place for the streams to leak. */
/* THE TRADE COLUMN rides the same contract every other panel does: a key of the things that
 * would change what it is showing, checked on the one pass all settings doors go through.
 *
 * The instrument is IN the key, so switching the chart from bitcoin to ether re-points the ticket
 * rather than leaving it aimed at whatever it opened on - which on a trading surface is not a
 * stale panel, it is an order on the wrong market. The venue is deliberately NOT in it: there is
 * one Hyperliquid perpetual per asset whether the chart is drawing Bybit's tape or Binance's, and
 * tearing the column down because the chart changed venue would drop the account feed for nothing.
 */
let lastDomWinKey = '';
const domWinKey = () => `${cfg('domWin.show')}|${cfg('domWin.dock')}|${S.venue}|${S.symbol}`;

function syncDomWindow() {
  if (!cfg('domWin.show')) {
    closeDomTape();
    closeDomPanel();
    schedule();
    return;
  }
  const docked = cfg('domWin.dock') !== 'Floating window';
  if (docked) closeDomTape();
  else closeDomPanel();
  (docked ? openDomPanel : openDomTape)({
    symbol: () => S.symbol,
    venue: () => S.venue,
    tick: () => exchangeTick(),
    get: (path) => cfg(path),
    set: (path, value) => { setV(S.settings, path, value); saveSettings(S.settings); },
    /* hh:mm follows the chart timezone; the seconds are timezone-invariant, and a tape without
       seconds is a list of identical timestamps. */
    time: (ts) => `${TF.hhmm(tz(), ts)}:${String(Math.floor(ts / 1000) % 60).padStart(2, '0')}`,
    /* The row size is a PRICE, so it prints with the unit prices are quoted in here. */
    quote: () => quoteUnit(),
    /* Which size convention this contract uses - inverse quotes in USD, linear in the coin. */
    market: () => S.market,
    /* The menu's last row is a door to the full settings page for this group. */
    openSettings: (g) => openAnySettings(g),
    colors: () => ({ buy: cfg('colors.buy'), sell: cfg('colors.sell') }),
    setColors: (buy, sell) => setMarketColors(buy, sell),
    closed: () => {
      setV(S.settings, 'domWin.show', false);
      saveSettings(S.settings);
      lastDomWinKey = domWinKey();
      paintChrome();
      schedule();
    },
  });
  /* The docked column takes width off the chart, so the canvas has to be measured again. */
  if (docked) schedule();
}

/* Settings changed in a dialog rather than on the ladder's own strip: the book re-reads them
   without being torn down, because a grouping change must not drop the subscription. */
function refreshDomLadder() {
  syncDomPanel();
  syncDomTape();
}

async function loadOi() {
  /* THE PANE DOES NOT COLLAPSE WHILE THE ANSWER IS STILL IN THE POST.
   *
   * "The indicators are going on and off. Sometimes they disappear, sometimes they reappear, like
   * the open interest one." The pane collapses to its header when the series is empty - which is
   * right for a venue that publishes none, and wrong for the second and a half between clearing
   * the old symbol's series and the new one arriving. Every symbol change, every timeframe
   * change, the pane fell to eighteen points and sprang back, and on a phone that moves the whole
   * chart under your thumb.
   *
   * So "empty" and "not asked yet" stop being the same state: layout() keeps the pane at full
   * height until this function has actually answered for the instrument on screen. */
  S.oiAsked = false;
  S.oi = [];
  S.oiMeta = null;
  if (!cfg('data.enableOiData')) { S.oiAsked = true; return; }
  /* ...or a fixed-range profile showing its label, which prints an OI delta. Same reason as the
     liquidation feed: that row was printing an honest dash for a series nobody had asked to load,
     and a dash reads as "no open interest" rather than as "not fetched". */
  if (!cfg('oi.show') && !cfg('nl.show') && !cfg('ns.show') && !frvpLabelOn()) { S.oiAsked = true; return; }

  /* Resolve the OI series for THIS symbol's base, and prefer THIS chart's own venue. Showing
     Binance open interest under a Bybit chart is not a rounding difference - it is a different
     exchange's book, and it will never agree with what the venue itself reports. Only fall back to
     another venue when the chart's own has nothing on disk, and say so in the label either way. */
  const base = (S.symbol.match(/^[A-Z0-9]+?(?=USD)/) || [S.symbol.slice(0, 3)])[0];
  const sameVenue = S.oiSets.filter((o) => o.venue === S.venue && o.symbol.startsWith(base));
  const exact = sameVenue.find((o) => o.symbol === S.symbol);

  /* "venue" means follow the chart, which is the default and the only setting that can ever agree
     with the venue's own terminal. A named source is for deliberately comparing one book to
     another - so it wins over the chart's venue when chosen. */
  const pinned = cfg('oi.source');
  if (pinned && pinned !== 'venue') {
    const wantVenue = pinned.startsWith('binance') ? 'binance' : pinned;
    const wantMarket = pinned === 'binance-um' ? 'um' : pinned === 'binance-cm' ? 'cm' : null;
    const hit = S.oiSets.find((o) => o.venue === wantVenue
      && (!wantMarket || o.market === wantMarket)
      && o.symbol.startsWith(base));
    if (hit) {
      S.oiMeta = hit;
      const fromP = addDays(S.date, -(S.windowBack - 1));
      const qp = new URLSearchParams({
        venue: hit.venue, market: hit.market, symbol: hit.symbol, tf: tfMinutes(), from: fromP, to: S.date,
      });
      const rp = await fetch('/api/oi?' + qp).then((x) => x.json()).catch(() => null);
      if (rp?.bars) {
        const byTsP = new Map(rp.bars.map((o) => [o.ts, o]));
        S.oi = S.bars.map((b) => byTsP.get(b.timeStart) || null);
      }
      return;
    }
  }

  const prefer = pinned === 'binance-um' ? 'um' : 'cm';
  const wantFor = (m) => (m === 'cm' ? `${base}USD_PERP` : `${base}USDT`);
  const set =
    exact
    ?? sameVenue[0]
    ?? S.oiSets.find((o) => o.venue === 'binance' && o.market === prefer && o.symbol === wantFor(prefer))
    ?? S.oiSets.find((o) => o.symbol.startsWith(base));
  if (!set) { S.oiAsked = true; return; } // honest empty pane beats the wrong symbol's data

  S.oiMeta = set;
  const from = addDays(S.date, -(S.windowBack - 1));
  const q = new URLSearchParams({
    venue: set.venue, market: set.market, symbol: set.symbol, tf: tfMinutes(), from, to: S.date,
  });
  const r = await fetch('/api/oi?' + q).then((x) => x.json()).catch(() => null);
  if (!r?.bars) { S.oiAsked = true; return; }
  const byTs = new Map(r.bars.map((o) => [o.ts, o]));
  S.oi = S.bars.map((b) => byTs.get(b.timeStart) || null);
  S.oiAsked = true;
}


/**
 * Synthetic volume, Exocharts' `Volume/Price` mode for inverse contracts: size is USD contracts,
 * so dividing by price converts to base coin. Done per price level rather than per bar, because
 * dividing a bar total by its close is wrong whenever the bar has range.
 */
/* Inverse contracts quote size in USD, linear in base coin. `Volume / Price` converts USD to coin,
 * `Volume * Price` converts coin to USD; the contract variants additionally scale by contract size.
 * Getting this backwards silently multiplies every number on the chart, so it is a setting rather
 * than a guess. */
function syntheticFactor(mode, price, contract) {
  switch (mode) {
    case 'Volume * Price': return price;
    case 'Volume * Contract': return contract;
    case 'Volume * Contract * Price': return contract * price;
    case 'Volume / Price':
    default: return price ? 1 / price : 0;
  }
}

function applySyntheticVolume(bars) {
  const mode = cfg('data.syntheticMode');
  const contract = cfg('data.contractSize') || 1;
  for (const b of bars) {
    let bid = 0;
    let ask = 0;
    for (const c of b.cells) {
      const p = c.price + cfg('chart.tickSize') / 2;
      if (!p) continue;
      const f = syntheticFactor(mode, p, contract);
      c.bidVol *= f;
      c.askVol *= f;
      c.delta = c.askVol - c.bidVol;
      bid += c.bidVol;
      ask += c.askVol;
    }
    b.totalBid = bid;
    b.totalAsk = ask;
    b.delta = ask - bid;
    b.volume = bid + ask;
  }
  let run = 0;
  for (const b of bars) b.cvdClose = (run += b.delta);
}

/* THE OPEN, AND WHOSE OPEN IT IS.
 *
 * The reference tool carries the previous bar's CLOSE into this bar's OPEN, so the bodies form an
 * unbroken chain and a gap between bars shows as a long body rather than a space. The tape says
 * something else - a bar opens where its first trade printed - and on an inverse book those two
 * differ by a few dollars on almost every bar: 77,173.5 against 77,169.3 on the 11:35 five-minute,
 * which is exactly the kind of discrepancy that sends someone hunting for a data bug that is not
 * there. So it is a switch, and both positions are defensible.
 *
 * Applied here rather than at bar-build time because it moves ONE number: routing it through the
 * server would re-fetch the whole grid to change a single field per bar, which is a second of
 * dimmed chart for a cosmetic decision.
 *
 * `openTrade` remembers what the tape said, so switching back restores it exactly rather than
 * leaving a chain that can no longer be undone. The function always reads openTrade and never its
 * own output, which is what makes it safe to call on every settings change and every live tick. */
function applyCandleOpens(bars) {
  const chain = cfg('data.timeCandleOpensWithPrevClose');
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (b.openTrade == null) b.openTrade = b.open;
    /* The first bar in the window has no predecessor to inherit from - the bar before it was
       never fetched - so its own first trade is the only open it can honestly show. */
    b.open = chain && i > 0 ? bars[i - 1].close : b.openTrade;
  }
}

/**
 * The chosen session preset, which is what every day-boundary calculation is handed.
 *
 * It used to be an offset in hours from UTC midnight, taken from a table. That is only right for
 * half the year - see web/lib/session-time.js - and it was the summer half.
 */
const sessionName = () => cfg('data.session') || 'Default UTC';

/* ----------------------------------------------------------------- layout */

function paneHeight() {
  let h = 0;
  if (cfg('dbars.show')) h += cfg('dbars.height');
  if (cfg('oi.show')) h += cfg('oi.height');
  if (cfg('nl.show')) h += cfg('nl.height');
  if (cfg('ns.show')) h += cfg('ns.height');
  if (cfg('fpbs.show')) h += cfg('fpbs.rowHeight') * (cfg('fpbs.rowSpec') || []).filter((r) => r && r.on).length + 2;
  return h;
}

/* Pane order is a workspace preference, not a chart setting: it says nothing about the market and
 * everything about how this person likes their screen. Kept in its own key so it survives a
 * settings reset, and defaulted rather than validated on read - an unknown id is simply ignored. */
const PANE_ORDER_KEY = 'orderflow.paneOrder.v1';
/* Volume leads: the reference stacks it directly under price, above OI - which is also where a
   saved order from before it existed is moved once, by the favourites migration. */
const PANE_IDS = ['vol', 'tc', 'dbars', 'oi', 'nl', 'ns', 'btPane', 'rsi', 'macd', 'stoch', 'fpbs'];

function paneOrder() {
  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem(PANE_ORDER_KEY) || '[]');
  } catch { /* corrupt entry falls back to the default order */ }
  const known = Array.isArray(saved) ? saved.filter((id) => PANE_IDS.includes(id)) : [];
  // anything new that shipped since the order was saved lands at the bottom rather than vanishing
  return [...known, ...PANE_IDS.filter((id) => !known.includes(id))];
}

function movePane(id, delta) {
  const order = paneOrder();
  const visible = order.filter((p) => cfg(`${p}.show`));
  const at = visible.indexOf(id);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= visible.length) return; // already at the end: do nothing, quietly
  const swap = visible[to];
  const i = order.indexOf(id);
  const j = order.indexOf(swap);
  [order[i], order[j]] = [order[j], order[i]];
  try {
    localStorage.setItem(PANE_ORDER_KEY, JSON.stringify(order));
  } catch { /* private mode: the order simply does not persist */ }
  schedule();
}

function layout(H) {
  const panes = [];
  let used = 0;
  const add = (id, h, label) => { panes.push({ id, h, label }); used += h; };
  /* A pane with nothing to draw collapses to its header.
   *
   * Open interest and net longs/shorts both need an OI series, and there is none for most
   * instruments - Bybit publishes no OI archive, so only the Binance-sourced symbols have one.
   * Reserving their full height anyway left a tall empty band above the time axis that reads as a
   * gap you can see the background through, which is exactly what it is.
   *
   * Collapsed rather than hidden: the header still says why it is empty, so a pane that is on and
   * has no data is distinguishable from one that is off. Silently removing it would leave the
   * toggle lit with nothing on screen. */
  const HEADER_ONLY = 18;
  /* "Have I got any?" and "have I asked yet?" are different questions, and answering the first
     while the second is still open is what made the open-interest pane collapse and spring back
     on every symbol change - see loadOi. Until it has answered, the pane keeps its height. */
  const haveOi = S.oi.some(Boolean) || !S.oiAsked;
  const HEIGHT = {
    vol: () => cfg('vol.height'),
    tc: () => cfg('tc.height'),
    dbars: () => cfg('dbars.height'),
    oi: () => (haveOi ? cfg('oi.height') : HEADER_ONLY),
    nl: () => (haveOi ? cfg('nl.height') : HEADER_ONLY),
    ns: () => (haveOi ? cfg('ns.height') : HEADER_ONLY),
    btPane: () => cfg('btPane.height'),
    rsi: () => cfg('rsi.height'),
    macd: () => cfg('macd.height'),
    stoch: () => cfg('stoch.height'),
    fpbs: () => {
      const rows = (cfg('fpbs.rowSpec') || []).filter((r) => r && r.on).length;
      return rows ? cfg('fpbs.rowHeight') * rows + 2 : HEADER_ONLY;
    },
  };
  const LABEL = { vol: 'Volume', tc: 'Trade Count', dbars: 'DBars', oi: 'Open Interest', nl: 'NL', ns: 'NS', btPane: 'Big Trades', rsi: 'RSI', macd: 'MACD', stoch: 'Stoch', fpbs: 'FPBS' };
  for (const id of paneOrder()) {
    if (cfg(`${id}.show`)) add(id, HEIGHT[id](), LABEL[id]);
  }

  // the price pane must always keep at least half the height, or the chart stops being a chart on
  // a phone. Scale the indicator panes down proportionally rather than pushing price off-screen.
  const budget = (H - TIME_H) * 0.5;
  if (used > budget && used > 0) {
    const k = budget / used;
    used = 0;
    for (const p of panes) {
      p.h = Math.max(24, Math.round(p.h * k));
      used += p.h;
    }
  }

  /* INTEGERS at the source. Every pane rule, header baseline and cell lattice downstream draws
     from these; one fractional height here and the whole stack antialiases into soft seams. */
  const priceH = Math.max(120, Math.floor(H - TIME_H - used));
  const out = { price: { y: 0, h: priceH }, list: [], timeY: Math.round(H - TIME_H) };
  let y = priceH;
  for (const p of panes) { out.list.push({ ...p, y }); y += p.h; }
  return out;
}

/* -------------------------------------------------------------- rendering */

let raf = 0;
const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

/* Memo for the expensive derivations.
 *
 * Panning and zooming redraw at 60fps but change nothing about the DATA. Naked POCs and period
 * levels are functions of the loaded bars and a few settings, none of which move when the viewport
 * does, yet both were recomputed every frame. The cost scales with the whole loaded window, so the
 * more history was loaded the worse the drag felt - which is exactly the complaint.
 *
 * Keyed on the loaded-window identity plus whatever settings feed the computation. A counter is
 * used rather than the array reference because replay withholds bars without replacing the array,
 * so the cursor has to be part of the identity or a replay would keep showing levels computed over
 * bars it is meant to be hiding. */
const memoCache = new Map();

function memo(name, deps, compute) {
  const key = JSON.stringify(deps);
  const hit = memoCache.get(name);
  if (hit && hit.key === key) return hit.value;
  const value = compute();
  memoCache.set(name, { key, value });
  return value;
}

/* Pane chrome: each indicator pane carries its own settings and close controls, and its top edge
 * is a resize handle - the same affordances Exocharts puts on every pane. Regions are rebuilt on
 * every draw and hit-tested before any other pointer handling. */
/**
 * Open a settings surface, and never leave the user with nothing.
 *
 * An indicator with its own window gets that; anything else falls through to the settings tree.
 * If the window itself fails to build, the failure is SHOWN rather than swallowed - a gear that
 * does nothing when clicked is the worst possible outcome, because it looks like the feature does
 * not exist. Falling back still gets them to the same fields by another route.
 */
function openAnySettings(group) {
  /* FPBS has the reference's own window - row slots in a drag-ordered nav, a page per slot. */
  if (group === 'fpbs') { openFpbsDialog(api); return; }
  /* Gears get their own COEXISTING window per group - curated spec or synthesised from the
     tree - so two indicators' settings can sit side by side. The one main settings window
     (openSettingsDialog) remains the browser that navigates in place, reached from its own
     doors; falling through to it here is only for a group the tree does not know. An EMPTY
     group skips straight to the browser at its front. */
  try {
    if (group && openGroupWindow(group, api)) return;
  } catch (e) {
    console.error('indicator settings failed:', e);
    infoErr(`indicator settings (${group}): ${e.message}`);
  }
  try {
    openSettingsDialog(group, api);
  } catch (e) {
    console.error('settings dialog failed:', e);
    infoErr(`settings (${group}): ${e.message}`);
  }
}

/** Put an error where the user is already looking, not only in a console they will never open. */
function infoErr(msg) {
  const el = document.getElementById('info');
  if (el) el.innerHTML = `<span class="neg">${String(msg).slice(0, 200)}</span>`;
}

/* A statement of fact, not a failure - a limit reached, a mode entered. Shown where the reader is
 * already looking, and replaced by the next hover like any other reading in that row. */
function infoNote(msg) {
  const el = document.getElementById('info');
  if (el) el.innerHTML = `<span class="muted">${String(msg).slice(0, 200)}</span>`;
}

/* vol and tc were MISSING here, so their close buttons wrote `undefined.show` and the panes
   never closed - "won't let me close the volume indicator", verbatim. */
const PANE_GROUP = { vol: 'vol', tc: 'tc', dbars: 'dbars', oi: 'oi', nl: 'nl', ns: 'ns', fpbs: 'fpbs', btPane: 'btPane', rsi: 'rsi', macd: 'macd', stoch: 'stoch' };
/* The short name the settings chip wears, per pane. FPBS reads its own settable label - the strip
 * is the one pane people rename ("Stats", "Flow") because it is the one they keep open. */
const PANE_CHIP = { vol: 'Volume', tc: 'Trade Count', dbars: 'DBars', oi: 'Open Interest', nl: 'NL', ns: 'NS', btPane: 'Big Trades', rsi: 'RSI', macd: 'MACD', stoch: 'Stoch' };
const paneChipLabel = (id) => (id === 'fpbs' ? (cfg('fpbs.label') || 'FPBS') : PANE_CHIP[id] || id);
let paneHits = [];
/* The + on the crosshair's price tag - its hit box, in canvas coordinates, set while the tag is
   drawn and cleared with the frame. See the pointerdown handler for the other half. */
/* THE ALERT SEED'S REVEAL BAND (21z.52), in pixels from the plot's right edge. Wide enough that
 * drifting toward the axis surfaces the + before the hand arrives; bounded so a phone-width plot
 * does not dedicate a third of itself to the zone. Outside the band the + is not drawn, and an
 * undrawn + registers no hit box - cursorPlusHit is frame state, reset at draw start. */
/* HOW CLOSE THE HAND HAS TO BE before the + exists. 130px was a third of the CPR column, so with
 * the ratio up the + materialised in the MIDDLE of the ladder and hovered there while he read it
 * (owner: "the place an alert button on the right side... hovering in the middle of the CPR...
 * it's weird"). 28px is a deliberate walk to the edge: the + appears when the hand arrives, not
 * while it is still reading the chart. The + is pressable only while drawn, so the tighter band
 * also shrinks the accidental-click surface he complained about at 21z.52b. */
const SEED_ZONE_PX = 28;
let cursorPlusHit = null;
let paneDrag = null;
/* How near the seam counts as ON it, for the grab and for the cursor alike. TWELVE now: the owner
   has reported the columns as unresizeable three times, and each miss was a few pixels - a hit
   strip narrower than a fingertip's aim is a handle in name only. */
const COL_SEAM_PX = 12;
let colDrag = null; // { side: 'cpl' | 'cpr', x0, w0 } while a profile column edge is carried
let alertDrag = null; // { id, y0, moved } while an alert line is being carried
/* The trade level being carried: a draft limit / take profit / stop, or a resting order. */

/* A gear, drawn rather than typed. The glyph fonts ship it at wildly different weights and some
 * ship it as a colour emoji, which would put a yellow cog in a monochrome header. */
function drawGear(cx, cy, r, color) {
  drawLucide(ctx, 'settings', cx, cy, r * 2.6, color);
}


/* Which pane the pointer is inside, or null. Used to reveal that pane's controls and nothing
 * else's - the header of a pane you are not pointing at carries no buttons at all. */
function paneUnderCursor(list) {
  if (!S.cursor) return null;
  const y = S.cursor.y;
  for (const pane of list) if (y >= pane.y - 4 && y <= pane.y + pane.h) return pane.id;
  return null;
}

function drawPaneChrome(list, plotW) {
  paneHits = [];
  /* The pane label is drawn by paneFrame in panes.js, not here - this function paints a gear and
     three stroked icons and no text at all. Setting a font for it was the whole reason
     "Indicator label font size" moved nothing. The value is passed through the pane geometry. */
  ctx.lineWidth = Math.max(1, cfg('chart.indicatorBorderWidth'));

  /* The controls appear under the pointer, not permanently.
   *
   * Four buttons per pane, times five panes, is twenty glyphs printed over the data at all times
   * for actions nobody is taking. Every chart tool worth copying reveals them on hover, and the
   * reason is not tidiness: the header is where the pane's NAME and VALUE live, and a permanent
   * row of icons is what stops those from being readable at a glance.
   *
   * A coarse pointer has no hover, so a touch device keeps them - there is no second state to
   * reveal them from, and a control you cannot find is worse than one you did not need. */
  const revealed = COARSE ? null : paneUnderCursor(list);

  for (const pane of list) {
    // resize handle along the top edge
    paneHits.push({ type: 'resize', id: pane.id, x: 0, y: pane.y - 3, w: plotW, h: 7 });

    /* Volume wears the same chrome as every other pane now - chip, close, move arrows and the
       resize seam along its top edge. It shipped as a bare add-on strip by an earlier spec;
       the owner asked for the full set ("x close icon and up down arrows... same adjust as the
       oi or cvd indicator"), and the generic handlers below already speak vol: close writes
       vol.show, the arrows call movePane('vol'), the seam drags vol.height. */

    const show = COARSE || revealed === pane.id;

    /* The settings affordance is a CHIP: gear plus the pane's name, always visible - a gear that
       only exists under the pointer is a control nobody discovers, which was the complaint in so
       many words. It sits on a knockout of the ground so it reads over whatever the pane draws,
       and the whole chip is the hit target. */
    const gearHot = S.paneHover && S.paneHover.type === 'settings' && S.paneHover.id === pane.id;
    /* On the phone the chip drops its text: paneFrame already prints the pane's name and value
       beside it, and "Volume  Volume 609k" on a 390pt header is the word twice. The gear alone
       is the settings affordance; the label is the pane's own job.
       ...EXCEPT FPBS, whose painter never calls paneFrame - it has no second label anywhere, so
       blanking its chip left a gear beside an empty black knockout (his report: "it's a black
       box next to the gear wheel"). Its chip keeps the name; it is the only name it has. */
    const chipLabel = pane.id === 'fpbs' ? paneChipLabel(pane.id) : '';
    /* P1#11: the name is printed ONCE on a pane's header. paneFrame already renders it - dim
       name, bright value, right of the chip - and the chip repeated the word in front of it
       ("Volume  Volume 1.09M"). The chip keeps its gear (that is the always-visible affordance)
       and drops the word, EXCEPT FPBS, whose painter never calls paneFrame: there the chip's
       word is the only one, on every screen. */
    ctx.font = `600 ${cfg('chart.indicatorLabelFontSize') || 11}px ${PALETTE.uiNum || PALETTE.ui}`;
    const chipW = 22 + ctx.measureText(chipLabel).width + 8;
    paneHits.push({ type: 'settings', id: pane.id, x: 0, y: pane.y, w: Math.max(chipW, COARSE ? 26 : 19), h: COARSE ? 22 : 16 });
    /* OPAQUE, like the buttons at the other end of the same header.
     *
     * This ground was 72%, which is fine over an empty pane and wrong over a full one: on the
     * statistics strip the first two cells print their figures at x=0, and a chip you can read
     * "406k" through is the same defect as the profile's info panel - chrome parked on the data,
     * with a fragment of a number showing through the label. Same height and seat as the close
     * and move chip too, so the two ends of the header are one object. */
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(2, pane.y + 1, chipW, 15);
    drawGear(10, pane.y + 8, 5, gearHot ? PALETTE.ink : PALETTE.inkDim);
    ctx.fillStyle = gearHot ? PALETTE.ink : PALETTE.inkDim;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(chipLabel, 20, pane.y + 9);
    ctx.textBaseline = 'alphabetic';

    /* Move down / move up / close, hard against the right edge. Move is offered on every pane and
     * simply does nothing at the ends, which is steadier than controls that appear and disappear
     * as panes are reordered - the buttons stay where the hand last found them.
     *
     * THE OWNER PUT THEM AT THE EDGE, and they were nowhere near it. This function measures from
     * the width it is handed, and the caller handed it barsW - the width of the CANDLES, which
     * stops before the volume-profile gutter, the CPR column and the live-edge padding. So the
     * trio right-aligned to the end of the bars and then sat there while a hundred pixels of
     * chart and eighty of price scale ran on past it, floating in the middle of nothing. It is
     * handed the plot width now, which puts it against the scale where a pane control belongs.
     * Not OVER the scale: that strip is painted after this and would cover them.
     *
     * ARROWS, from the set, not hand-stroked chevrons. A chevron is a disclosure mark - it means
     * "there is more below" - and these MOVE a pane. The owner sent a picture of the two arrows
     * and the cross he wanted; they are Phosphor arrow-up, arrow-down and x, the same set every
     * other glyph in this product comes from, so they carry its weight and its terminals. */
    /* Reorder is a POINTER action, and the owner asked where the arrows went: dropping them
       on the phone dropped the only way to move a pane with a thumb. Back on every pane,
       hard against the right edge where they no longer sit on the header text. */
    const icons = ['close', 'up', 'down'];
    /* Wider spacing under a coarse pointer, or the grown hit boxes overlap and the middle icon
       becomes unhittable - three targets that share edges are one target with three pictures. */
    const step = COARSE ? 26 : 16;
    let ix = plotW - (COARSE ? 15 : 11);
    /* A chip behind the pane's own buttons. They sit at the right edge of the pane, which is
       exactly where the last cells of a full-width strip are - so without a ground of their own
       the close and move icons print through the numbers underneath them. */
    if (show) {
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(plotW - icons.length * step - 10, pane.y + 1, icons.length * step + 10, 15);
    }
    for (const type of icons) {
      paneHits.push({ type, id: pane.id, x: ix - (COARSE ? 12 : 8), y: pane.y, w: COARSE ? 24 : 17, h: COARSE ? 22 : 16 });
      if (!show) { ix -= step; continue; }
      const hot = S.paneHover && S.paneHover.type === type && S.paneHover.id === pane.id;
      const glyph = type === 'close' ? 'x' : type === 'up' ? 'arrowMarkUp' : 'arrowMarkDown';
      drawLucide(ctx, glyph, ix, pane.y + 8, COARSE ? 14 : 11,
        hot ? PALETTE.ink : PALETTE.inkFaint);
      ix -= step;
    }
  }
}

/* Navigation strip, bottom-right of the price pane - the control cluster Exocharts puts there.
 * Icons are drawn as vector paths rather than glyphs so they stay crisp at any DPR and do not
 * depend on a font shipping the right symbol. */

/* The overlay legend, top-left of the price pane: one row per active overlay, each with its own
 * gear - the reference's "VWAP Day ⚙" pattern. Panes carry their own gears already; this is the
 * same affordance for the indicators that live ON the price pane and so have no header of their
 * own. Rebuilt every frame from what is actually drawn, so it can never advertise a dead overlay. */
const legendItems = [];
let legendHits = [];
/* The phone's overlay rows live collapsed behind one summary line until it is tapped. Desktop
   keeps every row visible - the parity lane owns that screen, and a desktop has the room. */
let legendOpen = false;

/* What the legend calls each anchor. 'UTC+00' is the field's stored value and it is the wrong
   word for a row that has to be read at a glance: the thing on screen is the DAY's volume-weighted
   average, and that is what a trader calls it. The settings field keeps the reference's own
   vocabulary; only the label is translated. */
const VWAP_PERIOD_NAME = {
  'UTC+00': 'Day', Session: 'Day', 'Chart day': 'Day',
  'Chart Week': 'Week', 'Chart Month': 'Month',
  'Visible Range': 'Visible', 'Full data': 'All',
};

function legendHeadLines() {
  /* The chart's own identity and its numbers, as the FIRST rows of the legend.
   *
   * These lived in a 38px band between the toolbar and the canvas. Four stacked chrome bands -
   * menu, tabs, toolbar, readout - meant the chart began 127px down a 1050px window, and a strip
   * that spans the full width to print twelve values reads as a control panel rather than as a
   * chart. Every tool people already know puts this INSIDE the plot, top-left, over the bars: the
   * numbers sit where the eye already is, and they cost no layout at all.
   *
   * Same fields, same flags, same cursor behaviour - idle it reads the last bar, with a cursor on
   * the chart it reads whatever the cursor is on. */
  const vis = Replay.visible(S.bars);
  const b = (S.hover != null ? vis[S.hover] : null) || vis.at(-1);
  if (!b) return [];

  /* CVD read the same way the CVD PANE reads it.
   *
   * The legend printed bar.cvdClose raw, which is the running sum from the start of the local
   * archive - about -36 billion on BTCUSD. The pane rebases that according to dbars.cvdType, and
   * the default is Visible range, so the two readouts disagreed by five orders of magnitude while
   * claiming the same name. An absolute CVD level is an arbitrary anchor anyway; only differences
   * mean anything, which is exactly why the pane rebases and why the legend has to agree.
   *
   * Same three modes, same arithmetic, one bar deep. */
  const cvdAt = (bar) => {
    const type = cfg('dbars.cvdType');
    if (type === 'Full data') return bar.cvdClose;
    const idx = vis.indexOf(bar);
    if (idx < 0) return bar.cvdClose;
    let from = 0;
    if (type === 'Visible range') {
      const view = vis.length ? slice(S.vp, vis) : null;
      from = view ? view.from : 0;
    } else {
      /* Session: back to the first bar of this bar's session day. */
      const day = SESS.sessionStartOf(sessionName(), bar.timeStart);
      from = idx;
      while (from > 0 && SESS.sessionStartOf(sessionName(), vis[from - 1].timeStart) === day) from--;
    }
    let run = 0;
    for (let i = Math.max(0, from); i <= idx; i++) run += vis[i].delta || 0;
    return run;
  };
  const cvd = cvdAt(b);

  const F = PALETTE.inkFaint;
  const I = PALETTE.ink;
  const chg = b.close - b.open;
  const dir = chg >= 0 ? PALETTE.buyHi : PALETTE.sellHi;
  const n = cfg('chart.shortNumbers') ? short : (x) => full(x);
  const sgn = (v) => (v >= 0 ? PALETTE.buyHi : PALETTE.sellHi);

  /* NO TITLE ROW (owner: "no need to have BTCUSD 15m Bybit and then OHLC lower -
     just have OHLC and delta buy sell etc"). The instrument, period and venue live in the
     toolbar a few pixels above; the legend is the NUMBERS. */

  const ohlc = [];
  if (cfg('chart.showTopInfoOhlc')) {
    ohlc.push(
      { s: 'O', c: F, pri: 2 }, { s: full(b.open, 1), c: I, pri: 2 },
      { s: 'H', c: F, pri: 2 }, { s: full(b.high, 1), c: I, pri: 2 },
      { s: 'L', c: F, pri: 2 }, { s: full(b.low, 1), c: I, pri: 2 },
      { s: 'C', c: F, pri: 1 }, { s: full(b.close, 1), c: dir, pri: 1 },
    );
    /* The change, which the band never showed. It is the one figure that needs no label and the
       first thing anyone reads off a legend. */
    if (b.open) {
      /* P1#4: no leading '+' - the colour carries the direction, the minus keeps its sign. */
      ohlc.push({ s: `${full(chg, 1)} (${(chg / b.open * 100).toFixed(2)}%)`, c: dir, pri: 1 });
    }
  }

  const flow = [];
  if (cfg('chart.showTopInfoVolDelta')) {
    flow.push(
      { s: 'Vol', c: F, pri: 1 }, { s: n(b.volume), c: I, pri: 1 },
      { s: 'D', c: F, pri: 1 }, { s: n(b.delta), c: sgn(b.delta), pri: 1 },
      { s: 'Buys', c: F, pri: 3 }, { s: n(b.totalAsk), c: PALETTE.buyHi, pri: 3 },
      { s: 'Sells', c: F, pri: 3 }, { s: n(b.totalBid), c: PALETTE.sellHi, pri: 3 },
    );
  }
  flow.push(
    { s: 'CVD', c: F, pri: 1 }, { s: n(cvd), c: sgn(cvd), pri: 1 },
    { s: 'POC', c: F, pri: 3 }, { s: full(b.poc, 1), c: I, pri: 3 },
  );
  if (cfg('chart.showTopInfoClusterType') && cfg('chart.clusterMode') !== 'Void') {
    /* P1#2: the aggregation pair is CONFIG, not a statistic - printed in the faintest ink at
       the END of the row where config belongs, as ONE slashed unit the way the reference
       prints it ("Delta Cluster / Delta"). Two free segments here carried the same 5px
       rhythm as every label-value pair on the line, and "Delta Cluster Text Delta" read as
       one run-on statistic. When the cluster is off (Void) there is no configuration to
       confess and the pair stays home. The bar timestamp went with it: a time is read off
       the crosshair readout and the status bar, not off a legend. 'T 319' went to the
       status bar's own Trades figure, spelled out. */
    flow.push(
      { s: `${cfg('chart.clusterMode')} / Text ${cfg('chart.textMode')}`, c: F, pri: 3 },
    );
  }

  return [ohlc, flow].filter((line) => line.length);
}

function drawLegend(ctx, originX, plotW, plotH) {
  legendHits = [];
  /* THE TINT COVERS THE TEXT, NOT THE CORNER (21z.82, owner: "the gray tinted area at the
     top... covers the text... not the other stuff at the top, like the empty area").
     The SCRIM was a full-width gradient across the top 96 pixels of the plot - air over the
     words and a haze over every empty pixel to their right; it is GONE. What carries the
     ground now is the chip below: one rectangle per row, exactly as wide as its text, the
     plate a text selection lays down - which is the comparison he drew ("the same way that
     you hold down left click over a text... a square rectangle, but gray tint"). Solid,
     because the job is "easier to see the text": a gridline or a marker dash passing behind a
     row now reads as BEHIND it instead of striking through the glyphs. */
  function legendChip(x, y, h, solidW) {
    ctx.fillStyle = withAlpha(lighten(PALETTE.bg, 0.09), 0.92);
    ctx.fillRect(x, y, solidW, h);
  }
  let y = 26;
  const maxW = Math.max(120, plotW - originX - 16);

  /* The interface face, not the chart's. These rows are chrome - they name what is drawn. The
     chart's own typography setting governs the DATA: cells, axis figures, cluster numbers. */
  const size = cfg('chart.topInfoFontSize') || 11;
  ctx.textAlign = 'left';

  /* Each line drops its low-priority fields rather than running off under the volume profile.
   *
   * The band it replaces did this in CSS, by priority class, as the window narrowed. On canvas
   * there is no cascade to lean on, so the same rule is measured: p3 goes first (the desk detail),
   * then p2 (the rest of the candle), and p1 - close, volume, delta, CVD - survives everywhere.
   * A number sliced in half is worse than a number that is not there, because it still reads. */
  function fit(line) {
    for (const cut of [4, 3, 2]) {
      const keep = line.filter((seg) => (seg.pri || 1) < cut);
      if (!keep.length) continue;
      let w = 0;
      for (const seg of keep) {
        ctx.font = `${seg.w || 500} ${crispFont(size)}px ${PALETTE.uiNum}`;
        w += ctx.measureText(seg.s).width + 5;
      }
      if (w <= maxW || cut === 2) return { segs: keep, w };
    }
    return null;
  }

  /* THE PHONE READS ONE LINE UNTIL IT ASKS FOR MORE.
   *
   * At rest a phone showed three rows of prose over the candles - instrument, the candle, the
   * flow - and with the overlay rows under them the top quarter of a 390-point plot read as a
   * control panel. The reference's own app shows one compact line until a finger is down. So at
   * rest the rows fold into one: instrument, period, and the numbers a flow desk reads first -
   * close, volume, delta. A finger on the chart (crosshair) unfolds the full
   * lines exactly as they were; lifting the finger folds them back. Desktop is untouched. */
  let head = legendHeadLines();
  if (PHONE && S.hover == null && !S.cursor && head.length) {
    const ohlcL = head[0] || [];
    const flowL = head[1] || [];
    head = [[...ohlcL.filter((seg) => (seg.pri || 1) < 3), ...flowL.slice(0, 4)]];
  }
  if (cfg('chart.showBottomInfo')) {
    for (const line of head) {
      const laid = fit(line);
      if (!laid) continue;
      /* The fade chip keeps the strikethrough fix - gridlines vanish under the glyphs - while
         letting the row melt into the chart instead of ending at a box edge. */
      legendChip(originX + 2, y - size - 2, size + 8, laid.w + 8);
      let x = originX + 6;
      for (const seg of laid.segs) {
        ctx.font = `${seg.w || 500} ${crispFont(size)}px ${PALETTE.uiNum}`;
        ctx.fillStyle = seg.c;
        ctx.fillText(seg.s, x, y);
        x += ctx.measureText(seg.s).width + 5;
      }
      y += size + 5;
    }
    y += 4;
  }

  /* The same size the head lines use. These two were frozen at 11px inside a function whose
     other rows already honour chart.topInfoFontSize, so raising it moved two thirds of the block
     and left the rest behind. */
  ctx.font = `500 ${crispFont(size)}px ${PALETTE.ui}`;
  /* One summary row stands in for the overlay rows on a phone. A tap on it is the expand
     toggle - the rows, gears and quick menus are all still there, one tap away, and the chart
     gets its corner back. */
  if (PHONE && legendItems.length) {
    const label = `${legendItems.length} overlay${legendItems.length === 1 ? '' : 's'}`;
    const w = 6 + 14 + ctx.measureText(label).width + 8;
    legendChip(originX + 2, y - 8, 20, w - 2);
    drawGear(originX + 12, y, 5, PALETTE.inkDim);
    ctx.fillStyle = PALETTE.inkDim;
    ctx.fillText(label, originX + 20, y + 4);
    legendHits.push({ x: originX + 2, y: y - 8, w: w + 4, h: 20, part: 'expand', key: '__expand' });
    y += 17;
  }
  for (const item of (PHONE && !legendOpen) ? [] : legendItems) {
    const hot = S.legendHover === item.dialog + item.label;
    const labelW = ctx.measureText(item.label).width;
    /* GEAR FIRST, ALWAYS - his words, and he is right: a control that only exists under the
       pointer is a control nobody discovers, and because it is always there the label never
       shifts. The gear is the door to the overlay's SETTINGS; the label opens its quick menu.
       Two hit regions on one row, because they answer two different questions. */
    /* A NOTE after the name, in quieter ink: what is true about this overlay right now, as
       against what it is called. Only the auto-markers carry one - "today is 46% recorded,
       profile withheld" - and it is not part of the row s name, so it does not follow the name
       into the quick menu s title. */
    /* P1#8: what DID move under the pointer is the second control - the EYE, a direct
       show/hide that used to live only inside the quick menu. The row keeps its permanent gear
       and its dim name; the eye appears beside the note on hover, and a full-row hit region
       keeps the row hot while the pointer travels to it. Rows are 18px now. */
    const noteW = item.note ? ctx.measureText(item.note).width : 0;
    const eyeW = hot && item.flag ? 16 : 0;
    const w = 6 + 14 + labelW + noteW + eyeW + 8;
    legendChip(originX + 2, y - 8, 18, 18 + labelW + noteW + eyeW);
    drawGear(originX + 12, y, 5, hot ? PALETTE.ink : PALETTE.inkDim);
    ctx.fillStyle = hot ? PALETTE.ink : PALETTE.inkDim;
    ctx.fillText(item.label, originX + 20, y + 4);
    if (item.note) {
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.fillText(item.note, originX + 20 + labelW, y + 4);
    }
    if (hot && item.flag) {
      drawLucide(ctx, 'eye', originX + 20 + labelW + noteW + 8, y, 12, PALETTE.inkDim);
      legendHits.push({ x: originX + 20 + labelW + noteW, y: y - 9, w: 18, h: 18, part: 'eye',
        flag: item.flag, key: item.dialog + item.label });
    }
    legendHits.push({ x: originX + 2, y: y - 8, w: 26, h: 20, part: 'gear',
      dialog: item.dialog, menu: item.menu, label: item.label, key: item.dialog + item.label });
    legendHits.push({ x: originX + 20, y: y - 8, w: labelW + 10, h: 20, part: 'label',
      dialog: item.dialog, menu: item.menu, label: item.label, key: item.dialog + item.label });
    /* The row itself is the hover region, pushed LAST so the gear/label/eye above are found
       first - this one only keeps the row warm while the pointer crosses its dead space. */
    legendHits.push({ x: originX + 2, y: y - 8, w: w + 4, h: 18, part: 'hover',
      key: item.dialog + item.label });
    y += 18;
  }

  /* Why the cell numbers are not there, said ON the chart.
   *
   * This explanation already existed and nobody could ever read it. It was written into the status
   * bar's `sbSource`, and that element lives in the SHELL document while the chart runs in its own
   * - so getElementById found nothing and the message was dropped, silently, every frame. The
   * result was a footprint mode that renders coloured cells and no digits with no stated reason,
   * which reads as broken rather than as too-short rows.
   *
   * ...and then the owner met it as a permanent amber nag ("why does it say that? remove
   * this") - so it says its piece ONCE: six seconds in quiet ink each time the reason changes,
   * then silence. P1#7 moved WHERE it lives: the bottom CENTRE of the plot, a ghost chip in the
   * corner the eye is not reading, instead of a fourth row in the legend column. Sentence case,
   * en dash. */
  if (chartNote && plotH > 0 && Date.now() - chartNoteAt < 6000) {
    ctx.font = `500 ${crispFont(size)}px ${PALETTE.ui}`;
    /* IT HAS TO FIT THE CANVAS IT IS DRAWN ON. A sentence measured for a desktop plot ran off the
       right edge of a phone mid-word, which is the exact texture people call generated: text that
       stops in the middle of a thought. Where the whole sentence does not fit, the clause before
       the dash - the actionable half - is drawn instead, and if even that does not fit, nothing
       is drawn: a truncated warning is worse than no warning.

       Into a LOCAL, never back into `chartNote`: that is module state read on the next frame
       too, so trimming it in place shortened the same message by four more characters every
       animation frame until it vanished a letter at a time. */
    const room = Math.max(40, (plotW || innerWidth) - 16);
    let note = chartNote;
    if (ctx.measureText(note).width > room) note = note.split(' — ')[0] || note;
    if (ctx.measureText(note).width > room) note = '';
    if (note) {
      const w = ctx.measureText(note).width;
      const nx = originX + plotW / 2;
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(nx - w / 2 - 8, plotH - 30, w + 16, 19);
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.textAlign = 'left';
      ctx.fillText(note, nx - w / 2, plotH - 17);
    }
  }
}

const legendHitAt = (x, y) => legendHits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) || null;

/* The TPO layer's own on-chart controls. It publishes its hit rectangles per frame rather than
   the chart guessing where they are, so moving the stepper is a change in ONE file. */
/* SEARCHED BACKWARDS, because the answer has to be the thing that is ON TOP.
 *
 * Profiles overlap - a busy session is drawn wider than the gap to the next one - and the layer
 * publishes them oldest first, in the order it paints them. Taking the first match therefore
 * returned whichever ancient session happened to be wide enough to reach under the cursor, so two
 * shift-clicks on two different profiles both resolved to the same one and merged nothing. The
 * last match is the last painted, which is the one the eye is on. The stepper is pushed after
 * every profile, so it still wins over all of them. */
function tpoHitAt(x, y) {
  if (!cfg('tpo.show') || !TPO.tpoControlHits) return null;
  const hits = TPO.tpoControlHits();
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  return null;
}

/* MERGED TPO PROFILES on the chart, reading the store the TPO Flow board writes.
 *
 * The gesture is the one every list in every application already uses: shift-click one profile,
 * shift-click another, and the sessions between them become one distribution. There is no header
 * row on a chart, so the profile itself is the target - the renderer publishes its rectangle the
 * same way it publishes the width stepper's.
 *
 * Kept per instrument and reloaded when the instrument changes, because a merge names sessions by
 * the millisecond they opened and that number means something different on every symbol. */
const TPO_MERGES = { list: [], sig: '', venue: null, symbol: null };
/* One report per session, not one per frame - see the catch it belongs to. */
let tpoThrew = false;

function syncTpoMerges() {
  if (TPO_MERGES.venue === S.venue && TPO_MERGES.symbol === S.symbol) return;
  TPO_MERGES.venue = S.venue;
  TPO_MERGES.symbol = S.symbol;
  TPO_MERGES.list = TPOM.loadMerges ? TPOM.loadMerges(S.venue, S.symbol) : [];
  TPO_MERGES.sig = TPOM.mergeSignature ? TPOM.mergeSignature(TPO_MERGES.list) : '';
  S.tpoPending = null;
}

function setTpoMerges(list) {
  TPO_MERGES.list = list;
  TPO_MERGES.sig = TPOM.mergeSignature ? TPOM.mergeSignature(list) : String(list.length);
  if (TPOM.saveMerges) TPOM.saveMerges(S.venue, S.symbol, list);
  chrome();
  schedule();
}

/** Shift-click on a profile: pick one, pick a second, or take a composite apart. */
function tpoSessionPress(hit) {
  if (!TPOM.toggleMerge) return;
  if (hit.merged) {
    setTpoMerges(TPOM.toggleMerge(TPO_MERGES.list, hit.key, hit.keyTo));
    S.tpoPending = null;
    return;
  }
  if (S.tpoPending != null && S.tpoPending !== hit.key) {
    setTpoMerges(TPOM.toggleMerge(TPO_MERGES.list, S.tpoPending, hit.key));
    S.tpoPending = null;
    return;
  }
  /* Clicking the pick again takes it back, so the gesture can be abandoned the way it was made. */
  S.tpoPending = S.tpoPending === hit.key ? null : hit.key;
  schedule();
}

/** Whether a conditional menu row has anything to act on. */
function menuCondition(name) {
  if (name === 'tpoMerges') return TPO_MERGES.list.length > 0;
  return true;
}

/** Act on a press inside a TPO control. Returns true when it consumed the press. */
function tpoControlAt(x, y, shift) {
  const h = tpoHitAt(x, y);
  if (!h) return false;
  if (h.act === 'session') {
    /* A plain click on a profile is a click on the CHART - panning, the crosshair, a drawing
       tool. Only the modified one is a merge, or the profile would swallow every press inside
       the largest object on the pane.
       And only while the CURSOR is the active tool: shift-click already means "keep this drawing
       tool armed" when one is, and a profile is large enough to have stolen most of the presses
       anyone drawing over it would make. */
    if (!shift || Tools.active() !== 'cursor') return false;
    tpoSessionPress(h);
    return true;
  }
  const now = cfg('tpoSet.widthMultiplier');
  const next = h.act === 'widthReset' ? 1
    : TPO.stepWidth ? TPO.stepWidth(now, h.act === 'widthUp' ? 1 : -1)
      : now;
  if (next !== now) {
    setV(S.settings, 'tpoSet.widthMultiplier', next);
    saveSettings(S.settings);
    schedule();
  }
  return true;
}


/* The reference's own tooltip wording, with OUR keys in the badge. The wheel-mode button's title
 * is dynamic - it states what the wheel WILL do right now, which is the whole reason to hover it. */
/* THE NAVIGATION CLUSTER.
 *
 * Two things were wrong with it and they are different kinds of wrong.
 *
 * The icons did not say what the buttons did. A bare plus and a bare minus are the glyphs a tab
 * strip uses for "add" and "remove", not for zoom; the wheel-mode cycle wore a CROSSHAIR, which
 * in a charting tool means the crosshair; and "reset" wore a maximise box, which everywhere else
 * means full screen. These are magnifiers, a mouse and a focus reticle now - the icons the rest
 * of the industry uses for exactly these actions, because a navigation control someone has to
 * learn is a navigation control they will not press.
 *
 * And two of the four things a chart's navigation is FOR were missing: there was no way to scroll
 * left or right without dragging. Those are the first two buttons in every other tool's cluster.
 *
 * Titles are full sentences rather than labels, because these live in a tooltip and there is room
 * to say what will happen. */
const NAV = [
  { id: 'scrollLeft', title: 'Scroll back in time' },
  { id: 'scrollRight', title: 'Scroll forward in time' },
  { id: 'zoomOut', key: '-', title: 'Zoom out - more bars, narrower' },
  { id: 'zoomIn', key: '+', title: 'Zoom in - fewer bars, wider' },
  { id: 'deep', title: 'Deep zoom - keep zooming out past the usual limit: bars shrink and the price range stretches to fit the whole loaded history' },
  { id: 'auto', key: 'X', title: 'Auto price scale - keep every bar in view' },
  { id: 'lock', key: 'C', title: 'Lock the last candle to the right edge' },
  { id: 'mode', key: 'V', title: 'Mouse wheel mode' },
  { id: 'reset', key: 'Z', title: 'Reset the view - default zoom, auto scale, back to the live edge' },
];
const WHEEL_MODES = ['Zoom both axis', 'Zoom time axis', 'Pan chart left-right'];
const wheelModeTitle = () => {
  const m = cfg('grid.wheelMode');
  return m === 'Pan chart left-right' ? 'Mouse wheel will pan chart left-right'
    : m === 'Zoom both axis' ? 'Mouse wheel will zoom both axis'
      : 'Mouse wheel will zoom time axis';
};


/* What a TOUCH device is offered.
 *
 * Three of the six have a gesture that already does the job better, and one of them cannot work
 * at all: zoom in and zoom out are what pinch is for, and "scroll mode: zoom / pan" configures the
 * MOUSE WHEEL, on a device with no wheel. Six icons stacked down the right edge of a phone, two of
 * them redundant and one inert, is most of what made that column read as clutter over the chart.
 *
 * Reset, auto-scale and lock-to-last stay: there is no gesture for any of them. */
const TOUCH_NAV = new Set(['reset', 'auto', 'lock', 'scrollLeft', 'scrollRight']);

/** The strip, plus the replay controls when a replay is running. */
const navItems = () => {
  const base = COARSE ? NAV.filter((n) => TOUCH_NAV.has(n.id)) : NAV;
  /* The transport bar is replay's ONE control surface; the corner cluster no longer grows a
     second set of play/step/speed glyphs. Two play buttons with different rules was how
     "I paused it and it came back fast" happened. */
  return base;
};

function navActive(id) {
  if (id === 'rPlay') return Replay.isPlaying();
  if (id === 'auto') return !S.vp.manualScale;
  if (id === 'lock') return S.vp.right == null;
  if (id === 'deep') return !!cfg('grid.deepZoom');
  // the wheel-mode button is a cycle, not a latch: its state lives in the tooltip
  return false;
}


/* Nav strip icons, from the shared Lucide set. These were hand-drawn corner brackets and
 * arrows; two icon sets in one window is what makes a toolbar look assembled rather than
 * designed. */
const NAV_ICON = {
  scrollLeft: 'scrollLeft',
  scrollRight: 'scrollRight',
  zoomOut: 'zoomOutIcon',
  zoomIn: 'zoomIn',
  deep: 'deepZoom',
  auto: 'fitHeight',
  lock: 'toEnd',
  mode: 'mouse',
  reset: 'resetView',
  /* The replay transport owns its own bar now, but these ids can still reach the strip through
     navItems, and a missing entry falls back to a crosshair - which is how a set of buttons ends
     up all wearing the same glyph. */
  rBack: 'undo', rPlay: 'play', rStep: 'redo', rSpeed: 'clock', rExit: 'x',
};



/* drawNavStrip lived here. The viewport controls are DOM buttons in the tab strip now, so the
 * canvas no longer paints them and no longer needs a hit table in chart coordinates for them. */

/** The bars area, as the last frame drew it. Before the first draw there are no gutters yet. */
/* An overlay that throws must not take the chart down - but it must not disappear in silence
 * either. TPO was dead for a day behind `catch { /* optional *\/ }`: a ReferenceError every frame,
 * a pane that simply was not there, and nothing anywhere to say so. Reported ONCE per overlay per
 * session, into the info row and the console, so a broken indicator announces itself the first
 * time it fails and never spams the frame loop. */
const overlayFailed = new Set();
function overlayError(name, e) {
  if (overlayFailed.has(name)) return;
  overlayFailed.add(name);
  console.error(`${name} failed to draw:`, e);
  infoErr(`${name} failed to draw: ${e && e.message ? e.message : e}`);
}

/* When each live stream last delivered anything.
 *
 * A trading tool showing yesterday's book as though it were current is worse than one showing
 * nothing: the numbers look right, they update never, and there is no way to tell from the pixels.
 * The sockets reconnect with backoff, so a drop is invisible for up to thirty seconds - which is a
 * very long time to be reading a dead ladder. The client already knows the answer; it just was not
 * asking. */
const feedAt = { trades: 0, book: 0 };

/* How long each stream may go quiet before it is not live any more. BTC trades continuously, so
 * twenty seconds of silence is a broken connection rather than a quiet market. The book re-emits
 * five times a second whatever happens, so five seconds is already an age. */
/* A QUIET MARKET IS NOT A DEAD FEED.
 *
 * This was twenty seconds without a trade, which on an inverse contract at four in the morning is
 * an ordinary gap - so the chart shouted NOT LIVE in red across a perfectly healthy connection.
 * A warning that fires when nothing is wrong is worse than no warning: it trains people to ignore
 * the one time it matters.
 *
 * What "live" actually means is that the socket is up, and the client already knows that. The
 * trade clock stays as a SECOND signal at two minutes, for the case where the connection claims
 * to be open and no data is arriving - which is a real failure and looks like nothing else. */
const FEED_LIMIT = { trades: 120_000, book: 30_000 };

function staleFeeds() {
  const now = Date.now();
  const out = [];
  if (cfg('data.live') && !S.live) out.push('tape disconnected');
  else if (cfg('data.live') && feedAt.trades && now - feedAt.trades > FEED_LIMIT.trades) {
    out.push(`tape silent ${Math.round((now - feedAt.trades) / 1000)}s`);
  }
  if (S.book && feedAt.book && now - feedAt.book > FEED_LIMIT.book) {
    out.push(`book ${Math.round((now - feedAt.book) / 1000)}s`);
  }
  return out;
}

function plotGeom() {
  return S.plot || { left: 0, width: Math.max(1, cv.clientWidth - axisWidth()) };
}


/* The nav buttons zoom the price window WITH the bars when the scale is manual - the same
   microscope lockstep the wheel follows, centred so the middle of the view stays in the
   middle. With the auto-fit latched the refit owns the vertical and there is nothing to do.
   `f` arrives as the EFFECTIVE time factor (countAfter/countBefore), so a press that landed
   on the zoom ceiling moves the price by exactly nothing - same rule as the wheel. */
function zoomPrice(f, frac = 0.5) {
  if (!S.vp.manualScale || !Number.isFinite(f) || Math.abs(f - 1) < 1e-9) return;
  const span = S.vp.priceHi - S.vp.priceLo;
  if (span <= 0) return;
  const anchorPrice = S.vp.priceLo + frac * span;
  S.vp.priceLo = anchorPrice - (anchorPrice - S.vp.priceLo) * f;
  S.vp.priceHi = anchorPrice + (S.vp.priceHi - anchorPrice) * f;
}

function navAction(id) {
  if (id === 'rPlay') return api.action('replayPlay');
  if (id === 'rStep') return api.action('replayStep');
  if (id === 'rBack') return api.action('replayBack');
  if (id === 'rSpeed') return api.action('replaySpeed');
  if (id === 'rExit') return api.action('replayExit');
  /* RESET IS A VIEW OPERATION, and it used to refetch the data.
   *
   * Pressing a button called "reset chart scale" made the chart blank, fade and reload from the
   * archive - a network round trip, a loading state and a second of dead chart to undo a zoom
   * that lives entirely in four numbers on the client. Reloading the DATA is its own action and
   * it already has its own door, in the right-click menu. This one now does what it says and
   * does it in a frame. */
  if (id === 'reset') {
    navGlide(S.bars.length, () => {
      resetZoom(S.vp);
      S.vp.manualScale = false;
      S.autofit = true;
      setRight(null, 'nav-reset');
    });
    chrome();
    return;
  }
  /* A fifth of the visible window per press: enough to feel like travel, small enough that the
     bar under the cursor is still findable afterwards - and it TRAVELS, rather than cutting.
     See the glide note in viewport.js: the camera eases, the data never does. */
  if (id === 'scrollLeft' || id === 'scrollRight') {
    const bars = Replay.visible(S.bars);
    const stepBars = Math.max(1, Math.round(S.vp.count * 0.2));
    navGlide(bars.length, () => { pan(S.vp, bars.length, id === 'scrollLeft' ? -stepBars : stepBars); syncFollow(); });
    chrome();
    return;
  }
  /* Both latches are TOGGLES. 'lock' could only latch - pressing it again re-latched, so once
     on it could never be turned off, and from history it "took me to the right side" with no
     way back: the two halves of the report. Unlatching pins the right edge exactly where it
     is, so nothing moves; only the following stops. */
  if (id === 'auto') { S.vp.manualScale = !S.vp.manualScale; }
  else if (id === 'lock') { setRight(S.vp.right == null ? S.bars.length - 1 : null, 'nav-lock'); }
  else if (id === 'mode') {
    /* The [C] cycle: both axis -> time axis -> pan, and back around. The tooltip re-renders with
       the strip, so the next hover states what the wheel now does. */
    const cur = WHEEL_MODES.indexOf(cfg('grid.wheelMode'));
    setV(S.settings, 'grid.wheelMode', WHEEL_MODES[(cur + 1) % WHEEL_MODES.length]);
    saveSettings(S.settings);
    chrome();
  } else if (id === 'deep') {
    /* A LATCH WITH ONE JOB: lift the zoom-out ceiling. On, the wheel and the zoom-out button
       keep widening the view past the 1,500-bar cap until the whole loaded window is on screen
       - the reference's far-out. Price follows too: a manual scale would freeze the range and
       turn "smaller but taller" into "smaller and clipped", so deep zoom hands the price axis
       back to auto. Off, the ordinary ceiling clamps the view back in one step - the same wall
       as before, restored, not a new rule to learn. */
    const on = !cfg('grid.deepZoom');
    setV(S.settings, 'grid.deepZoom', on);
    saveSettings(S.settings);
    S.vp.deepZoom = on;
    if (on) { S.vp.manualScale = false; S.autofit = true; }
    else S.vp.count = Math.min(S.vp.count, maxCount(S.vp));
  } else if (id === 'zoomIn') { navGlide(S.bars.length, () => { const c0 = S.vp.count; zoom(S.vp, S.bars.length, 1 / 1.35, 1); zoomPrice(S.vp.count / c0); }); }
  else if (id === 'zoomOut') { navGlide(S.bars.length, () => { const c0 = S.vp.count; zoom(S.vp, S.bars.length, 1.35, 1); zoomPrice(S.vp.count / c0); }); }
  chrome(); // the latches just changed state, and a toggle that does not repaint reads as stuck
  draw();
}

/* Run a viewport action, then replay the distance it covered as a camera move.
 *
 * The action decides the destination exactly as it did before - same function, same clamping - so
 * a glide can never land somewhere the instant version would not have. If the view did not
 * actually move, or the reader has asked for reduced motion, this draws once and is done. */
function navGlide(total, apply) {
  const from = { right: S.vp.right, count: S.vp.count };
  apply();
  if (!glideViewport(S.vp, from, total, draw)) draw();
}

function paneHitAt(x, y) {
  // icons take precedence over the resize strip they sit inside
  for (const h of paneHits) {
    if (h.type !== 'resize' && x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  for (const h of paneHits) {
    if (h.type === 'resize' && x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  return null;
}

/* The previous frame's viewport, so a frame can tell whether the view moved into it. */
let lastVpSig = '';
/* And the previous frame's BAR AREA, so a frame can tell whether the pane changed size under it.
   Zero until the first frame has measured one - there is nothing to hold a width against before
   that, and inventing a previous width would re-zoom every load. */
let lastBarsW = 0;

function draw() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (!W || !H) return;
  const backW = Math.round(W * dpr);
  const backH = Math.round(H * dpr);
  if (cv.width !== backW || cv.height !== backH) {
    cv.width = backW;
    cv.height = backH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, W, H);

  /* Canvas text state is GLOBAL and survives between frames. One renderer left textBaseline on
     'top' at the end of a frame and the marker labels of the NEXT frame drew below their boxes -
     visible only from the second frame on, which is why every still shot of the first paint looked
     right. Each frame starts from a known state; a renderer that wants something else sets it. */
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  frames++;
  const nowMs = performance.now();
  if (nowMs - lastFpsAt >= 1000) {
    fps = Math.round((frames * 1000) / (nowMs - lastFpsAt));
    frames = 0;
    lastFpsAt = nowMs;
    renderStatus({ fps, bars: S.bars.length || '--', lat: S.live ? 'live' : 'idle' }, chromeApi);
    toShell({
      t: 'stats',
      fps,
      bars: S.bars.length || '--',
      lat: S.live ? 'live' : 'idle',
      venues: chromeApi.venues(),
    });
    toShell({ t: 'status', fields: statusFields() });
  }

  const AXIS_W = axisWidth();
  const plotW = W - AXIS_W;
  const L = layout(H);
  /* Probe hook, the __vp family: pane rects for the verification probes, which otherwise have no
     way to find a pane header's screen position on the canvas. One closure per frame, read only. */
  globalThis.__panes = () => ({ list: L.list, timeY: L.timeY, axisW: AXIS_W, plotW });
  globalThis.__hit = (x, y) => paneHitAt(x, y);
  /* The + hit box belongs to this frame's crosshair tag; the tag sets it if it draws. */
  cursorPlusHit = null;
  globalThis.__plusHit = () => cursorPlusHit; // probe read: where the alert seed listens

  /* Replay withholds the future rather than dimming it: a dimmed bar still shows where price
   * went, which defeats the exercise. Applied once, HERE, upstream of the viewport - so the price
   * scale, the bar width, the live-edge test and every indicator downstream all inherit it
   * without any of them needing to know replay exists. */
  const SRC = Replay.visible(S.bars);
  // what every memo below is keyed on: the loaded window, plus how much of it replay is revealing
  const barsId = `${S.barsSeq}:${SRC.length}`;

  if (!SRC.length) {
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `12px ${PALETTE.mono}`;
    ctx.textAlign = 'left';
    ctx.fillText(S.err || (S.loading ? 'loading…' : 'no data for this day'), 16, 30);
    return;
  }

  const view = slice(S.vp, SRC);
  /* Scrolled far enough into the future, the visible slice is EMPTY - and that is a legal view,
   * not an error: blank space to the right of the last bar is exactly what was asked for. Much of
   * what follows indexes bars[bars.length - 1] unguarded, so rather than sprinkle checks through
   * every overlay, the last real bar is kept on screen when the slice would otherwise be empty.
   * The chart keeps its axes, its drawings and its scale, and the price simply sits at the far
   * left where it belongs. */
  const bars = view.bars.length ? view.bars : SRC.slice(-1);
  /* WHICH DAYS ARE ON SCREEN. Published from here because this is the only place that knows, and
     read by the big-trade loader: pan onto a day whose archive has not been fetched and it goes
     and fetches it, rather than the chart quietly showing an empty day. */
  if (bars.length) {
    const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
    const key = `${S.venue}|${S.symbol}|${dayOf(bars[0].timeStart)}|${dayOf(bars[bars.length - 1].timeStart)}`;
    if (key !== S.visDaysKey) {
      S.visDaysKey = key;
      /* The last bar's START is not the last moment on screen: on a month chart it is the first of
         the month, so "the days on screen" walked back from four weeks ago and loaded four days
         nobody was looking at. The window ends where the last bar ends, or now, whichever is
         sooner. */
      S.visSpan = {
        from: bars[0].timeStart,
        /* tfMinutes(), not the geometry's tfMs: that constant is declared further down this
           function and reading it here is a temporal dead zone - the gate catches it, and the
           cost of the second call once per view change is nothing. */
        to: Math.min(Date.now(), bars[bars.length - 1].timeStart + tfMinutes() * 60_000),
      };
      // out of the frame: a fetch started inside draw() would run while the canvas is half painted
      setTimeout(() => { loadBigTrades(); }, 0);
    }
  }
  /* Remember the time under the right edge, every frame. This is what makes the position immune
   * to the bars array being replaced underneath it - by history loads, live bars, or reloads. */
  if (S.vp.right != null && bars.length) {
    S.vp.rightTs = bars[bars.length - 1].timeStart;
    S.vp.rightFrac = S.vp.right - view.to;
  } else {
    S.vp.rightTs = null;
    S.vp.rightFrac = 0;
  }
  /* Auto-scale re-fits to the visible bars - but NOT while a gesture is in flight.
   *
   * Re-fitting every frame means dragging sideways also moves the chart vertically, because the
   * visible extremes change with every pixel of pan and the scale snaps to them sixty times a
   * second. Releasing then triggers a history extension, the visible set changes again, and the
   * scale jumps once more. That is the screen "resetting" mid-drag and again on release.
   *
   * Freezing during the gesture is what makes a drag feel like moving a sheet of paper rather than
   * arguing with the chart: the scale is what it was when the hand went down, and catches up once
   * the hand comes off. */
  /* Auto-scale tracks CONTINUOUSLY, which is what every charting tool does.
   *
   * An earlier attempt froze it during a gesture to stop the chart drifting vertically while
   * panning sideways. That was worse: the scale then snapped the instant the button came up,
   * which is a jump at exactly the moment the hand expects the chart to be still. Continuous
   * fitting moves gradually and reads as the scale following the data, because it is. */
  /* The auto-scale fits EVERYTHING visible, unconditionally - the reference's behaviour, and the
   * end of a long argument with ourselves. The cap that kept cluster rows text-height began as
   * "crop the padding", grew a data-overflow escape hatch, and still hid up to half the range
   * whenever the last close sat near one extreme of the window - four panes on a laptop and the
   * morning was simply below the fold, with the cap recentring the view on the close.
   *
   * The right trade is the one the renderer already makes, in order, as the rows shrink: the
   * numbers go first (drawClusterText's own threshold), the cells go next (minClusterPx drops the
   * clusters to candles, and the status bar says the rows got too small), and the candles never
   * go. Readability degrades; the data does not. First open stays readable because the INITIAL
   * zoom picks a bar count sized for text-height rows - a decision about count, not about
   * cropping the price axis. */
  /* The gap-aware fit is for TIME bars only: a Range or Renko bar legitimately spans a quiet
     hour, and skipping the bar after every lull would scale the chart to nothing. */
  fitPrice(S.vp, bars, cfg('chart.tickSize'), cfg('chart.yPaddingAutoScale'), 0,
    cfg('chart.barType') === 'Time' ? Math.round(tfMinutes() * 60_000) : 0);

  /* ---- with the liquidation map on, open the axis out to the LADDER ----
   *
   * fitPrice pins the axis to the candles, which is a couple of per cent of price; the ladder runs
   * tens of per cent either way. Without this the overlay is on, correct, and shows nothing but
   * its two off-screen totals - which is exactly how it behaved. See LiqMap.bandOf for the rest of
   * the argument. Guarded on manualScale like every other automatic fit, so dragging the axis
   * takes it back. */
  if (cfg('liqmap.show') && cfg('liqmap.fitAxis') && !S.vp.manualScale && bars.length) {
    let cLo = Infinity;
    let cHi = -Infinity;
    for (const b of bars) { if (b.low < cLo) cLo = b.low; if (b.high > cHi) cHi = b.high; }
    const band = LiqMap.bandOf(cLo, cHi, cfg('liqmap.reachPct') / 100);
    if (band) { S.vp.priceLo = band[0]; S.vp.priceHi = band[1]; }
  }

  // the right-hand profile gets its own gutter; bars must not be drawn underneath it
  /* THE PROFILE GUTTER IS A SHARE OF THE PLOT, and on a phone a share is the wrong unit. Eighteen
     per cent of 1400 points is a readable histogram; eighteen per cent of a 330pt phone plot is
     sixty points of near-empty column taking a fifth of the chart, which is what the right-hand
     dead zone on the phone build was. Capped at a third of the desktop's pixel budget - still a
     profile, no longer a margin. */
  const profWant = cfg('profile.show') ? Math.round((cfg('profile.widthPct') / 100) * plotW) : 0;
  const profW = PHONE ? Math.min(profWant, 34) : profWant;
  /* CPR is its own column, in pixels rather than a percentage, because it is an indicator with a
     fixed width rather than a share of the chart. */
  /* A SHOWN COLUMN IS NEVER INVISIBLE. The seam drag stores whatever width the hand left - drag
     it to the wall and the column stays on at two pixels, which reads as gone (owner: "cpl is
     not even there"). The floor is the smallest width that still draws a readable ladder. */
  const colFloor = 56;
  const cprW = cfg('cprSettings.show') && CPR.drawCpr
    ? Math.max(colFloor, Math.min(Math.round(plotW * 0.4), cfg('cprDisplay.width')))
    : 0;
  /* CPL takes its column off the LEFT, so the bars start after it. The share cap matches the
     CPR's - the owner called the two columns adjusting differently, and a 35-vs-40 percent
     ceiling was exactly that: the CPL stopped growing before the CPR did. */
  const cplW = cfg('cpl.show') && CPR.drawCpr
    ? Math.max(colFloor, Math.min(Math.round(plotW * 0.4), cfg('cpl.width')))
    : 0;
  /* Breathing room after the newest bar while the chart is pinned to the live edge, so the forming
   * candle is not welded to the price axis. Taken off the bar area rather than the plot, which
   * keeps the axis and every overlay in place. */
  const atLiveEdge = S.vp.right == null || S.vp.right >= SRC.length - 1.001;
  /* Sixty points of breathing room is four per cent of a desktop plot and EIGHTEEN of a phone's,
     which is what the empty right-hand fifth of the phone chart was: not a profile, not a gutter,
     just padding sized for a monitor. On a phone the same idea is expressed as a share. */
  const edgeWant = cfg('chart.lastCandlePaddingRight');
  /* THE LIVE FLOW GETS A LANE, and it is this one.
   *
   * The flow is a queue, not a clock: a print's x is how long ago it arrived, not when it
   * happened. Drawn over the candles that is a lie the marks cannot own up to - a bubble sitting
   * over 17:30 reads as a trade at 17:30 - and it is what "they go all over the chart" was. So
   * when the flow is on and asked to stay off the candles, the breathing room after the newest
   * bar grows to hold it, and the flow is clipped to exactly that space. */
  const flowLane = cfg('btLive.show') && cfg('btFlow.keepOffCandles') && !Replay.isOn()
    ? Math.min(plotW * 0.18, cfg('btFlow.drawWindowWidth'))
    : 0;
  const edgePad = atLiveEdge
    ? Math.max(Math.min(edgeWant, plotW * (PHONE ? 0.06 : 0.4)), flowLane)
    : 0;
  /* OVERLAY COLUMNS (owner: "adjust cpr... without it moving the chart - it should be able to
     move cpr without it moving the chart"): the CPL and CPR widths take NOTHING from the bar
     budget. The candles own [0, plotW) and the columns are overlays pinned to the walls on top
     of them - resizing a column slides the column, never rescales or shifts the chart. The
     composite profile stays a real reserved column and edgePad keeps the newest candle clear
     of it. */
  const barsW = plotW - profW - edgePad;
  /* THE PANE CHANGED SIZE, SO THE VIEW HOLDS ITS BAR WIDTH AND CHANGES ITS COUNT.
   *
   * Not a zoom: nothing was asked for. A window resize, a split divider dragged, a side column
   * opened, a phone turned over - the room changed, and the bars stay the size they were while
   * the new room fills with more history. Holding the COUNT instead is what made the chart
   * stretch like a rubber sheet when its edge was dragged. See holdBarWidth().
   *
   * Measured against the BAR AREA rather than the plot, because that is the width a bar is
   * actually divided out of - the gutters either side of it are not part of the division. */
  if (holdBarWidth(S.vp, lastBarsW, barsW, SRC.length)) commitViewSoon();
  lastBarsW = barsW;
  const bw = barWidth(S.vp, barsW, SRC.length);
  const gap = bw > 6 ? Math.min(6, bw * 0.16) : 0;
  const cw = Math.max(1, bw - gap);
  const tick = cfg('chart.tickSize');
  const yOf = (p) => L.price.h - ((p - S.vp.priceLo) / (S.vp.priceHi - S.vp.priceLo)) * L.price.h;
  /* The fractional part of the pan position. range() rounds vp.right to decide WHICH bars are on
     screen; without carrying the remainder into x, dragging moves in whole-bar steps - the
     "squares" feel. When the round flips to the next bar, the one-bar index shift and the sign
     flip of this remainder cancel exactly, so motion stays pixel-continuous across the boundary. */
  const panFrac = S.vp.right == null ? 0 : S.vp.right - Math.round(S.vp.right);
  const panOff = panFrac * bw;
  const barX = (i) => i * bw + bw / 2 - panOff;
  /* Place a timestamp on the x axis: find its bar, then interpolate inside it. Trades land
     between bar boundaries, and rounding them to the bar centre would stack every print of a
     minute into one column. */
  const tfMs = Math.round(tfMinutes() * 60_000);
  /* A bucket the server cuts by CALENDAR - a month, a session - has no fixed length, so nothing
     downstream may measure one against the timeframe's minutes. */
  const calendarSpan = !!SPAN_OF_TF[cfg('chart.timeframe')];
  const xOfTime = (ms) => {
    if (!bars.length) return NaN;
    // Outside the visible window is NOT x=0. Clamping instead of rejecting stacks every earlier
    // print of the day against the left edge, which reads as a cluster that never happened.
    if (ms < bars[0].timeStart || ms >= bars[bars.length - 1].timeStart + tfMs) return NaN;
    let lo = 0;
    let hi = bars.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (bars[m].timeStart <= ms) lo = m;
      else hi = m - 1;
    }
    const frac = Math.max(0, Math.min(1, (ms - bars[lo].timeStart) / tfMs));
    /* NO CPL TERM, same as every mapper below: the columns are OVERLAYS. A cplW offset here
       moved the ENTIRE chart - candles, prints, markers - every time the left column was
       resized, while the CPR (whose width never entered this math) slid as an overlay. The
       candles span [0, barsW); the CPL simply covers the leftmost ones. */
    return lo * bw + frac * bw - panOff;
  };
  /* WHERE AN EVENT GOES, as opposed to where a time goes.
   *
   * Same map, one refusal added: a timestamp that lands in a HOLE in the data has no x at all.
   * xOfTime clamps such a stamp into the last bar before the hole, which is right for a level
   * line - it has to leave the pane somewhere - and wrong for a print, because it asserts that a
   * $2M order happened at 23:05 when it happened during an outage the archive never recorded. A
   * seam then collects every print of that outage into one column that never occurred, which is
   * exactly what a chart of forced closes must never draw. */
  const xOfPrint = (ms) => {
    if (!bars.length) return NaN;
    if (ms < bars[0].timeStart || ms >= bars[bars.length - 1].timeStart + tfMs) return NaN;
    let lo = 0;
    let hi = bars.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (bars[m].timeStart <= ms) lo = m;
      else hi = m - 1;
    }
    /* HOW LONG THIS BAR ACTUALLY IS, which is not always the timeframe.
     *
     * A month bucket is 28 to 31 days and the timeframe says 30, so a print on the 31st fell past
     * `start + tfMs` and vanished; a session bucket is whatever the session is. So a bar's span is
     * the distance to the NEXT bar - except across a hole, where the next bar is many periods away
     * and the space between them is not part of either. Then the bar is one period long and the
     * hole belongs to nobody, which is the case this function exists for. */
    const nextStart = bars[lo + 1] ? bars[lo + 1].timeStart : bars[lo].timeStart + tfMs;
    const gap = nextStart - bars[lo].timeStart;
    const span = calendarSpan ? gap : (gap > tfMs * 1.5 ? tfMs : gap);
    const into = ms - bars[lo].timeStart;
    if (into >= span) return NaN;   // between two bars that are not neighbours in time
    return lo * bw + (into / span) * bw - panOff;
  };
  /* `left` is where the BARS start - x=0, the plot's left edge; the CPL column overlays it. */
  /* The renderers snap to DEVICE pixels, and they have to agree with the backing store about what
     one is - the canvas is sized at min(2, devicePixelRatio), so that is the number they get
     rather than the raw ratio. */
  /* AND THEY SNAP HORIZONTALLY ONLY WHEN THE VIEW IS STILL.
   *
   * Sub-pixel horizontal position is what makes a drag look continuous: quantise it and the bars
   * advance in visible steps, which is the choppy-squares pan this renderer was written to avoid.
   * At REST that argument buys nothing and costs everything - every cell edge and every digit in
   * the footprint sits on a fraction of a pixel, and the whole ladder is drawn one notch softer
   * than the screen can render it.
   *
   * So: fractional while it moves, on the grid the moment it stops. The frames either side of
   * that differ by at most one device pixel, which is below the threshold of anything a person
   * can see, and the resting state - which is what a chart spends its life in, and the state
   * every screenshot is taken in - comes out sharp. */
  const vpSig = `${S.vp.right}|${S.vp.count}|${S.vp.priceLo}|${S.vp.priceHi}|${plotW}|${L.price.h}`;
  const still = vpSig === lastVpSig;
  lastVpSig = vpSig;
  /* THE LIVE FLOW'S LANE, in absolute plot coordinates.
   *
   * The empty space is not beside the last candle - it sits between the composite profile and
   * the CPR column, because that is the order the columns are laid out in: candles, profile,
   * the breathing lane, and CPR parked against the right wall. A flow clipped to the bar area
   * therefore had two pixels to live in and drew nothing at all. */
  const flowLo = barsW + profW;
  /* ONE FRAME, ONE LIST OF LABEL BOXES.
   *
   * Each overlay used to declutter against its OWN captions and nothing else, so a level tag and
   * a big-trade caption at the same height printed straight through one another - two boxes, four
   * lines of text, one unreadable stack. Whoever draws first reserves its rectangles here and
   * whoever draws later steps around them. Rebuilt every frame, because a stale reservation is a
   * caption that silently stops appearing. */
  const reserved = [];
  /* And what is UNDER the cursor: every mark drawn this frame, with the print behind it. Collected
     by the renderers rather than recomputed here, so the readout can never disagree with the
     circle about where the circle is. */
  const markHits = [];
  /* Cleared every frame: the liquidation layer fills it while it draws, and a key left over from
     the frame before is a legend for an overlay that has since been switched off. */
  S.rektSizeKey = null;
  const geomBase = { plotW, barsW, left: 0, yOf, barX, barW: bw, tick, clipTop: 0, clipBottom: L.price.h, xOfTime, xOfPrint, flowLo, flowHi: plotW - cprW, reserved, hits: markHits, dpr: Math.min(2, devicePixelRatio || 1), crisp: still };

  /* The bars occupy [0, barsW): the columns are overlays on top of them now, so every hit
     test, drag and zoom measures the full bar area. Published here rather than recomputed
     there, so the two can never drift again. */
  S.plot = { left: 0, width: barsW, h: L.price.h };
  S.colEdges = {
    cpl: cplW > 0 ? cplW : null,
    cpr: cprW > 0 ? plotW - cprW : null,
    plotW,
  };
  window.__colEdges = S.colEdges; // diagnostic: cheap, read-only, useful in the field

  /* THE FOOTPRINT'S DENSITY, AND THEREFORE WHERE A BAR IS, decided here rather than beside the
   * cluster pass that used to own it. The x-grid, the time axis and the panes all have to place
   * a bar, and two of the three run before that pass - so with the anchor derived down there the
   * gridline under a footprint candle was drawn half a slot away from it. Nothing here reads
   * anything the pass sets; it is pure arithmetic over the viewport, the tick and the layout. */
  const dense = cfg('chart.fastMode') && bw < cfg('chart.fastModeRatio');
  /* Is a footprint ladder actually being drawn? Void means candles only. */
  const clusterOn = cfg('chart.clusterMode') !== 'Void';
  const cellH = (tick / (S.vp.priceHi - S.vp.priceLo)) * L.price.h;
  /* ---- ROWS MERGE RATHER THAN VANISH ----
   *
   * How many ticks are drawn as one row, so that a row still clears the floor at this zoom. One
   * on any view where a tick is already tall enough, which is every view the chart is read at
   * closely - so the ordinary case is bit-for-bit what it was.
   *
   * See mergeCells() in draw.js for the three rules that keep this honest; the short version is
   * that it sums, it never invents, and the cell TEXT is never merged. */
  /* NUMBERS NEVER MERGE, structurally rather than by luck. A row tall enough to print into is
     already tall enough to see, so the two conditions cannot both want to be true - but the
     text floor is a setting, and someone who lowers it is entitled to keep their numbers rather
     than have the rows silently coarsen underneath them. */
  const clusterTextOn = cfg('chart.textMode') !== 'None' && !dense
    && cellH >= cfg('chart.minClusterHeightForText');
  /* UNLESS ASKED. His words: "I want to be able to see them when I'm kinda zoomed out - I can
     only see the colours of the bars."
     
     A one-tick row cannot carry a digit below about seven pixels, and on a one-minute chart that
     is reached at forty-odd bars - which is not zoomed out, it is zoomed in. No font floor fixes
     that; the row itself is too short. The only thing that makes a number fit is a TALLER ROW,
     which is what merging already builds for the fills, and what the tick multiplier does by
     hand on every footprint tool including the reference.
     
     So this is a switch, and it is off by default. On, the merge targets the TEXT floor rather
     than the ink floor, and the figure printed is the sum over the ticks in that row - the same
     figure the reference prints with its tick set to the same band. The row height is stated in
     the toolbar and in the status bar whenever it is not one tick, which is the whole reason a
     merged number is honest rather than a silent re-aggregation: see project_delta_cluster_parity
     - two charts reading "1" and meaning different bands is exactly the bug this guards. */
  const mergeText = cfg('chart.clusterMergeText') && cfg('chart.textMode') !== 'None' && !dense;
  const mergeK = clusterOn && cfg('chart.clusterAutoMerge') && (mergeText || !clusterTextOn)
    ? mergeFactor(cellH, mergeText
      ? Math.max(cfg('chart.minClusterPx'), cfg('chart.clusterMergePx'), cfg('chart.minClusterHeightForText'))
      : Math.max(cfg('chart.minClusterPx'), cfg('chart.clusterMergePx')))
    : 1;
  const clusTick = tick * mergeK;
  const clusCellH = cellH * mergeK;
  /* THE FAR VIEW IS PLAIN CANDLES (owner, 2026-10-02, overriding 21w for the deep case: "when
     I zoom out enough the clusters should disappear and it only shows plain Japanese candles").
     The merge rungs hold the drawn row at the readability floor for a long way out, but the
     rungs END - capped at 100 ticks a row - and past that cap the ladder is a solid smear with
     no numbers on it. THAT is where every cluster mode now drops to plain candles: when the
     merged row can no longer reach the floor the merge was targeting (the text floor when
     merged numbers are on, the ink floor otherwise), or the bars are slivers. Mid-distance the
     ladder holds exactly as 21w shipped it - the drop is at the deep end only, and there it is
     a candle chart, not a coloured wall. */
  const clusFloor = mergeText
    ? Math.max(cfg('chart.minClusterPx'), cfg('chart.clusterMergePx'), cfg('chart.minClusterHeightForText'))
    : Math.max(cfg('chart.minClusterPx'), cfg('chart.clusterMergePx'));
  const showClusters = cfg('chart.showMainChart')
    && bw >= 2
    && clusCellH >= clusFloor;
  /* diagnostic: cheap, read-only. The numbers that decide whether a footprint is on screen at
     all, so a probe can state WHY it is not instead of guessing from pixels. */
  window.__clusDiag = { mode: cfg('chart.clusterMode'), bw, cellH, clusCellH, mergeK, tick, count: S.vp.count, showClusters, textDrawn: clusterTextDrawn, dense };
  if (clusterMerged !== (showClusters && mergeK > 1 ? mergeK : 0)) {
    clusterMerged = showClusters && mergeK > 1 ? mergeK : 0;
    /* The toolbar chip is painted on state changes, not on every frame - and the merge factor
       changes with the ZOOM, which is not one of them. Repainted once per transition, and out of
       the frame: paintChrome touches the DOM and can schedule, and neither belongs inside a
       draw. */
    setTimeout(chrome, 0);
  }

  /* WHERE A BAR ACTUALLY IS, which stops being the middle of its slot the moment the footprint
   * splits that slot in two.
   *
   * Once a cluster grid is wide enough to earn it, the candle stands in its own LEFT gutter and
   * the cells take the rest - the reference's arrangement and the owner's own words. Everything
   * BELOW the price pane went on measuring from the slot's CENTRE, so on a 328px bar the open
   * interest candle sat 151 pixels to the right of the candle it belongs to. Measured, not
   * guessed: candle wicks at 68 / 397 / 725 / 1050 against OI columns centred on 217 / 544 / 873
   * / 1201, same frame. "It should be on the same linear vertical axis line."
   *
   * One anchor, derived once, so the panes and the crosshair can never disagree with the candle
   * about where a bar is. With no gutter it IS the slot centre and not a pixel moves. */
  /* THE REFERENCE PUTS THE CANDLE IN ITS LEFT GUTTER AT EVERY LADDER WIDTH, not just wide ones -
     his 15m/10-tick ladder runs ~60-80px slots and the candle still stands at the left edge with
     the ladder filling the rest. 90px reserved the split for zoomed-in charts only; 52px is
     where a gutter stops starving the numbers (three digits a side plus the split), so the
     split-slot look now holds from there up. Below it the centred-slim fallback stands, because
     a gutter on a 30px bar leaves no ladder at all. */
  const gutterW = showClusters && cw >= 52 ? Math.min(26, cw * 0.18) : 0;
  const anchorX = gutterW ? (k) => barX(k) - (cw - gutterW) / 2 : barX;
  /* The marks of the last frame, for a probe that has to point at one. Read-only, and the same
     list the readout itself matches against - a test that computed its own coordinates would be
     testing its own arithmetic. */
  window.__marks = () => S.markHits;

  /* The overlay legend is computed HERE, next to the geometry, and not down in the overlays
     section where it used to live. TPO reads legendH to keep its badge line clear of the first
     legend row, and TPO draws long before that section - so the const was in its temporal dead
     zone and every frame threw a ReferenceError inside the TPO try/catch. Silently: the pane
     was simply never there. Anything a renderer reads has to be established before the
     renderers run, which is what this position means. */
  legendItems.length = 0;
  /* The fourth column is the quick menu this row's right-click opens - the same table the rail
     used to host. A row without one falls through to its full settings window. */
  const legendRows = [
    ['vwap.show', `VWAP ${VWAP_PERIOD_NAME[cfg('vwap.anchor')] || cfg('vwap.anchor')}`, 'avwap'],
    ['vwap.vwap2Show', `VWAP 2 ${cfg('vwap.vwap2Mode')}`, 'avwap'],
    ['vwap.vwap3Show', `VWAP 3 ${cfg('vwap.vwap3Mode')}`, 'avwap'],
    /* MA only: RSI and MACD are PANES with headers and gears of their own, and a second entry
       point in the price pane's legend would just be the same door twice. */
    ['ma.show', `MA ${cfg('ma.ma1Len')}/${cfg('ma.ma2Len')}/${cfg('ma.ma3Len')}`, 'ma'],
    ['bb.show', `BB ${cfg('bb.length')} ${cfg('bb.mult')}`, 'bb'],
    ['profile.show', 'Volume Profile', 'profile', 'vp'],
    ['tpo.show', 'TPO', 'tpo', 'tpo'],
    ['markers.show', 'Auto Markers', 'markers', 'mrk', (markerNoteShown = markerShortfall())],
    ['btLimit.show', 'Big Trades (limit)', 'btLimit', 'big', bigDayNote()],
    ['btMarket.show', 'Big Trades (market)', 'btMarket', 'big', bigDayNote()],
    ['btLive.show', 'Live Flow', 'btLive', 'big'],
    ['rekt.show', 'REKT', 'rekt', 'rkt'],
    ['cprSettings.show', 'CPR', 'cprSettings', 'cpr'],
    ['cpl.show', 'CPL', 'cpl', 'cpl'],
    ['liqmap.show', LiqMap.legendLabel(), 'liqmap'],
  ];
  for (const [flag, label, dialog, menu, note] of legendRows) {
    /* The NOTE is printed after the name on the legend row and nowhere else. It rode on the
       label for one commit, and the label is also what titles the row s quick menu - so the
       menu s foot read "Auto Markers - today is 81% recorded, profile withheld settings...".
       A row s name is what it is called; a note is what happens to be true this minute. */
    if (cfg(flag)) legendItems.push({ label, dialog, menu, note, flag });
  }
  /* The legend owns the top-left column, so anything else that labels there starts below it -
     otherwise the TPO badge line and the first legend row print on top of each other. */
  /* Clearance for anything else that labels the top-left column. It has to cover the head rows
     as well as the overlay rows now, or the TPO badge line prints straight through the OHLC. */
  const headH = cfg('chart.showBottomInfo') ? 3 * ((cfg('chart.topInfoFontSize') || 11) + 5) + 4 : 0;
  const legendH = legendItems.length || headH ? legendItems.length * 18 + headH + 12 : 0;
  /* How far the top-left block reaches ACROSS, so anything drawn at the left edge can step past
     it. Measured from the longest row rather than assumed, because the rows are instrument names
     and indicator labels and their width is not a constant. */
  const legendWidth = (() => {
    if (!legendItems.length && !headH) return 0;
    ctx.save();
    ctx.font = `${crispFont(cfg('chart.topInfoFontSize') || 11)}px ${fontStack(cfg('chart.font'))}`;
    let w = 0;
    /* The NOTE counts too. It is drawn after the name on the same row, so a level tag that
       stepped past the name alone landed on top of "today is 46% recorded".
       See markerShortfall. */
    for (const it of legendItems) {
      w = Math.max(w, ctx.measureText(it.label).width
        + (it.note ? ctx.measureText(it.note).width : 0));
    }
    ctx.restore();
    return w ? w + 34 : 0;   // the gear, the padding and the chip's own box
  })();

  /* Drawings need a mapping that works OUTSIDE the loaded range and can be inverted.
   *
   * xOfTime above returns NaN off-window on purpose, so a stray print cannot be stacked against
   * the edge as a cluster that never happened. A trend line is the opposite case: its far anchor
   * is routinely off-screen and the line still has to leave the pane at the right angle. So this
   * pair extrapolates at the timeframe's own spacing beyond the first and last bar, and searches
   * within it - which keeps drawings honest across the gaps that do exist in the archive. */
  const toolGeom = {
    plotW: barsW,
    priceH: L.price.h,
    yOf,
    priceOfY: (py) => S.vp.priceLo + ((L.price.h - py) / L.price.h) * (S.vp.priceHi - S.vp.priceLo),
    /* Drawings live in the SAME x-space as the bars, which means both of the corrections barX
     * applies: the left gutter the CPL column occupies, and the sub-bar pan remainder.
     *
     * Leaving the remainder out is what made a rectangle crawl across the chart while panning.
     * range() rounds the right edge to pick which bars are on screen and barX carries the leftover
     * fraction into x so motion stays continuous; a drawing that skipped that term was positioned
     * against the rounded grid while the bars were positioned against the true one, so the two
     * drifted apart and snapped back once per bar - up to half a bar of wobble, which at high zoom
     * is thirty pixels of a rectangle sliding off the level it was drawn on. The gutter term is
     * the same mistake standing still: a constant offset whenever the CPL column is showing. */
    xOfTime: (ms) => {
      if (!bars.length) return 0;
      const first = bars[0].timeStart;
      const last = bars[bars.length - 1].timeStart;
      const at = (barSpaceX) => barSpaceX - panOff;
      if (ms < first) return at(((ms - first) / tfMs) * bw);
      if (ms > last) return at((bars.length - 1) * bw + ((ms - last) / tfMs) * bw);
      let lo = 0;
      let hi = bars.length - 1;
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (bars[m].timeStart <= ms) lo = m;
        else hi = m - 1;
      }
      return at(lo * bw + Math.max(0, Math.min(1, (ms - bars[lo].timeStart) / tfMs)) * bw);
    },
    timeOfX: (x) => {
      if (!bars.length) return Date.now();
      const i = (x + panOff) / bw;   // the exact inverse of xOfTime
      const idx = Math.floor(i);
      const frac = i - idx;
      if (idx < 0) return bars[0].timeStart + i * tfMs;
      if (idx >= bars.length) return bars[bars.length - 1].timeStart + (i - (bars.length - 1)) * tfMs;
      return bars[idx].timeStart + frac * tfMs;
    },
  };
  toolGeom.bars = bars; // anchored VWAP, regression and magnet read data, not just geometry
  /* What KIND of bars are on screen, for the per-drawing Visibility rules. */
  toolGeom.tfMs = tfMs;
  toolGeom.barKind = cfg('chart.barType');
  toolGeom.span = SPAN_OF_TF[cfg('chart.timeframe')] || '';
  /* ...and the WHOLE loaded window for anything measuring a fixed range. A fixed-range profile
   * built from the visible slice would recompute itself every time the chart scrolled - half the
   * range off-screen would silently halve the profile, which is the one thing a FIXED range must
   * never do. Replay-truncated, so it cannot reach past the cursor either. */
  toolGeom.allBars = SRC;
  /* The instrument's own grid. A fixed-range profile buckets on WHOLE TICKS of the chart, the way
   * the reference does it, so it needs the tick and the precision to print prices at - deriving
   * either from pixels is what turns a profile into a sawtooth that redraws itself at every zoom. */
  toolGeom.tickSize = cfg('chart.tickSize');
  /* ...and the data's own finest grid, straight from the load response. The profile's
     Ticks-Per-Row layout counts these, and the dialog's Row Size note names the grid so a
     TradingView "Row Size" can be translated - see frvp.js rowStepFor. */
  toolGeom.finestTick = S.finestTick;
  /* ...and the VENUE's own quoting step (0.1 on Bybit BTCUSD), which is what a Ticks-Per-Row
     profile counts - TradingView's unit, the owner's "Row Size 500 ticks". Falls to finestTick
     where the venue answers no tick table. See frvp.js rowStepFor. */
  toolGeom.exchangeTick = S.exchangeTick;
  toolGeom.priceDecimals = S.finestTick > 0
    ? Math.max(0, Math.min(8, -Math.floor(Math.log10(S.finestTick)))) : 1;
  /* Which asset a quantity is counted in. The position tool prints sizes in it, and the name has
     to be the instrument's own - "0.412 BTC", never a bare number the reader has to place. */
  setPositionContext({ unit: assetOf(tickerParts(S.symbol)[0]) });
  /* Open interest and liquidations, for the fixed-range profile's info label - the reference
   * measure tool prints OI Delta and both rekt totals, and a label that quietly dropped them
   * would be a shorter answer to the same question rather than an honest one.
   *
   * `oiSeries` runs PARALLEL TO S.bars, and allBars is a prefix of S.bars, so the same index
   * reads both. Passed by reference: these are read-only to the tools layer and copying a
   * thousand-point series every frame to prove it would cost more than it protects. */
  toolGeom.oiSeries = S.oi;
  toolGeom.rekt = S.rekt;
  toolGeom.rektFrom = S.rektFrom;
  toolGeom.rektFrom = S.rektFrom;
  /* ...and where the pointer is. The profile's row readout that read it is gone (owner,
   * 2026-10-01: the hover highlight was an effect he did not want), but the pointer stays for
   * the next drawing that needs to answer a question about the exact place it is asked about. */
  toolGeom.cursor = S.cursor;
  /* THE DRAWINGS SIT ON THE SAME LATTICE THE FOOTPRINT DOES.
   *
   * geomBase has carried `dpr` and `crisp` from the day the cell edges were sharpened; toolGeom
   * never did, so every drawing on the chart - and the fixed-range profile above all, because it
   * is a wall of filled rectangles - was rasterised at whatever fraction of a device pixel its
   * arithmetic landed on. Measured on the profile at a 1.5x ratio: fifty-seven distinct tones
   * down a single column through a shape that has four colours in it. The other fifty-odd were
   * blends, and a shape whose every edge is a two-pixel gradient is what "soft" and "cheap" look
   * like next to a ladder that is not.
   *
   * `crisp` is the same still-frame flag the bars use, so a drawing being dragged keeps its
   * sub-pixel positions and stays smooth, and snaps the moment the hand stops. */
  toolGeom.dpr = Math.min(2, devicePixelRatio || 1);
  toolGeom.crisp = still;
  S.toolGeom = toolGeom;

  /* ---- grid + price axis ---- */
  /* The axis column is FRAME, not chart: the same panel grey as the rail, the tabs and the
     status bar, so the chart sits in one grey frame instead of a mix of black and grey.
     "Shouldn't the frame around it be all gray?" Painted first; labels, tags and the wall
     hairline go over it. */
  ctx.fillStyle = PALETTE.panel || PALETTE.panel2;
  ctx.fillRect(plotW, 0, W - plotW, L.timeY + 1);
  ctx.font = `${crispFont(cfg('grid.priceAxisFontSize'))}px ${fontStack(cfg('chart.font'))}`;
  const ticks = niceTicks(S.vp.priceLo, S.vp.priceHi, Math.max(4, Math.round(L.price.h / 56)));

  /* ONE decimal count for the whole price column, taken from the axis STEP.
   *
   * Every price was formatted from its own value - `p >= 1000 ? 0 : 2` - which is wrong in two
   * directions at once. An axis whose range straddles a thousand printed "998.50" beside "1,002",
   * mixed precision in one column. Worse, on a coarse instrument above 1000 the ticks rounded to
   * zero decimals and adjacent labels COLLAPSED to the same string: two gridlines both reading
   * 72,500 with a real gap between them, which reads as a broken axis rather than as rounding.
   *
   * The step is what decides how many decimals carry information; the value never was. Derived
   * once per frame and used by the axis, the last-price tag, the crosshair tag and the level tags
   * so the whole column agrees with itself. */
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : (cfg('chart.tickSize') || 1);
  const stepDp = Math.max(0, Math.min(8, Math.ceil(-Math.log10(step) - 1e-9)));
  /* THE INSTRUMENT'S OWN GRID SETS THE FLOOR (owner: SOL's axis read "102 / 103" where the
     market prints 103.53 - "it shows the decimals as well ... two decimals, same on eth and
     stocks and others"). The step says how many decimals the ZOOM can resolve; the venue tick
     says how many the SYMBOL can express. Zoomed out on a dime-grid instrument the step falls
     to whole numbers and the whole price column - this axis, the last-price tag, the crosshair
     tag, the level tags and the automarker plates all read S.priceDp - went integer while the
     market traded in cents. The tick's decimal count is the floor; the step can only add to it
     as you zoom in. Two labels can never collapse back to one string, because the count is
     still at least the step's.
     EXCHANGE TICK FIRST: it is the venue's own quoting increment (SOLUSD 0.01 -> 103.53,
     BTCUSD 0.1 -> 78,090.1, a dime stock -> 2dp), the precision prices are actually spoken in.
     chart.tickSize is deliberately NOT in the chain - it is the CLUSTER grid, raised by the
     readable-tick guard, and would floor a 0.01 market at whole numbers again. (ceil(x - eps):
     log10 is not binary-exact - -log10(0.01) comes back 2.000...004 and a bare ceil answers 3.) */
  const dspTick = (S.exchangeTick > 0 ? S.exchangeTick : S.finestTick) || 0;
  const tickDp = dspTick > 0 ? Math.max(0, Math.min(8, Math.ceil(-Math.log10(dspTick) - 1e-9))) : 0;
  let priceDp = Math.max(stepDp, tickDp);
  /* EXO-MATCH FOR THE MAJORS + THE OWNER'S OWN PICK (mrk.lastPriceDecimals, in the Last price
     section): a five-figure instrument reads cleaner whole - Exocharts spells BTCUSD 80,955,
     not 80,955.5 - so Auto drops to whole numbers at 10k+. Lower-priced symbols keep the
     venue tick's decimals exactly as the floor above was built to do (SOL 103.53, ETH
     3,123.45, stocks 2dp), and an explicit number in the pick overrides both. */
  /* THE 10k WHOLE-NUMBER COLLAPSE IS RETIRED - owner, 2026-10-01, comparing row for row with
     Exocharts: "they show decimals like in 193.4 to 192.4 for one tick on USD. Ours does not
     show the decimals." The venue tick's own precision IS the axis precision, at every price:
     BTCUSD (0.1) reads 84,580.0 and a $1-tick 193 market reads 193.4 -> 192.4, which is the
     whole point of a tick - you can see the size of one on the scale. (21k.23 shipped the
     collapse on the same "like Exo" authority; the newer comparison wins.) The owner's own
     pick still overrides both. */
  const userDp = cfg('mrk.lastPriceDecimals');
  if (userDp && userDp !== 'Auto') priceDp = Math.max(0, Math.min(8, parseInt(userDp, 10) || 0));
  S.priceDp = priceDp;

  /* Dotted, the owner's ask: "lines, but dots" - one dot with a two-pixel breath reads as a
     line at arm's length and as texture up close, which is exactly the quietness a grid owes
     the data on top of it. Solid stays one pick away. */
  /* THE PRICE GRID AND ITS NUMBERS ON THE DEVICE LATTICE.
   *
   * The axis TAGS have been device-aware since the note above them was written - "at 125% or 150%
   * Windows display scaling is three quarters of a device pixel out" - and the grid they hang
   * beside was still laid out in whole CSS pixels. So the sharpest thing on the axis sat next to
   * the softest, which is the pairing that makes the soft one obvious. A price grid is the
   * quietest ink on the chart and there is a lot of it: every one of those rules was two rows of
   * half-strength grey rather than one row of the colour, and every number down the right edge
   * was resampled. Same helper the tags use, so there is one answer in this file. */
  const axisGrid = MRK.pixelGrid ? MRK.pixelGrid() : { snap: Math.round, hair: 1, dpr: 1 };
  const gridDash = cfg('grid.style') === 'Solid' ? [] : [1, 2];
  for (const p of ticks) {
    const y = axisGrid.snap(yOf(p)) + axisGrid.hair / 2;
    if (cfg('grid.showYGrid')) {
      ctx.strokeStyle = PALETTE.grid;
      ctx.lineWidth = axisGrid.hair;
      ctx.setLineDash(gridDash);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = PALETTE.inkDim; // P1#9: the axis is the primary reading - one step up the ink ramp, still under the values
    ctx.textAlign = 'left';
    ctx.fillText(full(p, priceDp), axisGrid.snap(plotW + 7), axisGrid.snap(y + 3));
  }

  /* A LABEL EVERY ~78 POINTS ON A PHONE, ~110 on a desktop. The divisor is how much room a label
     is given, and 110 on a 330pt phone plot asks for three - which the step-alignment rule then
     rounds down to ONE label for eleven hours of bars, an axis that dates nothing. */
  /* The FUTURE SLOTS an overscrolled view is looking at get ticks too - view.count minus the slots
     that hold real bars - so the axis keeps dating the blank instead of stopping dead at the
     frame. The NOMINAL tf extrapolates them (slots are tf-spaced; visible-bar deltas go silent in
     the kept-last-bar view, where only one bar survives the slice), and the step is chosen from
     the span the view is LOOKING at, real bars plus future slots. */
  const futureTfMs = tfMinutes() * 60_000;
  const tt = timeTicks(bars, Math.max(4, Math.round(plotW / (PHONE ? 78 : 110))),
    Math.max(0, view.count - view.bars.length),
    { tfMs: futureTfMs, baseIdx: Math.max(0, view.to - view.from), spanMs: Math.max(1, view.count * futureTfMs) });
  if (cfg('grid.showXGrid')) {
    ctx.strokeStyle = PALETTE.grid;
    ctx.setLineDash(gridDash);
  for (const t of tt) {
      /* The SAME x the candles use - the bar's own anchor, CPL gutter and sub-bar pan included.
         This pass had a private `i * bw`, which parted company with the pane grid below (which
         did include them) whenever the gutter was open or a drag held a fraction of a bar: one
         tick, two gridlines, a dogleg at every pane boundary. And the anchor rather than the slot
         centre, or on a footprint the gridline for 13:00 runs down the middle of that bar's
         CELLS while the candle it labels stands half a slot to its left. */
      const x = Math.round(anchorX(t.index)) + 0.5;
      if (x > barsW) continue;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, L.timeY);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /* Watermark. Painted BEFORE the clusters and candles - the reference draws its mark behind
   * the series, and ours sat on top of them, which is half of why it read as loud. Sized as a
   * share of the pane rather than in points, so it stays proportionate in a small panel. */
  function drawWatermark() {
    if (!cfg('chart.showWatermark')) return;
    /* 21z.59: THE STACK - owner: "Bybit should sit under and more centered, not on the right
       side of it; it should sit in the middle center and then the other one in the middle
       center under it." The short form is two centred lines now: the SYMBOL alone on top, the
       VENUE alone - smaller, on the same centre axis - close under it. This retires the 21u
       arrangement on purpose: that one ported the reference's mark (venue hanging off the
       symbol's right edge, because centring both lines "read as a generic title block"), but
       the owner has now named the centred stack himself, and his words outrank the reference.
       The long form keeps period and tick for screenshots that need to say exactly which chart
       this was, unchanged on its one line; no venue means the plain centred symbol, as before.
       Centred over the BARS, not the plot - the CPL gutter would otherwise pull it off-centre
       whenever the composite is showing.
     *
     * The face is Segoe UI first. The rest of this product deliberately does NOT wear the
     * operating system's typography - that was most of what "cheap" looked like - but this one
     * element is a 1:1 port of a Windows desktop application's mark, and on the machine it is
     * being compared against, Segoe UI is literally the face it is being compared to. Plex Sans
     * carries it everywhere else.
     *
     * Sharpness, unchanged and still load-bearing: positions and sizes land on whole DEVICE
     * pixels (rounding to CSS pixels still lands mid-pixel at 125% or 150% Windows scaling), the
     * alpha is baked into the fill rather than composited over a finished glyph, and the baseline
     * comes from the measured cap height rather than from textBaseline 'middle', which falls
     * wherever a given face's metrics put it. */
    const WM_FONT = '"Segoe UI", "Segoe UI Variable Text", "Plex Sans", system-ui, -apple-system, sans-serif';
    const dpr = Math.min(2, devicePixelRatio || 1);
    const snap = (v) => Math.round(v * dpr) / dpr;

    const venue = venueLabel(S.venue);
    const size = snap(Math.max(12, Math.min(cfg('chart.watermarkSize'), L.price.h * 0.4)));
    /* P1#10: half the alpha it asked for - a watermark is texture, not a label. */
    const ink = withAlpha(PALETTE.ink, ((cfg('chart.watermarkOpacity') || 7) / 100) * 0.5);

    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    const cx = snap(barsW / 2);

    if (!cfg('chart.watermarkShort') || !venue) {
      /* The long form, or a venue-less symbol: the single information line, as shipped. */
      const line1 = cfg('chart.watermarkShort')
        ? S.symbol
        : `${S.symbol}${venue ? ` ${venue}` : ''} ${periodLabel()} tick x${tickMult()}`;
      ctx.font = `400 ${size}px ${WM_FONT}`;
      const m1 = ctx.measureText(line1);
      const cap = m1.actualBoundingBoxAscent || size * 0.72;
      const top = L.price.h / 2 - cap / 2;
      ctx.fillText(line1, cx, snap(top + cap));
    } else {
      /* The stack: symbol over venue, both on the one centre axis, the pair centred in the pane.
         The venue runs 60% of the symbol's size and sits a sixth of it below the baseline -
         close under, clearly a subtitle, exactly the "under it, middle center" he named. */
      const vsize = snap(Math.round(size * 0.6));
      ctx.font = `400 ${size}px ${WM_FONT}`;
      const m1 = ctx.measureText(S.symbol);
      const cap1 = m1.actualBoundingBoxAscent || size * 0.72;
      ctx.font = `400 ${vsize}px ${WM_FONT}`;
      const m2 = ctx.measureText(venue);
      const cap2 = m2.actualBoundingBoxAscent || vsize * 0.72;
      const gap = size * 0.16;
      const blockH = cap1 + gap + cap2;
      const top = L.price.h / 2 - blockH / 2;
      const b1 = snap(top + cap1);
      const b2 = snap(top + cap1 + gap + cap2);
      ctx.font = `400 ${size}px ${WM_FONT}`;
      ctx.fillText(S.symbol, cx, b1);
      ctx.font = `400 ${vsize}px ${WM_FONT}`;
      ctx.fillText(venue, cx, b2);
    }
    ctx.restore();
  }

  drawWatermark();

  /* ---- order book heatmap, painted under the clusters ----
   *
   * It used to be gated to today, on the reasoning that the book is live and has no archive. Half
   * of that is still true - the LIVE tail only means anything at the live edge, and that is what
   * `liveDay` still switches off - but the other half stopped being true the day depth started
   * being journalled. Yesterday's resting orders are a recording, not a projection, so the map
   * draws over yesterday's candles exactly where it was recorded. */
  if (cfg('liq.show') && bars.length) {
    Liq.render(ctx, {
      symbol: S.symbol, barsW, left: 0, priceH: L.price.h,
      priceLo: S.vp.priceLo, priceHi: S.vp.priceHi,
      dpr: Math.min(2, devicePixelRatio || 1),
      /* Not `atLiveEdge`. The tail is only painted into columns its own timestamps land in, so
         scrolling back costs nothing - but making the stream depend on the scroll position closed
         and reopened an EventSource every time the chart was panned across the edge, and each
         reopen is a fresh seed of the whole ring. */
      liveDay: S.date === todayUtc() && !Replay.isOn(),
      /* The extrapolating pair, and its inverse. The map is placed by TIME - a column recorded at
         14:32 belongs under the candle at 14:32 - which needs a mapping that survives the edges
         and can be read backwards to ask what window is on screen. */
      xOfTime: toolGeom.xOfTime, timeOfX: toolGeom.timeOfX,
      liq: {
        show: true,
        showTopPct: cfg('liq.showTopPct'), hotTopPct: cfg('liq.hotTopPct'),
        opacity: cfg('liq.opacity') / 100, scheme: cfg('liq.scheme'),
      },
    });
  }

  /* ---- resting limit orders, on the chart's own price axis ----
   *
   * Under the clusters, like the heatmap: this is context for the candles, not a thing to read
   * instead of them. Hidden entirely on a replay or on a chart wound back to an earlier day -
   * the book is live and has no archive, so today's depth over last Tuesday's candles would be
   * showing the future in the most direct way available. */
  const dbookSrc = cfg('dbook.source') === 'Coinbase spot (full reach)' ? S.deepBook : S.book;
  if (cfg('dbook.show') && dbookSrc && S.date === todayUtc() && !Replay.isOn()) {
    try {
      drawBookLines(ctx, dbookSrc, {
        yOf, tick, left: 0, barsW, clipTop: 0, clipBottom: L.price.h, dpr: Math.min(2, devicePixelRatio || 1),
        priceLo: S.vp.priceLo, priceHi: S.vp.priceHi,
      }, {
        show: true,
        bin: cfg('dbook.bin'),
        minPercent: cfg('dbook.minPercent'),
        maxLines: cfg('dbook.maxLines'),
        rangePercent: cfg('dbook.rangePercent'),
        barWidth: cfg('dbook.barWidth'),
        opacity: cfg('dbook.opacity'),
        showLabels: cfg('dbook.showLabels'),
        labelCount: cfg('dbook.labelCount'),
        bidColor: cfg('dbook.bidColor'),
        askColor: cfg('dbook.askColor'),
      });
    } catch (e) { overlayError('Order book on chart', e); }
  }

  /* ---- right-hand volume profile, under the clusters ---- */
  if (cfg('profile.show') && PRO.volumeProfile) {
    try {
      /* Memoised on a QUANTISED slice. Aggregating every visible bar's cells ran on every frame
       * of a pan - ninety thousand cells through a Map, thirty-six milliseconds, for a profile
       * that is visually identical one bar later. The key rounds the slice to sixteenths of
       * the visible count, so at high zoom the profile recomputes every couple of dozen pixels of
       * travel and lags the viewport by at most ~6% of it - imperceptible in the gutter - while a zoomed-in
       * chart (small count, quantum of one) stays exact. */
      const profQ = Math.max(1, Math.round((view.to - view.from + 1) / 16));
      const prof = memo('sideProfile',
        [barsId, Math.floor(view.from / profQ), Math.floor(view.to / profQ), tick, cfg('va.vaPerc')],
        () => PRO.volumeProfile(bars, {
          valueAreaPct: cfg('va.vaPerc') / 100, tickSize: tick, mode: 'volume',
        }));
      drawSideProfile(ctx, prof, { ...geomBase, gutterX: barsW, gutterW: profW }, {
        widthPct: cfg('profile.widthPct'), mode: cfg('profile.mode'),
        showPoc: cfg('profile.showPoc'), showVaRays: cfg('profile.showVaRays'),
        flipSide: cfg('profile.flipSide'), showValues: cfg('profile.showValues'),
        /* THE FIXED-RANGE PROFILE'S OWN PALETTE (21z.76): the auto profile reads the four
           up/down colours from the same place the drawn tool does, so both answers of "volume
           profile" wear one set of colours. frvp.js owns the values; draw.js falls back to the
           old grey when this is absent. */
        colours: typeof frvpSidePalette === 'function' ? frvpSidePalette() : null,
      });
    } catch (e) { overlayError('Volume profile', e); }
  }


  /* ---- TPO, drawn under everything so the footprint stays readable ---- */
  /* ---- big trades that asked to sit behind the candles ---- */
  drawBigTradePanels(true, geomBase, barsW, bars.length - 1);

  /* ---- clusters, POC, text, candles ---- */
  /* The SHADE basis, from the shade control. It used to be built from `chart.barWidthMode` - the
     profile BAR LENGTH setting - so one control drove two unrelated things and the reference's
     own pair of controls behaved as one. Bar length is resolved per bar inside the renderer now,
     from that same setting, which is where it belongs. */
  /* The cluster pass reads its bars through here. The SHADE BASIS reads them through the same
     function, because a basis measured over one-tick rows and spent on rows of twelve of them
     saturates every cell on the screen - the two have to be looking at the same ladder. */
  const clusBarOf = mergeK > 1 ? (b) => mergeCells(b, mergeK, tick) : (b) => b;
  /* The bar's point of control, moved to the FOOT of the merged row that holds it - the same
     floor(price / step) lattice mergeCells buckets on, so the box lands on a drawn row exactly. */
  const pocOnRow = (b) => ({
    ...b,
    poc: Math.floor(Math.round(b.poc / tick) / mergeK) * mergeK * tick,
  });
  const basisFor = shadeBasis(mergeK > 1 ? bars.map(clusBarOf) : bars,
    cfg('cluster.shadeCalc'), cfg('chart.barWidthSensitivity') * 1e5, cfg('cluster.adaptiveMemory'));
  /* WHICH NUMBERS A FIXED-RANGE PROFILE IS ABOUT TO COVER.
   *
   * The profile is opaque and draws IN FRONT - the only stacking that works here, because behind
   * an opaque cluster grid it is invisible. The cost is that its bars land across the digits in
   * the cells underneath, and a digit with a bar through it is the worst of the three states this
   * chart can be in. The candle-statistics pass a few dozen lines down states the rule the whole
   * file follows: a half-printed number reads as damage, an absent one reads as zoom.
   *
   * Asked HERE, before a single bar is drawn, because the bar pass runs before the drawings' own.
   * It is pure geometry over the profile cache - no paint, no second build - and it is null in
   * the ordinary case where nothing is placed, so the per-cell test below costs nothing at all
   * on a chart with no profile on it. */
  const frvpMask = Tools.occlusion(toolGeom);
  const cc = {
    frvpMask,
    clusterMode: cfg('chart.clusterMode'),
    textMode: dense ? 'None' : cfg('chart.textMode'),
    /* 20c, PHONE: the text pass budgets its font from the COMPACT form ("35k", not "35.4k") -
       one glyph less is the difference between numbers at fifteen-pixel bars and no numbers
       until he has pinched into a sliver. See drawClusterText. */
    compactFirst: PHONE,
    hideZeroCells: cfg('chart.hideZeroCells'),
    // the Font page owns these; they were declared and never passed through
    font: cfg('chart.font'),
    minClusterHeightForText: cfg('chart.minClusterHeightForText'),
    clusterMaxFontSize: cfg('chart.clusterMaxFontSize'),
    clusterMinFontSize: cfg('chart.clusterMinFontSize'),
    candleMode: cfg('chart.candleMode'),
    showVa: cfg('va.showVa'),
    outsideVaOpacity: cfg('va.outsideVaOpacity'),
    showPoc: cfg('va.showPoc'),
    pocFill: cfg('va.pocFill'),
    pocBorder: cfg('va.pocBorder'),
    pocBorderWidth: cfg('va.pocBorderWidth'),
    pocBorderFullSpan: cfg('va.pocBorderFullSpan'),
    showImbalanceBoxes: cfg('va.showImbalanceBoxes'),
    calcMode: cfg('cluster.calcMode'),
    /* The profile modes normalise their bar LENGTH per bar, from these two. */
    barWidthMode: cfg('chart.barWidthMode'),
    barWidthSensitivity: cfg('chart.barWidthSensitivity'),
    autoLowColor: cfg('cluster.autoLowColor'),
    volumeColor: cfg('cluster.volumeColor'),
    tintSteps: cfg('cluster.tintSteps'),
    /* The stop the ramp is ASKED for, and then the stop that keeps a forced ink readable.
     * With per-cell ink there is nothing to protect - inkFor() picks whichever of white and dark
     * wins on each cell - so the requested stop stands. With one colour forced the digit cannot
     * move, so the top of the ramp does. See inkSafeTintStop(). */
    tintStop: cfg('chart.textMode') !== 'None' && cfg('cluster.overrideTextColor')
      ? inkSafeTintStop(cfg('cluster.textColor'), {
        tintStop: cfg('cluster.tintStopPct'),
        tintSteps: cfg('cluster.tintSteps'),
        colorHighPos: cfg('cluster.colorHighPos'),
        colorHighNeg: cfg('cluster.colorHighNeg'),
        autoLowColor: cfg('cluster.autoLowColor'),
        colorLow: cfg('cluster.colorLow'),
      })
      : cfg('cluster.tintStopPct'),
    fadeToOpacity: cfg('cluster.fadeToOpacity'),
    colorLow: cfg('cluster.colorLow'),
    colorHighNeg: cfg('cluster.colorHighNeg'),
    colorHighPos: cfg('cluster.colorHighPos'),
    filterEnable: cfg('cluster.filterEnable'),
    filterBy: cfg('cluster.filterBy'),
    filterThreshold: cfg('cluster.filterThreshold'),
    filterColorVolume: cfg('cluster.filterColorVolume'),
    filterColorNeg: cfg('cluster.filterColorNeg'),
    filterColorPos: cfg('cluster.filterColorPos'),
    overrideTextColor: cfg('cluster.overrideTextColor'),
    clusterTextColor: cfg('cluster.textColor'),
    removeMargin: cfg('cluster.removeMargin'),
    boxBorderColor: cfg('cluster.boxBorderColor'),
    boxBorderOpacity: cfg('cluster.boxBorderOpacity'),
    directionCandleThick: cfg('chart.directionCandleThick'),
    directionCandleWidth: cfg('chart.directionCandleWidth'),
    /* These two were declared in the settings tree and never passed through, so bodies always
     * painted at the draw-time fallback of 85% while wicks painted at 100% - a wick more
     * saturated than its own body, on every candle. */
    candleBodyOpacity: cfg('chart.candleBodyOpacity'),
    candleBorderWidth: cfg('chart.candleBorderWidth'),
    /* tintSteps and tintStop were set a second time here, from the FPBS colour-grade settings,
     * silently overwriting the cluster's own pair eighteen lines above. The last key in an object
     * literal wins, so the cluster shading was being driven by a control belonging to a different
     * pane and the two cluster controls did nothing at all - while looking wired, and passing the
     * settings audit, because both paths ARE read. The FPBS pane already gets its own values in
     * its own call. */
    showZeroClusters: cfg('chart.showZeroClusters'),
    vaLines: cfg('va.vaLines'),
    /* Shading by delta has ONE control, and it is Cluster > Calculation mode. This used to also
       read `chart.scaleClusterByLowerBound`, a setting about where a price ROW sits - so ticking
       a bucketing option silently changed the shading basis, and the option it named did nothing.
       cellGround() still honours cfg.deltaShadeByDelta for callers that set it deliberately. */
    deltaShadeByDelta: false,
  };
  const imbOpts = {
    ratio: cfg('va.imbalancePerc') / 100,
    minStack: cfg('va.minStack'),
    ignoreZeros: cfg('va.imbalanceIgnoreZeros'),
    minVol: cfg('va.minImbalanceVol'),
  };

  // below ~2.5px a cell is pigment, not information - drawing thousands of them costs frames
  // and reads as mud. Distance view = clean candles; detail returns as you zoom in.
  /* Below a pixel or so a cell is pigment rather than information, so the chart falls back to
   * plain candles. The floor was hardcoded at 2.5px while auto-fit read a different number from
   * the appearance settings - two values for one decision, and the hardcoded one was high enough
   * that raising the tick multiplier hid the clusters with nothing said about why.
   *
   * Raising the multiplier shortens every row: at x100 a row is ten dollars, at x20 it is two, so
   * the same price window gives cells a fifth the height. That is the trade being made, and it is
   * a setting now rather than a constant. */
  /* The height that decides this is the height of a DRAWN row, which after a merge is K ticks
     tall - so the question is "can this chart draw a readable row", not "is one tick readable".
     The width floor comes down with it: five pixels was the width a two-column PROFILE needs,
     applied to every mode including the ones that need none, and it is the reason a zoomed-out
     one-minute chart went bare. A colour-encoded cell reads at two. */

  /* Bid-Ask prints two numbers per cell and needs about twice the width of Volume or Delta. At a
     phone's bar width that is the difference between a full footprint and none at all, and the
     mode is one tap away on the toolbar - if you know that is the problem. */
  const prevBlocked = chartNote;
  chartNote = '';
  /* ASKED OF THE RENDERER, not re-derived here.
   *
   * The note this counter fed is GONE (the chart does not narrate - see below), but the counter
   * itself is still the renderer's per-frame tally and is reset here, once per frame. */
  clusterTextDrawn = 0;
  /* THE CHART DOES NOT NARRATE (owner, twice: "cell numbers need taller rows - remove this
     text", then "100 ticks per cluster row at this zoom - remove this text"). Both advisories
     that lived here are DEAD: the "Cell numbers need taller rows / needs wider bars - zoom in"
     block and the merged-ticks note. The 21z.49 ruling removed the "Clusters hidden" scold on
     the same words and kept the merged-ticks line as "describing what IS on screen"; he has now
     named that line verbatim as clutter, and it would sit at the bottom of every zoomed-out
     chart forever now that the merge ships on by default (21z.57). The row height is still
     stated where a number belongs, in the toolbar chip; nothing here talks. The plumbing stays
     (the renderer, the 6s timer, __chartNote) because it is shared. */
  if (chartNote !== prevBlocked && chartNote) chartNoteAt = Date.now();
  window.__chartNote = chartNote; // diagnostic: cheap, read-only, and the note is a product claim
  /* The markers, as a callable, because WHERE in the frame they are drawn is a setting.
   *
   * "Marker rendering" offered three positions and nothing read it - the levels were always drawn
   * here, after everything. It is the same class of bug as the TPO profile being painted under the
   * clusters: a z-order control that does not order anything, on overlays whose whole job is to be
   * visible against the price.
   *
   * Called once per frame at whichever of the three points is chosen; the guard is what makes
   * "once" true rather than hoped for. */
  let markersDone = false;
  /* Cleared here, once per frame, because the state now outlives the frame: without this a chart
     whose markers are switched off keeps painting the last frame's price tags on the axis. */
  markerTags = [];
  markerPartial = null;
  markerWithheld = null;
  const drawMarkersNow = () => {
    if (markersDone) return;
    markersDone = true;
  if (cfg('markers.show') && LVL.periodLevels) {
    try {
      /* THE ROW SIZE A FAMILY IS MEASURED ON.
       *
       * The reference's Daily / Weekly / Monthly Tick are multiples of the INSTRUMENT's own tick,
       * which is why "2" is invisible on a market whose tick is half a dollar. Ours multiplied the
       * CHART's row height instead, so the same 2 meant twenty dollars on a ten-dollar chart - and
       * it was applied as a rounding after the fact rather than as the grid the profile was built
       * on, which is the difference between a POC on a different row and a POC on the right one.
       *
       * Sync means "however the chart is drawn"; off means N of the finest rows this dataset can
       * actually produce, which is the reference's own reading. */
      const markerTick = (family) => {
        if (cfg(`mrk.${family.tickKey}TickSync`)) return tick;
        const base = S.finestTick > 0 ? S.finestTick : tick;
        return base * Math.max(1, cfg(`mrk.${family.tickKey}Tick`) || 1);
      };
      const mcfg = MRK.buildMarkerConfig
        ? MRK.buildMarkerConfig(cfg, tick, fontStack(cfg('chart.font')),
          (kind) => markerTick({ tickKey: { day: 'daily', week: 'weekly', month: 'monthly' }[kind] }),
          /* The axis's own decimal count, so a level's price is spelled the same on the chart as
             it is on the scale two inches to its right - see priceText in markers.js. */
          S.priceDp)
        : null;
      /* LABEL SIDE FOLLOWS THE SETTING on every screen now. There was a phone override here -
       * "Right end", tags hard against the axis, TradingView's phone picture - and the owner has
       * sent it back: the tags belong at the LEFT end of their dashed lines, where the level
       * starts, not parked on the scale. `mrk.labelSide` (default Left end) rules everywhere;
       * per-level overrides still win over it. */
      /* One bar per completed day, fetched once per instrument, joined to the chart's own bars at
         the live edge. Without it the month levels were the high and low of whatever the chart
         happened to have loaded - a week, on a 15m chart - and the previous week and previous
         month did not exist at all. Null while the first fetch is in flight, and the chart's own
         bars carry the markers until it lands. */
      /* ONE SERIES PER PERIOD FAMILY, at that family's own row size - see marker-source.js. The
         day's POC measured on a ten-dollar chart tick came out $210 from the reference terminal's;
         on the instrument's own grid it matches to a tenth. Each family is fetched once per
         instrument per day and joined to the chart's bars at the live edge, so the developing
         periods stay live without refetching anything. */
      const markerSpec = (family) => ({
        venue: S.venue,
        symbol: S.symbol,
        tick: markerTick(family),
        date: S.date ? Date.parse(`${S.date}T00:00:00Z`) : Date.now(),
      });
      /* THE FORMING BAR, IN THE KEY.
       *
       * These levels are memoised on barsId, and barsId is `${S.barsSeq}:${SRC.length}` - a
       * sequence that moves when a NEW WINDOW is loaded and a count that moves when a new bar
       * starts. A live print changes neither: the tape mutates the forming bar in place. So
       * today s high, low and point of control were recomputed once per BAR - up to fifteen
       * minutes late on a 15m chart, an hour on a 1h - while the price tag beside them updated
       * every 250ms. A level that is stale by a bar is worse than one that is missing, because
       * nothing about it looks stale.
       *
       * The forming bar s own totals are what change when a trade lands, so they are what the
       * memo is keyed on. Measured: 1.2ms per family, ~3.6ms for all three, against a tape
       * conflated to 250ms - and a pan or a zoom does not touch this key, so those frames still
       * hit the memo. */
      const edge = SRC[SRC.length - 1];
      const liveEdge = edge
        ? `${edge.timeStart}:${edge.volume}:${edge.trades}:${edge.high}:${edge.low}`
        : '';
      const levels = [];
      let seriesKey = '';
      /* A FAMILY NOBODY IS DRAWING IS NOT FETCHED.
       *
       * Each family reaches for its own window of daily bars at its own row size, which is right
       * and is why a day POC matches the reference terminal to a tenth. What was wrong is that
       * all three went out unconditionally, whatever was switched on - and the DEFAULT install
       * draws the day and the previous day only. Measured on a cold load: the week and the month
       * were 2.4 MB of daily bars decompressed, about 670 KB on the wire, a second and a third
       * copy of the same days, for six lines nobody had asked for and nothing would draw.
       *
       * Each family's two period groups carry the switch, and if both are off the level list for
       * that family is empty anyway - so this changes no number on the chart, only what is asked
       * for. The moment either is switched on the fetch happens, exactly as it always did. */
      const FAMILY_GROUPS = {
        day: ['mrkDay', 'mrkPrevDay'],
        week: ['mrkWeek', 'mrkPrevWeek'],
        month: ['mrkMonth', 'mrkPrevMonth'],
      };
      const familyWanted = (kind) => (FAMILY_GROUPS[kind] || []).some((g) => cfg(`${g}.enable`));
      /* AND NOT BEFORE THE FIRST FRAME, ON A PHONE.
       *
       * The day family is 1.78 MB - ten days of daily bars at the instrument's own 0.1 grid,
       * which is what buys a POC that matches the reference terminal to a tenth rather than to
       * $210. It is worth it, and it is not worth it in the same second as the 2.7 MB of bars the
       * chart is actually drawing: on a phone the two share one connection, and the levels are an
       * overlay that can arrive a moment later. The chart already draws them off its own bars
       * until the series lands - that is the null path, and it has always existed.
       *
       * A desktop asks immediately: there, the two requests do not meaningfully queue behind each
       * other, and a level that appears late is a level that flickers into place. */
      const holdSeries = PHONE && !bootPainted;
      for (const family of (MSRC.FAMILIES || [])) {
        if (!familyWanted(family.kind)) { seriesKey += 'off|'; continue; }
        if (holdSeries) { seriesKey += 'wait|'; }
        const spec = markerSpec(family);
        /* Ask again, but only while something is being withheld for want of tape - see
           marker-source.js. A chart whose periods are whole never re-asks. */
        const staleMs = markerShort ? 15 * 60_000 : 0;
        const daily = (MSRC.markerSeries && !holdSeries)
          ? MSRC.markerSeries(spec, family, () => schedule(), staleMs)
          : null;
        seriesKey += `${spec.tick}:${daily ? daily.length : -1}|`;
        const src = daily && daily.length && LVL.mergeMarkerSeries
          ? LVL.mergeMarkerSeries(daily, SRC)
          : SRC;
        levels.push(...memo(
          `levels:${family.kind}`,
           [barsId, SRC.length, spec.tick, daily ? daily.length : -1, cfg('mrk.vaPercent'),
            cfg('mrk.vaPairs'), sessionName(), JSON.stringify(mcfg ? mcfg.rawPoc : {})],
          () => LVL.periodLevels(src, {
            kinds: [family.kind],
            valueAreaPct: cfg('mrk.vaPercent') / 100,
            vaPairs: cfg('mrk.vaPairs'),
            tickSize: MSRC.servedTick ? (MSRC.servedTick(spec, family) || spec.tick) : spec.tick,
            session: sessionName(),
            rawPoc: mcfg ? mcfg.rawPoc : {},
            now: SRC[SRC.length - 1]?.timeEnd,
          }),
        ));
      }
      void seriesKey;
      /* Diagnostic: cheap, read-only, and the only way to answer "are the levels live?" from
         outside the canvas they are drawn on. Same shape as window.__connDiag. */
      window.__mrkDiag = {
        at: Date.now(),
        liveEdge,
        levels: levels.map((l) => `${l.id}=${l.price}`).join(),
      };
      markerPartial = MRK.partialPeriods ? MRK.partialPeriods(levels) : null;
      markerWithheld = MRK.withheldPeriods ? MRK.withheldPeriods(levels, mcfg) : null;
      /* A chart with every level switched off draws nothing and looks broken. See chosenLevels. */
      markerNone = MRK.chosenLevels ? MRK.chosenLevels(mcfg) === 0 : false;
      markerShort = !!(markerWithheld && markerWithheld.size);
      /* One more frame, and only when the answer actually changed - see markerNoteShown. */
      if (markerShortfall() !== markerNoteShown) schedule();
      /* A level's line starts where its PERIOD started. Off the left of the loaded window - the
         usual case, since a day's levels are watched from inside that day - means the left edge. */
      const startX = (ms) => {
        if (!Number.isFinite(ms) || !bars.length || ms <= bars[0].timeStart) return 0;
        const x = xOfTime(ms);
        return Number.isFinite(x) ? Math.max(0, x) : 0;
      };
      if (mcfg && MRK.drawMarkers) {
        /* The legend owns the top-left column and is painted after this, so a name tag at the left
           end of a high level landed underneath it. TPO already reads legendH for the same reason;
           the markers now step around the same block rather than under it. */
        /* lastX: how far the NEWEST candle sits PAST (or short of) the right frame. `bars` here is
           the VISIBLE slice, so its last element is always the bar at the frame edge and xOfTime
           can never see the pan - this was why the dash never shortened for him. The true offset
           lives in the viewport: vp.right is the index at the right edge of the view (null when
           pinned live), so the newest loaded bar is (SRC.length - 1 - vp.right) bars from the
           frame - POSITIVE when he pans back (the candle is past the frame) and NEGATIVE when he
           pans into the future (the candle is still on screen, short of the frame). Markers.js
           reads the sign: positive folds the dash, negative stretches it from the candle to the
           axis with the plates docked at the frame. */
        /* AND lastX IS CANVAS-X, GUTTER INCLUDED (21m). It went out as barsW + overshoot*bw -
           measured from the bars' left edge - while markers.js folds against the bars' RIGHT
           edge and the axis, both counted from the window's left wall. With the CPL gutter on,
           every comparison was off by that gutter: the peel started a gutter late, the ride a
           few bars early, and at live the chart sat ~190px inside the "future" branch. The
           candle's true x = gutter + bars + overshoot. */
        const OVERSHOOT_BARS = S.vp.right == null
          ? 0
          : (SRC.length - 1) - S.vp.right;
        const lastX = (geomBase.left ?? 0) + barsW + OVERSHOOT_BARS * bw;
        markerTags = MRK.drawMarkers(ctx, levels,
          /* bw rides along so the marker fold threshold can be stated in pixels of bar and
             survive any future retune - the fold itself fires at the touch moment, 2px. */
          { ...geomBase, barsW, startX, legendH, legendW: legendWidth, lastX, bw }, mcfg) || [];
        MRK.drawLastPrice(ctx, bars[bars.length - 1]?.close, { ...geomBase, barsW }, mcfg);
      } else {
        /* Baseline: every level at one colour rather than none at all. This runs only when the
           markers module is not loaded, which is why extendLeft is stated rather than left to
           default by absence - a renderer option nobody passes is indistinguishable from one that
           was forgotten, and the half-width stub is a deliberate choice: it marks the level
           without claiming the coverage the real markers give it. */
        drawLevels(ctx, levels, geomBase,
          { show: true, showLabels: true, showPrices: false, extendLeft: false });
      }
    } catch (e) { overlayError('Auto markers', e); }
  }
  };

  const mrkWhere = cfg('mrk.rendering');
  /* Behind everything: the levels become a background the price moves over, which is what someone
     wants when the markers are context rather than the subject. */
  if (mrkWhere === 'Behind Chart') drawMarkersNow();

  /* One pass normally. TWO when the markers are asked to sit between the candles and the
   * clusters, because that position does not exist inside a single pass: the loop draws each bar's
   * clusters and then its candle, so there is no moment at which every candle is down and no
   * cluster is. Splitting it creates that moment. Everything else about the order is unchanged,
   * and the second pass is only paid for when the setting asks for it. */
  const split = mrkWhere === 'Above Candles, behind clusters';

  const drawBar = (b, k, phase) => {
    b = easeLiveBar(b); // the forming bar settles instead of snapping - see liveEase
    const geom = { ...geomBase, x: k * bw + gap / 2 - panOff, w: cw, cellH };
    let marks = null;
    if (showClusters) {
      try { marks = IND.stackedImbalances(b, imbOpts); } catch { marks = null; }
      if (!marks) marks = fallbackImbalance(b, imbOpts);
      if (cfg('va.showVa')) geom.va = valueAreaOf(b);
    }

    // order matters: clusters, then the candle, then POC, then text last so the numbers are
    // never occluded by the candle body drawn over them
    if (showClusters) {
      /* THE REFERENCE'S SLOT LAYOUT, photographed off the owner's running install: once a bar is
       * wide enough, the candle stands in its own LEFT gutter and the cluster occupies the rest -
       * "candles next to each other and cluster on the right side of every single one", his
       * words. The candle is then never over the cells, so it draws at full strength; the
       * centred-slim treatment stays for narrower bars, where a gutter would starve the numbers
       * of the pixels they need. */
      const geomClus = gutterW ? { ...geom, x: geom.x + gutterW, w: cw - gutterW } : geom;
      const geomPoc = mergeK > 1 ? { ...geomClus, tick: clusTick, cellH: clusCellH } : geomClus;
      const ccBar = gutterW ? { ...cc, candleGutterW: gutterW, noCenterGutter: true } : cc;
      /* The fill pass draws the MERGED ladder on the merged lattice - a row is clusTick tall in
         price and clusCellH tall on screen. Everything else in this function keeps the true tick:
         the numbers, the point of control, the imbalances and the value area are all statements
         about one price level, and a merge is a statement about pixels. */
      if (phase !== 'candles') {
        drawClusters(ctx, clusBarOf(b),
          mergeK > 1 ? { ...geomClus, tick: clusTick, cellH: clusCellH } : geomClus,
          ccBar, basisFor);
      }
      /* A full-width body cannot sit on top of the thing it summarises - but the answer is a
       * NARROW body, not a hollow one.
       *
       * First attempt swapped every filled candle type to Bordered Candle, which draws an outline.
       * That was worse in the way that matters: a hollow rectangle over a grid of numbers still
       * fences off the cells it covers, and it stops reading as a candle at all - which is exactly
       * the "candles are hollow when I zoom in" report.
       *
       * Every footprint tool solves this the same way: keep the body solid and make it thin, so
       * the columns either side of it stay clear. The chosen candle type still decides HOW it is
       * drawn; only the width changes. */
      if (phase !== 'clusters') drawCandle(ctx, b, geom, { ...ccBar, slimBody: true });
      if (phase !== 'candles') {
        /* The POC rectangle belongs to the CLUSTERS, and draws whenever there are some.
         *
         * It used to appear over nothing: with the cluster type on Void - the shipped default,
         * and what Reset all returns to - no cells are drawn at all, so the box marked the
         * busiest row of a ladder that was not on screen. That is what `clusterOn` fixes and it
         * stays.
         *
         * The size thresholds that went in with it do NOT stay. They said a row under four
         * pixels or a column under fourteen had no individual cells to read, so the box
         * outweighed the bar it annotated - defensible in the abstract, wrong against the
         * reference, which marks its POC at every zoom and on columns far narrower than that.
         * The owner reported it exactly: "nor is there a POC there, we had a yellow rectangle
         * around it, but I don't know where it went". A mark whose whole job is "here is the
         * busiest price" is least replaceable precisely when the rows are too small to read
         * one by one. */
        /* ON THE ROW THAT IS ACTUALLY DRAWN. The box marks the busiest level, and when rows
           are merged the drawn row containing that level is the row it has to fit - a mark
           half in one row and half in the next is the "glitched, not in the right place"
           report, and it is the same rule the big-trade prints were rebuilt under. */
        if (showClusters && clusterOn) drawPoc(ctx, mergeK > 1 ? pocOnRow(b) : b, geomPoc, cc);
        if (showClusters) drawVaLines(ctx, geomClus, cc);
        /* The text pass reads the MERGED ladder only when merged numbers were asked for.
           Otherwise it gets the true one-tick bar, and mergeK is 1 there anyway - so the
           default is bit-for-bit the ladder that was always printed. */
        if (!dense) {
          const merged = mergeText && mergeK > 1;
          const tb = merged ? clusBarOf(b) : b;
          /* THE REFERENCE'S MERGED LADDER SPEAKS DELTA. Zoomed in, its Delta Ladder Profile
             prints the bid×ask pair per $1 row ("15k 0" - captured off the real app); zoomed
             out to merged rows it switches to ONE signed delta per band ("+21.5k", "+34k").
             The flag tells the text pass which voice to use - the merged bar is a summary, and
             a summary of a ladder is its delta. */
          clusterTextDrawn += drawClusterText(ctx, tb,
            merged ? { ...geomClus, tick: clusTick, cellH: clusCellH } : geomClus,
            merged ? { ...ccBar, mergedLadder: true } : ccBar,
            merged ? null : marks, basisFor(tb)) || 0;
        }
        if (cfg('va.showStackedImbalances') && marks.stacks?.length) drawStacks(ctx, marks.stacks, b, geomClus);
      }
    } else if (phase !== 'clusters' && cfg('chart.candleMode') !== 'None') {
      /* Distance view: filled directional candles carry the structure without the cell noise.
       *
       * NOT when the candle is switched OFF. This substitution ignored the setting entirely, so
       * zooming a TPO chart out past the cluster threshold - which is the zoom market profile is
       * read at - painted a full candle series straight through every profile, on a chart whose
       * Candle type says None. A control that is off must stay off; "the bars are too thin for
       * cells" is a reason to simplify what is drawn, never to draw something that was
       * unchecked.
       *
       * The HL fallback used to start at THREE pixels, and between one and three it read as
       * holes: an HL candle is ONLY its one-pixel wick, so at a 1-3px pitch neighbouring wicks
       * no longer touched and bare background showed between every pair of candles - "when I
       * zoom out there's holes in the chart, when I zoom in they disappear" (the holes were the
       * same bars, the bodies just came back above 3px). Wicks only seal up below ONE pixel,
       * where neighbouring centres round onto the same column; from one pixel up the body spans
       * the whole cell and the candles tile edge to edge, so the body color carries the
       * direction and the wick keeps the high-low tails. */
      drawCandle(ctx, b, geom, { ...cc, candleMode: bw < 1 ? 'HL' : 'Color Candle' });
    }
  };

  /* The bar passes are CLIPPED to the price pane. A wick can legitimately compute far off the
     scale now - a seam bar over a data gap is excluded from the autoscale on purpose - and
     without the clip it painted straight down through the indicator band below. */
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, plotW, L.price.h);
  ctx.clip();
  /* The drawings that are CONTEXT rather than marks - the fixed-range profile - go down first, so
     the candles read on top of them instead of through them. Inside the same clip as the bars. */
  Tools.render(ctx, toolGeom, 'under');
  if (split) {
    bars.forEach((b, k) => drawBar(b, k, 'candles'));
    drawMarkersNow();
    bars.forEach((b, k) => drawBar(b, k, 'clusters'));
  } else {
    bars.forEach((b, k) => drawBar(b, k, 'all'));
  }
  ctx.restore();

  /* ---- CPL: a finished period, parked on the left to trade against ----
      ONE LAYER ABOVE THE CANDLES - owner, 2026-10-01: "run the CPR into the candles by
      scrolling left [and] the candles ... mixes, it's on the same layer ... move the CPR a
      level above the candles." Both columns moved down the frame to after the candle pass:
      a candle scrolling under a column now passes UNDER it, the way a level scrolls under a
      drawing, instead of painting through it. */
  if (cplW > 0) {
    try {
      const lcfg = CPR.buildCplConfig(cfg, fontStack(cfg('chart.font')));
      const prof = CPR.cplProfile(bars, lcfg, sessionName());
      if (prof) {
        /* NOTHING CROSSES THE SEAM - the left column earns the same per-frame insurance the
           CPR got when mid-drag fractional geometry let a row stick past its boundary and the
           owner saw "red and blue candles sticking out" while adjusting. Drawing the CPL raw
           left that door open on this side. */
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, cplW, geomBase.clipBottom);
        ctx.clip();
        CPR.drawCpr(ctx, prof, { ...geomBase, gutterX: 0, gutterW: cplW }, lcfg);
        ctx.restore();
      }
    } catch (e) { overlayError('CPL', e); }
  }

  /* ---- CPR: the period profile, or the live book, in its own column - above the candles, with the CPL ---- */
  if (cprW > 0) {
    try {
      const ccfg = CPR.buildCprConfig(cfg, fontStack(cfg('chart.font')));
      /* PARKED ON THE WALL (owner: the column "should sit more to the right side on the wall
         frame side"): the CPR's right edge is the plot's right edge, so its seam - the handle
         x published in S.colEdges - is also its true drawn edge. The old parking spot sat
         edgePad short of the wall (the breathing lane lay to its RIGHT), so the handle floated
         up to two hundred pixels away from the column it resized, dragged the chart while the
         column barely seemed to move, and every adjustment read as glitched. */
      const cgeom = { ...geomBase, gutterX: plotW - cprW, gutterW: cprW, tickPrice: exchangeTick() };
      /* NOTHING CROSSES THE SEAM: per-frame insurance. Mid-drag fractional geometry can put a
         row or the period candle a half-pixel past the boundary, and the owner saw exactly
         that as "red and blue candles sticking out" while adjusting. */
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotW - cprW, 0, cprW, geomBase.clipBottom);
      ctx.clip();
      try {
        if (ccfg.period === 'Live DOM') {
          // no book yet - a connecting feed shows the traded profile rather than an empty column
          /* domVenueTick: the ladder bins 1:1 with the venue's own minimum tick, like the reference */
          if (S.book) CPR.drawDom(ctx, S.book, cgeom, { ...ccfg, domVenueTick: exchangeTick() });
          else {
            const prof = CPR.cprProfile(bars, { ...ccfg, period: 'Visible range' }, 0);
            if (prof) CPR.drawCpr(ctx, prof, cgeom, ccfg);
          }
        } else {
          const prof = CPR.cprProfile(bars, ccfg, sessionName());
          if (prof) CPR.drawCpr(ctx, prof, cgeom, ccfg);
        }
      } finally { ctx.restore(); }
    } catch (e) { overlayError('CPR', e); }
  }
  /* ---- candle statistics: volume and delta printed above each candle ----
     The reference's left-toolbar "CS" plug-in: total volume with the delta under it, delta in
     the side colours. A bar is skipped as soon as the wider of its two figures no longer fits
     the bar spacing - a half-printed number reads as damage, an absent one reads as zoom. */
  if (cfg('cs.show') && (cfg('cs.showVolume') || cfg('cs.showDelta'))) {
    const fsz = cfg('cs.fontSize') || 10;
    const shorten = cfg('cs.shortNumbers');
    const showV = cfg('cs.showVolume');
    const showD = cfg('cs.showDelta');
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotW, L.price.h);
    ctx.clip();
    ctx.font = `${fsz}px ${PALETTE.uiNum}`;
    ctx.textAlign = 'center';
    for (let k = 0; k < bars.length; k++) {
      const b = bars[k];
      const vTxt = showV ? (shorten ? short(b.volume) : full(b.volume, 0)) : '';
      const dTxt = showD ? (shorten ? short(b.delta) : full(b.delta, 0)) : '';
      const w = Math.max(vTxt ? ctx.measureText(vTxt).width : 0, dTxt ? ctx.measureText(dTxt).width : 0);
      if (w > bw - 2) continue;
      const x = barX(k);
      let yLine = Math.round(yOf(b.high)) - 4;
      /* One number per bar, in a row across the whole chart - which is the case draw.js already
         says shows a resampled baseline most, and there is one of these above every candle. */
      const csGrid = MRK.pixelGrid ? MRK.pixelGrid() : { snap: Math.round };
      if (dTxt) {
        ctx.fillStyle = b.delta >= 0 ? PALETTE.buy : PALETTE.sell;
        ctx.fillText(dTxt, csGrid.snap(x), csGrid.snap(yLine));
        yLine -= fsz + 2;
      }
      if (vTxt) {
        ctx.fillStyle = cfg('colors.csVolume');
        ctx.fillText(vTxt, csGrid.snap(x), csGrid.snap(yLine));
      }
    }
    ctx.textAlign = 'left';
    ctx.restore();
  }

  /* ---- TPO, OVER the price ----
   *
   * It used to be painted here-but-earlier, before the clusters and the candles, and a footprint
   * chart then buried it completely: every cluster cell is an opaque rectangle over the whole bar
   * width, so the profile went under them and the one thing TPO is for - the silhouette, where
   * price spent its time - was invisible. That is what "cannot see the profile" was.
   *
   * The reference draws it over the price area, which is also the only reading under which a "TPO
   * Profile opacity" control means anything: opacity is a statement about what is UNDERNEATH.
   *
   * Over the candles, under the events. Liquidations, big trades and drawings still land on top,
   * because those are things that HAPPENED at a moment and the profile is the accumulated
   * background they happened against.
   */
  if (cfg('tpo.show')) {
    try {
      /* The row tick, sized to be READ. At x1 a whole session's range divides into hundreds of
       * $-tick rows - 594 of them on one trending day, each a fraction of a pixel, and the entire
       * profile rendered as a hairline smear that read as "TPO is broken, there is none". The
       * reference expects the user to set a TPO tick; the default here sizes itself instead:
       * x1 (the shipped value) means "pick the first ladder rung that gives letter-height rows in
       * the current view", and any explicit multiplier above 1 is used verbatim. */
      let tpoMult = cfg('tpoSet.ticksPerBarMult');
      let tpoAuto = false;
      if (tpoMult <= 1) {
        const span = Math.max(1e-9, S.vp.priceHi - S.vp.priceLo);
        const rowPxAt1 = L.price.h / Math.max(1, span / tick);
        /* THE ROW HEIGHT IS ALLOWED TO DRIFT BEFORE THE LADDER MOVES.
         *
         * This picked the first rung giving an eight-pixel row from the CURRENT price span, and
         * the span changes on every frame of a zoom - so a wheel notch could cross a rung
         * boundary, and crossing it re-buckets the model: every session's rows, value area and
         * POC are recomputed at a different grid and the whole page reshuffles mid-gesture.
         * That is the "it glitches when I zoom in and out" report, and it is also why the
         * profile appeared to change shape rather than size.
         *
         * The reference does not do this at all - its TPO tick is a number you set
         * (clusterMultiplierTPO, 8 on his install) and zooming only ever scales. Auto stays,
         * because a sane default matters more here than there, but it HOLDS: the rung in force
         * is kept while it still draws a row between five and twenty pixels, which is most of a
         * zoom range, and only a change big enough to leave that band re-buckets anything. */
        /* AND IT HOLDS HARDER WHILE THE VIEW IS ACTUALLY MOVING.
         *
         * The band above is the right one to sit at REST - a row between five and twenty pixels
         * is a readable profile. Applied every frame of a gesture it still re-buckets several
         * times across a long zoom: measured on a TPO chart, one wheel gesture from 1,920 bars
         * down to 34 moved the ladder four times - 20, 10, 4, 2 - and each move recomputes every
         * session at a new grid and reshuffles the page under the pointer. Four jumps in one
         * gesture is what "a bit glitchy when I zoom" is.
         *
         * So while the camera is in motion the tolerance widens and the rung rides it out; the
         * moment the view settles the tight band applies again and it re-buckets once, with the
         * hand already still. Wider, not infinite: holding a rung through an arbitrary zoom would
         * balloon the rows instead of jumping them, which is worse because it lies about the
         * scale rather than admitting it changed. */
        const rowPxFor = (m) => rowPxAt1 * m;
        const held = S.tpoAutoMult;
        const loPx = still ? 5 : 3;
        const hiPx = still ? 20 : 40;
        if (held && rowPxFor(held) >= loPx && rowPxFor(held) <= hiPx) {
          tpoMult = held;
        } else {
          const need = 8 / Math.max(rowPxAt1, 1e-6);
          tpoMult = [1, 2, 4, 5, 10, 20, 25, 50, 100].find((n) => n >= need) ?? 100;
          S.tpoAutoMult = tpoMult;
        }
        tpoAuto = tpoMult > 1;
      }
      /* Built from the WHOLE loaded window, not the visible slice. A session cut at the viewport
       * edge is a different session: its letters, value area and POC all changed as you panned,
       * which is data lying about itself. Memoised, because sessions only change when the bars or
       * the row tick do - never per frame. */
      const model = memo('tpo', [barsId, tick, tpoMult, cfg('tpo.periodMinutes'), cfg('tpo.splitBy'),
        sessionName(), cfg('tpo.vaPerc'), cfg('tpoVa.useVolumeForVa'), cfg('tpoIb.candles'),
        cfg('tpoSingle.minRows'), cfg('tpoTails.btMinRows'), cfg('tpoTails.stMinRows'),
        cfg('tpoPoor.phMinBlocks'), cfg('tpoPoor.plMinBlocks'),
      ], () => PRO.tpo(SRC, {
        periodMs: cfg('tpo.periodMinutes') * 60_000,
        splitBy: cfg('tpo.splitBy'),
        sessionKind: cfg('tpo.splitBy'),
        session: sessionName(),
        tickSize: tick,
        ticksPerBar: tpoMult,
        valueAreaPct: cfg('tpo.vaPerc') / 100,
        useVolumeForVa: cfg('tpoVa.useVolumeForVa'),
        ibCandles: cfg('tpoIb.candles'),
        singleMinRows: cfg('tpoSingle.minRows'),
        buyTailMinRows: cfg('tpoTails.btMinRows'),
        sellTailMinRows: cfg('tpoTails.stMinRows'),
        poorHighMinBlocks: cfg('tpoPoor.phMinBlocks'),
        poorLowMinBlocks: cfg('tpoPoor.plMinBlocks'),
      }));
      /* MERGED PROFILES, folded from the same store the TPO Flow board writes.
       *
       * A composite is a real session object built by re-running the model over the range with
       * the split off, so everything downstream - blocks, value area, rays, structure, caption -
       * treats it as one profile because it IS one. Memoised on the merge signature: folding
       * rebuilds a profile, which is not frame work. */
      syncTpoMerges();
      const merged = TPOM.foldSessions
        /* Keyed on barsId as well as the model it folds. The model is itself memoised on barsId,
           so the object identity already carries it - but a key that only a second lookup proves
           correct is a key nobody can check, and verify:memos is right to insist. */
        ? memo('tpoMerge', [barsId, model, TPO_MERGES.sig], () => {
          const groups = TPOM.foldSessions(model.sessions, SRC, model.opts || {}, TPO_MERGES.list);
          return groups.some((g) => g.merged)
            ? { ...model, sessions: groups.map((g) => g.session) }
            : model;
        })
        : model;
      if (TPO.drawTpoSessions && merged.sessions) {
        /* Model indices are into SRC; the frame's barX speaks visible-slice indices. */
        const tpoGeom = { ...geomBase, barsW, legendH, legendW: legendWidth,
          barX: (i) => geomBase.barX(i - view.from) };
        const tcfg = TPO.buildTpoConfig(cfg, fontStack(cfg('chart.font')));
        tcfg.pendingKey = S.tpoPending;
        if (tpoAuto) tcfg.ticksPerBarMult = `${tpoMult} auto`;
        /* Clipped to the price pane, which is what lets a session that begins off-screen be drawn
           at its TRUE x and simply run out of the left edge. The renderer used to clamp such a
           session to x=0 instead, and every off-screen session then stacked on that same column:
           three days of letters superimposed in one smear at the left margin. */
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, plotW, L.price.h);
        ctx.clip();
        TPO.drawTpoSessions(ctx, merged, tpoGeom, tcfg);
        ctx.restore();
      } else {
        // baseline renderer: fewer panels honoured, but never a blank overlay
        drawTpo(ctx, model, { ...geomBase, tpoX: 0 }, {
          showLetters: cfg('tpoBlocks.showLetters'),
          minBarHeightForLetters: cfg('tpoBlocks.minFontForLetters'),
          showInitialBalance: cfg('tpoIb.show'),
          letterWidth: 7 * cfg('tpoSet.widthMultiplier'),
        });
      }
    } catch (err) {
      /* IT SAYS SOMETHING, ONCE.
       *
       * This was a bare `catch {}` and it cost a day: a ReferenceError thrown every frame inside
       * it left the TPO layer completely blank with nothing anywhere to say why, and the bug read
       * as "TPO does not work". The overlay is still optional - a throw here must never take the
       * chart down - but an exception that repeats sixty times a second is reported the first
       * time it happens and then kept quiet. */
      if (!tpoThrew) {
        tpoThrew = true;
        console.error('TPO layer threw and was skipped:', err);
      }
    }
  }


  if (cfg('va.showNakedPoc')) {
    drawNakedPocs(
      ctx,
      /* Keyed on the VISIBLE window, not just the loaded one.
       *
       * nakedPocs is computed over `bars` - the visible slice - and returns indices into it, which
       * drawNakedPocs turns straight into x positions. barsId identifies the loaded window and
       * says nothing about the viewport, so panning or zooming without a reload returned the
       * cached list and drew every ray against a bar that was no longer there. The memo was
       * quietly answering a question nobody had asked since the last data load.
       *
       * The other memo below is keyed correctly for the opposite reason: it computes over SRC, the
       * whole loaded window, which is exactly what barsId identifies. */
      memo('npoc',
        [barsId, view.from, view.to, cfg('va.nakedPocLookBack'), cfg('va.nakedPocLookForward')],
        () => nakedPocs(bars, cfg('va.nakedPocLookBack'), cfg('va.nakedPocLookForward'))),
      bars,
      { ...geomBase, barsW },
      { nakedPocOpacity: cfg('va.nakedPocOpacity'), nakedPocWidth: cfg('va.nakedPocWidth') },
    );
  }

  /* ---- liquidations, over the clusters: a forced close is an event, not a background ---- */
  if (cfg('rekt.show') && REKT.drawRekt) {
    try {
      S.rektSizeKey = REKT.drawRekt(ctx, S.rekt, {
        ...geomBase,
        barsW,
        /* The BAR that contains a print, for the clamp. Binary search, NOT arithmetic off
           bars[0]: the loaded range has seams (recorder gaps, archive boundaries), and
           index-by-division lands on the wrong bar past the first seam - every print after it
           then borrowed a wrong bar's range. Off-range returns nothing, so the print keeps its
           own price; off-window prints never draw anyway, because xOfTime rejects them. */
        barAt: (ms) => {
          if (!bars.length || ms < bars[0].timeStart) return null;
          let lo = 0;
          let hi = bars.length - 1;
          while (lo < hi) {
            const m = (lo + hi + 1) >> 1;
            if (bars[m].timeStart <= ms) lo = m;
            else hi = m - 1;
          }
          return bars[lo] ?? null;
        },
      }, REKT.buildRektConfig(cfg, fontStack(cfg('chart.font'))));
    } catch { /* an overlay must never take the chart down */ }
  }

  /* ---- big trades, over the clusters unless the panel said otherwise ---- */
  drawBigTradePanels(false, geomBase, barsW, bars.length - 1);

  /* THE PRINT UNDER THE POINTER, in words. Published after the marks are down, because the hover
     is matched by KEY - the print itself - rather than by index: the list is rebuilt every frame
     and an index into it would name a different trade the moment one scrolls off. */
  S.markHits = markHits;
  if (S.markHover && BT.drawMarkTip) {
    const hit = markHits.find((m) => m.key === S.markHover);
    /* THE BUBBLES SPEAK FOR THEMSELVES. Owner, 2026-10-02, hovering a bubble: "it says limit
       sadly... it should be market sell... they shouldn't even be a hover pop up on them. It
       should just be a bubble." The readout now belongs to the liquidation marks alone - a
       print's circle is drawn exactly where it happened and needs no second voice on the cursor. */
    if (hit && hit.kind === 'liq') {
      try {
        BT.drawMarkTip(ctx, { ...geomBase, barsW }, hit, fontStack(cfg('chart.font')));
      } catch { /* a readout must never take the chart down */ }
    }
  }

  /* ---- where the archive ends and the tape begins ----
     The venue publishes yesterday's file about a day late, so today's bars exist only from the
     moment this server started listening. That leaves a real hole, and an unexplained hole reads
     as a broken chart. Name it instead: the boundary is data, not damage, and it closes itself
     when tomorrow's archive lands. */
  {
    const firstLive = bars.findIndex((b) => b.fromLive);
    if (firstLive > 0) {
      const bx = Math.round(barX(firstLive) - bw / 2) + 0.5;
      ctx.strokeStyle = PALETTE.inkFaint;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx, L.price.h);
      ctx.stroke();
      ctx.setLineDash([]);
      /* The DIVIDER stays; the sentence goes.
       *
       * Bars right of this line were recorded by this server rather than pulled from the venue's
       * published archive, and they can be revised when tomorrow's archive lands. That is worth
       * marking and not worth a sentence printed across the chart on every session that has live
       * data - which is all of them. The line says "something changes here"; the status bar's
       * source readout says what. */
    }
  }

  /* ---- overlays ---- */
  const VWAP_ANCHOR_MAP = {
    'UTC+00': 'utc-day', Session: 'utc-day', 'Chart day': 'utc-day',
    'Chart Week': 'utc-week', 'Chart Month': 'utc-month',
    'Visible Range': 'visible', 'Full data': 'full',
  };
  /* VWAP is computed over the WHOLE loaded window, then sliced to what is on screen.
   *
   * It used to be computed over the visible bars, which meant a UTC-day anchored VWAP restarted
   * from whichever bar happened to be at the left edge. Scroll the first half of the day off the
   * screen and the line moved - a different average, drawn with the same confidence, and the one
   * indicator whose entire job is to be a fixed reference that everyone agrees on. A VWAP that
   * changes when you scroll is not a VWAP.
   *
   * "Visible Range" is the exception, and the only one: that anchor MEANS the viewport, so it is
   * the one case where recomputing on every pan is the correct answer rather than the bug. */
  /* The memo holds the FULL series and the slice happens outside it, per frame. The slice used
   * to live inside the memoised value, which forced view.from/view.to into the key - and at high
   * zoom-out a pan crosses a bar boundary every frame, so the whole-window VWAP (every cell of
   * every loaded bar) was recomputed sixty times a second to move the window one bar. Slicing an
   * array is nanoseconds; that is the part that belongs in the frame. */
  const vwapSeries = (anchorMode, opts) => {
    const overVisible = anchorMode === 'visible';
    /* Only the Session anchor shifts the day boundary; every other mode is a calendar one and
       must stay on the calendar, or changing the session would silently move a UTC VWAP. */
    const session = cfg('vwap.anchor') === 'Session' ? sessionName() : undefined;
    return IND.vwap(overVisible ? bars : SRC, { anchor: anchorMode, session, ...opts });
  };
  const vwapKey = (anchorMode) => (anchorMode === 'visible'
    ? [barsId, view.from, view.to, anchorMode, cfg('data.session')]
    /* The session belongs in the key: without it, switching session leaves the memo holding a
       series cut on the old boundary and the line does not move until something else invalidates. */
    : [barsId, anchorMode, cfg('data.session')]);
  const vwapSlice = (anchorMode, out) => (anchorMode === 'visible' ? out : out.slice(view.from, view.to + 1));

  if (cfg('vwap.show') && IND.vwap) {
    try {
      const anchorMode = VWAP_ANCHOR_MAP[cfg('vwap.anchor')] || 'utc-day';
      const series = vwapSlice(anchorMode, memo('vwap', [...vwapKey(anchorMode), tick,
        cfg('vwap.stDev1Mult'), cfg('vwap.stDev2Mult'), cfg('vwap.stDev3Mult')],
      () => vwapSeries(anchorMode, {
        tickSize: tick,
        mult: [cfg('vwap.stDev1Mult'), cfg('vwap.stDev2Mult'), cfg('vwap.stDev3Mult')],
      })));
      drawVwap(ctx, series, bars, { ...geomBase, barsW }, {
        show: true, lineWidth: cfg('vwap.lineWidth'), fillBands: cfg('vwap.fillBands'),
        showNaked: cfg('vwap.showNaked'), dash: cfg('vwap.dash'), lineCap: cfg('vwap.lineCap'),
        bandOpacity: cfg('vwap.bandOpacity'),
        stDev1: cfg('vwap.stDev1'), stDev2: cfg('vwap.stDev2'), stDev3: cfg('vwap.stDev3'),
        /* The reference's own window, control for control - every one of these is read by
           drawVwap, which the cfgkeys gate enforces in both directions. */
        showLine: cfg('vwap.showLine'), color: cfg('vwap.color'),
        customDash: cfg('vwap.customDash'), customDashGap: cfg('vwap.customDashGap'),
        nakedWidth: cfg('vwap.nakedWidth'),
        stDev1Fill: cfg('vwap.stDev1Fill'), stDev2Fill: cfg('vwap.stDev2Fill'),
        stDev3Fill: cfg('vwap.stDev3Fill'),
        stDevUpColor: cfg('vwap.stDevUpColor'), stDevDownColor: cfg('vwap.stDevDownColor'),
        stDevWidth: cfg('vwap.stDevWidth'),
        stDevDashCustom: cfg('vwap.stDevDashCustom'), stDevDashGap: cfg('vwap.stDevDashGap'),
      });

      /* THE VWAP'S OWN PRICE TAG, in the last price tag's grammar.
       *
       * A level you trade against has to be readable without hovering it - the last price gets a
       * tag on the axis and a line reaching the edge, and the session VWAP is the other number on
       * a footprint chart people size positions off. It carries the level's colour on the tag's
       * BORDER with white figures, which is how every other level tag here is drawn; only the
       * last price is a solid fill, because there is only one of those. */
      const vwapCol = cfg('colors.vwap') || PALETTE.vwap;
      let lastVwap = null;
      for (let i = series.length - 1; i >= 0; i--) {
        if (series[i] && Number.isFinite(series[i].vwap)) { lastVwap = series[i].vwap; break; }
      }
      if (lastVwap != null) {
        const vy = yOf(lastVwap);
        if (vy >= 0 && vy <= L.price.h) {
          if (cfg('vwap.extendRight') && bars.length) {
            ctx.save();
            ctx.strokeStyle = vwapCol;
            ctx.globalAlpha = 0.7;
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1;
            ctx.beginPath();
            const ry = Math.round(vy) + 0.5;
            ctx.moveTo(barX(bars.length - 1), ry);
            ctx.lineTo(barsW, ry);
            ctx.stroke();
            ctx.restore();
          }
          if (cfg('vwap.showAxisLabel')) {
            axisTag(ctx, plotW, vy, full(lastVwap, S.priceDp ?? 1), PALETTE.panel2, '#ffffff', vwapCol, cfg('vwap.labelFontSize'));
          }
        }
      }
    } catch (e) { overlayError('VWAP', e); }
  }

  /* The second and third lines: same maths, their own anchor and look, no bands or naked levels -
     those belong to the primary. A week line over a day line is two questions on one pane.

     The paths are written out rather than built from a counter. cfg(`vwap.vwap${n}Width`) worked
     perfectly and read as dead to the settings audit, which can only match literals - and a field
     the audit calls dead is a field someone deletes later. Explicit beats clever here. */
  const VWAP_EXTRA = [
    { n: 2, show: 'vwap.vwap2Show', mode: 'vwap.vwap2Mode', width: 'vwap.vwap2Width',
      color: 'vwap.vwap2Color', dash: 'vwap.vwap2Dash' },
    { n: 3, show: 'vwap.vwap3Show', mode: 'vwap.vwap3Mode', width: 'vwap.vwap3Width',
      color: 'vwap.vwap3Color', dash: 'vwap.vwap3Dash' },
  ];
  for (const v of VWAP_EXTRA) {
    if (!cfg(v.show) || !IND.vwap) continue;
    try {
      // the second and third lines have the same problem and the same fix as the primary
      const anchorMode = VWAP_ANCHOR_MAP[cfg(v.mode)] || 'utc-week';
      const series = vwapSlice(anchorMode, memo(`vwap${v.n}`, [...vwapKey(anchorMode), tick],
        () => vwapSeries(anchorMode, { tickSize: tick, mult: [1, 2, 3] })));
      drawVwap(ctx, series, bars, { ...geomBase, barsW }, {
        show: true,
        lineWidth: cfg(v.width),
        color: cfg(v.color),
        dash: cfg(v.dash),
        /* One choice for all three lines: the cap is a look, not a per-line fact. */
        lineCap: cfg('vwap.lineCap'),
        /* Each extra line owns whether it takes the numeric spacing; the spacing itself is shared,
           because two different custom gaps on one chart is a preference nobody has. */
        customDash: cfg(v.n === 2 ? 'vwap.vwap2DashCustom' : 'vwap.vwap3DashCustom'),
        customDashGap: cfg('vwap.customDashGap'),
        fillBands: false, showNaked: false,
      });
    } catch { /* optional */ }
  }

  /* Bollinger Bands under the moving averages: the tint is context, the MAs are signals. */
  if (cfg('bb.show')) {
    try {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, plotW, L.price.h);
      ctx.clip();
      const bbAll = memo('bb', [barsId, cfg('bb.length'), cfg('bb.mult')],
        () => bollingerSeries(SRC, cfg('bb.length'), cfg('bb.mult')));
      const seg = {
        basis: bbAll.basis.slice(view.from, view.to + 1),
        upper: bbAll.upper.slice(view.from, view.to + 1),
        lower: bbAll.lower.slice(view.from, view.to + 1),
      };
      const fillPct = cfg('bb.fillOpacity');
      if (fillPct > 0) {
        ctx.globalAlpha = fillPct / 100;
        ctx.fillStyle = cfg('bb.bandColor');
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < seg.upper.length; i++) {
          const v = seg.upper[i];
          if (v == null) continue;
          if (pen) ctx.lineTo(barX(i), yOf(v));
          else ctx.moveTo(barX(i), yOf(v));
          pen = true;
        }
        for (let i = seg.lower.length - 1; i >= 0; i--) {
          const v = seg.lower[i];
          if (v == null) continue;
          ctx.lineTo(barX(i), yOf(v));
        }
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      const bbLine = (arr, colour) => {
        ctx.strokeStyle = colour;
        ctx.lineWidth = cfg('bb.lineWidth');
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i];
          if (v == null || !Number.isFinite(v)) { pen = false; continue; }
          if (pen) ctx.lineTo(barX(i), yOf(v));
          else ctx.moveTo(barX(i), yOf(v));
          pen = true;
        }
        ctx.stroke();
      };
      bbLine(seg.upper, cfg('bb.bandColor'));
      bbLine(seg.lower, cfg('bb.bandColor'));
      bbLine(seg.basis, cfg('bb.basisColor'));
      ctx.restore();
    } catch (e) { overlayError('Bollinger Bands', e); }
  }

  /* The moving averages, on the price pane under the markers. Same window contract as every
     series: computed over the loaded window, sliced for the frame, warm-up shown as absence. */
  if (cfg('ma.show')) {
    try {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, plotW, L.price.h);
      ctx.clip();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const MA_LINES = [
        [cfg('ma.ma1Show'), cfg('ma.ma1Type'), cfg('ma.ma1Len'), cfg('ma.ma1Color'), cfg('ma.ma1Width')],
        [cfg('ma.ma2Show'), cfg('ma.ma2Type'), cfg('ma.ma2Len'), cfg('ma.ma2Color'), cfg('ma.ma2Width')],
        [cfg('ma.ma3Show'), cfg('ma.ma3Type'), cfg('ma.ma3Len'), cfg('ma.ma3Color'), cfg('ma.ma3Width')],
      ];
      MA_LINES.forEach(([on, type, len, colour, width], idx) => {
        if (!on) return;
        const all = memo(`ma${idx}`, [barsId, type, len], () => maSeries(SRC, type, len));
        const seg = all.slice(view.from, view.to + 1);
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < seg.length; i++) {
          const v = seg[i];
          if (v == null || !Number.isFinite(v)) { pen = false; continue; }
          const x = barX(i);
          if (pen) ctx.lineTo(x, yOf(v));
          else ctx.moveTo(x, yOf(v));
          pen = true;
        }
        ctx.stroke();
      });
      ctx.restore();
    } catch (e) { overlayError('Moving averages', e); }
  }

  // the default: over the price, which is where a level someone is trading against belongs
  drawMarkersNow();

  /* Each marker's price on the axis, in its own colour, below the last-price tag so that one
     always wins the overlap - it is the only number on the axis that changes every tick. */
  {
    /* The last price OWNS its band of the axis: a level tag sliding under the live chip left
       a grey sliver peeking out, which read as a rendering fault rather than two facts. The
       weaker tag yields, exactly as the reference resolves the same collision. */
    const lastBandY = yOf(bars[bars.length - 1]?.close);
    /* AND SO DOES EVERY TAG THAT WINS. Level tags only yielded to the LIVE price and happily sat
       on each other: dHigh and dVAH are ten dollars apart on a zoomed chart, and two opaque chips
       one pixel offset read as one corrupt chip. Nearest-to-the-last-price is drawn first, since
       that is the level price is actually working against, and anything that would land inside an
       already-printed chip is dropped rather than layered - the line and its label still say what
       it is, and the axis stays readable. */
    /* THE BAND IS THE TAG, not a number that used to look about right. At 13 against a tag that
       is 16 points tall, two levels fourteen points apart both cleared the test and printed one
       over the other - the exact overlap this pass exists to prevent, visible on any chart with
       the day's open and low a few dollars apart. One hairline of air on top. */
    const BAND = axisTagH() + 1;
    /* THE LAST PRICE OCCUPIES TWO BOXES AND ONLY EVER RESERVED ONE.
     *
     * The bar timer is drawn directly under the price chip - the pair is deliberately one object,
     * "the price above, the clock below" - and it is drawn LATER, over whatever is there. So a
     * level within one tag-height BELOW the last price cleared this test, printed, and was then
     * painted over by the countdown: on the production phone build, pdOpen at 77,073 sitting
     * half-hidden behind 0:46. The clock's band is reserved with the price's. */
    const placed = Number.isFinite(lastBandY) ? [lastBandY] : [];
    if (Number.isFinite(lastBandY) && cfg('chart.showTimer') && S.live) placed.push(lastBandY + BAND);
    /* The drawing layer's own levels join the queue rather than getting a second, competing
       placement pass: a profile's POC and a day's VAH are the same kind of fact about the same
       axis, and two placers would happily print them on top of each other. */
    const drawn = Tools.axisLevels()
      .map((t) => ({ y: yOf(t.price), price: t.price, colour: t.color, fromX: t.fromX }))
      .filter((t) => Number.isFinite(t.y));
    const byNearest = [...markerTags, ...drawn]
      .filter((t) => t.y > 0 && t.y < L.price.h)
      .sort((a, b) => Math.abs(a.y - lastBandY) - Math.abs(b.y - lastBandY));
    for (const t of byNearest) {
      /* HIS RULE: an automarker's price chip NEVER disappears. Zoomed out, levels a few dollars
         apart used to drop their axis chips to avoid overlapping - now they simply overlap, the
         same answer as the name plates on the chart. The live price chip is painted after this
         pass, so it still reads on top of any of these. */
      placed.push(t.y);
      /* The run from where a drawing's line stops to the tag that reads it, in ONE stroke.
       *
       * The drawing layer is clipped to the bars and the axis sits on the far side of the
       * live-edge padding, so drawn over there the dashes stopped sixty pixels short of the chip
       * they were pointing at - a line that trails off before it arrives. Drawn here they finish.
       * Only for levels that ask for it: a profile's POC belongs to a range, not to the edge. */
      if (Number.isFinite(t.fromX) && t.fromX < plotW - 4) {
        ctx.save();
        ctx.strokeStyle = t.colour;
        ctx.globalAlpha = 0.7;
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        const ry = Math.round(t.y) + 0.5;
        ctx.moveTo(Math.max(0, t.fromX), ry);
        ctx.lineTo(plotW, ry);
        ctx.stroke();
        ctx.restore();
      }
      /* On the axis, not cut into it. The ground was PALETTE.bg - DARKER than the panel grey the
         axis column is painted in - so every level tag read as a hole punched through the strip
         while the crosshair's own readout, on the same axis, sat on it as a raised chip. Same
         ground for both now: a tag is a chip, and the axis is the thing it sits on. */
      /* THE COVERED CHIP STEPS ASIDE. The live price tag paints after this pass and always
         wins its band, so a level sitting at (or within half a tag of) the live price - dOpen
         on a flat morning, exactly the owner's screenshot - had its chip half-printed under a
         solid tag: mangled, off-centre, unreadable. That chip now draws stacked flush ABOVE
         the live tag: same column, its own full row, centred, readable. The dashed leader
         below still points at the level's true height, and the chip returns to it the moment
         price moves away. */
      const chipH = axisTagH();
      const chipY = Math.abs(t.y - lastBandY) < chipH / 2 ? lastBandY - chipH : t.y;
      axisTag(ctx, plotW, chipY, full(t.price, S.priceDp ?? 1), PALETTE.panel2, PALETTE.ink, t.colour, null, PHONE, null, true);
    }
  }

  /* ---- last price marker on the axis ---- */
  const last = bars[bars.length - 1];
  const lastY = yOf(last.close);
  if (lastY > 0 && lastY < L.price.h) {
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = last.close >= last.open ? PALETTE.buy : PALETTE.sell;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(lastY) + 0.5);
    ctx.lineTo(plotW, Math.round(lastY) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    axisTag(ctx, plotW, lastY, full(last.close, S.priceDp ?? 1), last.close >= last.open ? PALETTE.buy : PALETTE.sell, '#ffffff');
  }

  /* ---- panes ---- */

  /* A visible divider at the top of every pane, and a hover state on it. Without the line there is
     nothing to say the boundary can be dragged; without the hover there is nothing to say it is
     THIS pixel row rather than somewhere near it. The band lights up across the full width and the
     cursor is already ns-resize, so the affordance and the hit area agree - a highlight narrower
     than the grab zone teaches the wrong target. */
  /* ONE clean ground for the whole band below the price pane - the panes AND the seams between
     them. Per-pane fills left the spacer rows transparent, so whatever the price pane had painted
     showed through the gaps and the band read as a hole with candles in it. */
  if (L.list.length) {
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, L.price.h, plotW, Math.max(0, L.timeY - L.price.h));
  }

  /* The vertical grid is drawn once, top to bottom, BEFORE the panes exist - so filling each pane
     erased it there and the indicators lost their time gridlines. Put them back inside the panes
     rather than reordering the whole frame: the background has to land under the pane's own
     content either way. */
  if (cfg('grid.showXGrid')) {
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.setLineDash(cfg('grid.style') === 'Solid' ? [] : [1, 2]);
    for (const t of tt) {
      /* The bar's ANCHOR, same as the price pane's pass above and the label below - the line, the
         candle it crosses and the timestamp under it are one object in three places. */
      const x = Math.round(anchorX(t.index)) + 0.5;
      if (x > barsW) continue;
      for (const pane of L.list) {
        ctx.beginPath();
        ctx.moveTo(x, pane.y);
        ctx.lineTo(x, pane.y + pane.h);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }

  for (const pane of L.list) {
    const hot = S.paneHover && S.paneHover.type === 'resize' && S.paneHover.id === pane.id;
    const y = Math.round(pane.y);
    if (hot) {
      ctx.fillStyle = withAlpha(PALETTE.ink, 0.1);
      ctx.fillRect(0, y - 3, plotW, 7);
    }
    ctx.fillStyle = hot ? PALETTE.inkDim : PALETTE.line;
    /* through the axis gutter to the wall - a pane is a window, and its sill does not stop
       where the numbers start */
    ctx.fillRect(0, y - 1, hot ? plotW : W, 2);
  }

  /* labelFont travels with the per-frame geometry every pane renderer already receives, which is
     how the "Indicator label font size" setting reaches the only place that draws that label. */
  /* THE PANES SIT ON THE SAME GRID AS EVERYTHING ELSE. Thirty-eight fills and baselines in
     panes.js and not one of them snapped: the CVD line's zero rule, every delta bar, every open
     interest candle and every label was placed at whatever fraction of a device pixel it landed
     on. Same flag as the bars, so a pan stays smooth and the resting frame is sharp. */
  /* THE PANES MEASURE FROM THE CANDLE, not from the slot - see anchorX. Off a footprint the
     two are the same number. `hoverIndex` is the bar under the crosshair, in the SLICE the
     panes are handed, so a pane header can read the bar being pointed at instead of always
     the newest one: that is what makes the alignment checkable rather than merely true. */
  const pg = { plotW: barsW, barX: anchorX, barW: bw, labelFont: cfg('chart.indicatorLabelFontSize'), fullW: W, axisX: plotW,
    hoverIndex: S.hover != null ? S.hover - view.from : null,
    dpr: Math.min(2, devicePixelRatio || 1), crisp: still,
    /* Painters that carry their own controls (the FPBS legend's X) register the hit here. */
    paneHit: (h) => paneHits.push(h) };
  /* The chip's right edge, per pane, measured with the chip's own font - so paneFrame can start
     its title where the chip actually ends instead of where the gear alone ends. 21px cleared
     the gear and not the label, which is how "OI" printed over "Open Interest". */
  {
    ctx.font = `600 ${cfg('chart.indicatorLabelFontSize') || 11}px ${PALETTE.uiNum || PALETTE.ui}`;
    const m = {};
    for (const pane of L.list) {
      /* Measure the label the chip actually DRAWS - and the draw site drops the word everywhere
         but FPBS, on the phone AND on the desktop (paneFrame carries the name; P1#11, the name is
         printed once). Counting the phantom full label here left the header title floating a
         name-width right of the gear - owner, 2026-10-01: "Open Interest text ... is more to the
         right. It should be ... closer to the gear wheel icon", same for CVD. This block and the
         chip paint MUST mirror each other; any change there is a change here. */
      const lbl = pane.id === 'fpbs' ? paneChipLabel(pane.id) : '';
      m[pane.id] = 2 + 22 + ctx.measureText(lbl).width + 8;
    }
    pg.chipW = m;
  }

  /* Delta divergence: computed once per frame, drawn twice - the tint on the DBars pane and the
     swing marks over the candles. Both doors belong to the DBars indicator, as in the reference. */
  let frameDivergence = null;
  if (cfg('dbars.show') && cfg('dbars.showDeltaDivergence')) {
    /* An indicator that throws must not take the CHART with it. This one did: an off-by-one in
       the pivot walk threw on every frame, and because the call sat bare in draw() the whole
       frame died with it - no candles, no axes, nothing, from one switch. The bug is fixed; the
       guard stays, because the next one will not announce itself either. */
    try {
      frameDivergence = IND.deltaDivergence(bars, {
        mode: cfg('dbars.divType'),
        loose: cfg('dbars.divLoose'),
        lookback: cfg('dbars.divLookback'),
        noRepaint: cfg('dbars.divNoRepaint'),
      });
    } catch (e) { overlayError('Delta divergence', e); }
  }
  for (const pane of L.list) {
    if (pane.id === 'vol') {
      drawVol(ctx, pane, bars, pg, {
        showLastValue: cfg('vol.showLastValue'), shortNumbers: cfg('vol.shortNumbers'),
        upColor: cfg('vol.upColor'), downColor: cfg('vol.downColor'), barWidthPct: cfg('vol.barWidth'),
      });
    } else if (pane.id === 'tc') {
      drawTrades(ctx, pane, bars, pg, {
        showLastValue: cfg('tc.showLastValue'), shortNumbers: cfg('tc.shortNumbers'),
      });
    } else if (pane.id === 'dbars') {
      drawDBars(ctx, pane, bars, pg, {
        mode: cfg('dbars.mode'), showCvdLine: cfg('dbars.showCvdLine'),
        cvdType: cfg('dbars.cvdType'), cvdFullHeight: cfg('dbars.cvdFullHeight'),
        session: sessionName(),
        cvdLineWidth: cfg('dbars.cvdLineWidth'), fillSides: cfg('dbars.fillSides'),
        fillOpacity: cfg('dbars.fillOpacity'), showDeltaDivergence: cfg('dbars.showDeltaDivergence'),
        showHistogram: cfg('dbars.mode') === 'Histogram',
      }, (() => {
        /* The divergence rides the CVD series into the pane - the renderer has always read
           `series.divergence`; this is the first time anything has put it there. */
        const s = bars.map((b) => b.cvdClose);
        if (frameDivergence) s.divergence = frameDivergence.perBar;
        return s;
      })());
    } else if (pane.id === 'oi') {
      /* The pane header is the static "Open Interest" (owner: the venue-and-symbol string read
         as gibberish on the strip), so the old source/sourceSymbol/fromNote arguments - which
         the drawer stopped reading when that changed - are gone rather than passed dead. */
      drawOi(ctx, pane, bars, pg, {
        candles: cfg('oi.candles'), textType: cfg('oi.textType'),
        histogram: cfg('oi.histogram'), lineType: cfg('oi.lineType'),
        shortNumbers: cfg('oi.shortNumbers'), showLastValue: cfg('oi.showLastValue'),
        fillSession: cfg('oi.fillSession'), fillOpacity: cfg('oi.fillOpacity'),
        zigZag: cfg('oi.zigZag'), zigZagMinPct: cfg('oi.zigZagMinPct'),
        /* "Session" here has to mean the session the rest of the chart means. The CVD pane has
           always been given this; the open-interest pane was not, so one setting produced two
           different days on one screen. */
        session: sessionName(),
      },
        S.oi.slice(view.from, view.to + 1),
        /* the WHOLE loaded series, so "Full data" has something to be full of - the slice above is
           only what is on screen, which is exactly what the other two options mean */
        S.oi);
    } else if (pane.id === 'nl' || pane.id === 'ns') {
      drawNetSide(ctx, pane, bars, pg,
        {
          fillOpacity: cfg(`${pane.id}.fillOpacity`),
          scope: cfg(`${pane.id}.scope`),
          histogram: cfg(`${pane.id}.histogram`),
          textType: cfg(`${pane.id}.textType`),
          fullHeight: cfg(`${pane.id}.fullHeight`),
          shortNumbers: cfg(`${pane.id}.shortNumbers`),
          showLastValue: cfg(`${pane.id}.showLastValue`),
          zeroLine: cfg(`${pane.id}.zeroLine`),
          openColor: cfg(`${pane.id}.openColor`),
          exitColor: cfg(`${pane.id}.exitColor`),
          session: sessionName(),
          zigZag: cfg(`${pane.id}.zigZag`),
          zigZagMinPct: cfg(`${pane.id}.zigZagMinPct`),
        },
        S.oi.slice(view.from, view.to + 1),
        pane.id === 'nl' ? 'long' : 'short');
    } else if (pane.id === 'btPane') {
      /* The pane draws whichever books the source names. Both is the honest default: a large
         resting fill and a large sweep are both big money, they just arrived by different routes,
         and reading only one of them understates the day. */
      const src = cfg('btPane.source');
      const feed = src === 'Limit' ? S.big.limit
        : src === 'Market' ? S.big.market
          : [...S.big.limit, ...S.big.market];
      drawBigPane(ctx, pane, bars, pg, {
        mode: cfg('btPane.mode'), scope: cfg('btPane.scope'), source: src,
        splitSides: cfg('btPane.splitSides'), minUsd: cfg('btPane.minUsd'),
        lineWidth: cfg('btPane.lineWidth'),
        buyColor: cfg('colors.btPaneBuy'), sellColor: cfg('colors.btPaneSell'),
        error: S.big.error, loading: S.big.loading,
        /* Its "Session" scope means the session the rest of the chart means. */
        session: sessionName(),
      }, feed);
    } else if (pane.id === 'rsi') {
      /* Computed over the WHOLE loaded window and sliced, like CVD: an oscillator whose warm-up
         restarts at the viewport edge changes value when you pan, which is data lying. */
      const rsiAll = memo('rsi', [barsId, cfg('rsi.length')],
        () => rsiSeries(SRC, cfg('rsi.length')));
      drawRsi(ctx, pane, bars, pg, {
        length: cfg('rsi.length'), lineColor: cfg('rsi.lineColor'), lineWidth: cfg('rsi.lineWidth'),
        levelHigh: cfg('rsi.levelHigh'), levelLow: cfg('rsi.levelLow'),
        fillZone: cfg('rsi.fillZone'), showLastValue: cfg('rsi.showLastValue'),
      }, rsiAll.slice(view.from, view.to + 1));
    } else if (pane.id === 'macd') {
      const macdAll = memo('macd', [barsId, cfg('macd.fast'), cfg('macd.slow'), cfg('macd.signal')],
        () => macdSeries(SRC, cfg('macd.fast'), cfg('macd.slow'), cfg('macd.signal')));
      drawMacd(ctx, pane, bars, pg, {
        fast: cfg('macd.fast'), slow: cfg('macd.slow'), signal: cfg('macd.signal'),
        histogram: cfg('macd.histogram'), macdColor: cfg('macd.macdColor'),
        signalColor: cfg('macd.signalColor'), upColor: cfg('macd.upColor'),
        downColor: cfg('macd.downColor'), lineWidth: cfg('macd.lineWidth'),
        showLastValue: cfg('macd.showLastValue'),
      }, {
        macd: macdAll.macd.slice(view.from, view.to + 1),
        signal: macdAll.signal.slice(view.from, view.to + 1),
        hist: macdAll.hist.slice(view.from, view.to + 1),
      });
    } else if (pane.id === 'stoch') {
      const stAll = memo('stoch', [barsId, cfg('stoch.kLen'), cfg('stoch.kSmooth'), cfg('stoch.dLen')],
        () => stochSeries(SRC, cfg('stoch.kLen'), cfg('stoch.kSmooth'), cfg('stoch.dLen')));
      drawStoch(ctx, pane, bars, pg, {
        kLen: cfg('stoch.kLen'), kSmooth: cfg('stoch.kSmooth'), dLen: cfg('stoch.dLen'),
        kColor: cfg('stoch.kColor'), dColor: cfg('stoch.dColor'),
        levelHigh: cfg('stoch.levelHigh'), levelLow: cfg('stoch.levelLow'),
        fillZone: cfg('stoch.fillZone'), lineWidth: cfg('stoch.lineWidth'),
        showLastValue: cfg('stoch.showLastValue'),
      }, {
        k: stAll.k.slice(view.from, view.to + 1),
        d: stAll.d.slice(view.from, view.to + 1),
      });
    } else if (pane.id === 'fpbs') {
      drawFpbs(ctx, pane, bars, pg, {
        rowSpec: cfg('fpbs.rowSpec'), hideZeros: cfg('fpbs.hideZeros'), legendLeft: cfg('fpbs.legendLeft'),
        zone: tz(),
        /* WHICH bar is still being written, so the strip eases THAT cell wherever it sits on
           screen rather than whichever bar happens to be at the right edge. Null when nothing is
           streaming - a historical day has no cell that moves. */
        liveTime: S.live && SRC.length ? SRC[SRC.length - 1].timeStart : null,
        /* Its CVD rows offer a "Session" basis, and a session is whatever `data.session` says. */
        session: sessionName(),
        colorGradeSteps: cfg('fpbs.colorGradeSteps'), colorGradeStopPct: cfg('fpbs.colorGradeStopPct'),
        minTextWidth: cfg('fpbs.minTextWidth'), minTextBarW: cfg('fpbs.minTextBarW'), textAlign: cfg('fpbs.textAlign'),
        showLabel: cfg('fpbs.showLabel'), showLabelBg: cfg('fpbs.showLabelBg'),
        overrideTextSize: cfg('fpbs.overrideTextSize'), overrideTextSizePx: cfg('fpbs.overrideTextSizePx'),
        overrideShowText: cfg('fpbs.overrideShowText'), overrideSteps: cfg('fpbs.overrideSteps'),
      });
    }
  }

  /* ---- delta divergence on the MAIN chart: the swing pair, connected ----
     The line joins the two pivots the signal compares (highs for bearish, lows for bullish),
     with a small arrow at the confirming swing. Diagonals stay unsnapped - anti-aliasing is
     correct for them - and everything clips to the price pane. */
  if (frameDivergence && cfg('dbars.divOnMain') && frameDivergence.signals.length) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotW, L.price.h);
    ctx.clip();
    ctx.lineWidth = 1;
    for (const s of frameDivergence.signals) {
      const colour = s.kind === 'bull' ? PALETTE.buy : PALETTE.sell;
      const yA = yOf(s.kind === 'bull' ? bars[s.from].low : bars[s.from].high);
      const yB = yOf(s.kind === 'bull' ? bars[s.to].low : bars[s.to].high);
      const xA = barX(s.from);
      const xB = barX(s.to);
      if (cfg('dbars.divLine')) {
        ctx.strokeStyle = withAlpha(colour, 0.9);
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(xA, yA);
        ctx.lineTo(xB, yB);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // bull sits under the low pointing up; bear above the high pointing down
      const dir = s.kind === 'bull' ? 1 : -1;
      const ty = yB + dir * 8;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(xB, ty - dir * 4);
      ctx.lineTo(xB - 4, ty + dir * 3);
      ctx.lineTo(xB + 4, ty + dir * 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  if (cfg('grid.showSessionMarks')) {
    const DASH = { Solid: [], 'Dashed 4x4': [4, 4], 'Dashed 6x6': [6, 6], 'Dashed 10x6': [10, 6] };
    const showLabel = cfg('markers.utcDayLabel');
    const labelSize = cfg('markers.sessionLabelFontSize') || 10;
    ctx.strokeStyle = PALETTE.dayMarker;
    ctx.globalAlpha = 0.45;
    ctx.setLineDash(DASH[cfg('markers.dashStyle')] ?? [2, 4]);
    ctx.lineWidth = 1;
    ctx.font = `${labelSize}px ${fontStack(cfg('chart.font'))}`;
    ctx.textBaseline = 'top';
    /* THE SAME BOUNDARY THE REST OF THE CHART USES.
     *
     * This split on the UTC day and nothing else, while session CVD, the VWAP session anchor and
     * every TPO profile split on `data.session` - which carries a real offset: Hong Kong is two
     * hours, London seven, NASDAQ thirteen and a half. Pick one of those and the chart drew a
     * line labelled as a session boundary thirteen hours from where its own profiles began. Two
     * answers to "where does the day start", on one pane, one of them wrong.
     *
     * It calls the model's own function rather than re-deriving the rule, because a second copy
     * agrees only until somebody changes one of them. */
    const sessionDay = typeof _pro?.sessionKeyOf === 'function'
      ? (t) => _pro.sessionKeyOf(t, 'Session', sessionName())
      : (t) => Math.floor(t / 86_400_000);      // module absent: the behaviour that shipped
    for (let i = 1; i < bars.length; i++) {
      if (sessionDay(bars[i].timeStart) === sessionDay(bars[i - 1].timeStart)) continue;
      const x = Math.round(i * bw) + 0.5;
      if (x > barsW) continue;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, L.timeY);
      ctx.stroke();
      if (showLabel) {
        ctx.setLineDash([]);
        ctx.fillStyle = PALETTE.sessionMarker;
        /* The label names the session that STARTS here, on the clock the boundary was computed
           on - otherwise a NASDAQ session opening at 13:30 UTC wears the following calendar day
           for its last ten and a half hours. */
        ctx.fillText(TF.mmdd(tz(), sessionDay(bars[i].timeStart)), x + 3, 3);
        ctx.setLineDash(DASH[cfg('markers.dashStyle')] ?? [2, 4]);
      }
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'alphabetic';   // never leave a text mode set for the next renderer
  }

  /* The PLOT width, not the width of the bars: see the note in drawPaneChrome about where its
     three buttons ended up. */
  drawPaneChrome(L.list, plotW);

  /* The true right edge of the price pane, NOT barsW. barsW stops before the composite profile
   * and the live-edge padding, so passing it parked the strip short of the corner - which is why
   * it never looked bottom-right however many times the offset was adjusted. */
  /* Bottom right of the CHART, not of the price pane.
   *
   * This passed L.price.h - where the price pane ends and the indicator panes begin - so with
   * DBars, OI and FPBS switched on the strip floated in the middle of the window. The horizontal
   * offset was correct every time it was adjusted; the edge it was measured from was not. It now
   * sits just above the time axis, at the bottom of everything. */
  /* The viewport controls are DOM buttons in the tab strip now - see renderNavStrip. Painting
     them on the canvas meant they sat over the data, carried their own hit-testing in canvas
     coordinates, and moved into whichever indicator pane happened to be at the bottom. */

  /* ---- time axis ---- */
  /* The strip is CHROME, not chart: it wears the panel grey like every other frame piece.
     "Only the chart backgrounds black - make the other things gray, so it's matching." */
  ctx.fillStyle = PALETTE.panel || PALETTE.panel2;
  const tGrid = MRK.pixelGrid ? MRK.pixelGrid() : { snap: Math.round, hair: 1, dpr: 1 };
  ctx.fillRect(0, tGrid.snap(L.timeY + 1), W, tGrid.snap(H) - tGrid.snap(L.timeY + 1));
  ctx.strokeStyle = PALETTE.line;
  ctx.beginPath();
  ctx.moveTo(0, L.timeY + 0.5);
  ctx.lineTo(W, L.timeY + 0.5);
  ctx.stroke();
  /* The WINDOWED frame, the reference's own carpentry: the price axis is a gutter with a wall,
     not a margin where labels float. One hairline the full height turns "text hanging in space"
     into "a framed scale" - the owner's words for the difference were "lines and boxes" versus
     "horizontal lines that don't touch the walls". */
  ctx.beginPath();
  ctx.moveTo(Math.round(plotW) + 0.5, 0);
  ctx.lineTo(Math.round(plotW) + 0.5, L.timeY);
  ctx.stroke();
  /* Honesty marks first, as POSITIONS: a gap in the data is drawn, not hidden by index-based
   * layout. But the marks live in the same band as the date labels, and on a gap-riddled day
   * every seam stacked another slash pair into the text - the "////" through the date. So the
   * seams are coalesced (two within a few pixels are one break, not two), each mark gets a
   * knockout of the ground behind it, and a label that would collide with a mark is skipped -
   * the neighbouring ticks still date the axis, and a break you can read beats a date you
   * cannot. */
  const tfGapMs = Math.round(tfMinutes() * 60_000) * 1.5;
  const gapXs = [];
  /* Marks off (the default) means an empty list, and everything downstream - the knockouts,
     the slashes, the labels dodging them - no-ops with it. */
  if (cfg('grid.gapMarks')) for (let i = 1; i < bars.length; i++) {
    if (bars[i].timeStart - bars[i - 1].timeStart <= tfGapMs) continue;
    const gx = Math.round(i * bw) + 0.5;
    if (gx > barsW) continue;
    if (gapXs.length && gx - gapXs[gapXs.length - 1] < 9) continue;
    gapXs.push(gx);
  }

  ctx.fillStyle = PALETTE.inkFaint;
  ctx.font = `${crispFont(cfg('grid.timeAxisFontSize'))}px ${fontStack(cfg('chart.font'))}`;
  ctx.textAlign = 'center';
  /* AND NO TWO OF THEM ARE PRINTED ON TOP OF EACH OTHER.
   *
   * The nudge below pushes a label that would hang off an edge back inside, which is right - and
   * on a phone, where the axis carries three or four labels and the last one is always in that
   * margin, it pushed the final label straight onto its neighbour: "12:0013:00" under the chart,
   * two times fused into one string. A label that cannot be placed without landing on the one
   * before it is dropped; the gridline it belongs to is still drawn, which is what a gridline
   * is for. */
  const drawnSpans = [];
  for (const t of tt) {
    const x = anchorX(t.index);
    const label = formatTick(t.ts, t.step, tz());
    const half = ctx.measureText(label).width / 2;
    /* NUDGED IN, NOT DROPPED.
     *
     * These used to be skipped whenever they fell within twenty points of either edge, which is
     * fine on a desktop where a dozen labels are competing and losing the outer two costs
     * nothing. On a phone there are THREE, and two of them land in those margins - so an eleven
     * hour axis printed one label and dated nothing. A label that would hang off the edge is
     * pushed back inside instead; the tick it belongs to is still drawn where it belongs, which
     * is what the gridline is for. */
    if (barsW < half * 2 + 8) continue;
    /* WHOLLY PAST THE FRAME IS NOT THIS FRAME'S BUSINESS. The edge nudge below exists for a label
       hanging off the edge by a few points; an overscrolled view generates ticks well past the
       frame (the future slots), and the nudge would drag the nearest of them back ONTO the frame
       and stack it on the last real one. A tick that starts beyond the frame is simply skipped -
       it reappears on its own boundary as the view scrolls towards it. */
    if (x - half > barsW - 2) continue;
    let lx = x;
    if (lx - half < 2) lx = 2 + half;
    if (lx + half > barsW - 2) lx = barsW - 2 - half;
    if (gapXs.some((gx) => Math.abs(gx - lx) < half + 9)) continue;
    /* Against EVERY label already placed, not just the previous one: the ticks arrive in order
       and a nudge can still walk one back into a neighbour it did not start beside. */
    if (drawnSpans.some((sp) => lx - half < sp[1] + 6 && lx + half > sp[0] - 6)) continue;
    drawnSpans.push([lx - half, lx + half]);
    /* The row of times under the chart, on the grid like the prices up the side of it. */
    ctx.fillText(label, tGrid.snap(lx), tGrid.snap(L.timeY + 14));
  }
  ctx.textAlign = 'left';

  ctx.strokeStyle = PALETTE.inkDim;
  ctx.lineWidth = 1;
  for (const gx of gapXs) {
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(gx - 5, L.timeY + 2, 12, 14);
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.moveTo(gx - 3, L.timeY + 4);
    ctx.lineTo(gx + 1, L.timeY + 14);
    ctx.moveTo(gx + 1, L.timeY + 4);
    ctx.lineTo(gx + 5, L.timeY + 14);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /* ---- crosshair ---- */
  /* ---- the column seams introduce themselves ----
     The CPL/CPR width drags were shipped twice and reported unfindable twice - three times now,
     21k.6: "can u fix the cpr and cpl they should be able to stretch and adjust it like the
     other indicators". The drag WORKS (probe _chkcols21k6 proves the edges move); what fails is
     the finding: an invisible strip you learn about by luck is not a control. So each column
     edge now wears the pane-seam grammar, permanently visible: the rule at rest, the band and
     the bright rule under the hand. Drawn HERE, at the end of the frame, so nothing painted
     earlier - the side profile, the clusters, the candles - can bury it again. */
  if (S.colEdges) {
    for (const side of ['cpl', 'cpr']) {
      const seam = S.colEdges[side];
      if (seam == null) continue;
      const carrying = colDrag && colDrag.side === side;
      const hot = carrying
        || (S.colSeamX != null && !colDrag && Math.abs(S.colSeamX - seam) <= COL_SEAM_PX);
      const cdpr = geomBase.dpr || 1;
      /* THE PANE-SEAM GRAMMAR, turned 90 degrees, MINUS THE GRIP (owner: the handle should be
         "square just a line like the volume indicator handle adjuster, same size"): exactly the
         two elements the volume pane's splitter wears - a two-pixel rule on the boundary and a
         seven-pixel hover band across the full column height - and nothing else. The grip pill
         read as a different control with different rules; a seam is a seam in any orientation. */
      const band = crispStroke(seam, cdpr, 7);
      if (hot) {
        ctx.fillStyle = 'rgba(228,233,240,0.1)';
        ctx.fillRect(band.pos - band.width / 2, 0, band.width, geomBase.clipBottom);
      }
      const rule = crispStroke(seam, cdpr, 2);
      ctx.fillStyle = hot ? PALETTE.inkDim : PALETTE.line;
      ctx.fillRect(rule.pos - rule.width / 2, 0, rule.width, geomBase.clipBottom);
    }
  }

  if (cfg('grid.showCrosshair') && S.cursor) {
    const { x, y } = S.cursor;
    /* THE READOUT RIDES THE WHOLE PRICE STRIP - candles, profile columns, axis.
     *
     * It used to draw only while the hand was over the candles (x <= barsW), and everything on
     * the tag's left edge dies with it: the + is the alert seed, and it sits at the axis - so
     * walking the mouse toward it crossed out of the candles and the target vanished a few
     * pixels before the pointer arrived. The owner could never reach it ("i move my mouse there
     * and it disappears"). Now the horizontal rule, the price tag and the + persist across the
     * strip; only what NEEDS a bar - the snapped vertical rule and the time chip - stays
     * candle-only. */
    const onBars = x <= barsW;
    const onStrip = !onBars && x <= plotW + axisWidth();
    if (onBars || onStrip) {
      /* Snapped, the crosshair lands on the CANDLE - the same anchor the panes below it use - so
         the one vertical line runs through the candle and through the middle of that bar's open
         interest candle. Snapping to the slot centre put it 151px to the right of the candle on a
         wide footprint bar, which is a ruler that measures the wrong thing. */
      const snapX = onBars && cfg('grid.snapCrosshair') && S.hover != null
        ? anchorX(S.hover - view.from)
        : x;
      if (onBars) {
        /* Diagnostic: cheap, read-only, and the only way to prove from outside the canvas that the
           line follows the hand rather than stepping bar to bar - see verify-crosshair.mjs. */
        window.__cross = { x: snapX, y, mouseX: x, snapped: !!cfg('grid.snapCrosshair') };
      }
      /* THE GUIDES ARE NOT THE POINTER (owner, side by side with Exocharts: "when I go and pick
         arrow, Exocharts shows arrow plus the dashed line x and y like the coordinates, but ours
         only shows the arrow"). The pointer pick on the left (Cross/Dot/Arrow) used to gate this
         whole block, so choosing Arrow as the pointer killed the dashed X/Y guides and the
         coordinate chips - the pointer and the coordinates were one setting. They are two: the
         left menu still changes what the pointer looks like; the dashed guides ride the hand in
         every mode, which is the Exo default he is asking to match. */
      ctx.strokeStyle = PALETTE.inkDim;
      ctx.globalAlpha = 0.5;
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (onBars) {
        ctx.moveTo(Math.round(snapX) + 0.5, 0);
        ctx.lineTo(Math.round(snapX) + 0.5, L.timeY);
      }
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(plotW, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      if (y < L.price.h) {
        const price = S.vp.priceLo + ((L.price.h - y) / L.price.h) * (S.vp.priceHi - S.vp.priceLo);
        if (cfg('grid.showMouseCoordinate')) {
          /* THE ALERT SEED LIVES ON THE CHART, AT THE RIGHT EDGE, AND ONLY WHEN THE HAND IS
             THERE. 21z.43 parked it against the CPR wall's left edge and the owner came back:
             with CPR up the pair read as "split", without it the + fell back to the price axis
             itself - and either way a hand sweeping right to reach the axis furniture kept
             planting alerts nobody asked for. His own answer is the grammar now: the + stands
             "on the chart, not on the right side price axis", at one fixed spot just inside the
             plot edge - the same with CPR up or not - and it EXISTS only while the cursor is in
             the right-edge band (SEED_ZONE_PX): "that plus button appears... and disappears when
             I move more left". Outside the band it is not drawn, and what is not drawn cannot
             be pressed. The axis keeps the readout tag, plus-less. */
          axisTag(ctx, plotW, y, full(price, S.priceDp ?? 1), PALETTE.panel2 || '#1b1b1e', PALETTE.ink, null, null, false, false);
          if (x >= plotW - Math.min(SEED_ZONE_PX, plotW * 0.25)) alertSeed(ctx, plotW - 6, y);
        }
      }
      if (onBars) {
        const hb = Replay.visible(S.bars)[S.hover];
        if (hb && cfg('grid.showMouseCoordinate')) {
          /* The SAME tag as the price one, in the same colours.
           *
           * This hard-coded #1b1b1e for its ground while the price tag read PALETTE.panel2, so the
           * two halves of one crosshair readout disagreed - and on a light theme the time half was
           * a black box with dark text in it, which is unreadable rather than merely inconsistent.
           * It also fixed its own font at 10px monospace while the price tag honours the axis font
           * size, so raising that grew one tag and not the other. */
          const label = TF.stamp(tz(), hb.timeStart, cfg('grid.dateFormat') === 'ISO' ? 'iso' : 'tv');
          const size = cfg('grid.priceAxisFontSize') || 10;
          ctx.font = `${size}px ${fontStack(cfg('chart.font'))}`;
          const tw = ctx.measureText(label).width + 12;
          /* Chip and glyphs land on the pixel grid: a fractional left edge softens both vertical
             sides of the chip, which under a dashed crosshair reads as a rendering fault. */
          const chipX = Math.round(snapX - tw / 2);
          ctx.fillStyle = PALETTE.panel2;
          ctx.fillRect(chipX, L.timeY + 1, Math.round(tw), TIME_H - 2);
          ctx.fillStyle = PALETTE.ink;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, chipX + Math.round(tw) / 2, L.timeY + TIME_H / 2);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
        }
      }
    }
  }

  /* OFA: readings taken off the footprint itself. Drawn over the clusters they describe and
   * under the drawings, since a hand-drawn level should never be hidden by a computed one. */
  if (cfg('ofa.showAbsorption') || cfg('ofa.showIcebergs') || cfg('ofa.showExhaustion')) {
    const found = detectPatterns(view.bars, {
      showAbsorption: cfg('ofa.showAbsorption'),
      showIcebergs: cfg('ofa.showIcebergs'),
      showExhaustion: cfg('ofa.showExhaustion'),
      volumeMultiple: cfg('ofa.volumeMultiple'),
      sideRatio: cfg('ofa.sideRatio'),
      icebergMinBars: cfg('ofa.icebergMinBars'),
      thinFraction: cfg('ofa.thinFraction'),
      trendBars: cfg('ofa.trendBars'),
    });
    const r = cfg('ofa.markSize');
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, barsW, L.price.h);
    ctx.clip();

    // absorption: a ring at the level, coloured for the side that got absorbed
    for (const a of found.absorption) {
      const x = barX(a.index);
      const y = yOf(a.price + tick / 2);
      ctx.strokeStyle = a.side === 'buy' ? PALETTE.sellHi : PALETTE.buyHi;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = Math.min(1, 0.45 + a.ratio / 20);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // iceberg signature: a bracket spanning the bars it held for, at its level
    ctx.globalAlpha = 0.9;
    for (const ib of found.icebergs) {
      const y = Math.round(yOf(ib.price + tick / 2)) + 0.5;
      const x1 = barX(ib.from) - bw / 2;
      const x2 = barX(ib.to) + bw / 2;
      ctx.strokeStyle = PALETTE.cvd;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.stroke();
      ctx.font = `9px ${fontStack(cfg('chart.font'))}`;
      ctx.fillStyle = PALETTE.cvd;
      ctx.fillText(`ICE ${ib.bars}`, x2 + 3, y + 3);
    }

    // exhaustion: a small hollow triangle at the extreme that failed to follow through
    for (const ex of found.exhaustion) {
      const x = barX(ex.index);
      const y = yOf(ex.price + tick / 2);
      const d = ex.side === 'buy' ? -1 : 1;
      ctx.strokeStyle = PALETTE.inkDim;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y + d * r);
      ctx.lineTo(x - r * 0.8, y + d * r * 2.1);
      ctx.lineTo(x + r * 0.8, y + d * r * 2.1);
      ctx.closePath();
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /* The overlay legend is built from ONE table reading the same flags the draw blocks read, so a
     row can never advertise an overlay that is off, and an overlay can never be on with no way to
     reach its settings. Panes own their gears; these are the overlays that live on the price pane
     and would otherwise have no header at all.

     It goes LAST. Drawn with the overlays it was painted over by everything that comes
     after - the last-price line, the marker boxes, the alert lines - and the whole point of the
     chip behind each row is that the row stays readable whatever is under it. */
  /* A feed that has stopped says so, in the one place nothing else uses and everything can see.
     Drawn last, in the sell colour, because a stale ladder read as live is the single most
     expensive thing this application could do to someone. */
  const stale = staleFeeds();
  /* 20l: replay and past dates are not live by choice. The streams keep running for the moment
     the chart returns to now, and their freshness ladder would sit on "Reconnecting..." the
     whole run - a warning about a mode that cannot be live. The transport names the mode; the
     pill stands down with it. */
  if (Replay.isOn() || S.date !== todayUtc()) {
    S.staleAt = 0;
    if (S.staleTimer) { clearTimeout(S.staleTimer); S.staleTimer = 0; }
  } else if (!stale.length) {
    S.staleAt = 0;
    if (S.staleTimer) { clearTimeout(S.staleTimer); S.staleTimer = 0; }
  } else {
    /* Entering the page and a tab waking from the background both pass through a few seconds of
       "not connected yet", and an alarm that fires on the way in trains people to ignore it. So:
       nothing at all while the outage is under eight seconds, a quiet reconnect pill under
       thirty, and the red banner only once it is old enough to be a real outage. The timer
       moves the stages along when no data arrives to schedule a frame - which is exactly the
       situation being reported. */
    if (!S.staleAt) S.staleAt = Date.now();
    const age = Date.now() - S.staleAt;
    if (age < 30_000 && !S.staleTimer) {
      S.staleTimer = setTimeout(() => { S.staleTimer = 0; schedule(); },
        (age < 8000 ? 8000 : 30_000) - age + 250);
    }
    if (age >= 30_000) {
      const label = `NOT LIVE - ${stale.join(', ')}`;
      ctx.font = `11px ${fontStack(cfg('chart.font'))}`;
      ctx.textAlign = 'right';
      const w = ctx.measureText(label).width + 14;
      ctx.fillStyle = PALETTE.sell;
      ctx.beginPath();
      ctx.roundRect(barsW - w - 6, 6, w, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, barsW - 13, 19);
      ctx.textAlign = 'left';
    } else if (age >= 8000) {
      const label = 'Reconnecting...';
      ctx.font = `11px ${fontStack(cfg('chart.font'))}`;
      ctx.textAlign = 'right';
      const w = ctx.measureText(label).width + 26;
      ctx.fillStyle = PALETTE.panel2;
      ctx.beginPath();
      ctx.roundRect(barsW - w - 6, 6, w, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#d2a53f';
      ctx.beginPath();
      ctx.arc(barsW - w + 3, 15, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.inkDim;
      ctx.fillText(label, barsW - 13, 19);
      ctx.textAlign = 'left';
    }
  }

  /* The liquidation map, under the legend and over the clusters: it is context for where price
     is going, not a reading of what already traded. */
  if (cfg('liqmap.show')) {
    const src = cfg('liqmap.source');
    /* THE LADDER GOES TO THE AXIS, not to where the candles stop. `barsW` subtracts the live
       edge's breathing room - up to forty per cent of the plot - which is right for bars and wrong
       for a price ladder: it left a gap between the levels and the scale they are read against.
       The right-hand columns are still subtracted, because a profile docked there is a real
       object; the edge pad is not. */
    const ladderW = plotW - profW;
    const geom = { yOf, plotW: ladderW, priceH: L.price.h, priceLo: S.vp.priceLo, priceHi: S.vp.priceHi };
    const opts = {
      width: cfg('liqmap.width'),
      opacity: cfg('liqmap.opacity'),
      minUsd: cfg('liqmap.minUsd'),
      longColor: cfg('liqmap.longColor'),
      shortColor: cfg('liqmap.shortColor'),
      /* 20j, the phone cannot hover: its biggest levels name themselves. The desktop keeps the
         quiet ladder - there the hover tip answers, and his "no text" verdict stands. */
      tagTop: PHONE ? 3 : 0,
    };
    if (src !== 'Resting stops') {
      LiqMap.sync(S.symbol, () => {
        schedule();
        if (liqDockOpen()) paintLiqDock({ mark: chartLastPrice() });
      });
      try {
        LiqMap.render(ctx, geom, PALETTE, fontStack(cfg('chart.font')), opts);
      } catch { /* a bad payload must never take the frame down */ }
    }
    /* The stops go UNDER the ladder when both are on - the ladder is the one that can be clicked
       through to an account, so it keeps the top of the stack and the labels. */
    if (src !== 'Liquidations') {
      LiqMap.syncStops(S.symbol, () => schedule());
      try {
        LiqMap.renderStops(ctx, geom, PALETTE, fontStack(cfg('chart.font')), {
          ...opts,
          opacity: src === 'Both' ? Math.round(cfg('liqmap.opacity') * 0.7) : cfg('liqmap.opacity'),
        });
      } catch { /* same */ }
    }
  }

  drawLegend(ctx, cplW, barsW, L.price.h);


  Alerts.render(ctx, toolGeom, PALETTE, fontStack(cfg('chart.font')), {
    mode: cfg('alerts.mode'),
    color: cfg('alerts.color'),
    width: cfg('alerts.width'),
    dash: cfg('alerts.dash'),
    showLabel: cfg('alerts.showLabel'),
    hoverId: S.alertHover,
    fmt: (pr) => full(pr, S.priceDp ?? 1), // the tag speaks the axis's own language, commas and all
  });
  Tools.render(ctx, toolGeom, 'over');
  DrawBar.sync(cv, toolGeom, () => { chrome(); schedule(); refreshObjectTree(() => schedule()); });

  if (cfg('chart.showTimer')) drawBarTimer(plotW, L, lastY);

  /* First completed frame: reveal the canvas. It is held at opacity 0 until here so the boot
     sequence reads as one arrival instead of bars popping in and then the auto-fit jumping. */
  bootDone();

  if (cfg('grid.showMemoryUsage') && performance.memory) {
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `10px ${PALETTE.mono}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB  ${view.count} bars`,
      plotW - 8, L.timeY - 6);
    ctx.textAlign = 'left';
  }
}

/* One reveal per page life: see the chart-ready block in the render loop. */
let bootPainted = false;

/* THE BOOT SCREEN MUST LIFT EVEN WHEN NO CHART IS COMING.
 *
 * It was tied to the first completed FRAME, which is the right signal for a chart and no signal
 * at all for a tab that has none: a fresh tab, or a view that lives in one - the liquidation
 * flow, the map. Reloading straight onto one of those left the skeleton standing over a page
 * that had actually finished, and because the skeleton draws the chrome at its real size it
 * looked like a chart that never arrived rather than an overlay that never left.
 *
 * The signal is not "a frame painted", it is "this tab has decided what it is". */
/* WHAT WANTS TO RUN ONCE THE CHART IS ON SCREEN and not one millisecond before it. There is one
 * caller today - the phone's catalogue fetch, 1.3 MB that nothing on the chart reads - and it is a
 * list rather than a single hook because "after the first frame" is a general answer to a general
 * question, and the next thing that wants it should not have to edit bootDone. */
const afterBoot = [];
function onBootDone(fn) {
  if (bootPainted) { fn(); return; }
  afterBoot.push(fn);
}

function bootDone() {
  if (bootPainted) return;
  bootPainted = true;
  document.body.classList.add('chart-ready');
  /* On the NEXT frame: this runs inside the draw that painted the chart, and starting a 1.3 MB
     fetch from inside it puts the parse on the same frame as the first paint. */
  const queued = afterBoot.splice(0);
  requestAnimationFrame(() => {
    for (const fn of queued) { try { fn(); } catch { /* one late job must not take the rest */ } }
    /* And one more frame, because the marker series is held until this flag flips and the draw
       that flipped it had already decided not to ask. Without this the levels wait for whatever
       happens to schedule the next frame - a live print, a pan - which on a quiet market is a
       chart with no day levels on it for minutes. */
    schedule();
  });
}

/* The boot counter. Ten times a second, from the moment the module runs to the first completed
 * frame, and then it stops - a timer left running behind a hidden overlay is a wakeup every
 * hundred milliseconds for the rest of the session. */
const bootStarted = performance.now();
/* The screen names WHAT is loading. A loader that says "Loading chart" over a blank ground is
 * anyone's product; "15m BTCUSD" above it is this tab's. Filled here rather than in markup
 * because only the restored tab state knows. */
{
  const bs = document.getElementById('bootSym');
  const t0 = activeTab();
  /* A view tab names its VIEW. Its record can still carry the instrument and timeframe it was
     opened from, so a news feed used to come back under "1h BTCUSD" - see the same rule in
     theme-boot.js, which paints this before the module graph arrives. */
  const VIEW_LABEL = {
    news: 'News', flows: 'Liquidations', watchlist: 'Watchlist', wallet: 'Wallets',
    book: 'DOM', liqmap: 'Liquidation map', tpoflow: 'TPO Flow',
  };
  if (bs && t0 && !t0.fresh) {
    if (t0.view) bs.textContent = VIEW_LABEL[t0.view] || '';
    else if (t0.symbol) bs.textContent = `${t0.timeframe || ''} ${t0.symbol}`.trim();
  }
}
/* NO ELAPSED COUNTER.
 *
 * It ticked ten times a second and read as instrumentation that shipped: a number counting up is
 * what a progress dialog does when it has nothing better to say, and on a fast load it flickered
 * through three values and vanished. What replaced it is the skeleton itself - the chrome at its
 * real size with one hairline sweeping under the toolbar - which answers "is it working" without
 * a single digit, and stops costing a wakeup every hundred milliseconds behind a hidden layer. */

/* Countdown to the close of the forming bar.
 *
 * A trader times entries off this, so it reads in whole seconds and repaints once a second rather
 * than riding the render loop - a timer that only advances when something else moves is worse than
 * no timer. The pulse window turns it warm before the close.
 *
 * It sits in the PRICE AXIS, directly under the last-price tag - the spot every charting tool
 * people already know puts it. It used to float loose in the bottom-right of the plot, where it
 * painted over the navigation strip's icons and read as a glitch rather than as a readout. */
let timerTick = 0;

function drawBarTimer(plotW, L, lastY) {
  const last = S.bars[S.bars.length - 1];
  if (!last || !S.live || !Number.isFinite(lastY)) return;
  const tfMs = Math.round(tfMinutes() * 60_000);

  /* COUNT THE CLOCK, NOT THE LAST BAR.
   *
   * This read `last.timeStart + tfMs`, which is only the truth once the bar EXISTS - and a bar
   * comes into being on its first trade, not on the minute. On a sparse market the first print of
   * a one-minute candle can land thirty seconds in, so the timer sat at 0:00 until then and
   * started counting from whatever was left: "only thirty seconds for the one minute candle".
   *
   * For a plain time timeframe the boundary is arithmetic and needs no bar at all. Non-time bar
   * types - range, ticks, volume - have no scheduled close, and calendar spans are cut on a
   * session boundary this cannot infer, so both keep the old reading. */
  const timeTf = cfg('chart.barType') === 'Time' && !SPAN_OF_TF[cfg('chart.timeframe')];
  const now = Date.now();
  /* floor+1 rather than ceil: at the exact boundary ceil returns the instant itself, so the timer
     blinks 0:00 on the tick it should read a full period. */
  const closeAt = timeTf ? (Math.floor(now / tfMs) + 1) * tfMs : last.timeStart + tfMs;
  const left = closeAt - now;
  if (left < -tfMs || left > tfMs) return; // stale window: say nothing rather than something wrong

  const secs = Math.max(0, Math.ceil(left / 1000));
  const mm = Math.floor(secs / 60);
  const label = mm >= 60
    ? `${Math.floor(mm / 60)}h${String(mm % 60).padStart(2, '0')}`
    : `${mm}:${String(secs % 60).padStart(2, '0')}`;

  const pulseFor = cfg('chart.pulseBeforeCloseSec');
  const pulsing = pulseFor > 0 && secs <= pulseFor;

  /* Same geometry as axisTag, so the pair reads as one object: the price above, the clock below. */
  const size = cfg('grid.priceAxisFontSize') || 10;
  const h = Math.max(15, Math.round(size * 1.6));
  const w = axisWidth() - 3;
  const tagTop = Math.round(lastY - h / 2);
  let top = tagTop + h + 1;
  if (top + h > L.price.h - 1) top = tagTop - h - 1; // pinned at the pane edge: flip above
  if (top < 0) return;

  ctx.font = `${size}px ${fontStack(cfg('chart.font'))}`;
  ctx.fillStyle = pulsing ? PALETTE.sell : PALETTE.panel2 || '#1b1b1e';
  ctx.fillRect(plotW + 1, top, w, h);
  ctx.fillStyle = pulsing ? '#fff' : PALETTE.inkDim;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, plotW + 6, top + h / 2);
  ctx.textBaseline = 'alphabetic';

  // one repaint per second, only while the timer is actually on screen
  if (!timerTick) {
    timerTick = setInterval(() => {
      if (cfg('chart.showTimer') && S.live) schedule();
      else { clearInterval(timerTick); timerTick = 0; }
    }, 1000);
  }
}

/* A price tag on the axis: the last price, and the crosshair readout.
 *
 * It sets textBaseline explicitly. It did not, and canvas text state is global, so whichever draw
 * ran last decided where the glyphs landed - session labels leave it on 'top', clusters leave it
 * on 'middle'. The result was a coloured tag with its number sitting outside the box, which reads
 * as an empty green bar with a stray price underneath it.
 *
 * Sized from the font rather than a fixed 16px, so raising the axis font size grows the tag with
 * it instead of clipping the digits.
 *
 * SHARP, AND THE SAME SHAPE AS THE TAG AT THE OTHER END OF THE LINE.
 *
 * Two things were off, and both showed most on a level marker. The box was laid out in whole CSS
 * pixels, which at 125% or 150% Windows display scaling is three quarters of a device pixel out -
 * a soft edge and a fringed number, for no reason visible in the code. And it was drawn square
 * while the same level's name tag on the chart was drawn rounded, so one object seen at two ends
 * of one line read as two. Both ends now take their corner from markers.js and land on the device
 * grid, and the digits sit on their own measured cap height rather than on the em box. */
/* HOW TALL AN AXIS TAG IS, from one place.
 *
 * It was computed inside axisTag and guessed at, as 13, by the collision pass that decides which
 * tags may be drawn at all. A tag is 16 points tall at the default size, so two levels fourteen
 * points apart both passed the "far enough" test and printed one over the other - which on the
 * axis reads as a single corrupt chip with a grey sliver of another behind it. Two numbers
 * describing the same box have to be one number. */
function axisTagH(sizeOverride) {
  const size = Number(sizeOverride) > 0 ? Number(sizeOverride) : (cfg('grid.priceAxisFontSize') || 10);
  const grid = MRK.pixelGrid ? MRK.pixelGrid() : { snap: Math.round, hair: 1, dpr: 1 };
  /* An EVEN number of device pixels tall, so the number it carries centres on a whole pixel
     instead of on the seam between two - the same rule the chart-side tags follow. */
  const hpx = Math.max(2, Math.round(Math.max(15, size * 1.6) * grid.dpr));
  return (hpx % 2 ? hpx + 1 : hpx) / grid.dpr;
}

function axisTag(ctx, plotW, y, text, bg, fg, border, sizeOverride, bare, plus, centre) {
  /* The axis font is the default; a caller that owns its own label size may say so. The VWAP does
     - the reference gives its window a "Font size labels" control, and a level you size positions
     off is exactly the one someone wants bigger than the axis furniture around it. */
  const size = Number(sizeOverride) > 0 ? Number(sizeOverride) : (cfg('grid.priceAxisFontSize') || 10);
  const grid = MRK.pixelGrid ? MRK.pixelGrid() : { snap: Math.round, hair: 1, dpr: 1 };
  const h = axisTagH(sizeOverride);
  const w = grid.snap(axisWidth() - 3);
  const left = grid.snap(plotW + 1);
  const top = grid.snap(y - h / 2);
  const r = MRK.TAG_RADIUS ? grid.snap(MRK.TAG_RADIUS) : 0;

  ctx.font = `${size}px ${fontStack(cfg('chart.font'))}`;
  /* BARE (phone): the level reads as text on the axis strip - no chip, no border. Four boxed
     chips stacked down a 390pt axis was the busiest thing on the screen, and every one of them
     repeated a price the line's own dash already points at. The last-price tag keeps its fill
     (that one is a convention worth keeping); the crosshair readout keeps its chip too. */
  /* 20g, THE BACKING IS NOT OPTIONAL ON THE PHONE EITHER. Bare was shipped as "text on the axis
     strip - no chip, no border", and the strip behind it was assumed to be empty. It is not: the
     axis prints its own gridline numbers, and a level sitting near one printed the tag's white
     digits OVER the grey label - two numbers in one place, smeared ("77,140" over "77,140" reads
     as "777,140"), which is exactly the "still merged" the owner kept reporting next to the
     plates. The fill is what a desktop chip always had; the phone keeps everything else bare -
     no border, no visible box - but the strip colour behind the digits is what makes it ONE
     number. Only when bg is falsy (a caller that truly wants transparent) is it skipped. */
  if (bg) {
    ctx.fillStyle = bg;
    axisTagPath(ctx, left, top, w, h, r);
    ctx.fill();
  }
  if (!bare && border) {
    const off = grid.hair / 2;
    ctx.strokeStyle = border;
    ctx.lineWidth = grid.hair;
    axisTagPath(ctx, left + off, top + off, w - grid.hair, h - grid.hair, r);
    ctx.stroke();
  }

  let tx = left + 5;
  if (plus) {
    /* THE ALERT SEED. A small + on the tag's left edge: tapping it drops an alert at exactly the
       tagged price - no dialog, no form; the line appears and can be dragged or edited later.
       The hit box is registered alongside (cursorPlusHit), same space the pointer handlers use. */
    const cxx = left + 12;
    const cyy = top + h / 2;
    ctx.strokeStyle = fg;
    ctx.lineWidth = Math.max(1, grid.hair * 1.5);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cxx - 3.5, cyy);
    ctx.lineTo(cxx + 3.5, cyy);
    ctx.moveTo(cxx, cyy - 3.5);
    ctx.lineTo(cxx, cyy + 3.5);
    ctx.stroke();
    ctx.lineCap = 'butt';
    tx = left + 21;
    /* The hit box is the GLYPH, not the tag: it used to be the whole 22px column at the full
       tag height plus padding, and the tag follows the pointer - so a stray click anywhere near
       the price axis dropped an alert nobody asked for. Twenty pixels centred on the + is a
       deliberate press; everything else is chart. */
    cursorPlusHit = { x: left, y: top + h / 2 - 10, w: 20, h: 20 };
  }

  ctx.fillStyle = fg;
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(text);
  const cap = m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent : size * 0.72;
  if (centre) {
    /* 20b, CENTRED IN THE SCALE (owner: "the price label should be more to the right ... and to
       centre it"). The level's number hugged the column's left edge at +5, dead space to its
       right - it now sits centred in the column, where the scale's own numbers read. */
    /* 20g, AND IT MUST FIT THE COLUMN. The phone's scale is 60pt wide; a six-figure price at
       the label size is wider - and with textAlign center the overflow spilled LEFT, over the
       plot edge, straight into the plate standing beside it. "VAH" plus a half-in-chart number
       is one merged label again, and the backing (column-wide) cannot cover text drawn outside
       the column. So the number is fitted: shrink the font a step at a time to a 10pt floor,
       and only past that trade precision (drop the decimal tail). A whole-point cheaper price
       on a 60pt column beats a number crawling into the chart. */
    const fam = fontStack(cfg('chart.font'));
    let fs = size;
    let txt = text;
    ctx.font = `${fs}px ${fam}`;
    while (ctx.measureText(txt).width > w - 6 && (fs > 10 || /[.,]/.test(txt))) {
      if (fs > 10) {
        fs -= 1;
        ctx.font = `${fs}px ${fam}`;
      } else {
        txt = txt.replace(/[.,]\d+$/, '');
      }
    }
    ctx.textAlign = 'center';
    /* re-measure the cap at the final size - the baseline was cut for the original font */
    const m2 = ctx.measureText(txt);
    const cap2 = m2.actualBoundingBoxAscent > 0 ? m2.actualBoundingBoxAscent : fs * 0.72;
    ctx.fillText(txt, grid.snap(left + w / 2), grid.snap(top + (h + cap2) / 2));
    return;
  }
  ctx.textAlign = 'left';
  ctx.fillText(text, grid.snap(tx), grid.snap(top + (h + cap) / 2));
}

/* The axis tag's outline: square against the axis it is welded to, rounded on the two corners
 * that face the chart. A pill floating in the scale would be a badge; this is a label attached to
 * an edge, which is what every terminal draws and what makes the shape read as furniture. */
function axisTagPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (!r) { ctx.rect(x, y, w, h); return; }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/* THE ALERT SEED CHIP (21z.43, re-anchored 21z.52): the + that drops an alert at the crosshair's
 * price, drawn as its own small tag at the anchor the caller names - now always the chart's own
 * right edge, CPR up or not. Square side welded to that edge, rounded side facing the chart -
 * the axis tag's own shape grammar - and the readout tag's colours, so the two read as one piece
 * of furniture. Registers cursorPlusHit with a finger-sized box centred on the chip: a deliberate
 * press places the alert; everything else stays chart. The caller draws it ONLY inside the
 * right-edge reveal band, so the hit box exists exactly while the + is on screen. */
function alertSeed(ctx, columnX, y) {
  const grid = MRK.pixelGrid ? MRK.pixelGrid() : { snap: Math.round, hair: 1, dpr: 1 };
  const h = axisTagH();
  const w = grid.snap(20);
  const right = grid.snap(columnX);
  const top = grid.snap(y - h / 2);
  const r = MRK.TAG_RADIUS ? grid.snap(MRK.TAG_RADIUS) : 0;
  ctx.fillStyle = PALETTE.panel2 || '#1b1b1e';
  axisTagPath(ctx, right - w, top, w, h, r);
  ctx.fill();
  const cx = right - w / 2;
  const cy = top + h / 2;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = Math.max(1, grid.hair * 1.5);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 3.5, cy);
  ctx.lineTo(cx + 3.5, cy);
  ctx.moveTo(cx, cy - 3.5);
  ctx.lineTo(cx, cy + 3.5);
  ctx.stroke();
  ctx.lineCap = 'butt';
  cursorPlusHit = { x: right - w - 2, y: cy - 12, w: w + 4, h: 24 };
}

function fallbackImbalance(bar, o) {
  const c = bar.cells;
  const buy = new Set();
  const sell = new Set();
  for (let i = 0; i < c.length - 1; i++) {
    const ask = c[i].askVol;
    const bid = c[i + 1].bidVol;
    if (ask >= o.minVol && (bid === 0 ? !o.ignoreZeros : ask >= o.ratio * bid)) buy.add(i);
    if (bid >= o.minVol && (ask === 0 ? !o.ignoreZeros : bid >= o.ratio * ask)) sell.add(i + 1);
  }
  return { buy, sell, stacks: [] };
}

function valueAreaOf(bar) {
  const cells = bar.cells;
  if (!cells.length) return null;
  const target = bar.volume * (cfg('va.vaPerc') / 100);
  let idx = cells.findIndex((c) => c.price === bar.poc);
  if (idx < 0) idx = 0;
  let lo = idx;
  let hi = idx;
  let acc = cells[idx].bidVol + cells[idx].askVol;
  while (acc < target && (lo > 0 || hi < cells.length - 1)) {
    const up = lo > 0 ? cells[lo - 1].bidVol + cells[lo - 1].askVol : -1;
    const dn = hi < cells.length - 1 ? cells[hi + 1].bidVol + cells[hi + 1].askVol : -1;
    if (up < 0 && dn < 0) break;
    if (up >= dn) { lo--; acc += up; } else { hi++; acc += dn; }
  }
  return { high: cells[lo].price, low: cells[hi].price };
}

/* ------------------------------------------------------------------ chrome */

/* Chrome host API: toggles and rail rows read and write the settings tree directly, so a control
 * cannot drift out of sync with what the chart actually does. */
/* Turning something on from a CHIP means the thing that name usually means.
 *
 * VWAP, to anyone who says the word, is the session's volume-weighted average: it starts at the
 * open, it resets at the new day, and every prior day carries its own. Two of the anchors the
 * dialog offers are not that - Visible Range restarts wherever the left edge happens to be, and
 * Full data runs one line from the start of the archive - so a chip click could enable a line
 * anchored to a point nobody chose, which is exactly what it looked like. A deliberate Week or
 * Month anchor is left alone; only the two unanchored modes are moved to the day. */
function normaliseOnEnable(path) {
  if (path !== 'vwap.show') return;
  const a = cfg('vwap.anchor');
  if (a === 'Visible Range' || a === 'Full data') setV(S.settings, 'vwap.anchor', 'UTC+00');
}

/* The grip on the phone's palette: every tool, ticked if it is a favourite.
 *
 * A palette of favourites is only better than a scrolling strip if the favourites are YOURS -
 * otherwise it is the same guess about what people use, with fewer of them. Tapping a row adds or
 * removes it and the palette repaints underneath, so the effect is visible without closing
 * anything. Order follows the full tool list rather than the order things were ticked, so the
 * palette does not rearrange itself every time you change your mind.
 *
 * It is a FUNCTION rather than a method because two apis offer it - the chrome the rail is built
 * from, and the keyboard api - and the version that lived only on the second one meant the grip
 * the rail draws had nothing behind it on a phone, which is where the palette lives. */
function openToolPicker(anchor) {
  const favs = favouriteTools();
  const entries = [{ head: 'TOOLS IN THE PALETTE' }];
  for (const t of Tools.TOOLS) {
    entries.push({ label: t.title, action: `f:${t.id}`, checked: favs.includes(t.id) });
  }
  showMenuAt(anchor.getBoundingClientRect(), entries, (action) => {
    if (!action || !action.startsWith('f:')) return;
    const id = action.slice(2);
    const next = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
    // never leave it empty: a palette with nothing in it is a palette nobody can undo
    setFavouriteTools(next.length ? Tools.TOOLS.map((t) => t.id).filter((x) => next.includes(x)) : favs);
    paintChrome();
    schedule();
  });
}

const chromeApi = {
  get: (path) => cfg(path),
  toggle(path) {
    const next = !cfg(path);
    setV(S.settings, path, next);
    if (next) normaliseOnEnable(path);
    saveSettings(S.settings);
    api.apply();
    paintChrome();
  },
  /* An indicator with its own window opens that; everything else falls through to the main
     settings tree. Same data either way. */
  openSettings: (group) => openAnySettings(group),

  /* The rail's own menu. Built here rather than in chrome.js so the menu renderer stays in one
   * module and chrome.js keeps no dependency on it. */
  railMenu(btn, item, menu) {
    const r = btn.getBoundingClientRect();
    /* An item is a toggle, a heading, or a preset. Headings are what let a menu hold more than
       three things and still be read; a preset writes a whole set of switches at once, which is
       the only sane way to offer fifty-four of them from a menu. */
    const entries = menu.items.map((it, i) => {
      if (it.head) return { head: it.head };
      if (it.preset) return { label: it.label, action: `p:${it.preset}` };
      /* A CHOICE, not a switch. Some of what the reference offers from a quick menu is one
         setting with several answers - which colour scheme the profile is drawn in - and the
         only honest way to show that in a list of checkboxes is as a group where exactly one is
         ticked. Addressed by index so a value is never parsed out of the action string. */
      if (it.set) return { label: it.label, action: `v:${i}`, checked: cfg(it.set) === it.value };
      /* A verb with no setting behind it. `when` names the condition that makes it worth showing:
         a row that undoes nothing is a row that teaches people the menu wastes their time. */
      if (it.act) {
        if (it.when && !menuCondition(it.when)) return null;
        return { label: it.label, action: `a:${i}` };
      }
      return { label: it.label, action: `t:${it.path}`, checked: !!cfg(it.path) };
    }).filter(Boolean);
    /* What the markers themselves have to say, where the hand already is.

       This used to announce a tilde beside the affected levels. There is no tilde - it was taken
       off the chart a while ago, deliberately - so the one place that explained the mark was
       explaining a mark nobody could see. What is worth saying is which period is short of tape
       and which levels that costs. */
    if (menu.settings === 'markers' && markerWithheld && markerWithheld.size) {
      for (const [prefix, at] of markerWithheld) {
        entries.push({ sep: true }, {
          label: `${PERIOD_WORDS[prefix] || prefix}: ${Math.round((at.coverage || 0) * 100)}% of the tape recorded`,
          disabled: `${at.levels.join(', ')} are measured across the trades of a period, and those `
            + 'hours were filled from candles instead - which give an exact open, high, low and '
            + 'close and say nothing about where inside the range the volume sat. They are left '
            + 'undrawn rather than drawn wrong, and come back on their own once the trade archive '
            + 'for the day is published.',
        });
      }
    } else if (menu.settings === 'markers' && markerPartial && markerPartial.size) {
      entries.push({ sep: true }, {
        label: `${markerPartial.size === 1 ? 'One period has' : `${markerPartial.size} periods have`} `
          + 'gaps in its recorded history',
        disabled: 'Their levels are the best the recorded window can give rather than the levels '
          + 'of the period itself.',
      });
    }
    entries.push({ sep: true }, { label: `${item.title} settings…`, action: 's', tone: 'act' });
    showMenuAt({ x: r.right + 4, y: r.top }, entries, (action) => {
      if (action === 's') return openAnySettings(menu.settings);
      if (action && action.startsWith('p:')) {
        /* A preset is a flat map of path -> value; WHICH map depends on the id, and the two
           families are told apart by their own prefixes rather than by which menu was open. */
        const id = action.slice(2);
        const values = bigTradeSizeValues(id) || markerPresetValues(id);
        if (!values) return;
        for (const [path, value] of Object.entries(values)) setV(S.settings, path, value);
        saveSettings(S.settings);
        api.apply();
        return;
      }
      if (action && action.startsWith('a:')) {
        const it = menu.items[Number(action.slice(2))];
        if (it && it.act === 'tpoResetMerges') { S.tpoPending = null; setTpoMerges([]); }
        return;
      }
      if (action && action.startsWith('v:')) {
        const it = menu.items[Number(action.slice(2))];
        if (!it || !it.set) return;
        setV(S.settings, it.set, it.value);
        saveSettings(S.settings);
        api.apply();
        return;
      }
      if (action && action.startsWith('t:')) {
        const path = action.slice(2);
        setV(S.settings, path, !cfg(path));
        saveSettings(S.settings);
        api.apply();
      }
    });
  },
  tools: () => Tools.TOOLS,
  refreshChrome() { paintChrome(); },
  cursorType: () => S.cursorType || 'cross',
  setCursorType(t) {
    S.cursorType = t;
    try { localStorage.setItem('orderflow.cursorType.v1', t); } catch { /* session only */ }
    applyCursor();   // the pointer changes on the pick, not on the next mouse move
    paintChrome();
    schedule();
  },
  magnet: () => Tools.magnet(),
  toggleMagnet() { Tools.selectTool('magnet'); paintChrome(); schedule(); },
  magnetMode: () => Tools.magnetMode(),
  setMagnetMode(m) {
    Tools.setMagnetMode(m);
    try { localStorage.setItem('orderflow.magnetMode.v1', m); } catch { /* session only */ }
    paintChrome();
    schedule();
  },
  keepDrawing: () => Tools.keepDrawing(),
  setKeepDrawing(on) {
    Tools.setKeepDrawing(on);
    try { localStorage.setItem('orderflow.keepDrawing.v1', on ? '1' : '0'); } catch { /* session only */ }
    paintChrome();
  },
  allLocked: () => Tools.allLocked(),
  setAllLocked(on) {
    Tools.setAllLocked(on);
    try { localStorage.setItem('orderflow.lockDrawings.v1', on ? '1' : '0'); } catch { /* session only */ }
    paintChrome();
    schedule();
  },
  drawingsHidden: () => Tools.hidden(),
  setDrawingsHidden(on) {
    Tools.setHidden(on);
    paintChrome();
    schedule();
  },
  drawingCounts: () => Tools.counts(),
  clearDrawings(opts) { Tools.clearAll(opts); paintChrome(); schedule(); refreshObjectTree(() => schedule()); },
  /* The object tree's door. It was on keysApi only - the "/" shortcut - so the rail's own button
     was asking for a function this api never carried and quietly rendered nothing. */
  objects: () => openObjectTree(() => { paintChrome(); schedule(); }),
  objectsOpen: isObjectTreeOpen,
  toolPicker: openToolPicker,
  activeTool: () => Tools.active(),
  setTool(id) {
    /* Choosing the plain cursor means "done drawing", so the palette goes with it. Leaving it up
       after that is a panel covering the chart for a mode nobody is in. */
    /* Choosing the plain cursor means "done drawing", so the phone's rail closes with it. */
    if (id === 'cursor') document.body.classList.remove('show-rail');
    Tools.setActive(id);
    applyCursor();   // arming a tool takes the crosshair; disarming gives the chosen cursor back
    paintChrome();
    schedule();
  },
  action: (name) => api.action(name),
  venues: () => {
    const names = [...new Set(S.catalogue.map((c) => c.venue))];
    /* A TAB WITH NO INSTRUMENT HAS NO FEED TO BE DOWN.
     *
     * The readout describes the CHART's tape. On a fresh tab - and on the views that live in one,
     * like the liquidation flow - there is no instrument, so nothing was ever asked to stream and
     * `S.live` sits at its initial false. That painted "Disconnected" over a tab that was working
     * perfectly, and because the active tab is restored on load, a refresh landed straight back on
     * it: the exact "still disconnected" report, reproducible only by refreshing while a view tab
     * had focus, which is why a chart tab always looked fine.
     *
     * Not applicable is not the same as broken, and the flow view carries its own live status in
     * its own header, where it belongs. */
    const applies = !S.freshTab && !!S.symbol;
    return names.map((n) => ({
      name: n,
      up: n === S.venue ? (!applies || S.live || !LIVE_VENUES.has(S.venue)) : true,
    }));
  },
};

/* Who moved the view, and when.
 *
 * Seven separate code paths were found moving the right edge, and each fix revealed another;
 * guessing at the next was worse than measuring. Every write goes through setRight and the reason
 * is recorded. The last one turned out to be the overscroll allowance shrinking under zoom, which
 * no amount of reading would have found because nothing was moving the edge - the wall was moving
 * in behind it.
 *
 * The readout is off the status bar now that the resets have stopped; a permanent diagnostic in a
 * product is a diagnostic nobody reads. The recording stays, on window.__vpTrace, because it costs
 * nothing and it is the fastest way back if an eighth ever turns up. */
let vpTrace = { why: '', at: 0, from: null, to: null };

/* A read-only viewport peek next to the trace, for the same reason the trace exists: when "the
   chart pulled me back" gets reported, the first question is what right/count/total actually
   were, and a screenshot cannot answer it. See the camera snapshot further down - ONE
   definition, or the second silently shadows the first and the field probe loses `total`. */
/* The TPO row ladder in force, for the harness that asks how often it moves during a zoom. Every
   move re-buckets every session, so "how many times did this change over twenty notches" is the
   measurement behind "it feels glitchy when I zoom" - see tools/_tporung.mjs. */
globalThis.__tpoRung = () => S.tpoAutoMult || 0;

/* A READ-ONLY SNAPSHOT OF THE CAMERA, for anything that needs to assert about it from outside.
 *
 * `__vpTrace` next to it already publishes the last write and why; this publishes the current
 * position, which is what a test measuring a MOVE needs - the trace says where it jumped to, and
 * a glide is the frames in between. Screenshotting the canvas cannot see them: one capture costs
 * more than the whole 190ms move. Two lines, no behaviour, and it is the difference between a
 * camera whose feel is asserted and one whose feel is asserted about. Carries `total` too:
 * "how far past the last bar am I" is the first question about any future position, and the
 * probe that needed it had to ask twice while a second definition shadowed this one. */
globalThis.__vp = () => ({ right: S.vp.right, count: S.vp.count, total: S.bars.length, lo: S.vp.priceLo, hi: S.vp.priceHi, manual: !!S.vp.manualScale, h: S.plot?.h || 0 });

function setRight(value, why) {
  const from = S.vp.right;
  S.vp.right = value;
  if (from !== value) {
    vpTrace = { why, at: Date.now(), from, to: value };
    globalThis.__vpTrace = vpTrace;
  }
  syncFollow();
}

/* A GESTURE THAT LEAVES THE LIVE EDGE IS A DECISION TO STOP FOLLOWING IT.
 *
 * pan() and zoom() move vp.right without going through setRight, and followNow used to stay
 * true after both - a flag saying "glued to live" over a view parked in the future blank. The
 * next data reload then read the flag and walked the view home (restoreTabView's else branch,
 * setRight(null, 'restore')), and the date watcher does the same at the UTC rollover: the owner
 * pans right toward the space he asked for and the chart hauls him back to the last candle -
 * "it stops me at the last candle on the left side of my screen". So the flag now says what the
 * view does, and the camera is committed the moment the flag turns, so a reload already in
 * flight restores the park instead of the stale pin. */
function syncFollow() {
  const was = S.followNow;
  if (S.vp.right != null) S.followNow = false;
  if (was !== S.followNow) {
    /* And the hand is newer than any load: a pan that lands while a fetch is in flight must
       not be stamped over by that fetch's queued fit/restore (probe-observed: the restore read
       the stale camera before the debounced commit could write the park, and ate the pan). */
    S.autofit = false;
    commitViewSoon();
  }
}

/* THE PHONE'S FLOATING "Now" CHIP IS GONE (owner's call: it sat in the way). The verb survives -
 * the hub's "Jump to now" row and the desktop's own Now button both route through
 * chromeApi.action('now'), which clicks #nowBtn wherever it lives. paintNowChip died with it. */

/** Run clamp and record it if IT was the thing that moved the edge. */
function clampTraced(why) {
  const before = S.vp.right;
  clamp(S.vp, S.bars.length);
  if (before !== S.vp.right) {
    vpTrace = { why: `clamp:${why}`, at: Date.now(), from: before, to: S.vp.right };
    globalThis.__vpTrace = vpTrace;
  }
}

/* How many ticks are being drawn as one cluster row, or zero when every row is one tick. Said out
   loud on the chart: a grid coarser than the one the tick control names is a fact about what is on
   the screen, and a chart that quietly redraws itself at a different resolution is the shape of
   bug that gets reported months later as "your numbers do not match". */
let clusterMerged = 0;
/* How many cluster numbers reached the canvas last frame. The advisory note reads this instead of
   re-deriving whether a number COULD have fitted - two copies of that rule is how the chart came
   to tell its owner to zoom in while the figures were on the screen. */
let clusterTextDrawn = 0;

/* THE ONE LINE THE CHART SAYS ABOUT ITSELF.
 *
 * It began as "why are there no numbers" - asked five times, answered with a different guess each
 * time, because the chart said nothing - and it now carries every answer to "why does the
 * footprint not look like it did a moment ago": the cells are hidden, the rows are merged, the
 * digits are too big for the rows. One line, because there is one place a chart note renders and
 * one reason at a time is all anyone reads. Priority is set where it is computed, and it says its
 * piece for six seconds each time the reason CHANGES rather than living there. */
let chartNote = '';
let chartNoteAt = 0;

let frames = 0;
let fps = 0;
let lastFpsAt = performance.now();

/** The viewport controls, as buttons at the end of the tab strip. */
function renderNavStrip() {
  const host = $('navStrip');
  if (!host) return;
  if (!cfg('chart.showToolsToolbar')) { host.innerHTML = ''; return; }
  /* ONE icon table, not two. There was a second copy of this map inline here, and it SHADOWED
     the module-level one - so editing the named table changed nothing and the buttons kept the
     glyphs this copy gave them. Exactly the failure the duplicate-key check exists to catch,
     committed in a place it could not see. The replay glyphs join the same table. */
  host.innerHTML = '';
  let drew = false;
  for (const n of navItems()) {
    /* PUNCH #15: THE CUTS MAKE THE GROUPS. Equal-weight icons in one undivided row was the noise
       - pan, zoom and the latches are three different verbs and the hairline says so without
       promoting any icon to a box. Anchor on the first id of each later group, so the touch
       filter (which drops buttons, never reorders them) still gets its cuts in the right place. */
    if (drew && (n.id === 'zoomOut' || n.id === 'auto')) {
      const d = document.createElement('span');
      d.className = 'nav-div';
      host.appendChild(d);
    }
    drew = true;
    const b = document.createElement('button');
    b.className = 'navbtn' + (navActive(n.id) ? ' on' : '');
    b.type = 'button';
    b.appendChild(lucide(NAV_ICON[n.id] || 'cross', 16));
    attachTip(b, n.id === 'mode' ? wheelModeTitle() : n.title.replace(/\s*\([^)]*\)$/, ''), n.key || '');
    b.addEventListener('click', () => navAction(n.id));
    host.appendChild(b);
  }
}

/* The toolbar's re-fit, assigned by the overflow block further down and a no-op until then.
 * Declared HERE rather than beside its assignment: paintChrome runs during boot, long before
 * that block is evaluated, and a `let` referenced above its own declaration is a TDZ throw that
 * blanks the module silently. */
let fitBar = () => {};

function paintChrome() {
  /* The trade column's button carries its own state, because it is a toggle rather than a verb:
     a door you can already see through should say so. */
  /* The pencil reflects whether the palette is up. It can be closed by picking the cursor as well
     as by pressing the pencil, so the button cannot own that state - it has to read it. */
  renderToggles($('toggles'), chromeApi);
  /* The chip row just changed width; the toolbar re-measures against it. */
  fitBar();
  renderNavStrip();
  renderRail($('rail'), chromeApi);
  /* The zoom-in tool's landing: the dragged corners become the viewport. Bars are found by
     time, the price band is taken as dragged, and the scale goes manual so autofit does not
     immediately undo the whole gesture. */
  Tools.onZoomRange((p1, p2) => {
    const bars = Replay.visible(S.bars);
    if (!bars.length) return;
    const tLo = Math.min(p1.t, p2.t);
    const tHi = Math.max(p1.t, p2.t);
    let i1 = bars.findIndex((bb) => bb.timeStart >= tLo);
    if (i1 < 0) i1 = 0;
    let i2 = bars.length - 1;
    for (let i = bars.length - 1; i >= 0; i--) {
      if (bars[i].timeStart <= tHi) { i2 = i; break; }
    }
    if (i2 < i1) [i1, i2] = [i2, i1];
    S.vp.count = Math.max(ZOOM.min, Math.min(ZOOM.max, i2 - i1 + 3));
    setRight(Math.min(bars.length - 1, i2 + 1), 'zoom-tool');
    S.vp.priceLo = Math.min(p1.price, p2.price);
    S.vp.priceHi = Math.max(p1.price, p2.price);
    S.vp.manualScale = true;
    chrome();
    schedule();
  });
  renderStatus({ fps: fps || '--', bars: S.bars.length || '--', lat: S.live ? 'live' : 'idle' }, chromeApi);
  /* The status bar totals are as-of-the-cursor during a replay, for the same reason the info row
   * is: volume and trade counts that include bars the chart is withholding are a leak. */
  const visSrc = Replay.visible(S.bars);
  const vis = visSrc.length ? slice(S.vp, visSrc) : null;
  /* THE STRIP OWNS THE NEXT FRAME WHILE ITS FIGURES ARE STILL TRAVELLING.
   *
   * Frames happen when something changes, and an ease is something changing that no event
   * announces - so without this the motion would advance one step per tape update and read as a
   * stutter rather than as travel. The flag goes false the moment every figure has landed, which
   * is what stops this being a permanent animation loop on an idle chart. */
  if (fpbsMoving()) schedule();
  renderStatusBar({
    sbSession: `Session <b>${cfg('data.session')}</b>`,
    sbVolume: `Volume <b>${vis && vis.bars.length ? short(vis.bars.reduce((a, b) => a + b.volume, 0)) : '--'}</b>`,
    sbTrades: `Trades <b>${vis && vis.bars.length ? full(vis.bars.reduce((a, b) => a + b.trades, 0)) : '--'}</b>`,
    sbTz: Replay.isOn() ? `REPLAY ${Replay.cursor()}/${S.bars.length}` : tzLabel(),
    /* PROVENANCE ONLY. The two chart-state lines that used to be given first priority here -
       "clusters hidden", "cell numbers need taller rows" - were written into a SHELL element from
       the chart's own document, so getElementById found nothing and neither was ever seen. They
       live on the canvas now, next to the thing they are about; see chartNote. */
    sbSource: S.windowNote || S.srcLabel || '',
  });
}

/* The transport. Created once and mounted under the stage; it hides itself when replay is off,
 * so there is no layout to add or remove and nothing shifts when it appears. */
const replayBar = createReplayBar(Replay, () => ({ bars: S.bars }));
if ($('replayBar')) $('replayBar').appendChild(replayBar.el);

/* The shell's status bar: session, the day's volume and trade count, the day's liquidation
 * notional, and a UTC clock. These labels sat in the shell's footer from the day it was built
 * and nothing ever sent them a value, so five words of chrome promised readouts that never
 * came. Everything here is computed from what the chart already holds; it is the DAY on screen
 * (S.date), not the visible range, because that is what a session readout means. */
function statusFields() {
  const dayMs = 86_400_000;
  const day0 = S.date ? Date.parse(S.date + 'T00:00:00Z') : NaN;
  const inDay = (ts) => Number.isFinite(day0) && ts >= day0 && ts < day0 + dayMs;
  let vol = 0;
  let trades = 0;
  /* Replay: the day's totals are the day SO FAR - bars past the cursor have not happened yet. */
  for (const b of Replay.visible(S.bars)) {
    if (!inDay(b.timeStart)) continue;
    vol += b.volume || 0;
    trades += b.trades || 0;
  }
  /* HH:MM, not HH:MM:SS (21z.53). The clock chip read like the crosshair's time readout, and
     its always-rolling seconds were the ":00" tail the owner kept reading as a broken field -
     "it just said time in 20:00 and then show 00" - on a bar whose time is minute-aligned. A
     wall clock on a trading shell names the hour; the seconds are what the bar timer is for. */
  const clock = new Date().toISOString().slice(11, 16);
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  /* The chevron is drawn, not typed: the '⌄' glyph sat at whatever baseline the font chose,
     which is the kind of detail a trained eye reads as generated. */
  const CHEV = '<span class="sb-chev"></span>';
  const barLabel = periodLabel();
  /* Either door onto a profile counts: the dedicated TPO chart, or the TPO overlay switched on
     over candles. The layer toggles belong to the profile, not to the mode that opened it. */
  const tpoDrawn = cfg('tpo.chartMode') === true || cfg('tpo.show') === true;

  /* A CHART READOUT ON A PAGE WITH NO CHART IS NOT A READOUT.
   *
   * This bar was built for a chart and is drawn under everything, so the news feed, the wallet, the
   * liquidation map and the view chooser all carried "Volume --", "Trades --", "Tick 100 $10 - 1h"
   * and a session date underneath them. Every one of those is empty or describes a chart that is
   * not on screen; a row of labelled blanks is the thing that reads as a template with the data
   * missing rather than as a tool.
   *
   * `view-page` is the class the panel already wears whenever what it is showing is a view or the
   * chooser rather than candles, so this asks the same question the layout does. What survives is
   * the wall clock, which is true wherever you are - and the connection light, the feedback link
   * and the build, which are drawn elsewhere in the bar and were always right.
   *
   * renderStatusBar hides a field whose value is null, so nothing here needs a second code path. */
  const onChart = !document.body.classList.contains('view-page');
  const chartOnly = (v) => (onChart ? v : null);

  return {
    sbSession: chartOnly(`Session <b>${esc(cfg('data.session') || 'UTC')}${S.date ? ' ' + S.date : ''}</b>${CHEV}`),
    sbVolume: chartOnly(`Volume <b>${vol ? short(vol) : '--'}</b>`),
    sbTrades: chartOnly(`Trades <b>${trades ? trades.toLocaleString() : '--'}</b>`),
    /* The same label-and-value grammar as every other readout in the bar. The bracketed
       "[Tick: 100, Bar: 15m]" form read as debug output that shipped. */
    /* THE ROW HEIGHT IN MONEY, beside the multiplier. Both numbers describe the same thing and
       only one of them is comparable to anything: x40 means nothing without knowing what one
       tick is on this instrument, and every tool that draws a footprint picks its own. Two charts
       set to "40" can be drawing $4.00 rows and $0.40 rows, and a ladder compared across that
       gap disagrees on every rung while both are right. The dollar figure was already in the
       tooltip; a number you have to hover for is a number nobody checks. */
    sbTick: chartOnly(`Tick <b>${tickMult()}</b> <span class="sb-sub">${esc(rowHeightLabel())}</span> · <b>${esc(barLabel)}</b>`),
    /* THE PROFILE'S LAYERS, reported only while a profile is on screen.
       `on` rides alongside the label so the bar can show which of the three are live without the
       chart having to send a second message or the shell having to read the settings tree. An
       empty string means "this chart has no profile", and the chip hides. */
    ...(tpoDrawn ? {
      sbSingle: { html: 'Single P.', on: cfg('tpoSingle.show') === true },
      sbIb: { html: 'Initial B.', on: cfg('tpoIb.show') === true },
      sbVp: { html: 'Volume P.', on: cfg('tpoVp.show') === true },
    } : { sbSingle: '', sbIb: '', sbVp: '' }),
    /* ONE CONTROL, not two that say UTC thirty pixels apart.
     *
     * The bar carried a Chart View Timezone chip reading "UTC v" and, immediately after it, a
     * clock reading "UTC 22:14:24". Two buttons, the same word twice, and - the part that made it
     * a fault rather than a repetition - the SAME menu behind both of them. The clock already
     * names the zone it is counting in, so it is the control; the chip was a second door to a
     * room you were already standing in.
     *
     * Off a chart there is no chart timezone to set, so what is left is the plain window clock. */
    sbTz: onChart
      ? `<b>${clock}</b> ${esc(cfg('data.chartTimezone') || 'UTC')}${CHEV}`
      : `<b>${clock}</b> UTC`,
  };
}

/* How many seconds one bar covers - what makes replay's speed a multiple of REAL time rather than
 * a bars-per-second number that means something different on every timeframe. Time bars read it
 * off the timeframe; range, tick and volume bars have no declared span, so it is MEASURED as the
 * median gap of the loaded window (median, not mean: one weekend gap would double a mean). */
function barSeconds() {
  if (cfg('chart.barType') === 'Time') return Math.max(1, tfMinutes() * 60);
  const bars = S.bars;
  if (!bars || bars.length < 3) return Math.max(1, tfMinutes() * 60);
  const gaps = [];
  for (let i = 1; i < bars.length; i++) {
    const d = bars[i].timeStart - bars[i - 1].timeStart;
    if (d > 0) gaps.push(d);
  }
  if (!gaps.length) return Math.max(1, tfMinutes() * 60);
  gaps.sort((a, b) => a - b);
  return Math.max(1, gaps[gaps.length >> 1] / 1000);
}

function chrome() {
  Replay.setBarSeconds(barSeconds());
  replayBar.sync();
  /* The thumb bar no longer carries the symbol or the period - the header above it does, and two
     copies of the same two facts was half of that strip. Guarded rather than deleted: a panel
     document that still has them keeps them current. */
  if ($('mbSymbol')) $('mbSymbol').textContent = S.symbol;
  if ($('mbPeriod')) $('mbPeriod').textContent = periodLabel();
  /* The toolbar says the same name the picker does, so it is set the same way - asset in full
     ink, settlement one step back. Two different treatments of one string across two surfaces of
     one product is the kind of near-miss that reads as nobody having decided.

     No base is passed: the toolbar holds a symbol, not a catalogue row, and looking the pair up
     on every repaint to learn a fact the string already carries is work for nothing. ticker.js
     falls back to its own tail list, which is right for every name this venue set contains. */
  setTicker($('symBtn'), S.symbol);
  /* THE MARKET RIDES IN ITS OWN SPAN so the toolbar can shed it when the window is narrow.
     "Bybit - inverse perp" is 145px of chrome for a fact that does not change while you look at
     it, and it was the single widest thing in the row that a narrow window could not drop: the
     compaction steps could hide a whole button but not half a string. Linear versus inverse is
     load-bearing - it decides what one tick is worth - so it is never removed, only folded into
     the tooltip at the widths where the row would otherwise scroll. */
  const vb = $('venueBtn');
  vb.textContent = venueLabel(S.venue);
  if (S.market) {
    const mkt = document.createElement('span');
    mkt.className = 'mkt';
    mkt.textContent = ` · ${S.market}`;
    vb.append(mkt);
  }

  /* When a non-time bar type is running, the timeframe is not what decides a bar - saying "15m"
   * there would be a lie. Show the type and its threshold instead. */
  paintTfQuick();
  /* The caret stays a caret - a DRAWN one. When a NON-TIME type runs, nothing in the quick row
   * is lit, so the label carries the state as text; the chevron is the same Lucide glyph as
   * every other dropdown's, not a '▾' character at the font's mercy. */
  {
    const tfB = $('tfBtn');
    /* A time period OUTSIDE the quick row (30m, 90m, 2h) lights nothing there, so the caret
       carries it - the reference's own behaviour: the selector button reads the active period
       whenever the row cannot. Quick-row periods leave the caret bare; the row already says it. */
    const bt = cfg('chart.barType');
    /* ON A PHONE THE CARET IS THE WHOLE PERIOD CONTROL, so it always says the period.
     *
     * The quick row costs 162 points of a 390-point bar to answer one question, and the tick
     * multiplier - the control a footprint is actually read through, and the one people said was
     * missing - needs a hundred of them. So the row stands down on a phone and this button takes
     * its job: it names the running period and opens the sheet where every period is a chip. A
     * bare chevron beside a hidden row would say nothing at all. */
    tfB.textContent = bt === 'Time'
      ? ((!PHONE && TF_QUICK.includes(cfg('chart.timeframe'))) ? '' : cfg('chart.timeframe'))
      : `${bt} ${S.barParam || cfg('chart.barParam') || 'auto'}`;
    tfB.appendChild(lucide('chevronDown', 12));
  }
  /* Show the multiplier, and put the resulting row height on the tooltip. When the stored grid
   * cannot deliver the requested row the readout shows what is really being drawn, not what was
   * asked for - a label that lies about the aggregate is worse than a coarse chart. */
  const mult = tickMult();
  const rowUsd = cfg('chart.tickSize');
  // the box is an input, so leave it alone while it has focus or typing fights the repaint
  if (document.activeElement !== $('tickVal')) $('tickVal').value = mult;
  /* NO YELLOW AT THE FINE RUNGS (owner: "I'm not sure why when I change the tick size to one, it
   * goes yellow"). The `clamped` class painted this box amber whenever the tick sat below the
   * recorded grid - but the fine rungs ARE servable: the journal folds raw prints for the days
   * it covers, and a window past the recording already announces itself through the window note.
   * The warning was describing a limitation that does not exist, permanently, on exactly the
   * ticks a footprint reader uses. The row-height line stays; the scare does not. */
  $('tickVal').title =
    `1 row = ${mult} x ${exchangeTick()} = ${rowUsd} ${quoteUnit()}`;
  /* PUNCH #14: THE STEPPER SAYS ITS ENDS. The rungs are a finite ladder (tickMults), so a minus
     at the bottom rung was a dead click wearing a live face. Disable at the ends and the shared
     :disabled grammar does the saying - 35% ink, no pointer - and the ends read as bounds of the
     control rather than as buttons that happen to do nothing today. */
  {
    const rungs = tickMults();
    $('tickDown').disabled = mult <= rungs[0];
    $('tickUp').disabled = mult >= rungs[rungs.length - 1];
  }
  /* And SAY what a row is, in the toolbar rather than only on a tooltip and in the status bar.
     A multiplier is not portable between tools - ours counts exchange ticks, the reference's own
     control is a price step - so two charts both reading "1" can be aggregating over bands ten
     times apart, and then every cluster figure differs for a reason neither screen states. */
  /* Icon buttons carry the CURRENT mode on the tooltip; the info row states it in the legend,
     which is where the reference prints it (CL: / TXT:). Setting textContent here would erase
     the icons, the same way the timeframe caret was once erased. */
  $('clusterBtn').title = `Cluster type - ${cfg('chart.clusterMode')}`;
  if ($('candleBtn')) $('candleBtn').title = `Candle type - ${cfg('chart.candleMode')}`;
  $('textBtn').title = `Cluster text - ${cfg('chart.textMode')}`;
  $('dateInput').value = S.date || '';
  const set = S.catalogue.find((c) => c.symbol === S.symbol && c.venue === S.venue);
  const di = $('dateInput');
  /* NO max. The input used to cap at today, which made "go to 2028" impossible through the one
     control built for jumping dates - the native picker refused every future value before this
     code ever ran. Future dates are the point (see the change handler below). */
  if (set) {
    di.min = set.first;
    // the archive range belongs where someone asks how far back this goes, not in the toolbar
    di.title = `${set.first} to ${set.last}  (${set.days} days on disk)`;
  }
  restDrumsSync();
  paintChrome();
  const now = $('nowBtn');
  if (now) {
    now.classList.toggle('dim', S.date === todayUtc());
    /* PUNCH #13: gone when the view already sits at the live edge - the verb has nowhere to
       take anything. followNow is the app's own name for that state; every door that leaves it
       (date pick, tab load, pan commit) passes through here, so one toggle tracks them all. */
    now.classList.toggle('gone', S.followNow && S.date === todayUtc());
  }
}

/* The cursor readout is drawn by the legend now, from S.hover, on every frame.
 *
 * Which leaves this as the repaint trigger the call sites were already relying on: hover changes,
 * a live bar landing, the pointer lifting, first paint. It keeps its name and its five callers
 * because what they mean - "the readout is stale" - has not changed, only where it is drawn. */
function infoRow(_b) {
  schedule();
}

/* Chart times are UTC by default because that is the exchange day everything else is keyed to.
 *
 * Choosing another zone relabels the clock and nothing else - no bar moves, no session re-cuts.
 * The label is the OFFSET rather than the zone name, because "+02:00" says more in a status bar
 * than "Europe/Stockholm" and it is the half that changes twice a year, which is exactly what
 * anyone glancing at it is checking. */
const tz = () => {
  const z = cfg('data.chartTimezone') || 'UTC';
  TF.setDisplayZone(z);   // for the modules that print a time without receiving a config
  return z;
};
function tzLabel() {
  return TF.zoneLabel(tz());
}

/* --------------------------------------------------------------------- live
 * The server keeps ONE upstream exchange connection per symbol and fans the forming bar out over
 * server-sent events. SSE rather than a WebSocket because the stream is one-way, needs no
 * handshake code and reconnects itself. */

let liveSrc = null;

/* THE CONNECTION, EXPLAINED, for a support ticket.
 *
 * The readout is one word by design - a lamp per feed is a monitoring dashboard and this is a
 * chart - but one word is unanswerable when it is wrong. This hands the feedback form the state
 * behind it: what the chart is showing, whether a live stream was even asked for, whether it is
 * open, and how long since data arrived. It is attached to a ticket only when someone presses
 * Send feedback; nothing is sent on its own. */
window.__connDiag = () => ({
  build: (document.getElementById('appver')?.getAttribute('data-tip') || '').slice(0, 40),
  venue: S.venue,
  symbol: S.symbol,
  date: S.date,
  today: todayUtc(),
  freshTab: !!S.freshTab,
  live: !!S.live,
  liveWanted: !!cfg('data.live') && S.venue === 'bybit' && S.date === todayUtc() && !S.freshTab,
  srcState: liveSrc ? liveSrc.readyState : 'none',        // 0 connecting, 1 open, 2 closed
  msSinceTrade: feedAt.trades ? Date.now() - feedAt.trades : null,
  msSinceBook: feedAt.book ? Date.now() - feedAt.book : null,
  bars: S.bars.length,
  /* "Your opens are wrong" is a real ticket, and it is almost never a data fault - it is this
     switch disagreeing with whatever the person has open beside us. Both numbers, side by side,
     answer it without a round trip: `open` is what we drew, `openTrade` is what the tape printed. */
  openChain: !!cfg('data.timeCandleOpensWithPrevClose'),
  lastOpen: S.bars.length ? S.bars[S.bars.length - 1].open : null,
  lastOpenTrade: S.bars.length ? S.bars[S.bars.length - 1].openTrade : null,
  venuesKnown: [...new Set(S.catalogue.map((c) => c.venue))].join(','),
});

/* How long a dropped stream is allowed to be a reconnect rather than an outage. Long enough to
   cover a service restart and its three-second EventSource retry, short enough that a genuinely
   dead feed is named while it still matters. */
/* The venues with a live socket upstream. Kept as a set rather than a chain of !== tests so
   adding a feed is one line here and one line in the server, and so the tape column and the LIVE
   badge cannot end up disagreeing about which venues are live. */
const LIVE_VENUES = new Set(['bybit', 'binance-um', 'binance-spot', 'bybit-spot', 'coinbase', 'hyperliquid']);

const LIVE_GRACE_MS = 9000;
let liveDownTimer = 0;

/* THE FORMING OI CANDLE, which until now never moved.
 *
 * Open interest arrives over its own path - a file the server records, read through /api/oi - and
 * loadOi() only ran on a chart load or a symbol, timeframe or date change. So the newest OI bar
 * was however stale the last load left it: on a live chart the price candle grew in front of you
 * and the OI candle beside it sat frozen until you touched something.
 *
 * The server now records open interest from the venue socket rather than polling a five-minute
 * history endpoint, so there IS something new to fetch between bars. This asks for it on a slow
 * timer while the chart is live - slow because open interest moves about once a minute, and
 * refetching a whole window every second to redraw the same numbers is someone else's bandwidth
 * and our own main thread.
 *
 * It rides on startLive/stopLive rather than its own lifecycle: the conditions for streaming a
 * forming bar and for refreshing its open interest are the same conditions, and two timers that
 * can disagree about whether the chart is live is a bug waiting for a slow network. */
const OI_REFRESH_MS = 20_000;
const OI_LIVE_MS = 3_000;
let oiTimer = 0;
let oiLiveTimer = 0;

function stopOiRefresh() {
  if (oiTimer) { clearInterval(oiTimer); oiTimer = 0; }
  if (oiLiveTimer) { clearInterval(oiLiveTimer); oiLiveTimer = 0; }
}

function startOiRefresh() {
  stopOiRefresh();
  if (!cfg('oi.show') && !cfg('nl.show') && !cfg('ns.show')) return;
  oiTimer = setInterval(() => {
    /* A tab in the background gets no forming bar either - the browser throttles the timer - so
       this is not a guard against work so much as against a burst of catch-up fetches when the
       tab comes forward. */
    if (document.hidden) return;
    void loadOi().then(() => { draw(); });
  }, OI_REFRESH_MS);
  /* THE FORMING BAR, LIVE. The twenty-second refresh reads the store; this fast poll reads the
     recorder's newest socket reading straight from memory and patches the forming bar in place,
     so the OI level moves in realtime like the reference's instead of lagging a bucket behind. */
  oiLiveTimer = setInterval(async () => {
    if (document.hidden || !S.oiMeta || (S.oiMeta.venue !== 'bybit' && S.oiMeta.venue !== 'hyperliquid') || !S.oi?.length) return;
    const r = await fetch('/api/oi/live?' + new URLSearchParams({ venue: S.oiMeta.venue, symbol: S.oiMeta.symbol }))
      .then((x) => x.json()).catch(() => null);
    if (!r || !Number.isFinite(r.oi) || !S.oi.length) return;
    const k = Math.floor(r.ts / (tfMinutes() * 60_000)) * tfMinutes() * 60_000;
    const last = S.oi[S.oi.length - 1];
    if (!last || last.ts !== k) return;   // the reading belongs to a bucket we are not showing
    last.close = r.oi;
    last.high = Math.max(last.high ?? r.oi, r.oi);
    last.low = Math.min(last.low ?? r.oi, r.oi);
    last.carried = false;
    chrome();
    draw();
  }, OI_LIVE_MS);
}

function stopLive() {
  if (liveDownTimer) { clearTimeout(liveDownTimer); liveDownTimer = 0; }
  if (liveSrc) {
    liveSrc.close();
    liveSrc = null;
  }
  stopOiRefresh();
  S.live = false;
  chrome();
}

/* THE FORMING BAR SETTLES INSTEAD OF SNAPPING.
 *
 * /api/live replaces the forming bar with new totals, and the redraw those totals triggered put
 * them on screen in one step - a cell reading 40k was 40k the frame after the print, then grew
 * to 140k with no passage of time in between. The shape was right; the motion was not, and
 * motion is a lot of what "does this feel alive" means.
 *
 * So the PREVIOUS totals ride along with the new ones for a fraction of a second and the
 * display eases between them - ease-out cubic, a quarter of a second, the numbers arriving the
 * way the trades did. The chart is never wrong for long: the values settle exactly, and only
 * the FORMING bar eases, so a cell someone reads from history never moves at all. Cells are
 * matched by price row, so a level the old bar never had fades in from its first true value
 * rather than pretending to grow from zero. */
const liveEase = new Map(); // bar timeStart -> { from: Map(price -> cell), cells, t0 }
const LIVE_EASE_MS = 240;

/** The eased-over-approximation of `entry.cells` at the entry's current age. */
function easedCellsOf(entry) {
  const k = Math.min(1, (performance.now() - entry.t0) / LIVE_EASE_MS);
  if (k >= 1) return entry.cells;
  const ease = 1 - Math.pow(1 - k, 3);
  return entry.cells.map((c) => {
    const f = entry.from.get(c.price);
    if (!f) return c;
    return {
      price: c.price,
      bidVol: f.bidVol + (c.bidVol - f.bidVol) * ease,
      askVol: f.askVol + (c.askVol - f.askVol) * ease,
      delta: f.delta + (c.delta - f.delta) * ease,
      trades: (f.trades ?? 0) + ((c.trades ?? 0) - (f.trades ?? 0)) * ease,
    };
  });
}

/** The drawing view of a bar: its eased display totals while a settle is running, itself after. */
function easeLiveBar(b) {
  const e = liveEase.get(b.timeStart);
  if (!e) return b;
  const k = (performance.now() - e.t0) / LIVE_EASE_MS;
  if (k >= 1) { liveEase.delete(b.timeStart); return b; }
  return { ...b, cells: easedCellsOf(e) };
}

/** Keep frames coming until the running settles are done; the live handler only fires on data. */
function pumpLiveEase() {
  if (!liveEase.size) return;
  schedule();
  setTimeout(pumpLiveEase, 32);
}

function startLive() {
  stopLive();
  if (!cfg('data.live')) return;
  if (!LIVE_VENUES.has(S.venue)) return;    // nothing upstream is recording this venue
  if (S.date !== todayUtc()) return;        // a historical day has nothing to stream

  const q = new URLSearchParams({
    symbol: S.symbol, venue: S.venue, tf: tfMinutes(), tick: cfg('chart.tickSize'),
  });
  liveSrc = new EventSource('/api/live?' + q);
  startOiRefresh();
  liveSrc.onmessage = (ev) => {
    feedAt.trades = Date.now();
    let incoming;
    try {
      incoming = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!Array.isArray(incoming)) incoming = [incoming];

    const pinned = S.vp.right == null;
    const todayStart = Date.parse(todayUtc() + 'T00:00:00Z');
    let appended = 0;
    let replaced = 0;
    for (const bar of incoming) {
      if (!bar || !Number.isFinite(bar.timeStart)) continue;
      const i = S.bars.findIndex((b) => b.timeStart === bar.timeStart);
      if (i >= 0) {
        /* Replace a bar only when the live version carries at least as much volume. The old rule
           replaced anything from today unconditionally, assuming today-on-disk is always staler
           than the live room - which stopped being true when the APEP import started writing
           COMPLETE bars for today. A live room seeded 45 minutes back would overwrite a full bar
           with its own partial view, leaving a thin seam exactly one bar wide at the handover:
           the owner's chart read 19.4M volume on that bar, ours read 2.87M. Volume only grows
           for a fixed window, so more volume is strictly more complete. */
        if (bar.timeStart >= todayStart && bar.volume >= (S.bars[i].volume || 0)) {
          /* THE EASE CHAINS FROM WHERE THE DISPLAY IS, not from the last totals: a burst of
             prints one after another reads as continuous growth rather than a restart. */
          const running = liveEase.get(bar.timeStart);
          liveEase.set(bar.timeStart, {
            from: new Map((running ? easedCellsOf(running) : S.bars[i].cells)
              .map((c) => [c.price, c])),
            cells: S.bars[i].cells,
            t0: performance.now(),
          });
          S.bars[i] = bar;
          replaced++;
        }
      } else if (!S.bars.length || bar.timeStart > S.bars[S.bars.length - 1].timeStart) {
        // remember what came from the tape rather than the archive, so the boundary can be drawn
        bar.fromLive = true;
        S.bars.push(bar);
        appended++;
      }
    }
    /* THE FORMING BAR CHANGED, SO EVERYTHING DERIVED FROM IT HAS TO.
     *
     * Every memo in draw() is keyed on barsId, which is `${S.barsSeq}:${SRC.length}` - a sequence
     * that moves when a new WINDOW is loaded and a count that moves when a new BAR starts. A live
     * print does neither: it replaces the forming bar in place, same index, same length. So the
     * candle moved on every tick and everything measured FROM it did not - the VWAP, the moving
     * averages, RSI, the volume profile, the TPO, the naked points of control and the auto-marker
     * levels all froze until the bar closed. On a 15m chart that is a quarter of an hour of a
     * line that looks live and is not, which is the worst shape a staleness bug can take.
     *
     * One counter, bumped where the tape actually changes something, invalidates all of them at
     * once. Measured on a 1m chart with every indicator switched on: no change in long tasks and
     * none in frame gaps, because the work was already being done on every pan and zoom frame -
     * it was only the live edge that was being skipped. */
    if (replaced || appended) S.barsSeq++;
    while (S.oi.length < S.bars.length) S.oi.push(null);
    if (!appended && !incoming.length) return;
    if (liveDownTimer) { clearTimeout(liveDownTimer); liveDownTimer = 0; }
    if (!S.live) { S.live = true; chrome(); } // reconnected: put the badge back
    S.bars.sort((a, b) => a.timeStart - b.timeStart);
    const lastClose = S.bars[S.bars.length - 1]?.close;
    if (Number.isFinite(lastClose)) {
      if (Alerts.check(lastClose, S.prevClose, { sound: cfg('alerts.sound'), browser: cfg('alerts.browserNotify') })) { syncAlertBtn(); chrome(); }
      S.prevClose = lastClose;
    }
    // CVD is a running sum, so it has to be recomputed once the tail changes
    let run = 0;
    for (const b of S.bars) b.cvdClose = (run += b.delta);
    /* A replaced bar arrives from the server with the tape's own open, and a new one arrives with
       no predecessor recorded, so the chain has to be re-derived on every tick rather than only at
       load - otherwise the live edge is the one place the switch does not hold. */
    applyCandleOpens(S.bars);
    /* Appending at the END does not renumber any existing bar, so an unpinned view needs NO
     * adjustment at all. Adding `appended` here shifted the window one bar toward the live edge
     * on every new bar - a slow conveyor dragging a parked view back to now. */
    clampTraced('app');
    S.live = true;
    infoRow(S.hover != null ? Replay.visible(S.bars)[S.hover] : null);
    schedule();
    pumpLiveEase();
  };
  /* A RECONNECT IS NOT AN OUTAGE.
   *
   * EventSource fires onerror for every dropped connection and then reconnects itself three
   * seconds later, so a server restart - a deploy, a service reload - made the corner of the
   * screen read "Disconnected" for a few seconds on every viewer's chart. That is a true
   * statement about a socket and a false one about the product: nothing was lost, the stream
   * came back on its own, and a warning that fires on routine events is one people learn to
   * ignore before the day it matters.
   *
   * So the state is held for a grace window. If the stream is back before it expires - which is
   * what a restart looks like - nothing on screen ever changed. If it is still down after, the
   * readout says so, because by then it is real. */
  liveSrc.onerror = () => {
    if (liveDownTimer) return;
    liveDownTimer = setTimeout(() => {
      liveDownTimer = 0;
      S.live = false;
      chrome();
    }, LIVE_GRACE_MS);
  };
  S.live = true;
  chrome();
}

/* iOS SAFARI KILLS THE STREAM YOU ARE NOT LOOKING AT.
 *
 * Background the tab - or lock the phone - and Safari suspends the page: timers stop, the
 * EventSource dies quietly, and under memory pressure iOS evicts the canvas surface, so the
 * chart comes back BLANK. Nothing fires on the way back that would repaint it, and a dead
 * stream never delivers the data a redraw would wait for - which was the owner's iPhone: "i
 * have to refresh to see the live cvd and oi and the line and candles disappear if i dont
 * refresh".
 *
 * So COMING BACK is itself an event. If the stream is not open, reopen it - the server seeds a
 * fresh room on connect, which backfills everything that happened while the phone slept - and
 * repaint whether or not anything arrived, because an evicted canvas cannot wait for data that
 * may never come. pageshow covers coming back through Safari's page cache, online covers the
 * radio waking, and the watchdog covers the half-dead case Safari does not report: a stream
 * that is OPEN and silent for a minute and a half while the page is visible is a stream that
 * is never coming back on its own. */
function wakeLive() {
  if (document.hidden) return;
  if (!liveSrc || liveSrc.readyState === EventSource.CLOSED) startLive();
  draw();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) wakeLive(); });
addEventListener('pageshow', () => wakeLive());
addEventListener('online', () => wakeLive());
setInterval(() => {
  if (document.hidden || !liveSrc || liveSrc.readyState !== EventSource.OPEN) return;
  if (feedAt.trades && Date.now() - feedAt.trades > 90_000) startLive();
}, 20_000);

/* --------------------------------------------------------------------- tape
 * Individual prints rather than aggregates. Same SSE transport as the bar feed, batched at the
 * same cadence, and capped to the number of rows actually on screen. */

let tapeRelease = null;
let tapeRows = [];
/* The live tape feeds two consumers: the tape panel, and the Live big-trades flow. One stream,
   one buffer - opening a second EventSource for the same trades would double the server's fan-out
   for nothing. */
let liveTrades = [];
const LIVE_KEEP = 600;

function stopTape() {
  if (tapeRelease) {
    tapeRelease();
    tapeRelease = null;
  }
  tapeRows = [];
  liveTrades = [];
  const el = $('tape');
  const wasVisible = !el.hidden;
  el.hidden = true;
  document.body.style.removeProperty('--dock-tape');
  el.innerHTML = '';
  if (wasVisible) schedule();   // the canvas just grew; nothing else would repaint it
}

/* ---- liquidations ---- */

let rektSrc = null;

function stopRekt() {
  if (rektSrc) {
    rektSrc.close();
    rektSrc = null;
  }
  S.rekt = [];
}

/* Liquidations already RECORDED for the window on screen.
 *
 * Only the live stream was opened, so anything that happened before the page connected was
 * invisible - reload the tab and the morning's cascade was gone. The recorder has been writing to
 * disk all along; nothing was reading it back.
 *
 * There is no archive to fall back on: Bybit publishes liquidations over the socket and nowhere
 * else, so history exists only from the day the recorder first ran. An empty result for an older
 * day is therefore honest rather than a failure, and is not reported as one.
 */
async function loadRektHistory() {
  if (!rektWanted() || S.venue !== 'bybit' || !S.bars.length) return;
  const from = addDays(S.date, -(S.windowBack - 1));
  const q = new URLSearchParams({ symbol: S.symbol, venue: S.venue, from, to: S.date });
  const r = await fetch('/api/rekt/history?' + q).then((x) => x.json()).catch(() => null);
  if (!r) return;
  /* The earliest recorded day rides along: the fixed-range label prints an honest zero for an
     in-era range with no liquidations of a side, and only a dash for a range that ends before
     recording began. Kept even on an empty answer, because EMPTY and BEFORE-THE-ERA are the
     two different dashes this label has to tell apart. */
  S.rektFrom = r.first ? Date.parse(r.first + 'T00:00:00Z') : null;
  if (!Array.isArray(r.rekt) || !r.rekt.length) return;

  /* Merge rather than replace: the live stream may already have delivered prints the recorder
   * also wrote, and the seed it sends on connect overlaps the tail of the file. Keyed on time,
   * price and side, since a liquidation has no id of its own. */
  /* The key goes back into the set as each row is taken, so a file that already carries a print
     twice - which is what an unlocked second recorder writes - contributes it once. Without that
     the duplicate passed the check against S.rekt, drew a second mark on the same pixel and
     doubled both totals in the fixed-range profile's label. */
  const seen = new Set(S.rekt.map(rektKeyOf));
  for (const x of r.rekt) {
    const k = rektKeyOf(x);
    if (seen.has(k)) continue;
    seen.add(k);
    S.rekt.push(x);
  }
  S.rekt.sort((a, b) => a.ts - b.ts);
  if (S.rekt.length > 5000) S.rekt.splice(0, S.rekt.length - 5000);
  schedule();
}

const rektKeyOf = (x) => `${x.ts}|${x.price}|${x.side}|${x.size}`;

function startRekt() {
  stopRekt();
  if (!rektWanted() || S.venue !== 'bybit') return;
  rektSrc = new EventSource('/api/rekt?' + new URLSearchParams({ symbol: S.symbol, venue: S.venue }));
  rektSrc.onmessage = (ev) => {
    let batch;
    try {
      batch = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!Array.isArray(batch)) return;
    /* The stream's connect-seed overlaps the tail of the recorded file, and which of the two
       arrives first is a race. Deduping only on the history side meant the seed could land second
       and draw every overlapping print twice. Same key, both directions. */
    const seen = new Set(S.rekt.map(rektKeyOf));
    let added = 0;
    for (const x of batch) {
      if (seen.has(rektKeyOf(x))) continue;
      S.rekt.push(x);
      added++;
    }
    if (S.rekt.length > 5000) S.rekt.splice(0, S.rekt.length - 5000);
    if (added) schedule();
  };
  loadRektHistory();
}

/* ---- live order book, for CPR's Live DOM period ---- */

let domRelease = null;
let deepBookRelease = null;

function stopDom() {
  if (domRelease) {
    domRelease();
    domRelease = null;
  }
  if (deepBookRelease) {
    deepBookRelease();
    deepBookRelease = null;
  }
  S.book = null;
  S.deepBook = null;
}

function startDom() {
  stopDom();
  /* TWO CONSUMERS NOW, one subscription. The CPR column asked for the book when its period was
     Live DOM; the on-chart resting levels want the same book with no column at all. Either one
     opens it and only both being off closes it - a second EventSource for the same URL would be
     the same bytes twice, and the broker only dedupes what is asked for identically. */
  const wantCpr = cfg('cprSettings.period') === 'Live DOM' && cfg('cprSettings.show');
  /* THE DEEP SPOT BOOK IS ITS OWN STREAM. It answers a different question to the venue book -
     the bids parked thirty-five per cent from price, which only Coinbase's complete ladder can
     show - so it rides its own subscription at its own honest cadence (a poll every thirty
     seconds), works on any chart whose coin trades there, and deliberately does NOT feed the
     staleness clock: thirty quiet seconds is its normal breathing, not a fault. Sizes arrive in
     the coin and are converted to USD notional here, at each level's own price, so the labels
     read in the unit the walls are talked about in. */
  const deep = cfg('dbook.show') && cfg('dbook.source') === 'Coinbase spot (full reach)';
  if (deep) {
    deepBookRelease = acquireStream('/api/dom?' + new URLSearchParams({
      venue: 'coinbase-full', symbol: S.symbol,
    }), (ev) => {
      let next;
      try {
        next = JSON.parse(ev.data);
      } catch {
        return;
      }
      const usd = (rows) => (rows || []).map(([p, s]) => [p, s * p]);
      S.deepBook = { ...next, b: usd(next.b), a: usd(next.a) };
      schedule();
    });
  }
  if ((!wantCpr && !(cfg('dbook.show') && !deep)) || S.venue !== 'bybit') return;
  /* Depth is bounded by the PRICE RANGE the column can show, not by its width in pixels.
   *
   * The old rule tied levels to the column's width - sensible when the ladder had its own scale
   * and one row meant one pixel, and wrong now that rows sit on the chart's price axis: at a wide
   * zoom a thousand levels occupy the same column and describe a far larger slice of the book.
   * 500 is where the socket itself stops on linear, and it is about eight times the price range
   * of 200 on inverse (-1.65% against -0.19%), which is the difference between seeing the touch
   * and seeing where size is parked. */
  const levels = 500;
  domRelease = acquireStream('/api/dom?' + new URLSearchParams({
    symbol: S.symbol, venue: S.venue, levels,
  }), (ev) => {
    feedAt.book = Date.now();
    let next;
    try {
      next = JSON.parse(ev.data);
    } catch {
      return;
    }
    /* The book arrives in two cadences: the touch at full rate, the whole ladder once a second,
       because the far levels are refreshed from REST every thirty seconds and retransmitting them
       ten times a second is pure waste. A fast frame therefore REPLACES the near rows and keeps
       the deep tail already held - without this the column would collapse to the near book nine
       frames out of ten and flicker between two depths. */
    if (next.full === false && S.book) {
      const keepTail = (held, fresh, dir) => {
        if (!held || !held.length) return fresh;
        const edge = fresh.length ? fresh[fresh.length - 1][0] : null;
        if (edge == null) return held;
        const tail = held.filter(([p]) => (dir < 0 ? p < edge : p > edge));
        return fresh.concat(tail);
      };
      next = {
        ...next,
        b: keepTail(S.book.b, next.b, -1),
        a: keepTail(S.book.a, next.a, +1),
        lo: S.book.lo ?? next.lo,
        hi: S.book.hi ?? next.hi,
      };
    }
    S.book = next;
    schedule();
  });
}

function startTape() {
  stopTape();
  const wantPanel = cfg('tape.show');
  const wantFlow = cfg('btLive.show');
  if ((!wantPanel && !wantFlow) || !LIVE_VENUES.has(S.venue)) return;
  const el = $('tape');
  const wasHidden = el.hidden;
  el.hidden = !wantPanel;
  el.style.width = cfg('tape.width') + 'px';
  /* Same as the book column: the viewport buttons are anchored to the panel's right edge and
     would otherwise sit on the tape's rows - see .tabstrip-nav. */
  if (wantPanel) document.body.style.setProperty('--dock-tape', cfg('tape.width') + 'px');
  else document.body.style.removeProperty('--dock-tape');
  if (wasHidden) schedule();    // the canvas just shrank
  el.innerHTML =
    '<div class="tape-head"><span>Price</span><span>Size</span><span>Time</span></div>' +
    '<div class="tape-rows" id="tapeRows"></div>';

  tapeRelease = acquireStream('/api/tape?' + new URLSearchParams({ symbol: S.symbol, venue: S.venue }), (ev) => {
    let batch;
    try {
      batch = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!Array.isArray(batch)) return;

    /* REPLAY WITHHOLDS THE PRESENT: while the chart is stepping through history, prints
       arriving from the live stream are the future leaking into the past. Drop them - the tape
       catches up when the run ends, which is what "catches up" means. */
    if (Replay.isOn()) return;

    /* Inverse contracts already quote size in USD; everything else needs the price to become a
       notional the filters can compare across symbols.
       MATCHED ON THE WORD. The venue's term is "inverse perp", never the bare "inverse", so this
       equality test has never once been true - every inverse print was multiplied by its own
       price, turning a $1,410 trade on BTCUSD into a hundred and nine million dollars and making
       every notional filter on those contracts meaningless. "inverse quarterly" exists as well,
       which is the other reason this is a test for the word rather than for a value. */
    const inverse = /inverse/i.test(String(S.market || ''));
    for (const t of batch) {
      liveTrades.push({ t: t.ts, p: t.price, usd: inverse ? t.size : t.size * t.price, side: t.side });
    }
    if (liveTrades.length > LIVE_KEEP) liveTrades.splice(0, liveTrades.length - LIVE_KEEP);
    if (cfg('btLive.show')) schedule();

    if (!wantPanel) return;
    const minSize = cfg('tape.minSize');
    for (const t of batch) if (t.size >= minSize) tapeRows.push(t);
    const max = cfg('tape.rows');
    if (tapeRows.length > max) tapeRows.splice(0, tapeRows.length - max);
    paintTape();
  });
}

function paintTape() {
  const host = $('tapeRows');
  if (!host) return;
  const big = cfg('tape.highlightLarge');
  const showTime = cfg('tape.showTime');
  const out = [];
  for (let i = tapeRows.length - 1; i >= 0; i--) {
    const t = tapeRows[i];
    const cls = `tape-row ${t.side}${big > 0 && t.size >= big ? ' big' : ''}`;
    const time = showTime ? TF.hhmm(tz(), t.ts) : '';
    out.push(
      `<div class="${cls}"><span>${full(t.price, 1)}</span><span>${short(t.size)}</span>` +
      `<span class="t">${time}</span></div>`,
    );
  }
  host.innerHTML = out.join('');
}

/* -------------------------------------------------------------- interaction */

let drag = null;

/* Momentum. A flick keeps travelling and slows the way a heavy object slows; without it the chart
 * stops the instant a finger lifts, which is the single loudest difference between this and a
 * chart that feels good in the hand.
 *
 * `samples` is the recent pointer path, and only the last ninety milliseconds of it are used - a
 * drag that wandered and then held still before release has a large average velocity and no real
 * one, and flinging away from a finger that was deliberately stopping is worse than no momentum
 * at all. */
/* HOLD TO READ, DRAG TO MOVE.
 *
 * On a mouse the crosshair follows the pointer for free, because a mouse hovers. A finger does
 * not: it is either touching or it is not, and while it touches, the obvious thing to do with the
 * movement is pan. So a touch chart that wants both has to separate them in TIME - a plain drag
 * pans, and a drag that began with a HOLD reads coordinates. That is the gesture every good touch
 * chart uses, and without it there is no way to read a value on a phone at all.
 *
 * The hold is 320ms: long enough not to fire on a quick flick, short enough that it does not feel
 * like waiting. It is cancelled by movement, because a finger that has already travelled ten
 * pixels is panning and interrupting that to show a crosshair would be the worst of both. */
/* The canvas rectangle, cached.
 *
 * getBoundingClientRect FORCES A SYNCHRONOUS LAYOUT whenever anything since the last read has
 * invalidated the box - and this was being called on every pointermove, in four places, to turn a
 * client coordinate into a canvas one. A drag on a 120Hz phone therefore asked the browser to
 * flush layout up to a hundred and twenty times a second, in the middle of the one gesture that
 * has to feel smooth. That is the shape of "glitchy": not a slow frame, a stalled one.
 *
 * The rectangle only changes when the layout does, and every event that can change it is listened
 * for. Reading it once per gesture instead of once per move is the whole optimisation.
 */
let cvRect = null;
const rectOf = () => (cvRect || (cvRect = cv.getBoundingClientRect()));
const forgetRect = () => { cvRect = null; };
addEventListener('resize', forgetRect);
addEventListener('scroll', forgetRect, true);
addEventListener('orientationchange', forgetRect);

/* Dragging the TIME axis zooms, as dragging the price axis rescales.
 *
 * On a mouse the wheel does this and the axis drag is a convenience. On touch there is no wheel,
 * so without it the only way to change the time span is a two-finger pinch - which needs two
 * thumbs on a phone held in one hand, and is the reason a one-handed chart feels like it is
 * missing something rather than like it is missing a feature you can name. */
let timeDrag = null;

/* A finger placed on a point covers it.
 *
 * A mouse cursor is a one-pixel arrow with the hot spot at its tip, so what you point at is what
 * you see. A fingertip is a forty-point pad and the contact point is under the middle of it, which
 * means the exact price you are trying to put a line on is the one part of the chart you cannot
 * see while you are doing it. Lifting the reported point above the finger gives it back.
 *
 * Applied identically on down and on move, so the drag delta is unchanged and nothing jumps at the
 * moment of grab - it shifts WHERE you are pointing, not how far you have moved. */
const TOUCH_LIFT = 18;
const liftY = (y, e) => (e && e.pointerType === 'touch' ? y - TOUCH_LIFT : y);
/* 20n, THE TOUCH CHART IS BLANK: no hold, no readout cross, no pinned cross. His words: holding
 * a finger to navigate "spawns the cursor" - dashed X/Y lines he never asked for, left parked
 * behind every gesture. A touch now does only what it looks like it does: press, drag, flick -
 * pan; pinch - zoom; lift - nothing left behind. A mouse keeps its hover crosshair and its + on
 * the price tag; every phone door (alerts, Bar replay) lives in the more-sheet and never needed
 * the cross. (Replaces the 19v-20c hold/park controller outright.) */

let glide = null;
let samples = [];
const stopGlide = () => { if (glide) { glide.stop(); glide = null; } };
let scaleDrag = null;
const pointers = new Map();
let pinch = null;
/* HOLD-TO-READ (21e). The owner: hold a finger down and the dashed XY crosshair "doesn't deploy
 * at all" - 20n made the crosshair mouse-only because a touch cross PARKED on lift and read as a
 * glitch. The middle ground is the reference's own long-press: hold still and the cross deploys
 * under the finger; move and it follows the finger (the chart does not pan); lift and it is gone
 * - nothing ever parks. Armed only for a plain press on the chart (not on legend rows, pane
 * buttons, levels or an armed tool), cancelled the moment the finger travels. */
let touchHold = null;
/* THE MOBILE CROSSHAIR PIN (21z.82c, owner: "deploy the crosshair and then it will stay there
 * and then I can use my finger to move around the crosshair... and then when I click fast it
 * disappears - like TradingView mobile touch"). A fast tap deploys the cross PINNED; a carry
 * moves it; another fast tap dismisses it; a pan (no pin), a pinch and a platform cancel leave
 * the old rules alone. */
let touchTap = null;
const TOUCH_HOLD_MS = 380;
const TOUCH_HOLD_SLOP = 12;
const cancelTouchHold = () => {
  if (touchHold) { clearTimeout(touchHold.timer); touchHold = null; }
};

/* 20a, THE SHEET-HANDOFF RESET. His report: after exiting the alerts menu the chart ignored
 * pans and pinches - up/down and left/right both dead - until the tab was closed and a fresh
 * chart opened. The probe could not reproduce it through either alert path, which points at a
 * gesture slot left set by an interruption the canvas never saw the end of: the keyboard
 * resizing the stage under a dialog, a platform cancel that never arrived, a touchend eaten by
 * the sheet's dim. Any one stale slot (pointers with a ghost finger, a pinch missing its
 * second pointer, a drag flag) makes every later touch fight the ghost instead of the chart.
 * So a closing sheet now asks the chart to drop EVERYTHING it might still be holding. On a
 * healthy close every slot is already null and this is a handful of writes - the cost is the
 * safety, not the other way around. Dispatched from lib/window.js's phone sheet close. */
addEventListener('lc:gesture-reset', () => {
  timeDrag = null;
  samples = [];
  stopGlide();
  pointers.clear();
  pinch = null;
  drag = null;
  scaleDrag = null;
  paneDrag = null;
  colDrag = null;
  alertDrag = null;
  try { Tools.pointerUp(); } catch { /* a reset must never throw out of a close */ }
  forgetRect();
  schedule();
});

cv.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  /* A LONG-PRESS THAT ALREADY DEPLOYED THE CROSS owns the hold: on Android the platform fires
     contextmenu half a second into a touch hold, and the chart menu opening over the readout is
     two answers to one gesture. Mouse right-clicks are untouched. */
  if (touchHold) return;
  const r = rectOf();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;

  /* A RIGHT-CLICK DURING A HALF-DRAWN TOOL GESTURE IS A CANCEL. A measure goes down as a left
     drag, and when the drag looks wrong the right button is the kill switch - not another menu.
     The draft has to die HERE: left alive, it sat armed, and the next left click committed it
     from its old anchor ("if I click left click again, it deploys the thing where I measured
     it"). Escape has always cancelled; this is the same cancel on the button the hand is
     already on, and the menu that would have opened is skipped - a cancel is not a menu
     request. Right-button pointerdowns never got this far (the canvas handler returns on
     e.button !== 0), so nothing else has touched the draft on the way in. */
  if (Tools.cancelDraft()) {
    schedule();
    return;
  }

  /* Remember where the right-click landed, so "Add alert" knows its price. */
  S.menuAt = S.toolGeom && y <= S.toolGeom.priceH ? S.toolGeom.priceOfY(y) : null;
  /* ...and which BAR, so "Replay from here" starts where the click was. Reading S.hover when
     the row is picked was a lottery: the menu had taken the pointer and the hover was stale. */
  S.menuBar = S.hover != null ? S.hover : null;

  /* Right-click ON THE PRICE AXIS gets the axis's own little menu, as the reference gives it:
     scale questions belong to the scale, not to the chart menu. */
  if (S.toolGeom && x > S.toolGeom.plotW && y <= S.toolGeom.priceH) {
    showMenuAt({ x: e.clientX, y: e.clientY }, [
      { label: 'Auto scale', action: 'axisAuto', checked: !S.vp.manualScale },
      { label: 'Reset price scale', action: 'axisReset' },
    ], (action) => {
      if (action === 'axisAuto') S.vp.manualScale = !S.vp.manualScale;
      if (action === 'axisReset') S.vp.manualScale = false;
      schedule();
    });
    return;
  }

  /* An alert is checked FIRST. Its tag sits in the same left gutter drawings can occupy, and the
   * drawing hit-test would otherwise swallow the click on a line that is not a drawing. */
  if (S.toolGeom && y <= S.toolGeom.priceH) {
    const aid = Alerts.hitTest(x, y, S.toolGeom);
    if (aid) {
      const a = Alerts.items().find((it) => it.id === aid);
      if (a) { alertDialog(a); return; }
    }
  }

  /* A right-click ON a drawing edits that drawing. Anywhere else opens the chart menu, so the
   * chart menu is never in the way of the object under the pointer. */
  if (S.toolGeom && y <= S.toolGeom.priceH) {
    const hit = Tools.hitTest(x, y, S.toolGeom);
    if (hit) {
      Tools.select(hit.id);
      schedule();
      showMenuAt({ x: e.clientX, y: e.clientY }, Tools.menuFor(hit.id), (action) => {
        if (action === 'settings') {
          openDrawingDialog(hit.id, () => { chrome(); syncFeeds(); syncOi(); schedule(); });
          return;
        }
        Tools.apply(hit.id, action);
        chrome();
        schedule();
      });
      return;
    }
  }
  showContextMenu({ x: e.clientX, y: e.clientY }, api);
});

/* Which bar is under a point, and the info row that goes with it.
 *
 * Factored out because a held finger drives exactly the same readout a mouse does - the only
 * difference is what summoned it. Two copies of this would be two chances for the touch crosshair
 * and the mouse crosshair to disagree about which bar they are pointing at.
 *
 * It reads the REVEALED bars, not the loaded ones. During a replay the two differ, and measuring
 * against the full array puts the crosshair on a bar that is not on screen and prints its open,
 * high, low and close into the info row - which is the future, handed over on a pointer move. */
function hoverAt(x, y) {
  const SRC = Replay.visible(S.bars);
  const view = slice(S.vp, SRC);
  const g = plotGeom();
  const bw = barWidth(S.vp, g.width, SRC.length);
  const k = Math.floor((x - g.left) / bw);
  const idx = view.from + k;
  const inPlot = x >= g.left && x <= g.left + g.width && idx >= view.from && idx <= view.to;
  const next = inPlot ? idx : null;
  if (next !== S.hover) {
    S.hover = next;
    infoRow(SRC[next]);
  }
  /* A BIG PRINT OR A LIQUIDATION UNDER THE CURSOR. Nearest first, so two marks that overlap hand
     the readout to the one actually pointed at rather than to whichever drew last. */
  const marks = S.markHits || [];
  let best = null;
  let bestD = Infinity;
  for (const m of marks) {
    const d = Math.hypot(m.x - x, m.y - y);
    if (d <= m.r && d < bestD) { best = m; bestD = d; }
  }
  const key = best ? best.key : null;
  if (key !== S.markHover) {
    S.markHover = key;
    schedule();
  }
}

cv.addEventListener('pointerdown', (e) => {
  /* THE HAND WINS. A camera move still in flight when a finger lands would fight the drag for
     the next tenth of a second, and a chart that argues with the hand is worse than one that
     never moved. Before the button test, because a right-click is also the hand arriving. */
  cancelGlide();
  if (e.button !== 0) return;

  /* A LEFT click on the liq map's legend row opens its summary.
   *
   * Every other legend row is a label with a gear - right-click for options, and there is nothing
   * else to say. This one has numbers behind it that the bars genuinely cannot show: how big each
   * cluster is, whose it is, and how far away. Making the obvious click do nothing while the
   * useful thing hid behind a right-click was the wrong way round. */
  {
    const r0 = rectOf();
    const leg = legendHitAt(e.clientX - r0.left, e.clientY - r0.top);
    if (leg && leg.dialog === 'liqmap') {
      openLiqmapPanel({ mark: chartLastPrice() });
      return;
    }
    /* The TPO width stepper the profile layer draws on the chart. Same contract as a legend row:
       the renderer says where its targets are, the chart routes the press. */
    if (tpoControlAt(e.clientX - r0.left, e.clientY - r0.top, e.shiftKey)) return;
  }

  /* THE ALERT SEED ON THE CROSSHAIR. Held readout or pinned cross, a small + stands at the
     chart's own right edge while the hand is in the right-edge band (and only there - see the
     draw site): a press on it drops an alert at exactly the tagged price - no dialog, no form.
     The line appears where the + stands and from there it is the ordinary alert: draggable along
     the axis, editable through its own dialog. Checked before the cross grab, or the tap that
     meant "alert here" would first drag the cross to the +. */
  if (cursorPlusHit) {
    const rc = rectOf();
    const cx = e.clientX - rc.left;
    const cy = e.clientY - rc.top;
    if (cx >= cursorPlusHit.x && cx <= cursorPlusHit.x + cursorPlusHit.w
      && cy >= cursorPlusHit.y && cy <= cursorPlusHit.y + cursorPlusHit.h) {
      const gp = S.toolGeom
        ? S.toolGeom.priceOfY(Math.max(0, Math.min(S.toolGeom.priceH, cy)))
        : null;
      if (gp != null) {
        Alerts.add(gp, S.bars.at(-1)?.close ?? gp);
        if (navigator.vibrate) { try { navigator.vibrate(10); } catch { /* not permitted */ } }
      }
      return;
    }
  }

  /* The first thing any new touch does is cancel the old glide. A chart still coasting when you
     put a finger on it is a chart that ignored you. */
  stopGlide();
  touchTap = null;
  samples = [{ x: e.clientX, y: e.clientY, t: performance.now() }];

  /* Arm the hold. Touch only - a mouse already hovers, and making a desktop user press and wait
     for something they get by moving the mouse would be a downgrade. */
  globalThis.__dbgDown = e.pointerType + ':' + e.button;
  /* the 20n probe: is a crosshair deployed right now? */
  globalThis.__crossState = () => !!S.cursor;
  globalThis.__crossPin = () => !!S.crossPin;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), count: S.vp.count };
    drag = null;
    cancelTouchHold();
    touchTap = null;
    dropCursor();   /* two fingers are a zoom: the pinned cross steps aside for the gesture */
    return;
  }
  closeMenus();

  {
    const r0 = rectOf();
    const leg = legendHitAt(e.clientX - r0.left, e.clientY - r0.top);
    /* A drawing under a legend row takes the press, and an armed tool places through the rows.
       The rows own the top-left corner of the price pane - exactly where an early anchor lands -
       and a dot you can see but not take reads as broken. Hover already rules this way
       (Tools.hoveredId outranks the rows), so the finger now agrees with the cursor. Cursor mode
       still defers to a row wherever no drawing is actually under the press - that is what the
       hit test is for - so gears and quick menus keep working everywhere else. */
    const legShaded = !!leg && S.toolGeom
      && e.clientX - r0.left <= cv.clientWidth - axisWidth()
      && e.clientY - r0.top <= S.toolGeom.priceH
      && (Tools.active() !== 'cursor'
        || !!Tools.hitTest(e.clientX - r0.left, liftY(e.clientY - r0.top, e), S.toolGeom));
    if (leg && leg.part !== 'hover' && !legShaded) {
      /* The rail's per-item menu, rehomed. Right-click used to open the full settings window,
         which is exactly what the gear on the same row already does - two clicks for one door.
         It now offers the two or three flips anyone actually reaches for, with the settings
         window at the foot, which is what the rail button did before the rail lost its
         abbreviations. Rows with no quick menu still fall through to their window. */
      /* The liq map's legend row opens its SUMMARY, not its settings. The numbers are the point
         of that overlay and they cannot be read off the bars; the gear is still one right-click
         away in the rail. */
      if (leg.dialog === 'liqmap') { openLiqmapPanel({ mark: chartLastPrice() }); return; }
      /* The GEAR is the settings door, unconditionally - clicking a gear and getting a quick
         menu instead was the "won't let me change settings" report. The label keeps the quick
         menu, with settings at its foot for rows that have one. */
      if (leg.part === 'expand') { legendOpen = !legendOpen; schedule(); return; }
      if (leg.part === 'gear') { openAnySettings(leg.dialog); return; }
      if (leg.part === 'eye') {
        /* P1#8: the eye is the quick menu's show/hide, one click closer. Rows only exist when
           their flag is on, so this is always a hide. */
        setV(S.settings, leg.flag, false);
        saveSettings(S.settings);
        schedule();
        return;
      }
      const quick = leg.menu && RAIL_MENUS[leg.menu];
      if (quick) chromeApi.railMenu({ getBoundingClientRect: () => ({ right: e.clientX, top: e.clientY }) },
        { title: leg.label }, quick);
      else openAnySettings(leg.dialog);
      return;
    }
    const hit = paneHitAt(e.clientX - r0.left, e.clientY - r0.top);
    if (hit) {
      const group = PANE_GROUP[hit.id];
      if (hit.type === 'close') {
        setV(S.settings, `${group}.show`, false);
        saveSettings(S.settings);
        api.apply();
      } else if (hit.type === 'settings') {
        /* The gear on a pane opens THAT indicator's own window, which is the whole point of it.
           Calling the generic dialog here is how the CVD, OI and footprint-statistics settings
           stayed unreachable: the windows existed, but every route a hand would try led past them. */
        openAnySettings(group);
      } else if (hit.type === 'up') {
        movePane(hit.id, -1);
      } else if (hit.type === 'down') {
        movePane(hit.id, 1);
      } else if (hit.type === 'resize' && group !== 'fpbs') {
        paneDrag = { id: hit.id, group, y: e.clientY, h: cfg(`${group}.height`) };
        cv.setPointerCapture(e.pointerId);
      }
      return;
    }
  }
  const r = rectOf();
  const x = e.clientX - r.left;
  const yInPlot = e.clientY - r.top;

  /* The profile columns resize BY HAND: grab the seam. His spec for the CPR verbatim -
     "stretch it, and the candles become bigger" - and the CPL earns the same.
     SIX PIXELS, NOT FOUR. Four is the width of the line itself, which means the pointer has to
     land ON it rather than near it - and the owner reported the CPR as not resizable at all, on
     a column whose handle was there and unfindable. The cursor already changes over the band
     (colSeamHot), so a slightly wider one is discoverable rather than merely present. */
  if (S.colEdges && yInPlot <= (S.toolGeom ? S.toolGeom.priceH : Infinity)) {
    for (const side of ['cpl', 'cpr']) {
      const ex = S.colEdges[side];
      if (ex != null && Math.abs(x - ex) <= COL_SEAM_PX) {
        colDrag = { side, x0: e.clientX, w0: cfg(side === 'cpl' ? 'cpl.width' : 'cprDisplay.width') };
        cv.setPointerCapture(e.pointerId);
        return;
      }
    }
  }

  /* A liquidation-map BAR answers the click before anything else in the pane: "click the wall,
     see whose it is" is the whole feature, and the bars live at the right edge where a click
     would otherwise start a pan nobody meant. */
  if (cfg('liqmap.show') && S.toolGeom && Tools.active() === 'cursor'
      && x <= cv.clientWidth - axisWidth() && yInPlot <= S.toolGeom.priceH) {
    const lvl = LiqMap.levelAt(x, yInPlot);
    if (lvl) {
      /* STRAIGHT TO THE WALLET. "There shouldn't be a menu like this when I click a candle - it
         should only take you directly to the wallet tracker so you see its position."
         A window listing one account, with a paragraph under it explaining which way a long
         liquidates, was a stop on the way to the only thing the click was ever asking for. The
         largest account at the level is the one it opens; the level stays lit so it is findable
         when the tracker is closed again. */
      LiqMap.setSelected(lvl.price);
      const who = LiqMap.positionsAt(lvl.price)[0];
      if (who?.address) openWallet(who.address);
      return;
    }
  }

  /* THE ERASER: with it chosen, a click on any drawing takes that drawing and nothing else -
   * no grab, no dialog. Everything that is not a drawing keeps its usual meaning, so panning
   * with the eraser armed still works. */
  if (S.cursorType === 'eraser' && Tools.active() === 'cursor'
      && S.toolGeom && x <= cv.clientWidth - axisWidth() && yInPlot <= S.toolGeom.priceH) {
    const hit = Tools.hitTest(x, liftY(yInPlot, e), S.toolGeom);
    if (hit) {
      Tools.select(hit.id);
      Tools.command('delete');
      chrome();
      schedule();
      return;
    }
  }

  /* An alert line is grabbed FIRST, for the same reason the right-click checks it first: the
   * drawing hit-test would otherwise swallow the grab on a line that is not a drawing. Carrying
   * it is the whole interaction - the reference's alerts are dragged, and ours only offered a
   * dialog. A grab that never moves is a click, and a click opens the dialog on release. */
  if (S.toolGeom && x <= cv.clientWidth - axisWidth() && yInPlot <= S.toolGeom.priceH
      && Tools.active() === 'cursor') {

    const aid = Alerts.hitLine(x, yInPlot, S.toolGeom, cfg('alerts.mode'));
    if (aid) {
      const a0 = Alerts.items().find((it) => it.id === aid);
      /* price0 is where the alert STOOD when the hand landed on it - a horizontal-first gesture
         hands it back untouched (see the move handler) rather than leaving it wherever the
         pointer happened to tow it before the gesture declared itself a scroll. */
      alertDrag = { id: aid, y0: e.clientY, moved: false, x0: e.clientX, price0: a0 ? a0.price : null };
      Alerts.beginDrag(aid);
      cv.setPointerCapture(e.pointerId);
      cv.style.cursor = 'ns-resize';
      return;
    }
  }

  /* Drawings get first refusal on a click inside the price pane. They consume it when a tool is
   * armed or something was grabbed, and decline otherwise, which leaves panning exactly as it
   * was when no tool is in use. */
  if (S.toolGeom && x <= cv.clientWidth - axisWidth() && yInPlot <= S.toolGeom.priceH) {
    if (Tools.pointerDown(x, liftY(yInPlot, e), S.toolGeom, e)) {
      cv.setPointerCapture(e.pointerId);
      chrome();
      schedule();
      return;
    }
  }

  if (x > cv.clientWidth - axisWidth()) {
    scaleDrag = { y: e.clientY, lo: S.vp.priceLo, hi: S.vp.priceHi };
  } else if (yInPlot > cv.clientHeight - TIME_H - (e.pointerType === 'touch' ? 12 : 0)) {
    /* The time axis. On touch the band is grown by twelve pixels, because twenty is a mouse
       target and a thumb landing near the bottom edge of a phone would otherwise pan the chart
       when it meant to zoom it - and the two look identical for the first few pixels. */
    timeDrag = { x: e.clientX, count: S.vp.count };
  } else {
    /* The baseline is the FLOAT model value, never the rounded view. `view.to` is clamped to the
       last bar, so seeding the drag from it silently teleported a future-scrolled view back to
       the live edge the moment the button went down - each new drag restarted from "now", which
       made the empty space right of the chart unreachable beyond one drag's width and read as
       "it pulls me back when I try to go right". Same rule pan() already documents for itself. */
    drag = {
      x: e.clientX,
      y: e.clientY,
      right: S.vp.right == null ? S.bars.length - 1 : S.vp.right,
      lo: S.vp.priceLo,
      hi: S.vp.priceHi,
      /* Momentum and rubber-banding are TOUCH physics, and this is where that is decided. A finger
         has mass and leaves the glass with a speed; a mouse has neither, so a mouse pan ends where
         the button came up. Gliding one under the other is what makes a desktop chart feel like it
         is on ice, and it is the thing no reference tool does. */
      touch: e.pointerType === 'touch',
    };
    /* A STILL FINGER IS ASKING FOR THE READOUT, not for the chart to hold still. Armed only here -
       the plain-chart press; everything above this (legend rows, pane buttons, levels, drawings,
       the axes) consumed the press on purpose. The timer deploys the cross; the first slop of
       travel cancels it and the press goes on being the pan it looked like. */
    if (e.pointerType === 'touch') {
      touchTap = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      /* THE PIN OWNS THE FINGER: a touch with a crosshair deployed carries the cross from
         wherever it lands instead of panning - the chart holds still under the finger, the
         way the reference mobile chart behaves once its crosshair is out. The tap toggle
         itself lives in endDrag. */
      if (S.crossPin) {
        const rp = rectOf();
        const px = e.clientX - rp.left;
        /* A GRAB NEAR THE LINE MOVES THE CROSS. Anywhere else is a PLAIN PAN and the pinned
           cross rides its own bar (the drag-apply path re-anchors it every frame) - the pin
           must never make the chart feel dead under the finger (21z.82h, owner: "jittering
           left to right... it won't move at the end of the chart"). */
        if (Math.abs(px - (S.cursor ? S.cursor.x : -1e4)) <= 44) {
          S.cursor = { x: px, y: e.clientY - rp.top };
          hoverAt(S.cursor.x, S.cursor.y);
          drag = null;
          samples = [];
          touchHold = { x0: e.clientX, y0: e.clientY, active: true, timer: 0 };
          schedule();
          cv.setPointerCapture(e.pointerId);
          return;
        }
        /* far from the line: fall through - the ordinary pan seed below takes the press */
      }
      cancelTouchHold();
      const hx = e.clientX;
      const hy = e.clientY;
      touchHold = {
        x0: hx, y0: hy, active: false,
        timer: setTimeout(() => {
          if (!touchHold) return;
          touchHold.active = true;
          drag = null;               // the cross owns the finger now; the chart does not pan
          samples = [];              // and no momentum off the readout
          const r = rectOf();
          S.cursor = { x: hx - r.left, y: hy - r.top };
          hoverAt(S.cursor.x, S.cursor.y);
          if (navigator.vibrate) { try { navigator.vibrate(10); } catch { /* not permitted */ } }
          schedule();
        }, TOUCH_HOLD_MS),
      };
    }
  }
  cv.setPointerCapture(e.pointerId);
  cv.style.cursor = 'grabbing';
});

cv.addEventListener('pointermove', (e) => {
  globalThis.__dbgMove = (globalThis.__dbgMove || 0) + 1;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  /* HOLD-TO-READ. Before the hold fires, travel beyond the slop means this was a pan all along;
     after it fires, the finger CARRIES the cross (and the readout with it) and the chart holds
     still - a readout you cannot steer is a dialog, not a crosshair. */
  if (touchHold) {
    if (!touchHold.active) {
      if (Math.hypot(e.clientX - touchHold.x0, e.clientY - touchHold.y0) > TOUCH_HOLD_SLOP) {
        cancelTouchHold();
        if (touchTap) touchTap.moved = true;
      }
    } else {
      if (touchTap) touchTap.moved = true;
      const r = rectOf();
      const cx = e.clientX - r.left;
      const cy = e.clientY - r.top;
      S.cursor = { x: cx, y: cy };
      hoverAt(cx, cy);
      schedule();
      return;
    }
  }

  /* Marker-mode hover: the triangle at the axis is the whole alert until the pointer finds
     it - then the line and the price come back. Tracked only in marker mode, only in the
     right-hand gutter, and only repainted on CHANGE, so the ordinary move path stays free. */
  if (S.toolGeom && cfg('alerts.mode') !== 'Line' && !alertDrag) {
    const r0 = rectOf();
    const hx = e.clientX - r0.left;
    const hy = e.clientY - r0.top;
    const hid = hy <= S.toolGeom.priceH && hx >= S.toolGeom.plotW - 90
      ? Alerts.hitLine(hx, hy, S.toolGeom, 'Marker') : null;
    if (hid !== S.alertHover) {
      S.alertHover = hid;
      schedule();
    }
  }

  /* Carrying an alert: the line follows the pointer, clamped to the price pane. */
  if (alertDrag && S.toolGeom) {
    /* A GRAB THAT TURNS OUT TO BE A SCROLL BECOMES A SCROLL (21z.37, owner: "when I scroll on
       the right side, I accidentally click the alerts"). Marker mode makes the right ninety
       pixels of the plot an alert target, so a pan that started there seized the line and went
       nowhere - which on a chart whose future lies to the right reads exactly as "it stops me
       at the last candle". Horizontal-first travel before any vertical intent is a pan: the
       alert is put back where it stood, the gesture is re-seeded as a plain chart drag, and
       this event counts as its first move. Vertical-first stays a line drag; a still release
       still opens the dialog. */
    const dx = e.clientX - alertDrag.x0;
    const dy0 = e.clientY - alertDrag.y0;
    if (!alertDrag.moved && alertDrag.price0 != null && Math.abs(dx) > 5 && Math.abs(dx) > Math.abs(dy0) * 2) {
      Alerts.dragTo(alertDrag.price0);
      Alerts.cancelDrag();
      drag = {
        x: e.clientX,
        y: e.clientY,
        right: S.vp.right == null ? S.bars.length - 1 : S.vp.right,
        lo: S.vp.priceLo,
        hi: S.vp.priceHi,
        touch: false,
      };
      alertDrag = null;
      applyCursor();
      schedule();
      return;
    }
    const r = rectOf();
    const py = Math.max(0, Math.min(S.toolGeom.priceH, e.clientY - r.top));
    if (Math.abs(e.clientY - alertDrag.y0) > 2) alertDrag.moved = true;
    Alerts.dragTo(S.toolGeom.priceOfY(py));
    /* The crosshair goes away while a line is carried - left alone it stays frozen at the grab
       point, a ghost level nobody asked for. It returns with the next ordinary move. */
    S.cursor = null;
    S.hover = null;
    S.markHover = null;   // the print readout is part of the crosshair's readout, not a sticker
    schedule();
    return;
  }

  if (drag) {
    samples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (samples.length > 12) samples.shift();   // ninety milliseconds is a handful of frames
  }
  if (colDrag) {
    const dx = e.clientX - colDrag.x0;
    const grow = colDrag.side === 'cpl' ? dx : -dx; // each column grows toward the bars
    const next = Math.max(40, Math.min(560, Math.round(colDrag.w0 + grow)));
    setV(S.settings, colDrag.side === 'cpl' ? 'cpl.width' : 'cprDisplay.width', next);
    schedule();
    return;
  }
  {
    const rr = rectOf();
    const hx = e.clientX - rr.left;
    const hy = e.clientY - rr.top;
    const nearSeam = S.colEdges && hy <= (S.toolGeom ? S.toolGeom.priceH : Infinity)
      && ['cpl', 'cpr'].some((side) => S.colEdges[side] != null && Math.abs(hx - S.colEdges[side]) <= COL_SEAM_PX);
    /* The affordance is DRAWN on the canvas, so a change here must buy a frame - the same
       repaint-on-change the alert hover above uses; without it the grip arrives a move late or
       never, on a quiet chart with nothing else pending. */
    if (S.colSeamHot !== nearSeam || (nearSeam && S.colSeamX !== hx)) schedule();
    S.colSeamHot = nearSeam;
    /* WHICH seam, as an x the draw loop can grip: the affordance paints at the seam itself, so
       it has to know where the pointer found it. Nulled when nothing is hot so a stale x from a
       seam that was closed can never light a splitter over the bars. */
    S.colSeamX = nearSeam ? hx : null;
  }
  if (paneDrag) {
    // dragging the divider DOWN shrinks the pane below it
    const next = Math.max(30, Math.min(300, paneDrag.h - (e.clientY - paneDrag.y)));
    setV(S.settings, `${paneDrag.group}.height`, Math.round(next));
    schedule();
    return;
  }
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (dist > 8 && pinch.dist > 8) {
      /* Anchored BETWEEN THE FINGERS. It used to set vp.count directly, which anchors the zoom
         wherever range() happens to put the right edge - so the thing being pinched slid out from
         under the fingers doing the pinching. zoom() already knows how to hold a point still; it
         only ever needed to be told which point. */
      const g = plotGeom();
      const rect = rectOf();
      const at = pinchAnchor(
        { x: a.x - rect.left }, { x: b.x - rect.left }, g.left, g.width,
      );
      const want = Math.max(ZOOM.min, Math.min(maxCount(S.vp), pinch.count * (pinch.dist / dist)));
      zoom(S.vp, S.bars.length, want / Math.max(1, S.vp.count), at);
      clampTraced('app');
      schedule();
    }
    return;
  }
  const r = rectOf();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  /* 20n: the crosshair is a MOUSE readout. A touch pointer is navigating - the dashes that used
     to follow the finger (and park on lift) are exactly what he removed; a drawing or level being
     carried still announces itself, through hoverAt() below, without the crosshair. */
  if (e.pointerType !== 'touch') S.cursor = { x, y };

  if (timeDrag) {
    /* Drag LEFT to see more time, right to see less - the axis stretches under the finger, the
       same way the price axis does. Anchored at the right edge rather than the cursor, because
       that is the edge that stays put when a time axis is stretched: the newest bar is the fixed
       point of the chart, and zooming about the finger would slide "now" around. */
    const f = 1 - (e.clientX - timeDrag.x) / 240;
    const want = Math.max(ZOOM.min, Math.min(maxCount(S.vp), timeDrag.count * f));
    zoom(S.vp, S.bars.length, want / Math.max(1, S.vp.count), 1);
    clampTraced('time-axis');
    schedule();
    return;
  }
  if (scaleDrag) {
    const f = 1 + (e.clientY - scaleDrag.y) / 240;
    const mid = (scaleDrag.lo + scaleDrag.hi) / 2;
    const half = ((scaleDrag.hi - scaleDrag.lo) / 2) * f;
    if (half > 0) {
      S.vp.priceLo = mid - half;
      S.vp.priceHi = mid + half;
      S.vp.manualScale = true;
      schedule();
    }
    return;
  }
  if (drag) {
    /* Drag the CHART, not just the time axis.
     *
     * Panning only horizontally is the single thing that makes a chart feel stuck: price runs off
     * the top or bottom and the only way back is the auto-scale button. Dragging moves the price
     * window with the pointer, exactly as it moves the time window - grab the chart, put it where
     * you want it.
     *
     * Vertical movement takes the price scale off auto, because a scale that re-fits itself the
     * instant it is moved cannot be moved at all. The auto-scale control and double-clicking the
     * price axis both put it back. */
    const g = plotGeom();
    const bw = barWidth(S.vp, g.width, S.bars.length);

    /* RESISTANCE, not a wall.
     *
     * Past the end of the data the chart used to simply stop while the finger kept moving, which
     * reads as dropped input rather than as an edge. Now the overshoot is damped - the further you
     * pull, the smaller the share of the movement that lands - and released on lift by a spring.
     * The slack is what keeps it alive against clamp(), which runs on every live tick. */
    const want = drag.right + (drag.x - e.clientX) / bw;
    const lim = limits(S.vp, S.bars.length);
    let shown = want;
    if (!drag.touch) shown = Math.max(lim.lo, Math.min(lim.hi, want));
    else if (want > lim.hi) shown = lim.hi + rubber((want - lim.hi) * bw, g.width) / bw;
    else if (want < lim.lo) shown = lim.lo + rubber((want - lim.lo) * bw, g.width) / bw;
    S.vp.slack = drag.touch ? Math.abs(shown - Math.max(lim.lo, Math.min(shown, lim.hi))) + 1 : 0;
    setRight(shown, 'drag');
    clampTraced('app');
    /* A PINNED CROSS RIDES ITS OWN BAR while the chart pans (21z.82h): the cursor is
       re-anchored to the pinned bar's column every frame, so the cross moves 1:1 with the
       chart - smooth, no dashes stepping bar to bar under a dragging finger. */
    if (S.crossPin && S.crossPinBar != null && e.pointerType === 'touch') {
      const SRCp = Replay.visible(S.bars);
      const viewP = slice(S.vp, SRCp);
      const k = S.crossPinBar - viewP.from;
      if (k >= 0 && k <= viewP.to - viewP.from) {
        const ax = g.left + k * bw + bw / 2;
        if (!S.cursor || Math.abs(S.cursor.x - ax) > 0.5) {
          S.cursor = { x: ax, y: S.cursor ? S.cursor.y : y };
          hoverAt(ax, S.cursor.y);
        }
      }
    }

    const dy = e.clientY - drag.y;
    if (dy !== 0) {
      const plotH = Math.max(1, S.toolGeom ? S.toolGeom.priceH : cv.clientHeight);
      const span = drag.hi - drag.lo;
      // dragging DOWN should bring higher prices into view, so the content follows the hand
      const shiftPrice = (dy / plotH) * span;
      S.vp.priceLo = drag.lo + shiftPrice;
      S.vp.priceHi = drag.hi + shiftPrice;
      S.vp.manualScale = true;
    }

    schedule(); // history extension waits for pointerup so the gesture never hitches on a fetch
    return;
  }

  /* Tool drags and the rubber-band preview take priority over hover chrome. */
  if (S.toolGeom && Tools.pointerMove(x, liftY(y, e), S.toolGeom)) {
    /* THE CROSSHAIR KEEPS FOLLOWING THE HAND while a drawing is carried.
     *
     * It used to freeze at the bar the grab started on. The drawing under the pointer is still
     * the hovered one throughout a drag, so the `cursor = 'move'` early return below fired every
     * frame and hoverAt() never ran - and the crosshair's time chip, the price tag and the legend
     * row all read from that hover. So the one readout that says WHERE you are about to drop the
     * thing stopped saying it at precisely the moment it was the only thing you wanted to know.
     * The owner, of an anchored VWAP being dragged across the chart: "my crosshair and the
     * coordinates at the bottom should follow when I hold and drag it." */
    hoverAt(x, y);
    schedule();
    if (Tools.active() !== 'cursor') { cv.style.cursor = 'crosshair'; return; }
  }
  /* The profile-column seam outranks everything a pointer could grab: four pixels wide,
     unmistakably a splitter. */
  if (S.colSeamHot) { cv.style.cursor = 'ew-resize'; return; }
  /* A drawing under the pointer says so with the cursor, exactly as every other grabbable does.
     Without this the only way to learn a line was draggable was to drag it. */
  if (Tools.hoveredId && Tools.hoveredId()) {
    /* A HANDLE ON A FIXED-RANGE PROFILE IS A RESIZE, AND SAYS SO.
     *
     * Its two boundaries change the RANGE when they are dragged; only the histogram itself
     * carries the shape. Everything hovered used to report `move`, so the edge promised one
     * gesture and performed another - and the edge is a bare vertical line, which makes the
     * cursor the only thing that can say. Horizontal, because the profile ignores its anchors'
     * prices: dragging one up or down does nothing, and a four-way arrow would offer it. */
    const h = Tools.hoveredHandle ? Tools.hoveredHandle() : null;
    const onEdge = h != null && h >= 0 && Tools.typeOf && Tools.typeOf(Tools.hoveredId()) === 'frvp';
    /* THE HAND, NOT THE FOUR-WAY ARROW. `move` paints the OS's cross-with-triangles, which on a
       chart reads as a second crosshair sitting on top of the real one. Every other grabbable
       thing on the page answers with the native pointing hand, and so does a drawing. */
    cv.style.cursor = onEdge ? 'ew-resize' : 'pointer';
    return;
  }
  /* A liquidation bar under the pointer offers itself: whose wall is this is one click away - and
     it LIGHTS UP, which is the half of that sentence the cursor alone was carrying. */
  if (cfg('liqmap.show') && S.toolGeom && y <= S.toolGeom.priceH && Tools.active() === 'cursor') {
    const over = LiqMap.levelAt(x, y);
    const was = S.liqHot ?? null;
    LiqMap.setHot(over ? over.price : null, x, y);
    /* The readout follows the pointer, so the frame has to be asked for on every move over the
       ladder - not only when the level under it changes. */
    if (over || was != null) schedule();
    S.liqHot = over ? over.price : null;
    if (over) {
      cv.style.cursor = 'pointer';
      return;
    }
  } else if (S.liqHot != null) { LiqMap.setHot(null); S.liqHot = null; schedule(); }
  /* And an alert line says the same, in the vertical grammar it drags in. */
  if (S.toolGeom && y <= S.toolGeom.priceH && Tools.active() === 'cursor'
      && Alerts.hitLine(x, y, S.toolGeom, cfg('alerts.mode'))) {
    cv.style.cursor = 'ns-resize';
    return;
  }
  cv.title = '';

  const leg = legendHitAt(x, y);
  const nextLeg = leg ? leg.key : null;
  if (nextLeg !== S.legendHover) { S.legendHover = nextLeg; schedule(); }
  if (leg) { cv.style.cursor = 'pointer'; return; }

  const tpoCtl = tpoHitAt(x, y);
  /* A profile is only a control while shift is down, and hover does not know that - so it never
     takes the cursor for one. The stepper does, because the stepper is only ever a control. */
  if (tpoCtl && tpoCtl.act !== 'session') {
    cv.style.cursor = 'pointer';
    cv.title = tpoCtl.title;
    return;
  }

  const hit = paneHitAt(x, y);
  const nextHover = hit && hit.type !== 'resize' ? { type: hit.type, id: hit.id } : null;
  if ((nextHover?.type !== S.paneHover?.type) || (nextHover?.id !== S.paneHover?.id)) {
    S.paneHover = nextHover;
    schedule();
  }
  cv.style.cursor = hit
    ? (hit.type === 'resize' ? 'ns-resize' : 'pointer')
    : pointerCursor();

  hoverAt(x, y);
  schedule();
});

const endDrag = (e) => {
  /* THE RELEASE OF A NON-PRIMARY BUTTON ENDS NO GESTURE. On Windows a right-click's contextmenu
     fires on the button's RELEASE - after pointerup - so an unguarded up let the right button
     drive this path: a half-drawn (or merely parked) tool draft saw pointerUp's
     press-drag-release branch, took the right-click's position as its second anchor, and
     COMMITTED the very thing the right-click was meant to kill. Every drag this handler ends
     was started by a button-0 press or a touch, so a mouse release on another button has
     nothing to end here - and `pointers` never holds an entry for one either. (Touch and pen
     lifts report button 0 for the contact that changed, so they pass.) */
  if (e && e.pointerType === 'mouse' && e.button !== 0) return;
  cancelTouchHold();
  if (alertDrag) {
    const moved = alertDrag.moved;
    const a = Alerts.endDrag(S.bars.at(-1)?.close, (pr) => +pr.toFixed(S.priceDp ?? 1));
    alertDrag = null;
    applyCursor();
    schedule();
    if (a && !moved) alertDialog(a);
    return;
  }
  if (Tools.pointerUp()) {
    schedule();
    /* A DRAWING COMMIT CAN TURN DATA ON. Placing a fixed-range profile arms its info label, and
       the label reads two series - open interest and recorded liquidations - that are loaded only
       when something wants them. The dialog paths re-synced on apply; the drag-release path, the
       one every placement actually uses, only scheduled a repaint, so a fresh profile printed
       dashes for OI and the rekt rows until something else happened to re-sync. Both loaders are
       keyed, so these are two map lookups when nothing changed. */
    syncFeeds();
    syncOi();
  }
  if (e && pointers.has(e.pointerId)) pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  const wasDragging = !!drag;
  const wasTouch = !!drag?.touch;
  if (paneDrag) saveSettings(S.settings);
  if (colDrag) { saveSettings(S.settings); colDrag = null; }

  /* Hand the gesture's velocity to a glide. Horizontal only: a vertical fling on the price axis
     would keep re-scaling after release, and price is a scale rather than a surface - you place it
     and it stays where you put it. */
  /* Past the edge on release: return, and do not glide. A flick that ends beyond the end of the
     data should settle back, not coast further into nothing. */
  if (wasDragging && pointers.size === 0 && S.vp.right != null) {
    const lim = limits(S.vp, S.bars.length);
    const over = !wasTouch ? 0
      : S.vp.right > lim.hi ? S.vp.right - lim.hi
      : S.vp.right < lim.lo ? S.vp.right - lim.lo : 0;
    if (over) {
      const target = over > 0 ? lim.hi : lim.lo;
      stopGlide();
      startSpring({
        from: over,
        step: (v) => {
          S.vp.slack = Math.abs(v) + 1;
          setRight(target + v, 'spring');
          if (!v) { S.vp.slack = 0; clampTraced('spring'); }
          schedule();
        },
        onDone: () => { S.vp.slack = 0; clampTraced('spring'); schedule(); },
      });
      samples = [];
      drag = null;
      scaleDrag = null;
      timeDrag = null;
      paneDrag = null;
      applyCursor();
      return;
    }
    S.vp.slack = 0;
  }

  if (wasTouch && pointers.size === 0) {
    const { vx } = velocityOf(samples);
    const bw = barWidth(S.vp, plotGeom().width, S.bars.length);
    if (bw > 0) {
      glide = startGlide({
        vx,
        step: (dx) => {
          const before = S.vp.right;
          setRight((S.vp.right == null ? S.bars.length - 1 : S.vp.right) - dx / bw, 'glide');
          clampTraced('glide');
          schedule();
          // the clamp refused to move: the end of the data, so spend no more velocity on it
          return S.vp.right !== before;
        },
        onDone: () => { glide = null; maybeLoadMore(); },
      });
    }
  }
  samples = [];
  drag = null;
  scaleDrag = null;
  timeDrag = null;
  paneDrag = null;
  applyCursor();
  /* THE MOBILE CROSSHAIR (21z.82c, owner: "deploy the crosshair and then it will stay there
     and then I can use my finger to move around the crosshair... and then when I click fast it
     disappears - like TradingView mobile touch"). A FAST tap toggles the pin: deploy when none
     stands, dismiss when one does. A hold-deploy pins too - "deploy and stay" is the whole
     ask, so a lift after the hold is not a tap. A pan, a carry and a platform cancel change
     nothing: the pin keeps the cross where its finger left it. The desktop mouse keeps its
     cross exactly as it always has. */
  if (e && e.pointerType === 'touch') {
    const tap = touchTap && !touchTap.moved && e.type === 'pointerup'
      && (performance.now() - touchTap.t) < TOUCH_HOLD_MS;
    if (S.crossPin) {
      if (tap) dropCursor();
    } else if (tap || (!wasDragging && S.cursor)) {
      S.crossPin = true;
      if (!S.cursor) {
        const r0 = rectOf();
        S.cursor = { x: touchTap.x - r0.left, y: touchTap.y - r0.top };
        hoverAt(S.cursor.x, S.cursor.y);
      }
      S.crossPinBar = S.hover;
      schedule();
    } else {
      dropCursor();
    }
  }
  touchTap = null;
  if (wasDragging) maybeLoadMore();
};
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
const dropCursor = () => {
  S.crossPin = false;
  S.crossPinBar = null;
  if (!S.cursor && S.hover == null && !S.markHover) return;
  S.hover = null;
  S.cursor = null;
  S.markHover = null;
  infoRow(null);
};
cv.addEventListener('pointerleave', () => {
  endDrag();
  /* A TOUCH pointer fires pointerleave the moment it lifts - that is what a touch pointer
     leaving means - so this path must NOT eat the pin the tap just deployed. A mouse is the
     pointer this guard was written for: over the chart it keeps its cross, gone means gone. */
  if (!S.crossPin) dropCursor();
});
/* A CROSSHAIR LEFT BEHIND BY A POINTER THAT NEVER LEFT.
 *
 * `pointerleave` is the only thing that clears the cross, and it does not fire when the pointer
 * stops existing for other reasons: alt-tab to another window, a click that moves focus to a
 * different app, the desktop switching away. The last frame stays on the canvas, so the chart
 * keeps a dashed vertical standing on the live candle - "a weird dashed line where I had my cross"
 * - until a mouse event happens to repaint it away. It reads as a stray drawing, which is worse
 * than a stale pointer: it looks like the chart drew something.
 *
 * Focus leaving the window means the pointer is no longer over anything here. */
addEventListener('blur', dropCursor);
document.addEventListener('visibilitychange', () => { if (document.hidden) dropCursor(); });

cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  cancelGlide();
  const r = rectOf();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  const plotW = cv.clientWidth - axisWidth();

  /* HORIZONTAL scroll pans. This is the bug behind every "I scroll right and it resets" report.
   *
   * A trackpad swipe or a tilt wheel sends deltaX with deltaY at zero. Nothing here read deltaX,
   * so the gesture fell through to the zoom below, where `e.deltaY > 0` evaluates 0 > 0 as false -
   * meaning every horizontal scroll event zoomed IN. A single swipe fires dozens of them, so the
   * chart shot inward and the correcting drag looked like the screen resetting itself. No amount
   * of fixing what WRITES the viewport could have helped: the gesture was never a pan.
   *
   * Direction: content follows the fingers, so swiping left moves forward in time. */
  const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
  if (horizontal || e.shiftKey) {
    const d = horizontal ? e.deltaX : e.deltaY;
    if (d) {
      /* Pan by the distance actually scrolled, converted through the bar width - the same
       * arithmetic the drag uses, so a swipe and a drag move the chart by the same amount.
       *
       * It used to step a FIXED count/12 bars per event and ignore the magnitude entirely. A
       * trackpad swipe fires dozens of events, so one flick moved hundreds of bars: going back
       * that is merely fast, because there is always more history, but going FORWARD it slams
       * into the live edge in two events and the clamp yanks it back - which is exactly what
       * "I scroll right and it resets" describes, and why only that direction showed it.
       *
       * deltaMode: 0 is pixels, 1 is lines, 2 is pages. A mouse wheel reports lines. */
      const px = e.deltaMode === 1 ? d * 16 : e.deltaMode === 2 ? d * plotW : d;
      const bw = Math.max(0.5, barWidth(S.vp, plotGeom().width, S.bars.length));
      pan(S.vp, S.bars.length, px / bw);
      syncFollow();
      schedule();
    }
    return;
  }

  /* A wheel event carrying no vertical delta is not a zoom request. Without this, a diagonal
   * trackpad gesture that momentarily reads zero still zoomed a notch. */
  if (!e.deltaY) return;

  // wheel over the price axis zooms the PRICE scale around the cursor price
  if (x > plotW) {
    const span = S.vp.priceHi - S.vp.priceLo;
    if (span > 0) {
      const f = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      const frac = Math.max(0, Math.min(1, y / Math.max(1, cv.clientHeight * 0.66)));
      const anchorPrice = S.vp.priceHi - frac * span;
      S.vp.priceLo = anchorPrice - (anchorPrice - S.vp.priceLo) * f;
      S.vp.priceHi = anchorPrice + (S.vp.priceHi - anchorPrice) * f;
      S.vp.manualScale = true;
      schedule();
    }
    return;
  }

  /* The wheel MODE - the reference's [C] cycle. Pan turns the notch into horizontal travel;
     both-axis adds a price-scale zoom around the cursor to the time zoom below. */
  const wheelMode = cfg('grid.wheelMode');
  if (wheelMode === 'Pan chart left-right') {
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * plotW : e.deltaY;
    const bwPan = Math.max(0.5, barWidth(S.vp, plotGeom().width, S.bars.length));
    pan(S.vp, S.bars.length, px / bwPan);
    syncFollow();
    schedule();
    return;
  }

  const g = plotGeom();
  const anchor = cfg('grid.zoomToCursor')
    ? Math.max(0, Math.min(1, (x - g.left) / g.width))
    : 1;
  const sens = cfg('grid.mouseZoomSensitivity') / 12;
  let out = e.deltaY > 0;
  if (cfg('grid.inverseScrollZoom')) out = !out;
  /* One mouse notch is ~100px (or three lines); a trackpad fires dozens of small deltas for the
     same gesture. Treating every event as a full notch made a flick zoom across half the day -
     the "too much" half of the report - so the step scales with the distance actually scrolled,
     clamped so one event can neither stall nor teleport. The base is the reference's feel:
     ~15% per notch, not the 28% this used to jump. */
  const mag = Math.min(3, Math.max(0.2, Math.abs(e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100)));
  const step = 1.15 ** (sens * mag);
  /* THE AXES MOVE TOGETHER OR NOT AT ALL (21z.41). zoom() clamps the count - the TPO session
     ceiling, ZOOM.min, the deep-zoom wall - and a factor that lands on a clamp moves the count
     LESS than asked, or not at all. Scaling the price by the full requested factor there
     decouples the axes: the time axis sits at its wall while the price window keeps exploding.
     On a TPO chart - no candles, the profiles ARE the chart - the profiles shrank to nothing
     and the screen went dark: "all of the days disappear". So the price moves by the EFFECTIVE
     factor, countAfter/countBefore: exactly `step` in the open, a fraction at a soft wall, and
     zero at a hard one. The microscope stays a microscope to the very edge of every limit. */
  const countBefore = S.vp.count;
  const wasFollowing = S.followNow;
  /* THE LAST BAR IS NOT A STEERING WHEEL (the reference's feel, restated 2026-10-02: zooming
     should be "super smooth in and out and not jump and tweak left to right"). While the chart
     follows live, a zoom whose cursor stands on the newest bar and a half keeps following -
     the live edge stays glued where it was, exactly as an edge-anchored zoom would behave.
     A cursor anywhere else steers, as it should.

     AND THE ZOOM IS ANCHORED AS IT IS JUDGED (21z.82g, owner: the zoom "is like tweaking left
     to right... train tracks... jumping back and forth"). This zone used to let zoom() anchor
     AT THE CURSOR and then threw that answer away - the re-pin below hauled the view back onto
     the live edge AFTER the cursor-anchored step had already moved it. Two anchors applying on
     alternating ticks: cursor, wall, cursor, wall - the train tracks, one per notch, on any
     cursor parked between the last half-bar and the newest bar-and-a-half. Now the zone
     COMMITS to the edge before the zoom runs: the wheel step is edge-anchored (anchor 1, the
     branch viewport.js already re-pins), so one notch is one coherent edge-centred zoom and
     the follow never fights its own anchor. A cursor anywhere left of the zone steers from the
     cursor, unchanged. */
  const onLastBar = wasFollowing && anchor >= 1 - 1.5 / Math.max(1, countBefore);
  const zoomAnchor = onLastBar ? 1 : anchor;
  zoom(S.vp, S.bars.length, out ? step : 1 / step, zoomAnchor);
  syncFollow();   // an anchored zoom-in that un-pins has left the live edge - stop following it
  if (onLastBar) { S.vp.right = null; S.followNow = true; commitViewSoon(); }
  const fEff = countBefore > 0 ? S.vp.count / countBefore : 1;
  /* THE MICROSCOPE (21z.40, owner: XO's wheel zoom is "an even field, like a microscope ...
     everything is even, not like it becomes taller or stretches"). The default wheel zoom now
     moves the price window in LOCKSTEP with the bars, around the price UNDER THE CURSOR:
     the point under the hand stays under the hand and the whole field magnifies evenly -
     no re-fit, no stretch, no frozen axis. The window goes manual as it moves, so the
     auto-fit cannot re-stretch it afterwards (the complaint the 21u rule answered); the Auto
     chip still hands the fit back, and Auto ON remains the sticky re-fit-to-visible-bars mode.
     'Zoom time axis' - the old default - keeps that frozen-price behaviour for anyone who
     wants the wheel to widen bars only. */
  if (wheelMode !== 'Zoom time axis') {
    const span = S.vp.priceHi - S.vp.priceLo;
    if (span > 0 && Math.abs(fEff - 1) > 1e-9) {
      const frac = Math.max(0, Math.min(1, 1 - y / Math.max(1, S.plot?.h || cv.clientHeight)));
      const anchorPrice = S.vp.priceLo + frac * span;
      S.vp.priceLo = anchorPrice - (anchorPrice - S.vp.priceLo) * fEff;
      S.vp.priceHi = anchorPrice + (S.vp.priceHi - anchorPrice) * fEff;
      S.vp.manualScale = true;
    }
  } else {
    /* Time-only: the price scale freezes where it is (the 21u rule). */
    S.vp.manualScale = true;
  }
  schedule();
}, { passive: false });

/* TYPE-TO-SEARCH, the reference's Change Symbol (owner, 2026-10-02, TC2000 screenshots: "I
   click like any character on my keyboard, and I type maybe for example BTC, or Amazon, and
   then it pops up like the stocks"). A printable key with no field, window or menu holding the
   keyboard opens the box centred, seeded with that character; the box takes the keyboard from
   there - typing filters, Enter takes the highlighted row, Esc backs out. Picking writes the
   instrument to the ACTIVE chart tab through the same openInstrumentRow the symbol button uses.
   Single-key shortcuts give way for this: the box IS what a printable key means now. */
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!keyboardFreeForSearch()) return;
  if (!/^[a-z0-9]$/i.test(e.key)) return;
  e.preventDefault();
  openQuickSymbol({
    pairs: S.pairs.length ? S.pairs : [],
    current: { venue: S.venue, symbol: S.symbol },
    seed: e.key,
    onPick: (row) => openInstrumentRow(row),
  });
}, true);

/* REMOVING A LOCKED DRAWING ASKS FIRST, from every door that can reach one - the object list's
 * trash, the Delete key behind a row selected there, and anything else that routes through
 * Tools.apply. The engine holds no windows, so it is handed the question; a No leaves the drawing
 * where it was, and a Yes runs the same delete with the lock stood down for that one call. */
Tools.setDeleteGuard((id, proceed) => {
  askConfirm('Delete drawing', 'This drawing is locked. Remove it from the chart?', 'Delete', true)
    .then((yes) => {
      if (!yes) return;
      proceed();
      chrome();
      schedule();
      refreshObjectTree(() => schedule());
    });
});

/* double click on the price axis returns to auto-scale, as every charting tool does */
cv.addEventListener('dblclick', (e) => {
  /* A double-click finishes a variable-point drawing first; the axis reset keeps its double
     click only when no polyline is waiting on one. */
  if (Tools.finishMulti && Tools.finishMulti()) {
    paintChrome();
    schedule();
    return;
  }
  /* Then: a drawing under the double-click opens ITS settings - the reference's own gesture,
     asked for twice in one night.

     AND A LOCKED ONE ANSWERS THE DOUBLE CLICK TOO, by asking to be unlocked. A lock stops the
     grab, which is what it is for; it was also stopping the hit test, so a locked drawing was
     inert glass - double-click it and the chart did nothing at all, and the only door back was
     remembering the object list exists. The question is the door: yes unlocks it and opens its
     settings, which is what the double click was asking for; no leaves it exactly as it was. */
  {
    const r0 = rectOf();
    const hx = e.clientX - r0.left;
    const hy = e.clientY - r0.top;
    if (S.toolGeom && hy <= S.toolGeom.priceH) {
      const hy2 = liftY ? liftY(hy, e) : hy;
      const after = () => { chrome(); syncFeeds(); syncOi(); schedule(); refreshObjectTree(() => schedule()); };
      const hit = Tools.hitTest(hx, hy2, S.toolGeom);
      if (hit) {
        openDrawingDialog(hit.id, after);
        return;
      }
      const held = Tools.hitTest(hx, hy2, S.toolGeom, { includeLocked: true });
      if (held) {
        askConfirm('Locked drawing', 'This drawing is locked. Unlock it and open its settings?', 'Unlock')
          .then((yes) => {
            if (!yes) return;
            Tools.setProp(held.id, 'locked', false);
            Tools.select(held.id);
            after();
            openDrawingDialog(held.id, after);
          });
        return;
      }
    }
  }
  const r = rectOf();
  if (e.clientX - r.left > cv.clientWidth - axisWidth()) {
    S.vp.manualScale = false;
    schedule();
  }
});

/* The reference card and the bindings come from one table in lib/shortcuts.js, so a documented
 * shortcut cannot drift away from a working one. */
const keysApi = {
  openSettings: (g) => openAnySettings(g),
  action: (name) => api.action(name),
  toggle: (path) => {
    const next = !cfg(path);
    setV(S.settings, path, next);
    if (next) normaliseOnEnable(path);
    saveSettings(S.settings);
    /* An indicator belongs to the TAB now, so turning one on is a change to what this tab is and
       has to reach the tab record - otherwise switching away and back would undo it. */
    commitView();
    chrome();
    draw();
  },
  tools: (what) => { if (Tools.command(what)) { chrome(); schedule(); } },
  tool: (name) => { if (Tools.selectTool(name)) { chrome(); schedule(); } },
  objects: () => openObjectTree(() => { chrome(); schedule(); }),
  toolPicker: openToolPicker,
  objectsOpen: isObjectTreeOpen,
};

/* Messages from the shell. Menu actions are forwarded to the same `api.action` the local menus
 * use, so there is one implementation of every command rather than a shell copy and a panel copy
 * that drift. */
addEventListener('message', (e) => {
  const m = e.data;
  if (!m || typeof m !== 'object') return;
  if (m.t === 'focus') { document.body.classList.add('has-focus'); return; }
  if (m.t === 'blur') { document.body.classList.remove('has-focus'); closeMenus(); return; }
  /* The shell's own surface was clicked: a context menu open here has lost its claim on the
     pointer and goes, exactly as it would for a click anywhere in this document. */
  if (m.t === 'dismiss') { closeMenus(); return; }
  /* THE WORKSPACE CHANGED THEME, in some other panel. Relayed by the shell with no payload: this
     document re-reads the same stored settings, so there is one source of truth rather than a
     value copied from frame to frame.
     Only the two appearance keys are taken across. Replacing this panel's whole settings tree
     would also overwrite anything it holds that has not been written yet, and a theme change is
     not a reason to do that. `lastTheme`/`lastChrome` move in step or the next apply() here would
     see a difference that is not real and announce it straight back. */
  if (m.t === 'theme') {
    try {
      const stored = loadSettings();
      const theme = v(stored, 'appearance.theme');
      const chromeTheme = v(stored, 'appearance.chromeTheme');
      if (theme !== lastTheme) {
        lastTheme = theme;
        setV(S.settings, 'appearance.theme', theme);
        applyAppearance(theme, S.settings);
      }
      if (chromeTheme !== lastChrome) {
        lastChrome = chromeTheme;
        setV(S.settings, 'appearance.chromeTheme', chromeTheme);
        applyChromeTheme(chromeTheme);
      }
      applyPalette(S.settings.colors && S.settings.colors.fields);
      chrome();
      draw();
    } catch { /* a panel that cannot read the settings keeps the palette it booted with */ }
    return;
  }
  if (m.t === 'layout' && Number.isFinite(m.panels)) {
    S.shellPanels = m.panels;
    /* A VIEW ALONE ON SCREEN GETS ITS TAB BACK.
     *
     * A view cell is `bare`: no rail, no toolbar, no tab strip, because the host view provides its
     * own header and a strip holding one tab beside it is chrome twice. That is right while there
     * is something else on screen to grab - the other panel's strip, its own tabs - and wrong when
     * this is the only thing there is, because then the strip was also the only handle. The feed
     * had a header that looked like a title bar, was not a tab, and could not be dragged anywhere:
     * "it won't let me... it should be like a tab, like when I am multiple".
     *
     * So the strip comes back for exactly that case, and with it the ordinary gesture - drag the
     * tab to an edge and the screen splits, which is what splitLonePane has been waiting for. */
    document.body.classList.toggle('lone-panel', m.panels <= 1);
    /* AND THE VIEW IS MOVED DOWN OFF THE STRIP.
     *
     * A view is hosted in `.newtab`, which is `position: fixed; z-index: 30` and covers the whole
     * panel. Un-hiding the strip therefore drew a tab strip that a view then painted straight over
     * - measured: the strip present at y=0 with a height of 33, and the feed's own header also at
     * y=0, on top of it. He was looking at a tab that was there and invisible: "it just says green
     * dot news 43 sources, it should be a square at the top".
     *
     * Set from the strip's MEASURED height rather than from --h-tabs, because the strip is the
     * token plus its own padding and border, and a rule that guessed would leave a two or three
     * pixel sliver of tab showing - which looks like a rendering fault rather than a tab. */
    syncViewTop();
    return;
  }
  /* The shell accepted a dropped tab as a new panel: the tab has moved house, so it leaves
     here. Guarded to never empty the strip - the single-tab case was sent as a copy. */
  if (m.t === 'tab-taken' && Number.isInteger(m.index)) { releaseDraggedTab(m.index); return; }
  /* 21z.39: THE STRIP ANSWERS WHILE THE DRAG IS UP, not only on release. The shell forwards
     the pointer over the carried tab's own strip band; the strip splices live and FLIP-
     animates, so the tabs part and the carried one's slot slides under the ghost. The
     carried OBJECT decides what moves - no index captured at dragstart survives a live
     reorder, and this is the reorder. */
  if (m.t === 'tab-hover' && carryTab && Number.isFinite(Number(m.x))) {
    globalThis.__tabHover = (globalThis.__tabHover || 0) + 1;   /* probe hook */
    const slot = stripSlotAt(Number(m.x));
    globalThis.__tabLast = { slot, handled: carryTo(slot) };    /* probe hook */
    return;
  }
  /* 21z.32: THE TAB DROPPED BACK ON ITS OWN STRIP goes home at the slot under the pointer. The
     shell accepted that drop as 'copy' precisely so the dragend never released it - the tab is
     still here, so this only ever REORDERS, by the same index rules as onReorder: the active
     index follows the moved tab when it is the one running, and shifts a slot otherwise.
     Usually the hovers already put it there and this lands on its own slot as a no-op; the
     payload-index fallback is for a drop message that outran its own dragend. */
  if (m.t === 'tab-return' && Number.isInteger(m.index) && TABS.tabs[m.index]) {
    const x = Number(m.x);
    const slot = Number.isFinite(x) ? stripSlotAt(x) : -1;
    if (!carryTo(slot) && slot >= 0) {
      let to = slot > m.index ? slot - 1 : slot;
      if (to !== m.index) flipReorder(m.index, to);
    }
    return;
  }
  /* A TAB DROPPED INTO THIS PANEL rather than beside it. Dropping on an edge splits the grid;
     dropping in the MIDDLE hands the tab over, which is the only way two panels ever become one
     again - without it a split was a one-way door and the way back was to close things. The tab
     arrives as the same `src` a fresh panel is opened from, and lands active, because a tab you
     just dragged somewhere is the one you want to look at. */
  if (m.t === 'take-tab' && m.src) {
    const t = applySrcToTab({ timeframe: '15m', tick: 10, followNow: true }, m.src);
    /* A CHART TAB IS NOT A FRESH ONE. Starting the record as fresh made every chart handed over
       arrive on the view chooser wearing the name "New Tab" - the instrument was on it and
       ignored. Only a drop carrying neither a view nor an instrument is genuinely undecided. */
    if (!m.src.view && !m.src.symbol) { t.fresh = true; t.name = 'New Tab'; }
    unbare();
    TABS.tabs.push(t);
    TABS.active = TABS.tabs.length - 1;
    saveTabs(TABS, PANEL);
    tabToState();
    S.autofit = true;
    paintTabs();
    loadBars();
    return;
  }
  /* A status-bar dropdown in the shell picked a value. Validated against the field exactly as the
     settings dialog validates it - the shell is a second door, not a second rulebook. */
  if (m.t === 'set' && typeof m.path === 'string') {
    const [g, k] = m.path.split('.');
    const f = (S.settings[g] || { fields: {} }).fields[k];
    if (!f || f.disabled) return;
    if (f.kind === 'pick' && !f.options.includes(m.value)) return;
    setV(S.settings, m.path, m.value);
    saveSettings(S.settings);
    if (m.path === 'data.session') {
      // the session boundary decides which trades belong to which day: a reload, not a repaint
      S.windowBack = 0;
      S.historyDone = false;
      S.autofit = true;
      loadBars();
    } else {
      /* One door for everything a settings write can imply: theme, feeds, a data reload when
         the key changed (timeframe, tick), and the repaint. Same route the dialogs take. */
      api.apply();
    }
    toShell({ t: 'status', fields: statusFields() });
    return;
  }
  if (m.t !== 'action' || typeof m.name !== 'string') return;
  /* Through api.openSettings, not straight to the generic dialog: the menu bar lives in the shell
     and everything it asks for arrives here, so this is the route MOST settings actually take. */
  if (m.name.startsWith('settings:')) openAnySettings(m.name.slice(9));
  else api.action(m.name);
});if (inShell) toShell({ t: 'layout-request' });


/* Clicking anywhere in a panel makes it the one the menu bar commands. Capture phase, so it
 * registers even when the click is consumed by the canvas or a control. */
if (inShell) {
  addEventListener('pointerdown', () => toShell({ t: 'focus-request' }), true);
  addEventListener('focus', () => toShell({ t: 'focus-request' }));
}

addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;

  if (e.key === '?' || (e.key === '/' && e.shiftKey)) { e.preventDefault(); openShortcuts(); return; }
  if (e.key === 'Escape') closeWindow('shortcuts');

  /* Alt-chords, Delete and Escape belong to the drawing layer. It reports whether it used the
   * key, so a bare 'v' still reaches the keymap below. */
  if (Tools.onKey(e)) { e.preventDefault(); chrome(); schedule(); return; }

  if (handleKey(e, keysApi)) { e.preventDefault(); return; }

  if (e.key.toLowerCase() === 'r' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); loadBars(); }
});

addEventListener('resize', schedule);
if (typeof ResizeObserver !== 'undefined') {
  /* The canvas box moves for reasons no window event reports: the objects panel opening, the
     replay bar appearing, a pane being resized. The observer already fires for all of them, so it
     is the right place to drop the cached rectangle - a stale rect would put the crosshair a
     panel's width away from the finger. */
  new ResizeObserver(() => { forgetRect(); schedule(); }).observe(cv);
}

/* The staleness badge needs a clock of its own.
 *
 * It is drawn during a frame, and frames happen when something changes - so a feed going silent
 * schedules nothing, and the warning about silence would only ever appear if some UNRELATED event
 * happened to repaint. The check that a stream has stopped cannot itself depend on that stream. */
let lastStale = '';
setInterval(() => {
  const now = staleFeeds().join('|');
  if (now !== lastStale) {
    lastStale = now;
    schedule();
  }
}, 2000);

// while following now, roll the window when UTC crosses midnight rather than silently going stale
setInterval(() => {
  if (S.followNow && S.date !== todayUtc()) {
    S.date = todayUtc();
    loadBars();
  }
}, 60_000);

/** Extend the window backwards when the viewport approaches the oldest loaded bar. */
async function maybeLoadMore() {
  if (S.loadingMore || S.historyDone || !S.bars.length) return;
  const view = slice(S.vp, S.bars);

  /* Extend only when genuinely NEAR THE OLD EDGE. The old test - from < max(20, count) - is true
   * for every zoomed-out view, because from is 0 whenever the whole window is on screen. So EVERY
   * drag release fired a fetch, whichever direction the drag went, and the async restore below
   * then fought the next gesture. Twenty bars from the edge means twenty bars, full stop. */
  if (view.from > 20) return;
  if (S.vp.count >= S.bars.length && S.windowBack >= 8) return;

  /* Stop on MEMORY, not only on days.
   *
   * The window doubles until it hits 400 days, and 400 days means something completely different
   * per grid: on daily bars it is four hundred objects, on 1m/$1 it is roughly 470,000 bars
   * carrying 3.6 million cells - measured, not guessed. That is how a chart that has been panned
   * for a while ends as a black page with no error: the renderer process is killed, which is not
   * an exception and cannot be caught. A day count cannot express "too much", so the real limit
   * is expressed in what actually costs: bars, and the cells hanging off them. */
  const cells = S.bars.reduce((n, b) => n + (b.cells ? b.cells.length : 0), 0);
  if (S.bars.length >= 60_000 || cells >= 1_000_000) {
    S.historyDone = true;
    /* And SAY so. A chart that silently stops going back is indistinguishable from one that has
       run out of history, and the answer - a coarser tick or timeframe - is not guessable. */
    infoNote(`history stops here: ${S.bars.length.toLocaleString()} bars are loaded. `
      + 'A coarser tick or timeframe reaches further back.');
    return;
  }
  S.loadingMore = true;

  /* The fetch is ASYNC, and the hand does not wait for it.
   *
   * The previous restore put the right edge back where it was WHEN THE FETCH STARTED. Drag again
   * while the fetch is in flight and its completion snaps the view back to the old spot - which,
   * with the too-eager trigger above, was an unlimited loop: every release refired the fetch,
   * every landing undid the drag in progress.
   *
   * The correct restore is relative, not absolute: find how many bars were PREPENDED - by
   * timestamp, since the window can also change shape at the live end - and shift whatever the
   * viewport says NOW by that amount, including a drag origin mid-gesture. The view keeps the
   * position the hand has it in, wherever that is by the time the data lands. */
  const oldFirstTs = S.bars[0].timeStart;

  await loadBars(S.windowBack);          // double the window

  let prepended = 0;
  for (let i = 0; i < S.bars.length; i++) {
    if (S.bars[i].timeStart >= oldFirstTs) { prepended = i; break; }
  }
  if (prepended > 0) {
    /* TWO corrections used to run for one splice, and this is the "scroll far back, let go, and it
       rewinds in a flash" report.
     *
     * loadBars already re-derives the right edge from the timestamp the view was looking at, which
     * is measured against the NEW array and so has the prepended bars in it. Adding `prepended` on
     * top shifted the view forward by the whole previous window a second time - which is why it
     * only appeared once the scroll went far enough to trigger a history load, and why it looked
     * like a rewind rather than a small jump.
     *
     * The time anchor is the better of the two: it is absolute, and it survives the window
     * changing shape at the live end as well as the old end. The index shift is now the FALLBACK,
     * for the case where there was no anchor to restore from. The drag origin is a plain index
     * into the array either way, so it is always shifted. */
    if (!S.vpAnchored && S.vp.right != null) setRight(S.vp.right + prepended, 'history-prepend');
    if (drag) drag.right += prepended; // an active gesture must not feel the splice either
    clampTraced('app');
  }

  // nothing older exists, or the window hit its cap: stop asking on every drag
  if (prepended <= 0 || S.windowBack >= 400) S.historyDone = true;
  S.loadingMore = false;
  draw();
}


/* --------------------------------------------------------------------- api */

let lastDataKey = '';
let lastOiKey = '';
let lastLiveKey = '';
let lastTapeKey = '';
let lastTheme = null;
let lastChrome = null;
let lastDomKey = '';
let lastRektKey = '';
/* The LABEL, not just the minutes: '1d' and '1sess' are both 1440 minutes and are different
   charts, so keying on minutes alone meant switching between them reloaded nothing. */
const dataKey = () => JSON.stringify([S.venue, S.symbol, S.date, S.followNow, tfMinutes(), cfg('chart.timeframe'),
  cfg('chart.tickSize'), cfg('data.syntheticVolume')]);
/* THE OI PANES ARE NOT PART OF THE BARS.
 *
 * These four used to sit in dataKey, so turning Open Interest on re-fetched the entire bar grid -
 * about a second of dimmed chart and two requests - purely to reach the loadOi() call that happens
 * to live at the end of loadBars. Nothing in the bars request depends on them: loadBars does not
 * mention oi, nl or ns anywhere in its three hundred lines. They get their own key and their own
 * reload, and the chart stays lit while it runs. */
const oiKey = () => JSON.stringify([S.venue, S.symbol, S.date, tfMinutes(),
  cfg('oi.source'), cfg('oi.show'), cfg('nl.show'), cfg('ns.show'), cfg('data.enableOiData'),
  frvpLabelOn()]);

/* A pane appearing and a drawing's label appearing are the same event to the OI series, so they
   take the same path rather than two that can drift apart. */
function syncOi() {
  if (oiKey() === lastOiKey) return;
  lastOiKey = oiKey();
  void loadOi().then(() => { chrome(); draw(); });
}
const liveKey = () => JSON.stringify([cfg('data.live'), S.venue, S.symbol, tfMinutes(), cfg('chart.tickSize'), S.date]);
/* The Live big-trades flow reads the same stream as the tape panel, so it belongs in this key:
   turning the flow on has to open the stream even when the panel stays closed. */
const tapeKey = () => JSON.stringify([cfg('tape.show'), cfg('btLive.show'), cfg('tape.width'), S.venue, S.symbol]);
const domKey = () => JSON.stringify([cfg('cprSettings.show'), cfg('cprSettings.period'), cfg('dbook.show'), cfg('dbook.source'), S.venue, S.symbol]);
/* WHO ELSE WANTS THE LIQUIDATION FEED.
 *
 * It used to be one switch: the REKT indicator, and nothing else. But the fixed-range profile's
 * info label prints both rekt totals, and with the feed shut those two rows printed a dash for
 * numbers the recorder had on disk - a label saying "none" where it meant "not asked for". A
 * drawing that shows the label is a reason to open the feed, and closing the last such label
 * closes it again, because this runs through the same key every other feed is synced by. */
const frvpLabelOn = () => Tools.items().some((d) => d.type === 'frvp' && frvpOpt(d, 'showInfo'));
const rektWanted = () => !!cfg('rekt.show') || frvpLabelOn();
const rektKey = () => JSON.stringify([cfg('rekt.show'), frvpLabelOn(), S.venue, S.symbol]);

const api = {
  /* What a context-menu entry should SAY, given where the pointer landed. Returning null drops
     the entry: an offer to remove zero drawings is worse than no offer. */
  dynamicLabel(kind) {
    if (kind === 'copyPrice') {
      return Number.isFinite(S.menuAt) ? `Copy price ${full(S.menuAt, 1)}` : null;
    }
    if (kind === 'addAlert') {
      const at = Number.isFinite(S.menuAt) ? S.menuAt : Replay.visible(S.bars).at(-1)?.close;
      return Number.isFinite(at) ? `Add alert at ${full(at, 1)}…` : null;
    }
    if (kind === 'clearDrawings') {
      const n = Tools.items().length;
      return n ? `Remove ${n} drawing${n === 1 ? '' : 's'}` : null;
    }
    return '';
  },

  get settings() { return S.settings; },
  replaceSettings(next) { S.settings = next; },
  apply() {
    if (cfg('appearance.theme') !== lastTheme) {
      lastTheme = cfg('appearance.theme');
      applyAppearance(lastTheme, S.settings);
      saveSettings(S.settings);
    }
    if (cfg('appearance.chromeTheme') !== lastChrome) {
      lastChrome = cfg('appearance.chromeTheme');
      applyChromeTheme(lastChrome);
    }
    applyPalette(S.settings.colors && S.settings.colors.fields);
    chrome();
    if (dataKey() !== lastDataKey) return void loadBars();
    /* A pane appearing is a pane appearing, not a new dataset. */
    syncOi();
    /* Cheap, idempotent, and not worth a re-fetch: the open-chaining switch changes one field per
       bar and nothing that was loaded. */
    applyCandleOpens(S.bars);
    syncFeeds();
    loadBigTrades();
    draw();
  },
  openSettings(g) { openAnySettings(g); },
  /* The Data submenu names the exact dates it is about to re-fetch, so it has to ask the chart
   * which day is on screen rather than assume today. */
  chartDate: () => S.date,
  action(name) {
    if (name === 'panUp' || name === 'panDown') {
      /* A tenth of the visible span per press: enough to see it move, small enough to aim. */
      const span = S.vp.priceHi - S.vp.priceLo;
      const step = span * 0.1 * (name === 'panUp' ? 1 : -1);
      S.vp.priceLo += step;
      S.vp.priceHi += step;
      S.vp.manualScale = true;
      schedule();
    } else if (name === 'lockPrice') {
      S.vp.manualScale = !S.vp.manualScale;
      schedule();
    } else if (name === 'lockLast') {
      setRight(S.vp.right == null ? Math.max(0, S.bars.length - 1) : null, 'lock-last');
      schedule();
    } else if (name === 'replayHere') {
      const at = S.menuBar != null ? S.menuBar : (S.hover != null ? S.hover : S.bars.length - 1);
      S.menuBar = null;
      Replay.start(at + 1, () => { chrome(); schedule(); }, S.bars.length);
      S.autofit = true;
    } else if (name === 'replayExit') {
      Replay.exit();
      S.autofit = true;
      schedule();
    } else if (name === 'replayPlay') {
      Replay.toggle(S.bars.length);
    } else if (name === 'replayStep') {
      Replay.step(1, S.bars.length);
    } else if (name === 'replayBack') {
      Replay.step(-1, S.bars.length);
    } else if (name === 'replaySpeed') {
      Replay.cycleSpeed(S.bars.length);
    } else if (name === 'feedback') {
      /* Handled in the shell, and the menus moved into the PANEL - so Help > Send feedback
         dispatched into a document that had never heard of it. The ticket carries what this chart
         is showing, which is nearly always what the report is about. */
      openFeedback(() => ({ panel: `${S.symbol} ${S.venue} ${periodLabel()}` }));
    } else if (name === 'objects') {
      /* The context menu offered this and nothing answered it: api.action had no 'objects' case,
         so the entry opened nothing. The object tree has an opener already - the rail button and
         the "/" shortcut both call it - it simply was not reachable by name. */
      openObjectTree(() => { chrome(); schedule(); });
    } else if (name === 'copyPrice') {
      /* The price under the pointer, on the clipboard. Every charting tool has this and it is the
         single most-used entry in the menu: a level you are about to type into an exchange. */
      const at = Number.isFinite(S.menuAt) ? S.menuAt : Replay.visible(S.bars).at(-1)?.close;
      if (Number.isFinite(at)) navigator.clipboard?.writeText(String(+at.toFixed(1))).catch(() => {});
    } else if (name === 'clearDrawings') {
      /* THE MENU SAYS WHAT THE BUTTON DOES. "Remove N drawings" used to run the clear that
         spares locked ones - with one locked drawing the entry read "Remove 1 drawing" and did
         nothing at all, which is the report that came in twice. Now: unlocked clears straight
         away; if any locked drawing is in the count, one question stands in front of it, and a
         yes clears the lot through the same includeLocked door the object tree's trash uses. */
      const items = Tools.items();
      const locked = items.filter((d) => d.locked).length;
      if (locked) {
        askConfirm('Remove drawings',
          `${items.length} drawing${items.length === 1 ? '' : 's'} on this instrument, `
          + `${locked} of them locked. Remove all of them?`,
          'Remove all', true)
          .then((yes) => { if (yes) chromeApi.clearDrawings({ includeLocked: true }); });
      } else {
        chromeApi.clearDrawings();
      }
    } else if (name === 'addAlert') {
      const last = S.bars[S.bars.length - 1]?.close;
      const at = S.menuAt != null ? S.menuAt : last;
      if (Number.isFinite(at) && Number.isFinite(last)) {
        /* Through the dialog, not straight into the store: the menu entry and the toolbar button
           should place the same kind of alert, and only one of them used to offer a choice. */
        alertDialog(null, +at.toFixed(1));
        schedule();
      }
    } else if (name === 'clearFiredAlerts') {
      Alerts.clearFired();
      syncAlertBtn();
      schedule();
    } else if (name === 'period') {
      openPeriodPicker({
        get: (p) => cfg(p),
        /* The window reads the FIELD, not just its value, so a disabled switch carries its own
           reason from the settings tree and the two cannot fall out of step. */
        getField: (p) => { const [g, k] = p.split('.'); return (S.settings[g] || { fields: {} }).fields[k]; },
        set: (p, v) => { setV(S.settings, p, v); commitView(); },
        symbol: () => S.symbol,
        openSettings: (g) => openAnySettings(g),
      colors: () => ({ buy: cfg('colors.buy'), sell: cfg('colors.sell') }),
      setColors: (buy, sell) => setMarketColors(buy, sell),
        apply: () => { S.windowBack = 0; S.historyDone = false; S.autofit = true; loadBars(); },
        goToDate: () => { const d = $('dateInput'); if (d && d.showPicker) d.showPicker(); else if (d) d.focus(); },
      });
    } else if (name === 'fullscreen') {
      /* Ctrl+F on the card. Browser fullscreen of THIS document: in the shell that is the focused
       * panel, standalone it is the whole app - both are what "maximise the chart" means there. */
      /* ON A PHONE IT HAS TO MEAN SOMETHING ITSELF, and until now it did not.
       *
       * Two problems, and the second is the worse one. Browser fullscreen on a phone hides the
       * address bar and nothing else - our own three bands stay, so the button appeared to do
       * almost nothing. And the Fullscreen API DOES NOT EXIST ON IPHONE: requestFullscreen is not
       * on the element, the promise never resolves, the catch swallows it, and the control was
       * simply dead on the device most of these users hold.
       *
       * So on a phone the button toggles the app's own immersive mode - the view bar and the
       * toolbar stand down and the chart takes their 86 points, about a fifth more chart - and
       * asks for browser fullscreen as well where the browser has it. The action bar stays, which
       * is what you press to come back out; a mode you can enter and not leave is not a mode. */
      if (PHONE) {
        const on = document.body.classList.toggle('immersive');
        if (on) document.documentElement.requestFullscreen?.().catch(() => {});
        else if (document.fullscreenElement) document.exitFullscreen();
        /* The canvas is measured from its box, and two bands just left the column - so it has
           to be told, the same way a resize tells it. forgetRect drops the cached rectangle the
           pointer maths reads, which would otherwise place every touch 86 points out. */
        requestAnimationFrame(() => { forgetRect(); dispatchEvent(new Event('resize')); schedule(); });
      } else if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    } else if (name === 'prevCluster' || name === 'nextCluster') {
      const modes = S.settings.chart.fields.clusterMode.options;
      const i = modes.indexOf(cfg('chart.clusterMode'));
      const next = modes[(i + (name === 'nextCluster' ? 1 : modes.length - 1)) % modes.length];
      setV(S.settings, 'chart.clusterMode', next);
      saveSettings(S.settings);
      api.apply();
    } else if (name === 'indicatorsMenu') {
      openIndicatorsMenu(chromeApi);
    } else if (name === 'templates') {
      openTemplates(api, 'chart');
    } else if (name === 'workspaces') {
      openWorkspaces();
    } else if (name === 'recenterWindows') {
      const n = recenterWindows();
      if (!n) notice('Re-centre windows', 'No windows are open.');
    } else if (name === 'indicators') {
      /* The right-click menu's "Indicators, metrics and profiles..." used to open the LEGACY
         picker here while the toolbar button, the File menu, the hub and the phone bar all
         opened the indicators menu - one label, two different dialogs, depending on which door
         was used. Every door lands on the same window now. */
      openIndicatorsMenu(chromeApi);
    } else if (name === 'about') {
      notice('liquiditycharts',
        'Footprint clusters, CVD, open interest and liquidity over a local multi-venue trade '
        + `archive with a live tape. ${S.venue}:${S.symbol} - ${periodLabel()} - tick x${tickMult()} - `
        + `${S.bars.length} bars loaded${workspaceName() ? ' - workspace: ' + workspaceName() : ''}.`);
    } else if (name === 'clearCache') {
      askConfirm('Delete cached bars', 'Delete cached bars and reload? Settings and drawings are kept.', 'Delete', true)
        .then((yes) => {
          if (!yes) return;
          S.bars = [];
          loadSymbols().then(loadBars);
        });
    } else if (name === 'redownloadMonth') {
      notice('Re-download a month', 'This runs server side: delete the month under '
        + 'data/bars/<venue>/<symbol>/<grid>/ then re-run "npm run backfill:range" for those dates.');
    } else if (name === 'tpoResetThis' || name === 'tpoResetAll') {
      // TPO is rebuilt from bars on every draw, so "reset" is just dropping any manual merge state
      setV(S.settings, 'tpo.show', cfg('tpo.show'));
      saveSettings(S.settings);
      api.apply();
    } else if (name === 'resetScale') {
      /* Same fix as the navigation cluster's own reset, and the same reason: 'Reset chart view'
         is a VIEW operation. It refetched the archive, which is a network round trip and a
         second of blank chart to undo four numbers. Reloading the data is the next entry in
         this very menu. */
      navAction('reset');
    }
    else if (name === 'reload') {
      /* A reload that leaves the old chart on screen looks like nothing happened. Clear it, show
         the loading state, then fetch - the blank moment IS the feedback. */
      S.bars = [];
      S.oi = [];
      S.loading = true;
      chrome();
      draw();
      loadSymbols().then(loadBars);
    }
    else if (name === 'redownloadDay' || name === 'redownloadWeek') {
      notice('Re-download a day', 'This runs server side: delete the day file under '
        + 'data/bars/<venue>/<symbol>/<grid>/ then re-run "npm run backfill:range" for that date.');
    } else if (name === 'symbol') {
      $('symBtn').click();
    } else if (name === 'now') {
      $('nowBtn').click();
    } else if (name === 'newTab') {
      /* Same rule as the picker's own new-tab door: the instrument and the period come across,
         the chart TYPE does not. */
      TABS.tabs.push({ ...activeTab(), name: '', tpoMode: false, liqMode: false, view: undefined });
      TABS.active = TABS.tabs.length - 1;
      saveTabs(TABS, PANEL);
      paintTabs();
    } else if (name === 'closeTab') {
      if (TABS.tabs.length <= 1 && inShell && (S.shellPanels || 1) > 1) {
        // the last tab of one panel among several: the panel goes with it
        toShell({ t: 'shell-action', name: 'closePanel' });
        return;
      }
      if (TABS.tabs.length > 1) {
        TABS.tabs.splice(TABS.active, 1);
        TABS.active = Math.max(0, TABS.active - 1);
      } else {
        /* Closing the LAST tab is allowed too - the owner's ask: the tab becomes a fresh one
           and the view-choice page takes the stage, the same place a brand-new install starts.
           Refusing the close made the x on a lone tab a dead control. */
        TABS.tabs[0] = { fresh: true, name: 'New Tab', timeframe: '15m', tickMult: NEW_TAB_TICK_MULT, followNow: true, tpoMode: false, liqMode: false };
        TABS.active = 0;
      }
      saveTabs(TABS, PANEL);
      tabToState();
      paintTabs();
      loadBars();
    } else if (name === 'resetWorkspace') {
      localStorage.removeItem('orderflow.tabs.v2');
      location.reload();
    } else if (name === 'refreshCatalogue') {
      loadCatalogue().then(() => notice('Catalogue refreshed', `${S.pairs.length} pairs available.`));
    } else if (name === 'tpoflowView') {
      /* TPO FLOW IS THE CHART, in market-profile dress. It is not a second surface.
       *
       * It was one: a board with its own header, its own controls, its own price axis and its
       * own table, mounted over the stage with the chart's toolbar hidden. Two charts in one
       * product, and the smaller one lost every comparison it invited - "it feels AI and cheap"
       * was about a reconstruction standing next to the real thing. The reference does not have
       * a TPO window either; it has a TPO CHART TYPE on the tab (TPOChartType), which is what
       * tpo.chartMode already is here.
       *
       * So the door opens a chart tab carrying that flag: the same toolbar, the same rail, the
       * same price axis, crosshair, legend, watermark and status bar, drawing profiles instead
       * of candles. Everything the board had is on it - merges by shift-click, naked POC rays,
       * the session statistics strips - because the board was drawing them with this renderer.
       *
       * The instrument comes from the panel, so this is one click rather than a trip to the
       * picker; a panel with nothing open yet has none to inherit and asks for one. */
      if (!S.symbol || !S.venue) {
        pendingNewTabView = 'tpoflow';
        TABS.tabs.push({ fresh: true, name: 'TPO', view: 'tpoflow',
          timeframe: TPO_MODE_TF, tick: cfg('chart.tickSize'), followNow: true });
      } else {
        /* A TPO chart of the pair already dressed is a twin - select it; another pair is a new
           tab, the same per-instrument rule the map and the book keep. */
        const tex = TABS.tabs.findIndex((t) => t.tpoMode && t.symbol === S.symbol && t.venue === S.venue);
        if (tex >= 0) {
          TABS.active = tex;
          saveTabs(TABS, PANEL);
          tabToState();
          paintTabs();
          loadBars();
          return;
        }
        TABS.tabs.push({
          name: `TPO ${S.symbol}`, symbol: S.symbol, venue: S.venue, market: S.market,
          timeframe: TPO_MODE_TF, tick: cfg('chart.tickSize'), followNow: true, tpoMode: true,
        });
      }
      TABS.active = TABS.tabs.length - 1;
      saveTabs(TABS, PANEL);
      tabToState();
      paintTabs();
      loadBars();
    } else if (name === 'newsView' || name === 'flowsView' || name === 'watchlistView'
        || name === 'bookView') {
      /* ONE DOOR FOR EVERY VIEW, which the phone hub needs and the desktop menu can use too.
       *
       * The map and the tracked-wallet board each grew their own copy of this eight-line dance;
       * the news feed, the liquidation feed, the book and the watchlist had no door at all
       * outside the tab strip's "+", which a phone does not show. Same flow as the '+': a FRESH
       * tab, because cloning the chart never shows the page that hosts a view.
       *
       * A VIEW THAT IS ALREADY OPEN SWITCHES TO IT instead of spawning a twin - the dock's
       * watchlist door has reused its tab since the dock was built, and the sheet/hub doors
       * pushing a second News, second feed, second watchlist every pick was a strip that filled
       * with copies of the same page (his "find more flaws" round). The book is per instrument:
       * a DOM for ANOTHER pair is a new tab; a second DOM for the one on screen is a copy. */
      const view = {
        newsView: 'news', flowsView: 'flows', watchlistView: 'watchlist',
        bookView: 'book',
      }[name];
      const exist = TABS.tabs.findIndex((t) => t.view === view
        && (view !== 'book' || (t.symbol === S.symbol && t.venue === S.venue)));
      if (exist >= 0) {
        TABS.active = exist;
        saveTabs(TABS, PANEL);
        tabToState();
        paintTabs();
        draw();
        return;
      }
      const label = {
        news: 'News', flows: 'Liquidations feed', watchlist: 'Watchlist',
        book: 'DOM',
      }[view];
      pendingNewTabView = view;
      TABS.tabs.push({
        fresh: true, name: label, view, timeframe: S.timeframe || '15m', tick: S.tick || 10,
        /* The book is per instrument - the picker ALWAYS asks which pair before the ladder
           mounts, so carrying the symbol only seeds the picker's world, it never answers it. */
        symbol: S.symbol, venue: S.venue, market: S.market, followNow: true,
      });
      TABS.active = TABS.tabs.length - 1;
      saveTabs(TABS, PANEL);
      tabToState();
      paintTabs();
      draw();
    } else if (name === 'liqmapView') {
      /* THE MAP IS A CHART TAB NOW. This door used to push a `view: 'liqmap'` record and mount a
         canvas of its own; it opens the same instrument as a chart dressed for liquidations, so
         the tab underneath stays a chart and the map is drawn in the chart's own coordinates.
         A map of the pair ALREADY ON SCREEN is a twin, not a new map - select it; another pair's
         map is a new tab, because the map is per instrument like the book. */
      /* A MAP TAB IS DRESSED FOR LIQUIDATIONS. The tab pushed bare used to inherit the DEFAULT
         dress, where the heatmap overlay (`liq.show`) is off - so "Liquidation map" opened as an
         almost-empty chart with no heat under the price (his report: "liq heatmap is non
         working"). The dress now comes with the tab: the previous chart's own overlay choices
         carry across, and the two liquidation switches are forced on. The reuse path dresses an
         older tab the same way, once. */
      const dress = { ...(activeTab().shown || {}), 'liq.show': true, 'liqmap.show': true };
      const lex = TABS.tabs.findIndex((t) => t.liqMode && t.symbol === S.symbol && t.venue === S.venue);
      if (lex >= 0) {
        const t = TABS.tabs[lex];
        if (!t.shown || !t.shown['liq.show']) t.shown = { ...(t.shown || {}), ...dress };
        TABS.active = lex;
        saveTabs(TABS, PANEL);
        tabToState();
        paintTabs();
        loadBars();
        return;
      }
      TABS.tabs.push({
        name: `Liq ${S.symbol}`, symbol: S.symbol, venue: S.venue, market: S.market,
        timeframe: LIQ_MODE_TF, tick: cfg('chart.tickSize'), followNow: true, liqMode: true,
        shown: dress,
      });
      TABS.active = TABS.tabs.length - 1;
      saveTabs(TABS, PANEL);
      tabToState();
      paintTabs();
      loadBars();
    } else if (name === 'trackedWallets') {
      /* The LIST, not one account: a fresh tab standing on the tracked board, the same door the
         map and the feed open through. A board that is already open just gets selected - the
         same no-twins rule the other view doors keep. */
      const wex = TABS.tabs.findIndex((t) => t.view === 'wallet' || t.view === 'wallet:');
      if (wex >= 0) {
        TABS.active = wex;
        saveTabs(TABS, PANEL);
        tabToState();
        paintTabs();
        draw();
        return;
      }
      pendingNewTabView = 'wallet:';
      pendingWalletView = 'wallet:';
      TABS.tabs.push({ fresh: true, name: 'Wallets', timeframe: '15m', tick: 10, followNow: true });
      TABS.active = TABS.tabs.length - 1;
      saveTabs(TABS, PANEL);
      tabToState();
      paintTabs();
      draw();
    } else if (name === 'trackWallet') {
      /* Any Hyperliquid account, by address - the wallet inspector's front door. The liq-level
         rows open it on click; this is for the address you brought with you. */
      askText('Track a wallet', 'Hyperliquid address (0x…)', '').then((addr) => {
        if (addr) openWallet(addr.trim());
      });
    } else if (name === 'shortcuts') {
      openShortcuts();
    } else if (name === 'coverage') {
      const lines = S.catalogue.map((c) => `${c.venue}:${c.symbol} - ${c.days}d - ${c.first} to ${c.last}`);
      notice('Local data coverage', lines.join('  |  ') || 'Nothing archived yet.');
    } else if (name === 'resetSettings') {
      /* Clear whatever settings key is current rather than a hardcoded old one: this removed
       * orderflow.settings.v2 long after the tree had moved to v5, so "reset all settings" had
       * quietly done nothing for three revisions. */
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('orderflow.settings.')) localStorage.removeItem(k);
      }
      location.reload();
    }
  },
};

/* Nothing on disk yet: pull a recent window straight from the venue's archive and stream the
   progress into the row, so picking an unfetched pair is one click rather than a chore. Shared by
   every door into the instrument picker - the toolbar and the new-tab flow must not drift. */
function instrumentFetch(v, pair, row) {
  const status = row.querySelector('.s-range');
  const es = new EventSource(
    '/api/fetch?' + new URLSearchParams({
      // fetch a FINE base grid (1m, one tenth of the display tick) so every timeframe and
      // tick the user picks afterwards can roll up from it
      venueId: v.venueId, symbol: v.symbol, days: 30,
      /* tick 0: the server computes the base grid from the venue's own tick size, one tenth of it. */
      tick: 0, tf: 1,
    }),
  );
  status.innerHTML = '<em class="fetch">starting…</em>';
  es.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.type === 'day') {
      status.innerHTML = `<em class="fetch">${m.done}/${m.total}</em>`;
    } else if (m.type === 'done') {
      es.close();
      status.innerHTML = '<em class="ok">on disk</em>';
      v.local = true;
      loadSymbols().then(() => {
        const t = activeTab();
        delete t.fresh;
        t.venue = v.venueId;
        t.symbol = v.symbol;
        t.market = v.market;
        saveTabs(TABS, PANEL);
        hideNewTab();
        S.freshTab = false;
        tabToState();
        S.autofit = true;
        closeMenus();
        paintTabs();
        loadBars();
      });
    } else if (m.type === 'error') {
      es.close();
      status.innerHTML = `<em class="none">${m.message.slice(0, 40)}</em>`;
    }
  };
  es.onerror = () => { es.close(); status.innerHTML = '<em class="none">failed</em>'; };
}

/** The new-tab page: view choice, then the instrument picker fills THIS tab. */
let pendingNewTabView = null;

/* What a view cell calls itself in the tab strip, and which views need an instrument. Both used
   to be inline ternaries at the boot site, which is why adding a view meant editing a chain. */
const VIEW_NAMES = {
  liqmap: 'Liquidation map', flows: 'Liquidations feed', book: 'DOM', watchlist: 'Watchlist',
  news: 'News', 'news:crypto': 'Crypto News', 'news:stocks': 'Stocks News',
  'news:macro': 'Macro News', 'news:world': 'World News',
};
/* A wallet room names itself after the table it is, not after the wallet: four cells all called
   "Wallet" is a tab strip that tells you nothing. */
const ROOM_NAMES = {
  positions: 'Positions', balances: 'Balances', orders: 'Open Orders', twaps: 'TWAP',
  fills: 'Fills', history: 'History', transfers: 'Transfers',
};
const INSTRUMENT_VIEWS = new Set(['book']);
/* Held so the tab record can keep the address after openNewTabPage has consumed the pending view. */
let pendingWalletView = null;

/* AN INSTRUMENT WITH NOTHING ON DISK FETCHES ITSELF.
 *
 * Three of the four rows a new watchlist seeds with have no local archive - this install carries
 * Bybit's inverse BTCUSD and a handful of Binance pairs, and everything else is a name the tickers
 * endpoint can price and the chart cannot draw. Clicking one used to open an empty chart saying
 * "no data for this day", which reads as a broken tool rather than as an archive that has not been
 * asked for yet.
 *
 * The picker has offered the fetch on demand since it was built; this is the same call from the
 * doors that have no row to print progress into, so the progress goes where the reader is already
 * looking - the empty chart itself, through S.err.
 */
function catalogueVenue(row) {
  for (const p of S.pairs) {
    for (const v of p.venues) {
      if (v.venueId === row.venue && v.symbol === row.symbol) return { v, pair: p };
    }
  }
  return null;
}

let openFetch = null;

/** True when this door has taken responsibility for the empty chart - so its caller does not also
 *  ask for bars that are certainly not there. */
function fetchIfAbsent(row) {
  if (openFetch) { openFetch.close(); openFetch = null; }
  const hit = catalogueVenue(row);
  /* No catalogue entry means this build cannot fetch it either - leave the chart's own empty
     state alone rather than promising something that will not arrive. */
  if (!hit || hit.v.local) return false;
  const { v, pair } = hit;
  const mine = () => S.symbol === v.symbol && S.venue === v.venueId;

  S.err = `${v.symbol} is not on this machine yet.`;
  schedule();

  /* ASKED, NOT ASSUMED. Thirty days of one-minute trades is minutes of downloading and a few
     hundred megabytes on disk; a list row that starts one on a single click is a side effect
     nobody consented to. The picker has always made this an explicit act on an explicit row, and
     this is the same act from a door that has no row. */
  askConfirm('Fetch this instrument',
    `${v.symbol} on ${v.venue || v.venueId} has no local history. Fetch the last 30 days now?`)
    .then((yes) => {
      if (!mine()) return;
      if (!yes) {
        S.err = `${v.symbol} is not on this machine. Data > Select Instrument can fetch it.`;
        schedule();
        return;
      }
      const es = new EventSource('/api/fetch?' + new URLSearchParams({
        venueId: v.venueId, symbol: v.symbol, days: 30,
        tick: 0, tf: 1,   // the server does the math from the venue's own tick size
      }));
      openFetch = es;
      S.err = `fetching ${v.symbol} - starting`;
      schedule();
      es.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        /* The tab may have moved on while this ran; a fetch that finishes into a chart of
           something else must not repaint it. */
        if (!mine()) { es.close(); openFetch = null; return; }
        if (m.type === 'day') {
          S.err = `fetching ${v.symbol} - ${m.done}/${m.total} days`;
          schedule();
        } else if (m.type === 'done') {
          es.close();
          openFetch = null;
          v.local = true;
          S.err = null;
          loadSymbols().then(() => {
            /* At the RIGHT EDGE of what arrived, which is not the same as "today": the archive
               ends where the backfill ended, and forcing today's date on it draws the one bar the
               live recorder has managed since. */
            setRight(null, 'fetch-done');
            commitView();
            S.autofit = true;
            loadBars();
          });
        } else if (m.type === 'error') {
          es.close();
          openFetch = null;
          S.err = `could not fetch ${v.symbol}: ${String(m.message || '').slice(0, 60)}`;
          schedule();
        }
      };
      es.onerror = () => {
        es.close();
        openFetch = null;
        if (mine()) { S.err = `could not fetch ${v.symbol}`; schedule(); }
      };
    });
  return true;
}

/* Turn this tab into a chart of one instrument. Two doors reach it - a watchlist row and a wallet
   position's coin - and both have to leave the tab in exactly the same state, which is why this is
   a function rather than a copied block. */
/* A CELL THAT WAS ONE VIEW IS NOW A PANEL.
 *
 * Bare means exactly that - one view, no chrome of its own - so the cell has no toolbar, no rail
 * and no tab strip, and the shell boots it that way again on every reload because the layout's
 * `src` still names a view.
 *
 * ONE PANEL LEFT WITHOUT A WAY BACK. Only the tab-handover path ever said this, so a cell that
 * was the liquidation map and was then simply HANDED AN INSTRUMENT stayed bare for ever: the
 * owner opened BTCUSD into it and got a chart with nothing at the top or down the left, still
 * wearing the map's mode, and no control on screen to change either - because the controls are
 * exactly what bare removes. Every door that turns a view cell into a chart has to say it.
 *
 * Idempotent and cheap: the class is usually absent and the message is then never sent. */
function unbare() {
  if (!document.body.classList.contains('bare-chart')) return;
  document.body.classList.remove('bare-chart');
  toShell({ t: 'unbare' });
}

function openInstrumentRow(row) {
  unbare();
  const t = activeTab();
  delete t.fresh;
  delete t.view;
  t.venue = row.venue;
  t.symbol = row.symbol;
  t.market = row.market;
  /* OPENING AN INSTRUMENT OPENS A CHART OF IT, not whatever chart type the tab was last wearing.
   *
   * TPO mode and liquidation mode are per-tab dress, and this path kept them: a tab left on a
   * market profile, then pointed at Apple from a row, came up as a TPO of Apple with no candles
   * on it - which reads as the instrument having no data rather than as a chart type nobody
   * chose. The two doors that DO mean profile or ladder say so explicitly through their hooks
   * (see onInstrument), so silence here means the ordinary chart. */
  t.tpoMode = false;
  t.liqMode = false;
  t.name = '';
  saveTabs(TABS, PANEL);
  hideNewTab();
  S.freshTab = false;
  tabToState();
  S.autofit = true;
  /* THE SAME MULTIPLE A NEW CHART OPENS ON, not a guessed row height. defaultTickFor keyed a
     ten-coin table off a base parsed out of the symbol - which for `xyz:TSLA` parses to "xyz" and
     lands on a cent by luck rather than by knowing anything. The instrument's own step arrives
     with its first bars and the multiplier is exact against it. */
  activeTab().tickMult = NEW_TAB_TICK_MULT;
  commitView();
  paintTabs();
  /* The bars read is skipped for an instrument with nothing on disk: it is a guaranteed 404 in the
     console and an empty chart. The toolbar is repainted by hand in that case - it is normally
     brought up to date by the load, and without this it kept naming the instrument the tab was on
     BEFORE the click while the tab strip and the chart both named the new one. */
  if (fetchIfAbsent(row)) chrome();
  else loadBars();
}

function openNewTabPage() {
  /* This tab has decided what it is - there is no chart coming, so the boot screen's job is
     done. Without this a reload landing on a view tab kept the skeleton over a finished page. */
  bootDone();
  /* An explicit door wins; otherwise the tab's own saved view - the reload path. */
  let initial = pendingNewTabView ?? activeTab().view;
  /* THE DOM DOOR ASKS (owner 20s). An explicit open of the book lands on the instrument picker -
     venue pills (Bybit / Hyperliquid / ...) plus search - with the chart's own pair only seeding
     it, never answering it. The RELOAD spelling (`book`, from the tab's own saved view) keeps
     mounting straight: that tab already chose its instrument, and a chooser in the way of a
     reload is exactly what the stepBook memo forbids. The two arrive here indistinguishable
     only because the door and the reload both say "book" - so the door says "bookPick". */
  if (initial === 'book' && pendingNewTabView === 'book') initial = 'bookPick';
  pendingNewTabView = null;
  showNewTab({
    /* The liquidation feed names the wallet that took each one; the inspector is already built,
       so clicking the address opens it here rather than sending anyone to an explorer. */
    onWallet: (addr) => { if (addr) openWallet(String(addr).trim()); },
    /* The tab strip should say what the tab shows. A fresh tab that becomes the map or the
       feed takes the view's name; stepping back to the tiles hands it back. */
    onView: (name) => {
      const t = activeTab();
      if (!t.fresh) return;
      t.name = name || 'New Tab';
      /* The choice persists WITH the tab: a tab that says Liq Map reopens ON the map after a
         reload, not on the tile page that once led there. Back hands the tab back to the tiles
         in the saved state too. */
      /* "Liq Map" is the name this tab carried before the label was spelled out. A workspace
         saved under it must still reopen on the map rather than on the chooser, so the old
         spelling is answered here forever - it costs one comparison and it is the difference
         between a saved layout surviving a rename and quietly losing a pane. */
      if (name === 'Liquidation map' || name === 'Liq Map') t.view = 'liqmap';
      else if (name === 'Flows' || name === 'Liquidations' || name === 'Liquidations feed') t.view = 'flows';
      /* A view tab that reopens on the chooser is a tab that lost the thing it was for, so the
         book remembers it is a book. The INSTRUMENT is already on the tab - the picker below
         writes it without clearing `fresh` - so a reload has everything it needs. */
      else if (name === 'Order book' || name === 'DOM') t.view = 'book';
      /* THE REMAINING VIEWS MEMORISE THEMSELVES TOO. Only the map, the feed and the book were
         named here, and a tab that opened News carried the chooser's own label with no view id
         behind it - so the phone strip fell through to the chart-tab path and painted the
         stored timeframe in front of the name: "15m News", a chart that did not exist. Every
         chooser label now lands its id, the same words the tab strip reads back. */
      else if (name === 'News') t.view = 'news';
      else if (name === 'Watchlist') t.view = 'watchlist';
      else if (name === 'Wallets') t.view = 'wallet';
      else if (name === 'TPO Flow') t.view = 'tpoflow';
      /* A profile tab that has not chosen an instrument yet reopens on the step that asks for
         one, rather than on the chooser page - the same contract the book keeps. Once it has an
         instrument it is a chart tab carrying tpoMode, and there is no view left to remember. */
      else if (name === 'TPO Flow') t.view = 'tpoflow';
      else if (name === 'Watchlist') t.view = 'watchlist';
      /* The wire, and the wire narrowed to one category. A tab that says Crypto News reopens on
         crypto news rather than on the whole feed, the same way a Liq Map tab reopens on the map:
         the category is part of what the tab IS, not a filter someone has to set again. */
      else if (name === 'News') t.view = 'news';
      else if (/^(Crypto|Stocks|Macro|World) News$/.test(name)) t.view = `news:${name.split(' ')[0].toLowerCase()}`;
      /* The tracker remembers WHICH wallet: a tab that says Wallet and reopens on a chooser is a
         tab that lost the thing it was for. */
      else if (name === 'Wallet' || name === 'Wallets') t.view = pendingWalletView || t.view;
      else delete t.view;
      saveTabs(TABS, PANEL);
      paintTabs();
    },
    onClose: () => { hideNewTab(); chromeApi.action('closeTab'); },

    /* THE VIEW'S OWN HEADER IS THE HANDLE THAT MOVES ITS PANEL.
     *
     * A view placed in the grid boots BARE - no tab strip - so there was nothing to grab: the
     * only way to move a liquidation feed was to close it and add it again somewhere else, which
     * threw away everything it had collected. The header starts the same drag a tab does, with
     * the same payload, so it lands on the same drop zones; a bare cell holds exactly one tab, so
     * the shell reads it as a MOVE and carries the pane across without reloading it. */
    onHandleDrag: (e) => tabDragOut(TABS.active, e),
    onHandleDragEnd: (e) => tabDragEnd(TABS.active, e),

    /* THE LADDER'S OWN CONTRACT, handed to whichever surface wants one. Identical to what the
       docked column and the floating window are given, because it is the same ladder. */
    bookApi: () => ({
      symbol: () => S.symbol,
      venue: () => S.venue,
      tick: () => exchangeTick(),
      get: (path) => cfg(path),
      set: (path, value) => { setV(S.settings, path, value); saveSettings(S.settings); },
      time: (ts) => `${TF.hhmm(tz(), ts)}:${String(Math.floor(ts / 1000) % 60).padStart(2, '0')}`,
      /* The row size is a PRICE, so it prints with the unit prices are quoted in here. */
      quote: () => quoteUnit(),
      /* Which size convention this contract uses - inverse quotes in USD, linear in the coin. */
      market: () => S.market,
      /* The menu's last row is a door to the full settings page for this group. */
      openSettings: (g) => openAnySettings(g),
      colors: () => ({ buy: cfg('colors.buy'), sell: cfg('colors.sell') }),
      setColors: (buy, sell) => setMarketColors(buy, sell),
    }),

    /* Pick an instrument FOR A VIEW rather than for a chart. The chart's own landing clears the
       tab's fresh flag and calls loadBars, which is exactly right for a chart and exactly wrong
       for a book: the tab would stop being a view mid-pick and a day of bars would be fetched to
       be thrown away. This writes the instrument and leaves the tab a view. */
    onInstrumentForView: async (view, hooks) => {
      if (!S.pairs.length) await loadCatalogue();
      openInstrumentPicker(S.pairs, null, {
        onCancel: hooks && hooks.onCancel,
        onPick(row) {
          const t = activeTab();
          t.venue = row.venue;
          t.symbol = row.symbol;
          t.market = row.market;
          t.view = view;
          /* The tab says what it shows, the way a chart tab does - "BTCUSD Bybit", the same
             words venueLabel writes on a chart tab, not a category name. A strip of DOM tabs
             each labelled "DOM" would be a strip you cannot tell apart. */
          t.name = `${row.symbol} ${venueLabel(row.venue)}`;
          saveTabs(TABS, PANEL);
          S.venue = row.venue;
          S.symbol = row.symbol;
          S.market = row.market;
          paintTabs();
          if (hooks && hooks.onPicked) hooks.onPicked(row);
        },
        onFetch: instrumentFetch,
      });
    },

    /* The watchlist adds rows through the same picker and opens them through the same door the
       liquidation feed uses - one instrument-choosing surface in the app, not three. */
    onPickInstrument: async (cb) => {
      if (!S.pairs.length) await loadCatalogue();
      openInstrumentPicker(S.pairs, null, { onPick: (row) => cb(row), onFetch: instrumentFetch });
    },
    /* THE COIN FROM A WALLET'S POSITION, opened as a chart.
     *
     * The picker rather than a guess: this account is on Hyperliquid, the chart wants an
     * instrument, and which venue's BTC someone means is not something to decide for them - the
     * install carries Bybit's inverse, Bybit's linear, Binance's two and Hyperliquid's perp for
     * the same coin. So the search opens holding the coin and the choice stays theirs, one click
     * away instead of a name to retype. */
    onCoinPick: async (coin) => {
      if (!S.pairs.length) await loadCatalogue();
      openInstrumentPicker(S.pairs, null, {
        query: String(coin || ''),
        onPick: (row) => openInstrumentRow(row),
        onFetch: instrumentFetch,
      });
    },

    onOpenInstrument: (row) => openInstrumentRow(row),

    /* Same instrument, a tab of its own - the watchlist stays where it is. A new tab is pushed
       first and made active, so the row lands on a tab that has nothing to lose rather than
       overwriting the one the list is standing on. */
    onOpenInstrumentTab: (row) => {
      /* Cloned for its instrument and its period, NOT for its chart type: a new tab opened while
         the panel is on a market profile or a liquidation ladder is an ordinary chart of the
         instrument that was asked for. */
      TABS.tabs.push({ ...activeTab(), name: '', fresh: true, tpoMode: false, liqMode: false, view: undefined });
      TABS.active = TABS.tabs.length - 1;
      saveTabs(TABS, PANEL);
      openInstrumentRow(row);
    },

    onInstrument: async (hooks) => {
      if (!S.pairs.length) await loadCatalogue();
      openInstrumentPicker(S.pairs, null, {
        /* The liquidation map is Hyperliquid's map - the ladder is built from its liquidation
           data, so a row from any other venue opened a chart dressed as a map with nothing on
           it. The picker narrows to the venue that actually works there (owner: "only
           hyperliquid works... why not remove those"). */
        venues: hooks && hooks.liqMode ? ['hyperliquid'] : undefined,
        onCancel: hooks && hooks.onCancel,
        onPick(row) {
          unbare();
          const t = activeTab();
          delete t.fresh;
          delete t.view;          // it is a chart from here on, whichever row opened the page
          t.venue = row.venue;
          t.symbol = row.symbol;
          t.market = row.market;
          /* THE MARKET-PROFILE DOOR OPENS A CHART, and says so on the tab.
           *
           * `tpoMode` is the per-tab half of tpo.chartMode - the reference's TPO chart type -
           * so the tab is dressed for profiles the moment it loads and every other tab in the
           * panel keeps its own dress. The period comes with it: a profile tab on a one-minute
           * window is forty minutes of history, which is not a session. */
          const tpo = !!(hooks && hooks.tpoMode);
          t.tpoMode = tpo;
          /* AND THE LIQUIDATION DOOR OPENS A CHART, the same way. Its period comes with it for
             the same reason a profile tab's does: a ladder on a fifteen-minute window is half a
             day of price under a fortnight of positions. */
          const liq = !!(hooks && hooks.liqMode);
          t.liqMode = liq;
          t.name = tpo ? `TPO ${row.symbol}` : liq ? `Liq ${row.symbol}` : '';
          if (tpo) t.timeframe = TPO_MODE_TF;
          if (liq) t.timeframe = LIQ_MODE_TF;
          saveTabs(TABS, PANEL);
          hideNewTab();
          S.freshTab = false;
          tabToState();
          S.autofit = true;
          activeTab().tickMult = NEW_TAB_TICK_MULT;   // see openInstrumentRow
          commitView();
          paintTabs();
          loadBars();
        },
        onFetch: instrumentFetch,
      });
    },
  }, initial);
}

/** Switch the ACTIVE chart to another instrument - the toolbar picker's own routine. */
function switchInstrument(row) {
  S.windowBack = 0; // the grown window belonged to the previous instrument
  S.historyDone = false;
  S.venue = row.venue;
  S.symbol = row.symbol;
  S.market = row.market;
  S.date = todayUtc();
  S.followNow = true;
  S.autofit = true;
  S.finestTick = 0;
  /* A new instrument steps by its own amount - a cent, a thousandth, a tenth of a dollar - so the
     old one's is dropped rather than carried across. The next response names it. */
  S.exchangeTick = 0;
  activeTab().tickMult = NEW_TAB_TICK_MULT;   // see openInstrumentRow
  commitView();
  loadBars();
}

/* THE WHEEL DOOR, 20q: EVERY DRAG IS THE WHEEL (owner: "i cant scroll it easily, its hard to
 * engage it, i have to click it first to pop up menu and then can scroll" - and the bar still
 * slid left to right, which he had banned in 20b). The 19q door elected a direction: a drag
 * whose first 6px leaned sideways was handed to the bar's own scroll, so a thumb that was not
 * perfectly vertical got the slide instead of the wheel, and the tap that followed opened the
 * sticky menu - the two-step he hated. Now the door claims ANY drag past 6px, whichever way it
 * leans: the wheel is born mid-gesture, the forwarded finger spins it, and `touch-action: none`
 * on the chips (mobile.css) means no ancestor ever reads the same touch as a row scroll. The
 * vertical travel drives the drum, as every picker does. A tap still opens the sticky wheel;
 * a scroll-born one is transient - when the finger lifts and the drum rests, it closes itself. */
const phoneWheelDoor = (node, open, clickNode) => {
  node.addEventListener('click', (e) => {
    if (!PHONE || isWheelOpen()) return;
    /* A TAP OPENS; THE +/- BUTTONS STEP. The original guard demanded the tap land on the value
       input itself - but at rest the chip hosts the mini rest drum, whose rung replaced the
       input as the visible (and hit-tested) surface, so every tap on the tick chip read as
       "not the value" and the menu never opened (20q: "i have to click it first" - and then
       only sometimes). The only targets that must NOT open the wheel are the stepper's own
       +/- buttons; a tap anywhere else on the chip - the input, the rest rung, the plate - is
       a request for the wheel. */
    if (clickNode) {
      const tiny = e.target instanceof Element ? e.target.closest('.ctl.tiny') : null;
      if (tiny && clickNode.contains(tiny)) return;
    }
    open();
  });
  node.addEventListener('pointerdown', (e) => {
    if (!PHONE || e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let started = false;
    let lastY = startY;
    /* 20q, THE SLOW OPEN: the pair wheel cannot mount until the catalogue is fetched, so the
       first drag on a fresh profile used to fire its whole scrub into a wheel that was not on
       the page yet - nothing spun, nothing changed ("hard to engage"). The door now buffers
       every forwarded move and feeds the whole run the moment the glass is up; on an open
       wheel it feeds live as before. */
    const buf = [];
    let opened = false;
    let done = false;
    const feedOpen = () => {
      if (opened || !isWheelOpen()) return;
      opened = true;
      wheelForward('pointerdown', startY);
      for (const y of buf) wheelForward('pointermove', y);
      if (done) wheelForward('pointerup', lastY);
    };
    const awaitGlass = () => {
      const t0 = Date.now();
      (function poll() {
        if (opened) return;
        feedOpen();
        if (!opened && Date.now() - t0 < 3000) setTimeout(poll, 60);
      })();
    };
    if (isWheelOpen()) {   /* pressing an open wheel's chip: the drag forwards from the press */
      started = true;
      opened = true;
      wheelForward('pointerdown', startY);
    }
    /* THE TOUCH MOUTH. Chrome stops sending a touch's moves once its scroll machine claims it -
       so this listener is {passive:false} and starts preventDefaulting from the first 6px of
       travel, whatever the direction - a drag on a wheel chip is the wheel's, never the bar's
       (touch-action: none in mobile.css keeps every ancestor from reading it as a row scroll). */
    const onTouchMove = (ev) => {
      const t = ev.touches[0];
      if (!t) return;
      lastY = t.clientY;
      if (!started) {
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        started = true;
        open(true);   /* scroll-born: transient - it closes itself when the finger lifts */
        awaitGlass();
      }
      if (ev.cancelable) ev.preventDefault();
      if (!opened) { buf.push(t.clientY); if (buf.length > 240) buf.shift(); }
      wheelForward('pointermove', t.clientY);
    };
    const onTouchEnd = () => {
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', onTouchEnd);
      done = true;
      if (started) { feedOpen(); wheelForward('pointerup', lastY); }
    };
    node.addEventListener('touchmove', onTouchMove, { passive: false });
    node.addEventListener('touchend', onTouchEnd);
    node.addEventListener('touchcancel', onTouchEnd);
    /* THE POINTER MOUTH (mouse and pen - the touch mouth never fires for them). Any travel
       elects, as the touch mouth does. */
    const mv = (ev) => {
      if (ev.pointerType === 'touch') return;
      if (!started) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        started = true;
        open(true);   /* scroll-born: transient - it closes itself when the finger lifts */
        awaitGlass();
      }
      lastY = ev.clientY;
      if (!opened) { buf.push(ev.clientY); if (buf.length > 240) buf.shift(); }
      wheelForward('pointermove', ev.clientY);
    };
    const up = (ev) => {
      node.removeEventListener('pointermove', mv);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', up);
      done = true;
      if (started && ev.pointerType !== 'touch') { feedOpen(); wheelForward('pointerup', ev.clientY); }
    };
    node.addEventListener('pointermove', mv);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
  });
};

/* THE PAIR WHEEL'S MARKS. Each rung of the BIG pair wheel wears the asset's logo on its left -
   the same art the instrument picker uses (lib/logo-cache.js): initials in a box until the art
   exists, then the disc. The art is asked for as a LIST for the rows on show (the window is
   seven rows; the catalogue is thousands), a mark that lands a moment later is repainted by the
   wheel's own poll and by the page-wide onArt ping, and the poll stops when the wheel closes. */
const paintWheelMarks = (root) => {
  for (const mark of root.querySelectorAll('.ip-mark:not(.art)')) {
    const base = mark.dataset.base;
    if (!base || !hasArt(base)) continue;
    const img = document.createElement('img');
    img.className = 'ip-logo';
    img.src = artUrl(base);
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.addEventListener('error', () => { mark.classList.remove('art'); img.remove(); forgetArt(base); }, { once: true });
    mark.classList.add('art');
    mark.appendChild(img);
  }
};
const wheelMarks = (root, rows) => {
  if (!PHONE || !root) return () => {};
  let tries = 0;
  const off = onArt(() => paintWheelMarks(root));
  const tick = () => {
    if (!root.isConnected || tries++ > 10) { clearInterval(t); off(); return; }
    const bases = [...new Set([...root.querySelectorAll('.ip-mark')]
      .filter((m) => m.parentElement.style.display !== 'none' && !hasArt(m.dataset.base))
      .map((m) => m.dataset.base))];
    if (bases.length) { wantArt(bases.slice(0, 60)); retryArt(bases); }
    paintWheelMarks(root);
  };
  tick();
  const t = setInterval(tick, 1200);
  return () => { clearInterval(t); off(); };
};
const pairMark = (sym, rows) => {
  const row = rows.find((r) => r.symbol === sym);
  const shown = row?.display || sym;
  /* The art is filed under the COIN (the picker's `pair.base` rule), not the whole ticker -
     BTCUSD's mark is bitcoin's disc. A dex market keeps its namespaced id, same as the picker. */
  const base = String(row?.base || shown).toUpperCase();
  const mark = document.createElement('span');
  mark.className = 'ip-mark';
  mark.dataset.base = row?.dex ? sym.toUpperCase() : base;
  const ini = document.createElement('span');
  ini.className = 'ip-initials';
  ini.textContent = assetOf(shown).slice(0, 2);
  /* The no-art monogram, same rule as the picker: a hue derived from the key, so an asset is
     the same colour everywhere it is drawn. */
  const hue = hueOf(mark.dataset.base);
  ini.style.background = `linear-gradient(135deg, hsl(${hue} 60% 46%), hsl(${(hue + 36) % 360} 60% 30%))`;
  ini.style.color = '#fff';
  ini.style.border = 'none';
  mark.appendChild(ini);
  return mark;
};

/* THE WHEEL AT REST, BACK IN THE TAB (owner's 19s ask: "the scroll wheels arent showing by
 * default in the lower tab like the old one" - the 19o removal took the preview away entirely,
 * and the pre-19o preview's sin was RISING ABOVE the tab). Each of the period and tick chips
 * carries a small always-on drum again: three rungs of the same list the big wheel spins, drawn
 * in the chip's own rect and CLIPPED to it - nothing leaves the lower tab this time. It stands
 * down while its wheel is open (the panel owns the value then) and on any view page, so no drum
 * floats over the watchlist (19l). */
var REST_THETA = 0.32;   /* rad per rung - the wheel's own turn rate (var: hoisted, because
                            chrome() can run while this part of the module is still evaluating) */
var REST_R = 47;         /* barrel radius, the wheel panel's own curve */
function restDrumEnsure(key, host) {
  restDrumsSync.map ||= {};
  let d = restDrumsSync.map[key];
  if (d) { d.host = host; return d; }
  const box = document.createElement('div');
  box.className = 'wp-rest';
  const slots = [];
  for (let k = 0; k < 3; k++) { const s = document.createElement('span'); box.appendChild(s); slots.push(s); }
  document.body.appendChild(box);
  return (restDrumsSync.map[key] = { box, slots, host, values: [], cur: null, on: false });
}
function restDrumPaint(d, values, cur, pos) {
  const r = d.host.getBoundingClientRect();
  if (!r.width) return restDrumOff(d);
  d.box.style.display = '';
  d.host.classList.add('wp-rest-host');
  const N = values.length;
  /* THE SMOOTH FOLLOW (owner 19y: the low tab scrolled "instant", rung to rung). With a
     continuous drum position the mini paints BETWEEN rungs: slot k sits (k-1-frac) turns out,
     the same arc the panel draws, so the two drums move as one wheel. */
  const base = pos == null ? null : Math.round(pos);
  const idx = pos == null ? Math.max(0, values.indexOf(cur))
    : ((Math.round(pos) % N) + N) % N;
  const at = (i) => values[((i % N) + N) % N];   /* the drum loops - the preview shows the wrap */
  const w = Math.max(Math.round(r.width), 56);
  const H = Math.round(r.height);                /* the chip's own rect is the whole window */
  d.box.style.left = `${Math.round(r.left + r.width / 2 - w / 2)}px`;
  d.box.style.top = `${Math.round(r.top)}px`;
  d.box.style.width = `${w}px`;
  d.box.style.height = `${H}px`;
  const centre = Math.round(H / 2) - 6;
  for (let k = 0; k < 3; k++) {
    const rel = k - 1;
    const ang = (pos == null ? rel : rel - (pos - base)) * REST_THETA;
    const c = Math.cos(ang);
    const off = REST_R * Math.sin(ang);
    const s = d.slots[k];
    const txt = at(idx + rel);
    if (s.textContent !== txt) s.textContent = txt;
    s.classList.toggle('c', k === 1);
    s.style.top = `${centre}px`;
    s.style.transform = 'translateY(' + off.toFixed(2) + 'px)'
      + ' rotateX(' + (-ang * 57.29578).toFixed(2) + 'deg)'
      + ' scale(' + (1 - Math.min(0.3, Math.abs(ang) * 0.2)).toFixed(3) + ')';
    s.style.opacity = (k === 1 ? 1 : c * c * c * 0.42).toFixed(3);
  }
}
function restDrumOff(d) {
  d.box.style.display = 'none';
  d.host.classList.remove('wp-rest-host');
}
/* ONE WHEEL, TWO PIECES OF GLASS, SMOOTHLY: the open panel hands its continuous position to
 * the mini every animation frame (the drum's onFrame), so the lower tab tracks the spin
 * rung-for-rung AND fraction-for-fraction. Keyed so the poll stands aside while a frame
 * driver owns the drum - a 250ms discrete repaint mid-coast is the "instant scroll". */
function restDrumLive(key, host, values, pos) {
  if (!PHONE || !host || !values.length) return;
  const d = restDrumEnsure(key, host);
  (restDrumsSync.frames ||= {})[key] = true;
  restDrumPaint(d, values, values[((Math.round(pos) % values.length) + values.length) % values.length], pos);
}
function restDrumsSync() {
  if (!PHONE || !document.documentElement.hasAttribute('data-mobile')) return;
  if (!restDrumsSync.wired) {
    restDrumsSync.wired = true;
    window.addEventListener('resize', () => restDrumsSync());
    /* THE WATCHLIST IS A VIEW-PAGE: a drum pinned to the bar would float over it (19l) */
    setInterval(() => restDrumsSync(), 250);
  }
  const viewUp = document.body.classList.contains('view-page');
  const frames = restDrumsSync.frames || {};
  /* A MODAL SHEET OWNS THE SCREEN (19x): the settings sheets, the hub and the picker sit above
   * the bar, and a drum pinned to the bar bleeding through them is the 19l defect in a new
   * costume - his settings screenshot had the period wheel's rungs printed over the footer. */
  const modalUp = !!document.querySelector('.win.sheet, .ahub-sheet, .ips-sheet');
  /* THE DRUM FOLLOWS THE SPIN (owner 19t: "it only shows the big menu in the center of the
   * screen, but not the lower tab"): while a wheel is open its chip's drum STAYS up and wears
   * the wheel's live centre - the low tab tracks the big wheel rung for rung. Only a view page
   * still clears the bar (19l). */
  const live = restDrumsSync.live;
  const specs = [];
  if (!viewUp && !modalUp && !frames.tf && cfg('chart.barType') === 'Time') {
    specs.push(['tf', $('tfBtn'), TF_WHEEL, live?.key === 'tf' ? live.value : cfg('chart.timeframe')]);
  }
  if (!viewUp && !modalUp && !frames.tick) {
    const cur = tickMult();
    const rungs = [...new Set([...tickMults(), cur])].sort((a, b) => a - b);
    const host = $('tickVal')?.closest('.stepper') ?? $('tickVal');
    if (host) specs.push(['tick', host, rungs.map(String), live?.key === 'tick' ? live.value : String(cur)]);
  }
  /* THE PAIRS DRUM STANDS ON ITS OWN GATE (owner 20b: "when I scroll on the tick wheel, the pairs
   * wheel disappears ... but not the time frame"). It was nested INSIDE the tick gate, so the tick
   * wheel's open frames - frames.tick stays set until the wheel closes - hid the pairs drum for
   * the whole life of the tick wheel. The period drum never vanished because its gate was its own;
   * the pairs drum now reads exactly the same three facts on its own line, frames.sym included,
   * so its own wheel still owns it while it spins. */
  if (!viewUp && !modalUp && !frames.sym) {
    /* THE PAIRS CHIP ALWAYS PREVIEWS (owner 20d: "I can't preview the pairs scroll - only says
     * BTCUSD"). Two gates used to hide it: the drum wanted the CURRENT symbol to be on the saved
     * list, and the list itself needed the catalogue to resolve. Now the current symbol is
     * appended when it is off-list (the centre always wears the pair you are on), and an
     * unloaded catalogue synthesizes preview rows from the favourite keys (see savedPairRows).
     * Only a phone with no saved pairs at all keeps the bare name - there is nothing to show. */
    const syms = savedPairRows().map((r) => r.symbol);
    const symHost = $('symBtn');
    if (S.symbol && !syms.includes(S.symbol)) syms.push(S.symbol);
    if (symHost && syms.length) {
      specs.push(['sym', symHost, syms, live?.key === 'sym' ? live.value : S.symbol]);
    }
  }
  for (const [key, host, values, cur] of specs) {
    if (!host) continue;
    restDrumPaint(restDrumEnsure(key, host), values, cur);
  }
  /* drums whose chip stood down this pass hide with it - a frame-driven drum is not
     "stood down", it is merely owned by the animation loop this pass */
  for (const [key, d] of Object.entries(restDrumsSync.map || {})) {
    if (!specs.some(([k]) => k === key) && !frames[key]) restDrumOff(d);
  }
}

/* THE WATCHLIST IS THE DRUM'S LIST: only the pairs SAVED in the instrument menu ride it, in
 * saved order, across venues. One implementation - the wheel, the chip's rest drum and the
 * "is the current symbol even on this drum" checks all read the same rows. */
function savedPairRows() {
  let favs = [];
  try { favs = JSON.parse(localStorage.getItem('orderflow.favourites.v1') || '[]'); } catch { /* none saved yet */ }
  const byKey = new Map();
  for (const pair of S.pairs || []) {
    for (const v of pair.venues || []) byKey.set(`${v.venueId}:${v.symbol}`, { ...v, base: pair.base });
  }
  const rows = [];
  const seen = new Set();
  for (const key of Array.isArray(favs) ? favs : []) {
    const row = byKey.get(key);
    if (row) {
      if (seen.has(row.symbol)) continue;
      seen.add(row.symbol);
      rows.push(row);
    } else if (!byKey.size && key.includes(':')) {
      /* 20d, THE PREVIEW NEVER WAITS FOR THE CATALOGUE (owner: the pairs drum would not show -
       * "only says BTCUSD"). Resolving a favourite needs the 1.3MB catalogue; before it lands
       * (or whenever it fails) every key went unresolved, the drum went empty and the chip fell
       * back to its bare name. The key itself names the venue and the symbol, so an unloaded
       * catalogue synthesizes preview rows from the keys - enough to spin and preview; real
       * switching still uses the resolved rows once the catalogue arrives. A favourite that is
       * unresolved WHILE the catalogue is loaded stays skipped: that one is genuinely delisted. */
      const cut = key.indexOf(':');
      const symbol = key.slice(cut + 1);
      if (cut > 0 && symbol && !seen.has(symbol)) {
        seen.add(symbol);
        rows.push({ venueId: key.slice(0, cut), venue: key.slice(0, cut), symbol, base: symbol, synthetic: true });
      }
    }
  }
  return rows;
}

function openPhoneSymbolWheel(transient) {
  if (isWheelOpen()) return;
  /* THE BAR DOES NOT BREATHE (owner 20b: spinning the pair wheel "makes the time frame and tick
     move to the right"). The drum's live centre writes the FULL symbol into the chip - BTC one
     rung, ETHUSD the next - and every width change reflowed the whole row sideways. The chip is
     pinned at its settled width for the life of the wheel, clipping a longer name as it passes
     centre, and released when the wheel closes. */
  const btn = $('symBtn');
  if (btn) {
    btn.style.width = `${btn.offsetWidth}px`;
    btn.style.overflow = 'hidden';
  }
  /* THE FOOTER DOOR IS GONE (owner 19y: "remove where it says all instruments") - the drum is
     the whole menu, bare like the other two. The full catalogue keeps its doors: the watchlist
     view's "All instruments" and the desktop picker. */
  const rows = savedPairRows();
  /* EMPTY DRUM: one dim rung that names the fix, with BLANK fillers around it (21a: the drum
     loops its values, so a one-value list repeated itself four times down the panel - four
     floating copies of the same sentence read as a render bug, not a hint). The blanks are
     real rungs to the loop maths and no-ops to settle - coasting lands on one and nothing
     happens - but the eye now meets the sentence once, centred, the way the spec wrote it. */
  const values = rows.length ? rows.map((r) => r.symbol) : ['No saved pairs yet', '', '', '', ''];
  /* 20d, OPEN ON WHAT YOU ARE ON: a pair that is not in the saved list still rides the drum as
     its last rung, so the wheel opens centred on the chart you came from instead of jumping to
     the first favourite. Settling on it is a no-op - there is no row to switch to. */
  if (rows.length && S.symbol && !values.includes(S.symbol)) values.push(S.symbol);
  openWheelPicker({
    values,
    value: rows.length ? S.symbol : 'No saved pairs yet',
    /* The pair's logo on the left of each rung - picker art, picker marks, drum-sized. The hint
       rung only dims down: it is a sentence, not a symbol. */
    decorate: rows.length
      ? (item, sym) => item.prepend(pairMark(sym, rows))
      : (item) => item.classList.add('wp-hint'),
    transient: !!transient,
    onClose: () => {
      restDrumsSync.live = null; restDrumsSync.frames = {}; restDrumsSync(); stopMarks();
      if (btn) { btn.style.width = ''; btn.style.overflow = ''; }
    },
    onFrame: (pos) => { if (rows.length) restDrumLive('sym', $('symBtn'), values, pos); },
    onSync: (sym) => {
      /* The hint and the blank fillers never paint the chip - and the mini rest drum keeps
         wearing the pair you are on (21a), not the sentence, not a blank. */
      if (!rows.some((r) => r.symbol === sym)) { restDrumsSync.live = { key: 'sym', value: S.symbol }; return; }
      restDrumsSync.live = { key: 'sym', value: sym };
      /* the chip wears the drum's centre live - the whole name in the strong half, the dim
         settlement half empty until the real switch repaints it */
      const btn = $('symBtn');
      const base = btn?.querySelector('.tk-base');
      const quote = btn?.querySelector('.tk-quote');
      if (base) base.textContent = sym;
      if (quote) quote.textContent = '';
    },
    onSettle: (sym) => {
      if (sym === S.symbol) return;
      const row = rows.find((r) => r.symbol === sym);
      if (row) switchInstrument(row);
    },
  });
  /* The panel is in the document now - the mark poll can find its rows. */
  const stopMarks = rows.length ? wheelMarks(document.querySelector('.wp-back'), rows) : () => {};
}
/* The catalogue warms on the press so the tap-open is synchronous. */
$('symBtn').addEventListener('pointerdown', () => { if (!S.pairs.length) loadCatalogue(); });
phoneWheelDoor($('symBtn'), (born) => { if (!S.pairs.length) loadCatalogue().then(() => openPhoneSymbolWheel(born)); else openPhoneSymbolWheel(born); });

$('symBtn').addEventListener('click', async () => {
  if (PHONE) return;   // the press on the chip already opened the wheel - see phoneOpenOnPress
  if (!S.pairs.length) await loadCatalogue();
  openInstrumentPicker(S.pairs, { venue: S.venue, symbol: S.symbol, market: S.market }, {
    onPick: switchInstrument,
    onFetch: instrumentFetch,
  });
});

/* A coin named in a wallet window becomes the chart on click. The row is looked up in the
   real catalogue rather than guessed at: Hyperliquid core perps are their coin name verbatim
   and HIP-3 assets are dex:TICKER, so a position's own string is already the symbol - and a
   zero-volume asset is deliberately unlisted, which deserves a straight answer, not a blank
   chart. A wallet window can float over a VIEW tab too; then the click claims the tab the way
   the picker would, instead of retuning a chart nobody can see. */
registerChartOpener(async (coin) => {
  if (!S.pairs.length) await loadCatalogue();
  /* S.pairs is PAIRS with nested venue rows, not flat listings - the picker flattens on its
     own; here the walk is explicit. Exact symbol first, case-blind second. */
  let row = null;
  const up = String(coin).toUpperCase();
  for (const pair of S.pairs) {
    for (const v of pair.venues || []) {
      if (v.venue !== 'hyperliquid') continue;
      if (v.symbol === coin) { row = v; break; }
      if (!row && v.symbol.toUpperCase() === up) row = v;
    }
    if (row && row.symbol === coin) break;
  }
  if (!row) {
    notice('No chart for ' + coin,
      'Hyperliquid lists no tradeable market for it right now - assets with zero volume are not served.');
    return;
  }
  if (S.freshTab) {
    const t = activeTab();
    delete t.fresh;
    delete t.view;
    t.venue = row.venue;
    t.symbol = row.symbol;
    t.market = row.market;
    t.name = '';
    saveTabs(TABS, PANEL);
    hideNewTab();
    S.freshTab = false;
    tabToState();
    S.autofit = true;
    /* THE SAME MULTIPLE A NEW CHART OPENS ON, not a guessed row height. defaultTickFor keyed a
       ten-coin table off a base parsed out of the symbol, which for `xyz:TSLA` parses to "xyz"
       and falls to a cent by luck rather than by knowing anything. The instrument's own step
       arrives with its first bars and the multiplier is exact against it. */
    activeTab().tickMult = NEW_TAB_TICK_MULT;
    commitView();
    paintTabs();
    loadBars();
    return;
  }
  switchInstrument(row);
});

/** A sane starting tick for an unknown pair: roughly 1/5000 of price, rounded to a nice step. */

$('venueBtn').addEventListener('click', () => $('symBtn').click());

/* THE CARET OPENS THE PHONE'S OWN PERIOD SHEET on a phone.
 *
 * It opened the desktop Select Period window, which is three sub-forty-point columns of Look
 * Back / Type / Period plus a session picker, a timezone picker and two disabled trade filters,
 * rendered into a 390pt sheet. The phone sheet - the one the hub's Period tile already opens - is
 * the same decision as rows of thumb-sized chips, and it was one door away from the control
 * everybody actually presses. Two doors to the same question, one of them unusable, is the
 * navigation complaint in miniature. */
$('tfBtn').addEventListener('click', () => { if (!PHONE) api.action('period'); });
/* The period wheel opens on the SCROLL and lives only while the gesture does - see phoneWheelDoor.
   The chip itself is the wheel's second surface: its label runs in sync, and a drag on it spins. */
phoneWheelDoor($('tfBtn'), openPhonePeriod);

/* THE PAGE IS STATIONARY (the second lock - the first is the viewport meta). Safari lets a
 * two-finger pinch zoom any document past what the meta forbids, and a zoomed sheet is a
 * broken sheet: the picker's tabs ran off the right edge and the rows stopped meeting the
 * margins. gesturestart / gesturechange ARE Safari's page-zoom gesture, so refusing them is
 * the lock that always holds. Android needs no more than the meta; a desktop wheel-zoom never
 * reaches this branch (PHONE). */
if (PHONE) {
  for (const ev of ['gesturestart', 'gesturechange']) {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  }
}

/* The favourite timeframes, inline. Fixed set rather than user-curated for now: these six cover
 * what footprint traders actually run, and a curation UI is not worth its weight until someone
 * asks for a seventh. */
const TF_QUICK = ['1m', '5m', '15m', '1h', '4h', '1d'];

/* The wheel's rungs: the phone period grid's full ladder, flattened. A drum holds any number of
   rungs without crowding, so the wheel keeps every one the grid had. */
const TF_WHEEL = ['1s', '5s', '15s', '30s', '1m', '2m', '3m', '5m', '10m', '15m', '30m', '45m',
  '1h', '2h', '3h', '4h', '6h', '12h', '1d', '1w', '1M'];

/* The wheel SPEAKS THE REFERENCE'S WORDS: the drum rows read "5 minutes", not "5m" - the same
   sentence the reference's own phone interval picker shows. The values stay the compact tokens
   everywhere else (settings, tabs, the toolbar); only the drum row spells them out. */
const TF_UNIT_WORD = { s: 'second', m: 'minute', h: 'hour', d: 'day', w: 'week', M: 'month' };
const tfWord = (tf) => {
  const m = /^(\d+)([smhdwM])$/.exec(tf);
  if (!m) return tf;
  const word = TF_UNIT_WORD[m[2]];
  return `${m[1]} ${word}${Number(m[1]) === 1 ? '' : 's'}`;
};

function paintTfQuick() {
  const host = $('tfQuick');
  if (!host) return;
  host.innerHTML = '';
  const isTime = cfg('chart.barType') === 'Time';
  for (const label of TF_QUICK) {
    const b = document.createElement('button');
    b.className = 'ctl tfq' + (isTime && cfg('chart.timeframe') === label ? ' on' : '');
    b.textContent = label;
    b.addEventListener('click', () => {
      // picking a timeframe IS picking time bars; leaving a range mode on would ignore the click
      setV(S.settings, 'chart.barType', 'Time');
      setV(S.settings, 'chart.timeframe', label);
      commitView();
      S.autofit = true;
      loadBars();
      paintTfQuick();
    });
    host.appendChild(b);
  }
}
paintTfQuick();

if ($('replayTopBtn')) {
  $('replayTopBtn').addEventListener('click', () => {
    if (Replay.isOn()) api.action('replayExit');
    else {
      // from the toolbar there is no clicked bar: start at the visible left edge, since the point
      // of pressing Replay cold is to watch the window you are looking at happen again
      const view = slice(S.vp, S.bars);
      Replay.start(Math.max(1, view.from + 1), () => { chrome(); schedule(); }, S.bars.length);
      S.autofit = true;
      schedule();
    }
  });
}

/* 1-2-5 ladder across decades: ... 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50 ... */
/* Tick is a MULTIPLIER of the instrument's own price increment, not a price.
 *
 * The reference tool writes it "Tick * 20", meaning each cluster row spans 20 exchange ticks. On
 * Bybit BTCUSD the exchange tick is 0.1, so Tick * 10 is a 1.00 row and Tick * 20 is a 2.00 row.
 * Treating the control as an absolute dollar amount - which this did - made every row ten times
 * too tall and every number in it the wrong aggregate.
 *
 * The multipliers offered are the ones that divide evenly into round prices; a row height of
 * 0.3 buckets nothing anybody looks for. */
/* The offered multipliers have to be ones the STORED grid can actually produce.
 *
 * With a 1.00 base grid and a 0.1 exchange tick, only multiples of 10 are representable: x25 wants
 * a 2.50 row, the grid rounds it to 3.00, and the readout comes back as x30. Stepping down from
 * x30 then asked for x25 again, which became x30 again - a loop that made x20 unreachable no
 * matter how many times the button was pressed. So the rungs are generated from the grid rather
 * than hardcoded, and every rung is exact. */
const NICE = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200];

function tickMults() {
  /* THE LADDER STARTS AT THE EXCHANGE TICK, not at the stored grid.
   *
   * It used to be generated as multiples of the finest BACKFILLED grid, which on BTCUSD is a
   * dollar - so the lowest rung the stepper would offer was x10 and a real 0.1 footprint was
   * unreachable, on an instrument whose actual tick is 0.1. The journal holds raw prints and the
   * server folds any row height from it for the days it covers, so the fine rungs are real; a
   * window that reaches past the recording comes back clamped and SAYS so, which is the honest
   * trade for being able to read the tape at its own resolution.
   *
   * ABOVE THE GRID, THOUGH, ONLY WHOLE GRID ROWS EXIST - and opening the fine end threw that
   * guarantee away at the coarse end, which is the deadlock the owner hit: "it won't let me do
   * less than forty ticks."
   *
   * x75 on a dollar grid asks for 7.50 rows. The server can only stack whole dollars, so it
   * serves 8.00 and the readout comes back x80. Stepping down from x80 looks for the rung below
   * it, finds x75, asks for 7.50 again - and lands on x80 again. Every press, forever. It is the
   * same shape of bug the fine end already had, from the same cause: offering a rung nothing can
   * produce. So a rung has to be one of two things - finer than the grid, where the journal folds
   * it exactly, or a whole number of grid rows. x12, x15, x25 and x75 are neither on a dollar
   * grid, and they are the four the stepper used to stick on. */
  const g = gridMult();
  return NICE.filter((m) => m <= g || m % g === 0);
}

/** The stored grid's row height, counted in exchange ticks. $1 rows on a 0.1 tick is 10. */
function gridMult() {
  const base = exchangeTick();
  const grid = S.finestTick > 0 ? S.finestTick : base;
  return Math.max(1, Math.round(grid / base));
}

/* The venue's answer wins; Settings is the fallback and the override for anything it cannot
   name. See the adoption in the bars response. */
const exchangeTick = () => S.exchangeTick || cfg('data.exchangeTick') || 0.1;

/* Inverse contracts are quoted in USD; the label should not claim otherwise. */
const quoteUnit = () => (S.symbol && /USDT$/.test(S.symbol) ? 'USDT' : 'USD');

/* ONE MEANING OF "BUY" ACROSS THE WHOLE WORKSPACE.
 *
 * The book no longer calls this (21y): its colour presets wrote these SHARED market colours - and
 * repainted the volume pane and every other reader of the chart palette with the ladder. The
 * presets write two ladder-private settings now (domWin.bidColor / domWin.askColor). Kept for any
 * caller that really does mean "one meaning of the word everywhere"; it is the same reason the
 * appearance packs deliberately leave buy and sell alone: a theme may repaint the room, never the
 * instruments.
 *
 * Written into the settings tree rather than into the palette, so the colour fields in Settings
 * agree with what is on screen - the alternative is a picker that shows one colour while the
 * chart draws another. */
function setMarketColors(buy, sell) {
  setV(S.settings, 'colors.buy', buy);
  setV(S.settings, 'colors.sell', sell);
  saveSettings(S.settings);
  applyPalette(S.settings.colors.fields);
  chrome();
  schedule();
}

/**
 * The row height as money - "$4.00" - which is the only form of it another tool can be compared
 * against. The multiplier is relative to an instrument's own price step, and two instruments do
 * not share one.
 */
function rowHeightLabel() {
  const usd = cfg('chart.tickSize');
  if (!(usd > 0)) return '';
  /* Enough decimals to be exact and no more: 4 is "$4", 0.25 is "$0.25". */
  const dp = Math.max(0, Math.min(8, Math.ceil(-Math.log10(usd % 1 || 1))));
  return `$${usd.toFixed(usd % 1 === 0 ? 0 : dp)}`;
}

/** Multiplier currently in effect, derived from the absolute row height the renderer uses. */
function tickMult() {
  const m = Math.round(cfg('chart.tickSize') / exchangeTick());
  return m > 0 ? m : 1;
}

/**
 * Apply a multiplier. Returns the multiplier ACTUALLY applied, which can be larger than asked:
 * a row cannot be finer than the finest grid stored for the symbol, and silently drawing a
 * coarser row than the label claims is the one outcome worth avoiding.
 */
function setTickMult(mult) {
  const want = mult * exchangeTick();
  /* Floored at the instrument's own tick - below that there is nothing to aggregate, on any
     source. The stored grid is no longer the floor: see tickMults. */
  let t = Math.max(exchangeTick(), want);
  /* SNAPPED THE WAY THE SERVER WILL SNAP IT. Above the grid only whole grid rows can be served,
     so a value typed straight into the box - which the stepper's rungs no longer allow - is
     rounded here rather than being sent, silently changed, and read back as a number the user
     did not choose. */
  const grid = gridMult() * exchangeTick();
  if (t > grid) t = Math.round(t / grid) * grid;
  t = +t.toFixed(8);
  if (t === cfg('chart.tickSize')) return Math.round(t / exchangeTick());
  setV(S.settings, 'chart.tickSize', t);
  commitView();          // both stores, now - not at the end of a load that may be superseded
  S.autofit = true;
  loadBars();
  return Math.round(t / exchangeTick());
}

/* The readable-tick guard, shared by cluster-enable and the autofit load path.
 *
 * A footprint needs rows tall enough to print into, and on a wide-range day the current tick can
 * hand a candle hundreds of hair-thin rows that no zoom can save - the chart then honestly
 * prints "raise Tick", but a first paint that is a stripe wall plus advice is not what anyone
 * chose. The reference's answer is a coarser tick per tab (the owner's run x8 to x250), so this
 * picks the smallest ladder rung that brings the MEDIAN bar under a readable row count. Median,
 * not mean: a seam candle over a data gap spans thousands and dragged the mean into one-cell
 * bars. Only ever RAISES; a tick that already reads stays exactly where it is.
 *
 * Returns true when it bumped - setTickMult reloads and autofits on its own, so the caller's
 * load is superseded and should simply stop. */
function readableTickRung() {
  /* HIS HAND WINS. The guard exists to rescue installs that LOAD into an unreadable wall -
     it must never fight a tick the user just chose ("it won't let me do twenty ticks... we
     should be able to do one tick if we want to"). The flag clears on symbol switch, where
     the old choice stops meaning anything. */
  if (S.userTick) return false;
  const ranges = S.bars.slice(-60)
    .map((b) => b.high - b.low)
    .filter((r) => Number.isFinite(r) && r > 0)
    .sort((a, b) => a - b);
  const range = ranges.length ? ranges[Math.floor(ranges.length / 2)] : 0;
  const MAX_ROWS = 45;
  if (!(range > 0) || range / cfg('chart.tickSize') <= MAX_ROWS) return false;
  const ladder = tickMults();
  const need = (range / MAX_ROWS) / exchangeTick();
  let i = ladder.findIndex((m) => m >= need);
  if (i < 0) i = ladder.length - 1;
  /* A sparse ladder can overshoot into near-empty bars; step back until a typical bar keeps
     enough rows to still be a footprint. */
  while (i > 0 && range / (ladder[i] * exchangeTick()) < 10) i--;
  if (ladder[i] <= tickMult()) return false;
  setTickMult(ladder[i]);
  return true;
}

/* THE TICK YOU CHOSE IS THE DEFAULT FOR THE NEXT CHART.
 *
 * A blank chart asks for eight GRID rows - which on bitcoin counts eighty exchange ticks, the
 * "why does it open at 80" - and it asked that on every new tab and every instrument switch,
 * whatever the user had settled on before. The last multiplier a hand set is kept here and
 * outranks that default at the first load of any chart, so someone who reads at x20 opens at
 * x20 the next time too. Raw localStorage: it is a preference, not chart state - clearing site
 * data clearing it is correct. Counted in EXCHANGE ticks (the toolbar's unit), so it transfers
 * across instruments that do not share a grid. */
const lastTickMult = () => {
  let v = 0;
  try { v = Number(localStorage.getItem('orderflow.tick.lastMult')); } catch { return 0; }
  return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
};
const rememberTickMult = () => {
  try { localStorage.setItem('orderflow.tick.lastMult', String(tickMult())); } catch { /* private mode */ }
};

const bumpTick = (d) => {
  S.userTick = true; // stepping is choosing - the readable-tick guard stands down
  const ladder = tickMults();
  const cur = tickMult();
  let i = ladder.findIndex((v) => v >= cur - 1e-9);
  if (i < 0) i = ladder.length - 1;
  if (d > 0) i = Math.min(ladder.length - 1, ladder[i] <= cur + 1e-9 ? i + 1 : i);
  else i = Math.max(0, i - 1);
  setTickMult(ladder[i]);
  rememberTickMult();
};
$('tickUp').addEventListener('click', () => bumpTick(1));
$('tickDown').addEventListener('click', () => bumpTick(-1));

/* Typed straight in, as well as stepped. Committing on Enter or blur rather than on every
 * keystroke: reloading the grid on the "2" of "20" would fetch twice and land on the wrong one. */
function commitTypedTick() {
  S.userTick = true; // typing a tick is choosing one
  const want = Number($('tickVal').value);
  if (!Number.isFinite(want) || want <= 0) {
    $('tickVal').value = tickMult();
    return;
  }
  const got = setTickMult(Math.round(want));
  // show what was actually applied, which can differ when the grid cannot split that fine
  $('tickVal').value = got;
  rememberTickMult();
}
$('tickVal').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); $('tickVal').blur(); }
  else if (e.key === 'Escape') { $('tickVal').value = tickMult(); $('tickVal').blur(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); bumpTick(1); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); bumpTick(-1); }
});
$('tickVal').addEventListener('change', commitTypedTick);
$('tickVal').addEventListener('blur', commitTypedTick);

/* ON A PHONE THE NUMBER IS A DOOR, NOT A FIELD.
 *
 * Two reasons, and the second is the one that matters.
 *
 * Typing 25 to get from 10 to 25 is worse than picking it: the ladder is eight rungs long, every
 * rung is a legal answer and most numbers are not - see tickMults, where x12 and x75 are refused
 * because nothing can produce them - so a keypad offers infinite answers to a question with
 * eight.
 *
 * And the keypad RESIZES THE CHART. The viewport is declared interactive-widget=resizes-content,
 * which is the right choice for a settings field and the wrong one here: touching the tick box
 * takes half the screen, the stage relayouts, the footprint refits to the new height, and then
 * all of it happens again backwards when the keypad closes. Twice per tick change, on the control
 * this build added because people asked for it. That is what "it glitches when I change things"
 * is made of.
 *
 * readOnly rather than disabled: the value still reads at full strength, the field still carries
 * its title, and neither iOS nor Android raises a keyboard for one. The stepper either side of it
 * still steps. */
function openPhoneTickWheel(transient) {
  /* THE TICK IS THE THIRD WHEEL (owner's ask: "for ticks too") - the same bare white-on-black
     picker as the period and symbol doors, the legal rungs on the drum, plain text only. */
  if (isWheelOpen()) return;
  /* A readOnly input keeps focus after the press that opened this wheel, and chrome() leaves a
     focused tick field alone so it never fights typing - which would freeze the chip on the old
     value through every settle. Blur it; the drum owns the value now. */
  $('tickVal').blur();
  const cur = tickMult();
  /* The ladder is the LEGAL rungs, and the hand-set current is not always one of them (a fresh
     tab's default, say). The drum still has to open centred on the truth, so the current rides
     on as its own rung when the ladder does not carry it. */
  const rungs = [...new Set([...tickMults(), cur])].sort((a, b) => a - b);
  const rungLabels = rungs.map(String);
  /* PLAIN NUMBERS - "please only say 10 not 10x". The x-prefix was decoration from the desktop
     tooltip's 'multiplier' voice; on the drum a bare 10 beside the price it buys says more. */
  openWheelPicker({
    values: rungLabels,
    label: (m) => String(m),
    value: String(cur),
    transient: !!transient,
    onClose: () => { restDrumsSync.live = null; restDrumsSync.frames = {}; restDrumsSync(); },
    onFrame: (pos) => restDrumLive('tick', $('tickVal')?.closest('.stepper') ?? $('tickVal'), rungLabels, pos),
    onSync: (m) => {
      /* the low-tab drum follows the spin live */
      restDrumsSync.live = { key: 'tick', value: m };
      restDrumsSync();
      const i = $('tickVal');
      if (document.activeElement !== i) i.value = m;
    },
    onSettle: (m) => {
      const mult = Number(m);
      if (mult === tickMult()) return;
      S.userTick = true;   // choosing is choosing - the readable-tick guard stands down
      setTickMult(mult);
      rememberTickMult();
    },
  });
  restDrumsSync();   /* the rest drums step down the moment the wheel is up */
}
if (PHONE) {
  $('tickVal').readOnly = true;
  /* THE WHOLE CHIP IS THE DOOR (owner 19y: "not able to scroll the wheel on tick size") - the
     old door sat on the value input alone, so a thumb landing a pixel onto a +/- button found
     no drum to spin. Drag anywhere on the stepper; tap the number to open. */
  phoneWheelDoor($('tickVal').closest('.stepper') ?? $('tickVal'), openPhoneTickWheel, $('tickVal'));
}

const cycle = (path) => {
  const f = S.settings[path.split('.')[0]].fields[path.split('.')[1]];
  const i = f.options.indexOf(f.value);
  f.value = f.options[(i + 1) % f.options.length];
  saveSettings(S.settings);
  chrome();
  draw();
};
/* A menu with a checkmark, not a blind cycle: eight modes means the one you want is usually not
 * the next one, and cycling past it costs seven more clicks with a full redraw on each. */
/* The cluster menu is GROUPED, matching the reference: profiles together, clusters together, the
 * ladder pair together, with a heading above and the settings entry below. A flat list of eight
 * modes hides that they come in pairs - volume and delta of the same shape - which is most of what
 * makes the list learnable. */
const CLUSTER_GROUPS = [
  ['Void'],
  ['Volume Profile', 'Delta Profile'],
  ['Volume Cluster', 'Delta Cluster'],
  ['Bid-Ask Profile', 'Delta-Ladder Cluster', 'Delta-Ladder Profile'],
];

/* A cluster mode's natural text - the reference's own pairing, used by the toolbar picker when
 * text is None and by the menu's "Sync text with cluster type" entry. */
const NATURAL_TEXT = {
  'Volume Profile': 'Volume',
  'Delta Profile': 'Delta',
  'Volume Cluster': 'Volume',
  'Delta Cluster': 'Delta',
  'Bid-Ask Profile': 'Bid-Ask',
  'Delta-Ladder Cluster': 'Bid-Ask',
  'Delta-Ladder Profile': 'Bid-Ask',
  'Boxed Cluster': 'Volume',
};

/* His CANDLE TYPE menu, photographed: Exo's display names for OUR modes, in Exo's groups. The
 * four full-width Bar styles do not exist here yet - shown disabled with the reason, as every
 * absent control is. */
const CANDLE_MENU = [
  [['Void', 'None'], ['Color', 'Color Candle'], ['Mono', 'Mono Candle'], ['Flat', 'Flat Candle'],
    ['Flat Border', 'Bordered Candle'], ['Box Color', 'Color Box'], ['Box Mono', 'Mono Box'],
    ['Exo Candle', 'Exo Candle']],
  [['Side OHLC', 'OHCL'], ['Side HL', 'HL'], ['Side OC', 'OC']],
  [['Bid-Ask Center', 'Embed']],
];
const CANDLE_UNBUILT = ['Bar', 'Bar Mono', 'Bar Side', 'Bar Side Mono'];

function candleMenuEntries(field) {
  const out = [{ head: 'CANDLE TYPE' }];
  CANDLE_MENU.forEach((group, i) => {
    if (i) out.push({ sep: true });
    for (const [label, value] of group) {
      if (!field.options.includes(value)) continue;
      out.push({ label, action: `set:${value}`, checked: field.value === value });
    }
  });
  out.push({ sep: true });
  for (const label of CANDLE_UNBUILT) {
    out.push({ label, disabled: 'Full-width bar styles are not built yet' });
  }
  return out;
}

function textMenuEntries(field) {
  return [
    { head: 'TEXT TYPE' },
    { label: 'None', action: 'set:None', checked: field.value === 'None' },
    { label: 'Sync text with cluster type', action: 'syncText' },
    { label: 'OI Based', sub: true, disabled: 'Needs open interest at cluster granularity; the free feed is 5-minute totals' },
    { sep: true },
    { label: 'Volume', action: 'set:Volume', checked: field.value === 'Volume' },
    { label: 'Delta', action: 'set:Delta', checked: field.value === 'Delta' },
    { label: 'Bid-Ask', action: 'set:Bid-Ask', checked: field.value === 'Bid-Ask' },
    { sep: true },
    { label: 'Imbalance', action: 'set:Imbalance', checked: field.value === 'Imbalance' },
  ];
}

function clusterMenuEntries(field) {
  const out = [{ head: 'CLUSTER TYPE' }];
  CLUSTER_GROUPS.forEach((group, i) => {
    if (i) out.push({ sep: true });
    for (const o of group) {
      if (field.options.includes(o)) {
        out.push({ label: o, action: `set:${o}`, checked: field.value === o });
      }
    }
    if (i === 0) {
      out.push({
        label: 'OI Based',
        sub: true,
        disabled: 'Needs open interest at cluster granularity; the free feed is 5-minute totals',
      });
    }
  });
  // anything the settings tree offers that the grouping above does not name
  const named = new Set(CLUSTER_GROUPS.flat());
  const rest = field.options.filter((o) => !named.has(o));
  if (rest.length) {
    out.push({ sep: true });
    for (const o of rest) out.push({ label: o, action: `set:${o}`, checked: field.value === o });
  }
  return out;
}

function pickerMenu(btn, path, settingsGroup, settingsLabel) {
  const r = btn.getBoundingClientRect();
  const field = (() => { const [g, k] = path.split('.'); return S.settings[g].fields[k]; })();
  const entries = path === 'chart.clusterMode' ? clusterMenuEntries(field)
    : path === 'chart.candleMode' ? candleMenuEntries(field)
      : path === 'chart.textMode' ? textMenuEntries(field)
        : field.options.map((o) => ({ label: o, action: `set:${o}`, checked: field.value === o }));
  entries.push({ sep: true }, { label: settingsLabel, action: 'settings', tone: 'act' });
  showMenuAt({ x: r.left, y: r.bottom + 4 }, entries, (action) => {
    if (action === 'settings') return openSettingsDialog(settingsGroup, api);
    if (action === 'syncText') {
      const natural = NATURAL_TEXT[cfg('chart.clusterMode')];
      if (natural) {
        setV(S.settings, 'chart.textMode', natural);
        saveSettings(S.settings);
        api.apply();
      }
      return;
    }
    if (action && action.startsWith('set:')) {
      const value = action.slice(4);
      const wasVoid = path === 'chart.clusterMode' && cfg('chart.clusterMode') === 'Void';
      setV(S.settings, path, value);
      saveSettings(S.settings);
      /* Turning a footprint ON re-fits the view.
       *
       * A cluster mode is unreadable until the price rows are tall enough to print into, and at a
       * plain-candle zoom they are two or three pixels. So switching from Void used to render a
       * band of coloured cells with no numbers and no way to know that the only problem was the
       * scale. autoFitClusters already solves exactly this - it picks the bar count that gets the
       * rows over the readable floor - it was simply never asked at the moment the question
       * arises. Asked now, so choosing a footprint SHOWS you one. */
      if (wasVoid && value !== 'Void') {
        /* A footprint needs rows tall enough to print into - the shared guard picks a readable
         * tick if the current one cannot deliver, and reloads on its own when it does. */
        if (!readableTickRung()) {
          S.autofit = true;
          loadBars();
        }
      }
      /* A footprint with no numbers is half a footprint. Choosing a cluster mode while the text
       * mode is still None brings the mode's own natural text with it - Exocharts' pairing - so
       * the first click on "Delta Cluster" shows delta values rather than mute cells. A text mode
       * someone has actually chosen is never overridden, and turning clusters off leaves the text
       * setting alone. */
      if (path === 'chart.clusterMode' && value !== 'Void' && cfg('chart.textMode') === 'None') {
        const natural = NATURAL_TEXT[value];
        if (natural) {
          setV(S.settings, 'chart.textMode', natural);
          saveSettings(S.settings);
        }
      }
      api.apply();
    }
  });
}

$('clusterBtn').addEventListener('click', () => pickerMenu($('clusterBtn'), 'chart.clusterMode', 'clusterMenu', 'Cluster Settings\u2026'));
if ($('candleBtn')) $('candleBtn').addEventListener('click', () => pickerMenu($('candleBtn'), 'chart.candleMode', 'candleMenu', 'Candle Settings\u2026'));
$('textBtn').addEventListener('click', () => pickerMenu($('textBtn'), 'chart.textMode', 'textMenu', 'Text Settings\u2026'));
/* The Indicators button carries its icon from the shared set rather than an inline SVG in the
 * markup: one icon vocabulary, one place to change it. */
/* The phone action bar. Wired to the SAME actions every other door uses - it is a set of
 * shortcuts, not a second implementation. Shown only where the desktop toolbar is hidden. */
const mobilebar = $('mobilebar');
/* ONE DECISION, MADE ONCE, IN mobile-boot.js - see PHONE in lib/device.js.
 *
 * This was `matchMedia('(max-width: 640px)') && COARSE`, re-deriving the answer from the two
 * conditions that used to be the whole test. They stopped being the whole test the day landscape
 * was fixed: a phone on its side is 844 points wide, so the boot script stamped it a phone, the
 * stylesheet laid out for one, and this line said no - the view bar and the action bar simply did
 * not appear. Reading the attribute is the only version of this that cannot drift again. */
if (mobilebar && PHONE) {
  mobilebar.hidden = false;
  /* The view bar comes up with it, gated on exactly the same test - the stylesheet is gated that
     way too, and a bar that appears without the layout that makes room for it lands on the
     chart. paintTabs() has already run once by here and will run again on the next change; the
     row is drawn empty until then rather than absent, so nothing moves when it fills. */
  { const mt = $('mtabs'); if (mt) mt.hidden = false; }
  { const dk = $('dock'); if (dk) dk.hidden = false; }   // the second bottom row rides the same gate
  paintTabs();
  /* THE INSTRUMENT, THE PERIOD AND THE TICK COME DOWN TO THE THUMB.
   *
   * They were a second band across the top of the screen, and a phone cannot afford two: 46 for
   * the view bar and 52 for that toolbar is 98 points of a 664-point screen before the chart gets
   * one, which is the "bulky" report. The reference for a phone is TradingView's own app - one
   * row at the foot, instrument and interval at its left, the verbs after them - and it is what
   * the owner asked for, with a picture.
   *
   * MOVED, not copied. These are the same three controls the desktop toolbar owns, with the same
   * ids, the same handlers and the same painting code in chrome(); a phone-only pair of chips
   * would be a second implementation of the tick stepper and a second place for the period to go
   * stale. Everything downstream - paintTfQuick, the readonly tick, the ladder sheet - keeps
   * working because nothing about them changed except which row they stand in. */
  {
    const scroll = $('mbScroll');
    const bar = $('bar');
    if (scroll && bar) {
      /* PAIR, PERIOD AND TICK ARE GLUED - the owner's rule: the three controls that NAME and SIZE
         the chart stand still at the left edge and never slide, hugging each other. They are a
         STICKY child of the scroller now, not a sibling beside it: on a 390-point phone the
         glued start plus a pinned end cluster were wider than the screen together, and the end
         cluster - undo, full screen - hung half off the edge, untouchable (his report). Sticky
         keeps the three visually welded to the left while the strip they sit in scrolls the
         verbs - and now the whole rest of the row - left-to-right under them. */
      const start = document.createElement('div');
      start.className = 'mb-start';
      for (const sel of ['.sym-group', '.tf-group', '.stepper']) {
        const node = bar.querySelector(sel);
        if (node) start.appendChild(node);
      }
      scroll.insertBefore(start, scroll.firstChild);
      /* The toolbar has nothing left that a phone can reach, so it stands down entirely - see
         mobile.css. The class rather than a style, so the sheet owns the decision. */
      document.body.classList.add('bar-at-thumb');
      /* THE ROW OPENS AT ITS LEFT END, which is now the tick.
       *
       * The tick value is an input, and a readOnly input is still focusable: the browser scrolled
       * it into view on the first tap anywhere near it and left the row parked - a bar that had
       * silently lost the strip it exists for. It is not a field on a phone (see the readOnly note
       * further down), so it does not take focus either, and the row is put back to its start
       * after the first paint. */
      const tickField = $('tickVal');
      if (tickField) tickField.tabIndex = -1;
      /* Twice: once on the frame after the move, and once after the fonts have settled and the
         row has its real width. One of the two is always the one that lands. */
      requestAnimationFrame(() => { scroll.scrollLeft = 0; });
      setTimeout(() => { scroll.scrollLeft = 0; }, 400);
      /* THE ROW ADMITS IT SCROLLS. A hairline of glass fades in on the left edge only once the
         row has moved - at rest the bar reads as a bar, mid-scroll it explains itself, which a
         truncate-without-a-hint row never did. */
      const admitScroll = () => scroll.classList.toggle('scrolled', scroll.scrollLeft > 4);
      scroll.addEventListener('scroll', admitScroll, { passive: true });
    }
  }
  for (const ic of mobilebar.querySelectorAll('.mb-ic')) {
    ic.appendChild(lucide(ic.dataset.ic, 18));
  }
  mobilebar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'symbol') { if (PHONE) openPhoneSymbolWheel(); else $('symBtn').click(); }
    else if (act === 'period') openPhonePeriod();
    else if (act === 'indicators') openIndicatorsMenu(chromeApi);
    else if (act === 'draw') {
      /* The tool rail overlays on demand rather than living in a 26px gutter nobody can hit. */
      document.body.classList.toggle('show-rail');
    } else if (act === 'style') openPhoneStyle();
    else if (act === 'more') openPhoneHub();
    else if (act === 'undo') { if (Tools.command('undo')) { chrome(); schedule(); } }
    else if (act === 'full') api.action('fullscreen');
  });
}

/* The reference's Analysis hub, from its own screenshot: a sheet of rounded tool tiles - the
 * doors that are real features here, none that are not. Every tile calls the SAME action its
 * desktop door calls. */
/* ONE hub, reached from both ellipsis buttons.
 *
 * There were two. The thumb bar opened a twelve-tile window whose icons were mislabelled - a gear
 * for Theme, a maximise glyph for Chart Settings - and the header ellipsis opened a different,
 * newer one. Two surfaces answering the same question, on the same screen, at the same time. */
/* THE PHONE'S PERIOD DOOR. The desktop window opened here as seventy sub-forty-point controls in
 * three columns; this is the one decision a phone comes for, at thumb size, with the full window
 * one row down for everything else. Same writes and same reload as the header's quick buttons. */
function openPhonePeriod(transient) {
  /* THE WHEEL REPLACED THE GRID (owner's ask), and now it is ONLY the wheel (owner's ask again):
     no segment, no link - the drum is the whole menu, and the chip beneath runs a mini version of
     the same list in lockstep. The drum fires onSettle when the snap lands, which is the same
     commitment a chip press made: the chart retunes the moment the wheel stops, no confirm. */
  if (isWheelOpen()) return;
  const applyTf = (label) => {
    setV(S.settings, 'chart.barType', 'Time');
    setV(S.settings, 'chart.timeframe', label);
    commitView();
    S.autofit = true;
    loadBars();
    paintTfQuick();
    chrome();
  };
  openWheelPicker({
    values: TF_WHEEL,
    label: tfWord,
    value: cfg('chart.timeframe'),
    transient: !!transient,
    onClose: () => { restDrumsSync.live = null; restDrumsSync.frames = {}; restDrumsSync(); },
    onFrame: (pos) => restDrumLive('tf', $('tfBtn'), TF_WHEEL, pos),
    onSync: (tf) => {
      /* the LOW-TAB DRUM FOLLOWS the spin live - rung for rung with the big wheel */
      restDrumsSync.live = { key: 'tf', value: tf };
      restDrumsSync();
      /* the chip wears the drum's centre live - text node only, the chevron stays put */
      const tfB = $('tfBtn');
      if (tfB?.firstChild) tfB.firstChild.nodeValue = tf;
    },
    onSettle: (label) => { if (label !== cfg('chart.timeframe')) applyTf(label); },
  });
  restDrumsSync();   /* the rest drums step down the moment the wheel is up */
}

/* HOW THE BAR IS DRAWN, as one sheet.
 *
 * These are three of the four decisions a footprint is actually read through - the fourth is the
 * tick, which is in the toolbar - and all three came off the phone toolbar for room, which left
 * them two taps down the hub. Together they are one question, so they are one sheet, and each row
 * SAYS what it is currently set to: "Cluster type - Delta Cluster" answers the question without
 * being opened, which is the whole reason to spend a line on a value.
 *
 * Each row opens the same picker its desktop button opens. showMenuAt takes a rectangle, and a
 * button that is `display: none` still has one - at the toolbar's own position - so the menu
 * lands where the control would be rather than in a corner. */
function openPhoneStyle() {
  openListSheet({
    title: 'Chart style',
    groups: [{
      head: 'How each bar is drawn',
      items: [
        { id: 'clusterMode', icon: 'layers', label: 'Cluster type', value: cfg('chart.clusterMode') },
        { id: 'textMode', icon: 'grid', label: 'Cluster text', value: cfg('chart.textMode') },
        { id: 'candleMode', icon: 'candles', label: 'Candle type', value: cfg('chart.candleMode') },
      ],
    }],
    onPick: (id) => {
      if (id === 'clusterMode') $('clusterBtn')?.click();
      else if (id === 'textMode') $('textBtn')?.click();
      else if (id === 'candleMode') $('candleBtn')?.click();
    },
  });
}

/* EVERY ROW OF THE HUB IS A DOOR THAT ALREADY EXISTS. Nothing here reimplements a command; each
 * line either presses the desktop control or calls the action the desktop menu calls, so a fix in
 * one of them is a fix on the phone too. */
function openPhoneHub() {
  openHub((id) => {
    if (id === 'period') return openPhonePeriod();
    if (id === 'symbol') return $('symBtn')?.click();
    /* The three mode buttons come off the phone toolbar for room; their menus are the same
       menus, opened against the button that is no longer drawn - showMenuAt takes a rectangle
       and a hidden button still has one. So the picker lands where the toolbar would be. */
    if (id === 'clusterMode') return $('clusterBtn')?.click();
    if (id === 'textMode') return $('textBtn')?.click();
    if (id === 'candleMode') return $('candleBtn')?.click();
    if (id === 'settings') return openAnySettings('chart');
    if (id === 'indicators') return openIndicatorsMenu(chromeApi);
    if (id === 'theme') return $('themeBtn')?.click();
    if (id === 'frvp') return chromeApi.setTool('frvp');
    if (id === 'alerts') return chromeApi.action('addAlert');
    if (id === 'replay') return chromeApi.action('replayHere');
    if (id === 'snapshot') return $('snapBtn')?.click();
    /* Auto scale is the one viewport verb with no action id of its own - the desktop reaches it
       through the little button at the end of the tab strip, which a phone does not draw. Same
       code path, called by its own name. Reset, Now and the rest are already actions. */
    if (id === 'autoScale') return navAction('auto');
    return chromeApi.action(id);
  });
}

if ($('indicatorsBtn')) {
  /* The icon comes from the markup's data-ic like every other button's. It used to be prepended
     here as well, so the button carried two. */
  $('indicatorsBtn').addEventListener('click', () => openIndicatorsMenu(chromeApi));
}
/* The toolbar gear is the BROWSER's door - tabs, nav, search. Group gears elsewhere open
   their own coexisting windows; this one is where you go to wander. */
$('settingsBtn').addEventListener('click', () => openSettingsDialog('chart', api));
/* The shell's five menus, as one sheet.
 *
 * A phone loads the chart directly - the shell is a menu bar and a status bar wrapped around an
 * iframe carrying its own menu bar and status bar, which is two sets of window furniture around a
 * chart with no room left. Skipping it costs the File, Settings, Data, Help and Workspaces menus,
 * so they come back here under one control, each section under its own heading. Headings rather
 * than a submenu, because a submenu needs a hover to open and a phone has none. */
if ($('moreBtn')) {
  $('moreBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    /* On a phone this opens the HUB - a grid of labelled, thumb-sized tiles. A desktop menu bar
     * works because a mouse hits a 20px target and hovers to preview a submenu; a finger does
     * neither, so the same commands have to arrive as one flat labelled surface. */
    if (document.documentElement.hasAttribute('data-mobile')) {
      openPhoneHub();
      return;
    }
    const entries = [];
    for (const [key, items] of Object.entries(MENUS)) {
      entries.push({ head: key.toUpperCase() });
      for (const item of items) {
        if (item.sep) continue;   // the headings already separate the sections
        if (item.shellOnly && !inShell) continue; // no grid to split outside the shell
        entries.push({
          label: item.label,
          action: item.dialog !== undefined ? `dialog:${item.dialog}` : `action:${item.action}`,
          tone: item.danger ? 'danger' : '',
        });
      }
    }
    showMenuAt($('moreBtn').getBoundingClientRect(), entries, (picked) => {
      const [kind, ...rest] = picked.split(':');
      const name = rest.join(':');
      if (kind === 'dialog') openSettingsDialog(name, api); // menu dialogs are browser pages
      /* WHAT THIS PANEL IS SHOWING travels with the request, because the shell cannot see it. A
         pane whose src carries a view is a view CELL; a panel whose active TAB is a view looks
         like an ordinary chart pane from the outside, and that is the common case - it is what
         picking News off the chooser makes. Splitting one used to clone the pane's src and hand
         back a second chart, when what was wanted was a blank half. */
      else if (name.startsWith('shell:')) {
        toShell({ t: 'shell-action', name: name.slice(6), viewTab: !!activeTab()?.view });
      }
      else chromeApi.action(name);
    });
  });
}

/* The header pencil is gone.
 *
 * It was phone-only and toggled `data-tools` on <html> - an attribute no stylesheet has ever read.
 * The phone rail is opened by `body.show-rail`, which mobile.css does read and which the thumb
 * bar's own pencil already toggles. So the header button was a second pencil that did nothing,
 * next to a first one that worked. */

/* Alert, undo, redo and the snapshot. Wired to what already exists rather than reimplemented:
 * alerts have a store, the drawing tools have an undo stack, and the chart is a canvas. */

/** The bell carries state: lit while any alert on this instrument has fired and not been dealt
 *  with, so the thing worth knowing is visible in the toolbar before any window is opened. */
function syncAlertBtn() {
  const b = $('alertBtn');
  if (b) b.classList.toggle('live', Alerts.items().some((a) => a.firedAt));
}

/** Open the alert dialog, on an existing alert when given one and on the last price otherwise. */
function alertDialog(existing, atPrice) {
  const last = Replay.visible(S.bars).at(-1)?.close;
  openAlertDialog({
    symbol: S.symbol || '',
    price: existing ? existing.price : (atPrice ?? last),
    lastClose: last,
    existing: existing || null,
    fmt: (pr) => full(pr, S.priceDp ?? 1),
    save(draft) {
      /* Edit is remove-then-add rather than a mutate: the store owns the shape of a record, and
         one path that builds it is one path that can get it wrong. */
      if (draft.id) Alerts.remove(draft.id);
      Alerts.add(draft.price, last, draft);
      syncAlertBtn();
      chrome();
      schedule();
    },
    remove(id) { Alerts.remove(id); syncAlertBtn(); chrome(); schedule(); },
  });
}

/** The manager: every alert on this instrument, armed and fired, with the dialog one click away.
 *  The bell opens THIS, not the create dialog - a tool with state owes a window that shows it. */
function openAlerts() {
  const last = Replay.visible(S.bars).at(-1)?.close;
  openAlertList({
    symbol: S.symbol || '',
    last,
    fmt: (pr) => full(pr, S.priceDp ?? 1),
    edit: (a) => alertDialog(a),
    create: () => alertDialog(null),
    onChange: () => { syncAlertBtn(); chrome(); schedule(); },
  });
}

if ($('alertBtn')) $('alertBtn').addEventListener('click', openAlerts);

if ($('keysBtn')) $('keysBtn').addEventListener('click', () => openShortcuts());

/* The toolbar FITS, and only scrolls when it has run out of ways to fit.
 *
 * It used to simply scroll: at 1440 - a 14-inch laptop - 358 pixels of it lived off the right
 * edge behind an arrow, which is a hidden toolbar. Now the bar compresses in three ordered steps
 * (see .fit-1/2/3 in style.css: words off buttons that already carry an icon, then the controls
 * that have a second equally fast route) and the smallest step that fits is the one worn.
 *
 * Measured rather than guessed at breakpoints, because the row's width depends on the symbol, the
 * bar type and how many indicators are pinned - none of which a media query can see. Three forced
 * layouts on a resize, ~0.1ms each, and none at all while nothing changes size.
 *
 * The arrows stay for the case that no amount of compression answers: a chart in a quarter of a
 * 2x2 grid is 700px wide and something has to give. */
{
  const bar = $('bar');
  const L = $('barLeft');
  const R = $('barRight');
  /* Spelled out rather than built from an index: the class audit reads these files literally, and
     a name assembled at runtime is a class it cannot see and reports as unstyled. */
  const FIT_STEPS = ['fit-1', 'fit-2', 'fit-3'];
  /* Assigned by the arrows block below. The fit runs on content changes that the arrows' own
     observer cannot see - pinning an indicator, switching symbol - and it CHANGES the overflow,
     which is the only thing the arrows are about. Leaving them out of that path left the bar
     seventeen pixels short of its own end with no arrow standing and no fade: a strip that is
     scrollable and says nothing about it, which is content quietly cut off. */
  let syncArrows = () => {};
  if (bar) {
    const fit = () => {
      /* The steps STACK - fit-2 is worn on top of fit-1, not instead of it - so each one only
         has to describe what it gives up rather than repeat everything above it. */
      bar.classList.remove(...FIT_STEPS);
      for (const step of FIT_STEPS) {
        if (bar.scrollWidth <= bar.clientWidth + 1) break;
        bar.classList.add(step);
      }
      syncArrows();
    };
    /* Pinning an indicator or switching symbol changes the row's CONTENT without changing the
       bar's own size, and a ResizeObserver cannot see that - so paintChrome calls this too. */
    fitBar = fit;
    new ResizeObserver(fit).observe(bar);
    fit();
  }
  if (bar && L && R) {
    const sync = () => {
      const atL = bar.scrollLeft <= 2;
      const atR = bar.scrollLeft >= bar.scrollWidth - bar.clientWidth - 2;
      L.hidden = atL;
      R.hidden = atR;
      /* Right-clip only: content sliding under the sticky window-verbs cluster fades
         beneath it (see .bar-end's shadow). The left edge is already covered - the left
         arrow wears its own soft shadow whenever it is standing. */
      bar.classList.toggle('clip-r', !atR);
    };
    syncArrows = sync;
    L.addEventListener('click', () => bar.scrollBy({ left: -240, behavior: 'smooth' }));
    R.addEventListener('click', () => bar.scrollBy({ left: 240, behavior: 'smooth' }));
    bar.addEventListener('scroll', sync, { passive: true });
    /* One observer per concern, and the fit's runs first because it was registered first -
       the arrows have to read the width the fit settled on, not the one before it. */
    new ResizeObserver(sync).observe(bar);
    sync();
  }
}
if ($('undoBtn')) $('undoBtn').addEventListener('click', () => { if (Tools.command('undo')) { chrome(); schedule(); } });
if ($('redoBtn')) $('redoBtn').addEventListener('click', () => { if (Tools.command('redo')) { chrome(); schedule(); } });
if ($('snapBtn')) {
  $('snapBtn').addEventListener('click', () => {
    /* The chart as a PNG, named for what it shows.
     *
     * Straight off the canvas rather than through a screenshot library: the canvas IS the chart,
     * so what saves is exactly what is on screen at the resolution it was drawn at, including the
     * device-pixel scaling. A library would re-render and could disagree. */
    try {
      const url = cv.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${S.symbol || 'chart'}-${periodLabel()}-${S.date || todayUtc()}.png`.replace(/\s+/g, '');
      a.click();
    } catch { /* a tainted canvas cannot be exported; nothing here draws cross-origin, but the
                 failure mode of a thrown error in a click handler is a dead button */ }
  });
}

/* A tooltip on every control in the strip, in the application's own style rather than the
 * operating system's. The native `title` takes about a second to appear and cannot put the
 * shortcut on its own line, which is exactly what a toolbar is asked for most. */
for (const [id, title, key] of [
  ['symBtn', 'Change symbol', 'Ctrl F'],
  /* A thunk, so the tip can name the market type at the widths where the button has folded it
     away. See the note on .mkt above and attachTip in chrome.js. */
  ['venueBtn', () => (S.market ? `Change venue - currently ${venueLabel(S.venue)}, ${S.market}` : 'Change venue')],
  ['tfBtn', 'All periods and bar types'],
  ['tickDown', 'Coarser rows'],
  ['tickUp', 'Finer rows'],
  ['clusterBtn', 'Cluster type'],
  ['textBtn', 'Cluster text'],
  ['indicatorsBtn', 'Indicators, metrics and order flow'],
  ['alertBtn', 'Add an alert at the last price'],
  ['replayTopBtn', 'Replay from the visible left edge'],
  ['undoBtn', 'Undo', 'Ctrl Z'],
  ['redoBtn', 'Redo', 'Ctrl Shift Z'],
  ['dateInput', 'The day on screen'],
  ['nowBtn', 'Jump to now and resume the live tape'],
  ['snapBtn', 'Save a PNG of the chart'],
  ['settingsBtn', 'Chart settings'],
  ['themeBtn', 'Theme - light or dark'],
  ['moreBtn', 'File, Data, Help and Workspaces'],
]) attachTip($(id), title, key);

/* Toolbar icons, from the one set the rest of the application uses.
 *
 * These were Segoe MDL2 Assets - the Windows system icon font - with Unicode dingbats as the
 * fallback everywhere else. Two icon vocabularies on one toolbar, and the winning one was the
 * host operating system's, so on Windows the chrome wore Control Panel's gear beside Lucide's
 * drawing tools. A product that borrows the OS's icons on a web page reads as a utility someone
 * bundled, and on a Mac the same toolbar fell back to ⚙ and ✎ rendered by whatever symbol font
 * happened to be first - which is worse, because some ship them as colour emoji.
 *
 * One set, drawn at one weight, on every platform. Same pattern the phone bar already used. */
for (const host of document.querySelectorAll('.ic[data-ic]')) {
  /* 15, not 18: the toolbar's control rung is 22-28px and an 18px filled-outline glyph filled
     it edge to edge - the read was "cheap icon set" (owner, 21z.33). 15 is the size the
     reference draws the same glyphs at, with air around them. */
  host.replaceChildren(lucide(host.dataset.ic, Number(host.dataset.size) || 15));
}

$('themeBtn').addEventListener('click', () => openThemePanel({
  get: (p) => cfg(p),
  set: (p, v2) => setV(S.settings, p, v2),
  apply: () => {
    saveSettings(S.settings);
    api.apply();
    toShell({ t: 'theme' });   // the frame is a different document; it has to be told
  },
}));
$('dateInput').addEventListener('change', (e) => {
  const v = e.target.value;
  if (!v) return;
  /* A FUTURE DATE IS A DRAWING SURFACE, not a data request. No bars exist past today, so loading
     one would blank the chart; instead the view PANS along the unbounded axis until the chosen
     date sits at the right edge - today's tape stays loaded behind it, the axis reads 2028, and
     levels can be drawn there. Today and the past keep loading bars exactly as before. */
  const t = Date.parse(v + 'T00:00:00Z');
  if (Number.isFinite(t) && t > Date.parse(todayUtc() + 'T00:00:00Z')) {
    S.followNow = false;
    e.target.value = todayUtc();      /* the DATA stays on today; only the view travels */
    S.date = todayUtc();
    const total = S.bars.length;
    const idx = Tools.barIndexOfTime(t);
    if (total && Number.isFinite(idx)) {
      setRight((total - 1) + Math.max(1, idx), 'go-to-date');
      commitView();
      schedule();
      return;
    }
  }
  S.date = v;
  S.followNow = v === todayUtc();
  commitView();
  S.autofit = true;
  loadBars();
});
$('nowBtn').addEventListener('click', () => {
  S.followNow = true;
  S.date = todayUtc();
  setRight(null, 'now-button');
  commitView();
  S.autofit = true;
  loadBars();
});

/* ------------------------------------------------------------ deep links
 * #settings/<group> opens a settings panel directly, and #symbol opens the picker. Cheap to
 * support, and it makes every panel addressable rather than buried behind a menu. */

function applyHash() {
  const h = location.hash.replace(/^#/, '');
  if (!h) return;
  if (h === 'symbol') {
    $('symBtn').click();
    return;
  }
  const m = /^settings\/(\w+)$/.exec(h);
  // same routing as everywhere else: an indicator with its own window gets its own window
  if (m && S.settings[m[1]]) api.openSettings(m[1]);
}
addEventListener('hashchange', applyHash);

/* Last line of defence for view state. Every path that changes the instrument, timeframe, tick,
   date or follow flag calls commitView - but "every path" is a claim that decays, and losing a
   tick size because one handler was added without it is exactly the failure this is here for.
   pagehide covers closing, reload and navigation; visibilitychange covers a tab being backgrounded
   and then killed, which pagehide does not fire for on every platform. */
addEventListener('pagehide', () => { try { commitView(); } catch { /* nothing to save */ } });
addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    try { commitView(); } catch { /* nothing to save */ }
    return;
  }
  /* Waking up. A tab asleep for hours kept its old bars and resumes the live stream from NOW,
     which leaves the away period as a hole in the chart until someone reloads by hand - "gap in
     chart after I went out for a couple hours" was the exact report. If the newest bar is more
     than two periods stale, refetch; the server recorded the away hours all along. */
  try {
    const last = S.bars[S.bars.length - 1];
    if (last && Date.now() - last.timeStart > tfMinutes() * 60_000 * 2 + 60_000) loadBars();
  } catch { /* a failed refresh must never break the wake-up */ }
});

/* -------------------------------------------------------------------- boot */

/* ?set=tpo.show:1,chart.clusterMode:Delta%20Cluster - override settings from the URL.
 * Useful for sharing a configuration and for checking a mode without clicking through dialogs.
 *
 * Both spellings work: comma-separated in one parameter, and the ?set=a:1&set=b:2 form a hand
 * reaches for. Accepting only the first spelling meant the other silently applied ONE override and
 * ignored the rest - which quietly invalidated a verification run that looked like it passed. */
const setParams = new URLSearchParams(location.search).getAll('set').join(',');
for (const pair of setParams.split(',')) {
  if (!pair) continue;
  const i = pair.indexOf(':');
  if (i < 0) continue;
  const path = pair.slice(0, i);
  const raw = decodeURIComponent(pair.slice(i + 1));
  const [g, k] = path.split('.');
  const f = S.settings[g]?.fields?.[k];
  if (!f) continue;
  if (f.kind === 'bool') f.value = raw === '1' || raw === 'true';
  else if (f.kind === 'num') f.value = Number(raw);
  else if (f.kind === 'rows') f.value = raw.split('|');
  else f.value = raw;
}

/* Re-apply the look AFTER the URL overrides, or `?set=appearance.chromeTheme:Nord` writes the
   field and nothing repaints - the boot call ran before the override existed. */
applyAppearance(cfg('appearance.theme'), S.settings);
applyChromeTheme(cfg('appearance.chromeTheme'));
applyUiType(cfg('appearance.uiScale'), cfg('appearance.uiFont'));
applyPalette(S.settings.colors.fields);

/* A panel opened by the shell inherits the instrument of the pane it was split from, so a new
 * panel arrives showing something rather than defaulting elsewhere. */
/*
 * WHAT A TAB IS, WRITTEN ONTO A TAB - from the same `src` shape the drag payload carries.
 *
 * Two doors need it: a panel the shell opens carries its instrument or its view in the query, and
 * a tab dropped INTO this panel from another one arrives as the same object over postMessage. It
 * was written out once for the query and would have been written out again for the drop, which is
 * how two doors onto one idea start disagreeing about the liquidation map's coin.
 */
function applySrcToTab(t, src) {
  if (!src) return t;
  /* A CELL SAVED WHEN TPO FLOW WAS A VIEW is a chart in profile dress now, and the layout that
     holds it must not lose it. Translated here rather than in the view branch below, because the
     whole point is that it stops being a view: it keeps the instrument the pane was placed
     beside instead of having its symbol stripped and landing on the instrument picker. */
  if (src.view === 'tpoflow') {
    src = { ...src, view: null, tpoMode: true, tf: src.tf || TPO_MODE_TF };
  }
  /* Through a URL it arrives as a string, and the string "false" is as truthy as "1" - so the
     one value that must not turn the mode on is spelled out. */
  if (src.tpoMode && src.tpoMode !== 'false') t.tpoMode = true;
  if (src.symbol) t.symbol = src.symbol;
  if (src.venue) t.venue = src.venue;
  if (src.tf) t.timeframe = src.tf;
  if (src.tick) t.tick = Number(src.tick) || t.tick;
  /* The contract KIND travels with the instrument, for a chart as well as for a book. It used to
     be read only for a view, so a chart tab arrived with no market and the panel had to guess one
     from the symbol - which works only as long as no venue lists the same name both ways. */
  if (src.market) t.market = src.market;
  /* A tab that IS a view: it opens as a fresh tab already on that view, and the view page takes
     the stage the moment the tab is read. */
  if (src.view) {
    const view = src.view;
    t.fresh = true;
    t.view = view;
    t.name = VIEW_NAMES[view]
      || (view.startsWith('wallet:')
        ? (ROOM_NAMES[view.split(':')[2]] || (view === 'wallet:' ? 'Wallets' : 'Wallet'))
        : 'New Tab');
    /* SOME VIEWS HAVE AN INSTRUMENT and some cannot have one, and clearing the symbol for all of
       them was right while every view was market-wide. The order book is per instrument: a cell
       placed from the widget drawer carries the symbol it was opened beside, and deleting it here
       sent that cell to the instrument picker instead of to the book it was asked for. */
    if (!INSTRUMENT_VIEWS.has(view)) delete t.symbol;
  }
  return t;
}

/* A panel opened by the shell inherits the instrument of the pane it was split from, so a new
 * panel arrives showing something rather than defaulting elsewhere. */
if (PANEL) {
  const q = {};
  for (const k of ['symbol', 'venue', 'tf', 'tick', 'view', 'market', 'coin', 'tpoMode']) {
    if (QS.get(k)) q[k] = QS.get(k);
  }
  /* A CELL THAT IS NO LONGER A VIEW MUST STOP BEING TOLD IT IS ONE.
   *
   * The shell copies the layout's `src` into this query and adds `bare=1` whenever that src names
   * a view, and it only drops the view when a frame sends `unbare`. Hand a view cell an
   * instrument in a build that never sent that message and the layout keeps the view for ever -
   * so every load re-applies it over the saved chart tab and strips the chrome again. That is the
   * owner's report exactly: BTCUSD opening as a liquidation map with nothing at the top and
   * nothing down the left, and no control on screen to change either, because the controls are
   * what bare removes.
   *
   * THE EVIDENCE IS THE SAVED TAB, NOT THE ONE IN MEMORY. Both cases arrive with `view=…&bare=1`,
   * so the query cannot tell them apart - but a cell that was handed an instrument WROTE a tab for
   * this panel, and a view cell that has never been anything else has no record at all. loadTabs
   * hides that by falling back to a default BTCUSD tab, which names a symbol and carries no view;
   * reading it instead of the store un-bared every fresh map, feed and news cell into a chart with
   * a toolbar over it. So: a SAVED record whose active tab names a symbol and no view.
   *
   * It says so once, here, and the shell forgets the view for good. */
  if (q.view) {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(
        PANEL === 'p1' ? 'orderflow.tabs.v2' : `orderflow.tabs.v2.${PANEL}`,
      ) || 'null');
    } catch {
      /* no readable record is the same answer as no record: leave the cell as the shell made it */
    }
    const held = saved && Array.isArray(saved.tabs) && saved.tabs.length
      ? saved.tabs[Math.min(saved.active ?? 0, saved.tabs.length - 1)]
      : null;
    if (held && held.symbol && !held.view) {
      delete q.view;
      document.body.classList.remove('bare-chart');
      toShell({ t: 'unbare' });
    }
  }
  if (Object.keys(q).length) {
    applySrcToTab(activeTab(), q);
    saveTabs(TABS, PANEL);
  }
}

tabToState();
paintTabs();
/* The hide-tabs chevron is GONE, and deliberately: it sat at the end of the strip that carries
 * the viewport controls, so one mis-click made the reset/lock/zoom set - controls a chart cannot
 * be driven without - vanish behind an 11px handle. An install that stored the hidden state is
 * un-hidden once here and the stored flag cleared. */
try { localStorage.removeItem('orderflow.tabsHidden.v1'); } catch { /* private mode */ }
{
  const strip = $('tabstrip');
  if (strip) strip.hidden = false;
}

/*
 * THE STRIP'S EMPTY GROUND MOVES THE WHOLE PANEL.
 *
 * Dragging a TAB takes that tab somewhere else, which is right when a panel holds several - but it
 * left no way at all to move the panel itself. A chart with three tabs could be resized and closed
 * and nothing else; rebuilding it on the other side of the grid meant dragging every tab out one
 * at a time. The background of the strip is the title bar every windowing system puts a handle on,
 * so it carries the pane: the shell moves the node and no document reloads.
 *
 * Only from the strip ITSELF. A dragstart that began on a tab bubbles up through here, and acting
 * on it would carry the whole panel every time somebody moved one tab.
 */
{
  const nav = $('tabs');
  if (nav && inShell) {
    nav.draggable = true;
    nav.addEventListener('dragstart', (e) => {
      if (e.target !== nav) return;                 // a tab is being dragged, not the panel
      const ghost = document.createElement('div');
      ghost.className = 'tab-ghost';
      ghost.textContent = TABS.tabs.length > 1 ? `panel - ${TABS.tabs.length} tabs` : 'panel';
      document.body.appendChild(ghost);
      e.dataTransfer.setDragImage(ghost, 12, 14);
      setTimeout(() => ghost.remove(), 0);
      e.dataTransfer.setData('application/x-lc-tab', JSON.stringify({
        panel: PANEL,
        whole: true,
        /* The shell only needs `src` to OPEN something, and a whole panel is never opened - it is
           carried. Sent anyway because the payload is one shape, and a drop that could not read it
           would be refused before it got as far as the move. */
        src: tabSrc(activeTab()),
      }));
      e.dataTransfer.effectAllowed = 'move';
      /* The shell needs to know this drag is a PANEL before the drop, because a drop target may
         not read the payload during dragover - only its types. Without it the centre zone would
         offer to hand a whole panel to another panel as a tab, which is not a thing. */
      toShell({ t: 'tab-drag', whole: true });
    });
    nav.addEventListener('dragend', (e) => {
      if (e.target !== nav) return;
      toShell({ t: 'tab-drag-end' });
    });
  }
}

paintChrome();


/* ?static=N closes the live connections N seconds after boot, keeping whatever data arrived.
 * Headless capture never reaches network idle while server-sent events are open, so without this
 * a live view cannot be screenshotted at all. */
const staticAfter = Number(new URLSearchParams(location.search).get('static') || 0);
if (staticAfter > 0) {
  setTimeout(() => {
    /* EVERY server-sent stream, not just the bar feed. The order book and the liquidation feed
       are new since this was written, and one open stream is enough to stop a headless capture
       ever reaching network idle - which looks exactly like the app hanging. */
    stopLive();
    stopTape();
    stopDom();
    stopRekt();
    document.title = 'Orderflow (static)';
  }, staticAfter * 1000);
}

/* Repaint once the interface face has actually arrived.
 *
 * `font-display: swap` fixes the DOM for free - the browser reflows the text itself - but a canvas
 * does not reflow. Every legend row, pane header and axis figure is measured and painted once, in
 * whatever face was resolved at that instant, and stays in it until something else forces a frame.
 * On a cold load that is the fallback, so the chart's own labels sat in Segoe UI while the chrome
 * around them was already Inter: two typefaces on one screen, which reads worse than either. */
if (document.fonts?.ready) document.fonts.ready.then(() => schedule()).catch(() => {});

await loadSymbols();
/* THE 3,065-PAIR CATALOGUE IS 1.3 MB, AND A PHONE DOES NOT NEED IT TO DRAW A CHART.
 *
 * 3,065 pairs, and nothing on the chart reads it. On the WIRE it is 86 KB - the server gzips, and
 * a list of tickers compresses fifteen to one, so the earlier note here claiming a megabyte and a
 * third was reading Playwright's decompressed body and was wrong about the bandwidth. What it
 * costs is not bandwidth: it is 1.3 MB of JSON parsed on the main thread, on a phone CPU, in the
 * second the chart is trying to appear in. The only thing that does is the instrument picker, and every door into that
 * picker already begins `if (!S.pairs.length) await loadCatalogue()` - eight of them, written
 * that way because the fetch was always allowed to be late.
 *
 * So on a phone it is late: idle time after the chart is up, or the moment the picker is opened,
 * whichever comes first. A desktop keeps the eager fetch, where a megabyte costs nothing and the
 * picker should open instantly.
 *
 * AFTER THE FIRST FRAME, not on the first idle. requestIdleCallback was the first attempt and it
 * is the wrong instrument: its timeout is a MAXIMUM, not a minimum, so it fires at the first gap
 * in the main thread - measured at 283ms, which is while the module graph is still arriving and
 * seven hundred milliseconds before the chart appears. bootDone() is the actual condition, so it
 * is the actual hook; the timeout behind it is for the paths that never reach a first frame, like
 * a tab that opens straight onto a view. */
if (!PHONE) void loadCatalogue();
else {
  let asked = false;
  const late = () => { if (asked) return; asked = true; void loadCatalogue(); };
  onBootDone(late);
  /* The picker's doors await this fetch, so the earlier it starts the less a first open waits:
     6s of grace was a pause he could feel on the + sheet's map and TPO doors. 2.5s is still past
     the first frame, and the press on the + itself is the earliest hint of intent - warm there. */
  setTimeout(late, 2500);
  $('mtabs').addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('.mtabs-add')) late();
  }, { capture: true });
}
await loadBars();
infoRow(null);
applyHash();

/* THE VERSION HEARTBEAT - for a session that outlives its own code.
 *
 * This app is left open for days: a kiosk window on the PC, a home-screen tab on the phone. A
 * session opened before a fix shipped never sees that fix, and the reports come back as ghosts -
 * "the chart stops me at the last candle" against a wall that has been gone for days (21k.13,
 * again on 21z.5), with "restart the app" as the only cure each time. So the app now checks
 * itself: on wake and every five minutes it fetches chart.html fresh (no-store), reads the
 * server's __REL stamp, and if it differs from the one this session booted with, reloads once.
 * The check never fires under his hand (a drag, a pinch, a held readout) and an in-sync session
 * just fetches a few kilobytes and carries on, so the cost of forever-current is nothing felt. */
const REL_BEAT_MS = 5 * 60 * 1000;
let relBeatAt = 0;
async function relBeat() {
  if (document.hidden || drag || pinch || timeDrag || scaleDrag || (touchHold && touchHold.active)) return;
  relBeatAt = Date.now();
  try {
    const res = await fetch(`/chart.html?hc=${relBeatAt}`, { cache: 'no-store' });
    if (!res.ok) return;
    const m = /window\.__REL\s*=\s*'([^']+)'/.exec(await res.text());
    if (!m || m[1] === window.__REL) return;
    const last = Number(sessionStorage.getItem('__relBeat') || 0);
    if (Date.now() - last < 60000) return;  // a flapping deploy must not loop the reload
    sessionStorage.setItem('__relBeat', String(Date.now()));
    location.reload();
  } catch { /* offline or mid-deploy - the next beat retries */ }
}
setInterval(relBeat, REL_BEAT_MS);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - relBeatAt > 30000) void relBeat();
});
