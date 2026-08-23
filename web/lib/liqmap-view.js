/* The Liquidation Map - the HyperDiscipline heatmap, ported 1:1, as a full view.
 *
 * This was a floating window drawing bars out of the right edge; the owner's verdict was "very
 * far off - copy it 1:1", and the reference is his own HyperDiscipline build, whose canvas code
 * this file now follows line for line. The look that build settled on, in its own words: clean
 * flat horizontal lines, red longs below and green shorts above, thickness and opacity by
 * notional - the old Hyperdash style, not the CoinGlass glow. It hand-rolled the canvas for one
 * reason that still holds: liquidation levels sit 30-90% away from price, and no chart library
 * will scale its price axis to show them, so the axis here fits the candles UNION the central
 * 96% of liq notional and both are always on screen.
 *
 * And it is a VIEW now, not a window: it takes the new-tab stage the way Flows does, so the map
 * fills the panel and earns real split-screen - chart on one side, the map on the other. What
 * the reference could not do, this keeps from the first port: click any level and the drill-in
 * shows WHOSE it is, straight through to the wallet inspector.
 */

import { lucide } from './icons.js';
/* THE CHART'S OWN CANDLE, not a second implementation of one. This drew its own wick-and-body with
   its own two colours, which is why it never looked like the chart the owner spends his day in -
   different proportions, different palette, no candle MODE at all. drawCandle is what app.js calls
   for every bar it paints, and PALETTE is module state that app.js has already applied the user's
   theme to, so importing them here means this pane inherits both by construction. */
import { drawCandle, PALETTE, cfont } from './draw.js';
import * as liqheat from './liqheat.js';
import { shareShot } from './liqshot.js';
import { notice } from './ask.js';
import { openLiqLevel, profileCanvas } from './liqmap-panel.js';
import { openWallet } from './wallet-window.js';
import { renderLiqPage } from './liqpage.js';

const REFRESH_MS = 20_000;

/* The reference's exact constants. */
const PRICE_AXIS_W = 62;
const TIME_AXIS_H = 22;
const TOP_PAD = 10;
/* HOW MUCH ROOM THE CHROME NEEDS ABOVE THE PLOT: the toolbar strip, a gap, and the line of OHLC
   under it. Both views carry exactly one strip now - the heatmap's controls used to be a second
   floating row, which is where the old 66 came from - so there is one number and the two views
   agree by construction. */
const HEAT_HEAD = 46;
/* And the same for the map and the stops, which carry ONE row of controls. Without it the plot
   started at the very top of the canvas, so a level near the top of the band was drawn underneath
   the tab row, and the "$X short liqs above" marker printed through the timeframe pills. */
const WALL_HEAD = 46;
/* THE APPLICATION'S OWN INKS, read at draw time.
 *
 * These were '#ff7a8a' and '#4ade80' - Tailwind's rose-400 and green-400, which is a palette this
 * product does not use anywhere else. That is the single most concrete reason the map did not look
 * like the rest of the tool: a candy green bar drawn behind a teal candle is two colour systems in
 * one pane, and the eye reads the mismatch long before it reads the data.
 *
 * PALETTE.rektLong / rektShort are what the in-chart liquidation indicator already draws with, so
 * borrowing them means the map and the Rekt overlay say the same thing in the same colour by
 * construction rather than by two people choosing similar hexes.
 *
 * FUNCTIONS, not constants. app.js mutates PALETTE in place when the user changes theme; a
 * module-level const would freeze whatever the palette happened to be when this file was first
 * imported, and the map would keep the old theme's colours until a reload. */
const inkLong = () => PALETTE.rektLong;    // longs liquidate BELOW the mark - forced selling
const inkShort = () => PALETTE.rektShort;  // shorts liquidate ABOVE - forced buying

const DAY = 86_400_000;
const TF_OPTS = [
  { id: '5m', res: '5m', lookbackMs: 1.5 * DAY },
  { id: '15m', res: '15m', lookbackMs: 4 * DAY },
  { id: '1h', res: '1h', lookbackMs: 12 * DAY },
  { id: '4h', res: '4h', lookbackMs: 45 * DAY },
  { id: '1d', res: '1d', lookbackMs: 240 * DAY },
];
/* HOW FAR BACK THE HEATMAP LOOKS, and at what candle resolution. MODULE SCOPE, deliberately: the
   control row that offers these is built near the top of renderLiqmap while the heat renderer
   that consumes them sits near the bottom, so a const declared between the two puts the control
   row inside its own temporal dead zone and the whole view throws on open - which is exactly what
   happened, and what verify:tdz exists to catch. */
const HEAT_WINDOWS = [
  { id: '24h', label: '24H', ms: 86_400_000, res: '5m' },
  { id: '3d', label: '3D', ms: 3 * 86_400_000, res: '15m' },
  { id: '7d', label: '7D', ms: 7 * 86_400_000, res: '1h' },
  { id: '30d', label: '30D', ms: 30 * 86_400_000, res: '4h' },
];
const heatWin = () => HEAT_WINDOWS.find((w) => w.id === st.heatWin) || HEAT_WINDOWS[0];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const clampN = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

const fmtUsd = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B`
  : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}k`);

const fmtPx = (n) => {
  if (!Number.isFinite(n)) return '--';
  const dp = n >= 1000 ? 0 : n >= 1 ? 2 : 5;
  return n.toLocaleString('en-US', { maximumFractionDigits: dp });
};

function hexA(hex, a) {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* THE AXIS COLUMNS ARE A FRAME, not two strips of empty canvas with numbers on them.
 *
 * The price labels were drawn straight onto the plot's own black, hard against the ends of the
 * liquidation bars, with nothing between the data and the scale. That is the difference between a
 * chart and a canvas somebody printed numbers on: every real charting surface, this application's
 * own included, gives the scale a column of its own and a hairline to stand on. Without it the
 * bars appear to run underneath the figures and the eye has nowhere to stop.
 *
 * Both map views call this before they draw their scales, so the two panes cannot drift apart -
 * the wall and the heat field are the same instrument in two moods, and an axis that is drawn one
 * way in one and another way in the other is the tell that they were built separately.
 */
/* Does this legend fit between where it starts and the price axis?
 *
 * Measured from the LEFT INSET the legend actually begins at, which the first version left out -
 * so a line that overflowed by exactly the inset was judged to fit, printed, and then lost its
 * last field to the per-field guard anyway. Both checks have to be measuring the same space or the
 * shorter form never runs. */
function legendFits(ctx, rows, startX, plotRight) {
  const need = rows.reduce((n, r) => n + ctx.measureText(r[0]).width + 5, 0);
  return startX + need <= plotRight - 4;
}

function drawAxisFrame(ctx, w, h, plotRight, plotBottom) {
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(plotRight, 0, w - plotRight, h);
  ctx.fillRect(0, plotBottom, w, h - plotBottom);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  /* Half-pixel offsets. A one-pixel line on an integer coordinate straddles two device pixels and
     is drawn as two grey ones, which is what makes a hand-rolled canvas look soft next to a chart
     that does not. */
  ctx.moveTo(plotRight + 0.5, 0);
  ctx.lineTo(plotRight + 0.5, plotBottom + 0.5);
  ctx.lineTo(0, plotBottom + 0.5);
  ctx.stroke();
}

/* The reference's price fit: candles UNION the central 96% of liq notional (2% of notional
   trimmed off each tail, so one far-out whale cannot flatten the map) UNION the mark, 4% pad. */
/* A liquidation price this far from the mark is not a liquidation price.
 *
 * Hyperliquid reports a `liquidationPx` per position and some of them are nonsense - BTC's map
 * carries a bucket at 163 BILLION against a mark of 77,000. One row like that is enough to defeat
 * a trim-by-weight, because the trim walks in from the ends by notional and a garbage row can
 * carry real notional. It set the top of the axis, the whole map was drawn into the bottom
 * fortieth of the canvas, and the price path flattened into a single white line - which is exactly
 * what a chart looks like when its scale has been hijacked by one bad number.
 *
 * Twenty times either way is far past any real liquidation and nowhere near 2,000,000x. */
const SANE_MULT = 20;
export function saneBuckets(buckets, mark) {
  if (!Number.isFinite(mark) || mark <= 0) return buckets;
  return buckets.filter((b) => Number.isFinite(b.price) && b.price > mark / SANE_MULT && b.price < mark * SANE_MULT);
}

/* How far from the mark the DEFAULT view reaches. The levels genuinely run to -64%/+78% on BTC, and
 * showing all of it means price moves a couple of pixels - the band has to be readable first and
 * complete second, because the far tail is what the cumulative panel is for. Stretch and pan reach
 * the rest, and Reset comes back here.
 *
 * TIGHTENED from 0.28. At plus and minus twenty-eight per cent the price action occupied about a
 * third of the pane and the candles were a thin ribbon through the middle - which is what "not the
 * same chart" meant. Fifteen puts the candles across roughly two thirds of it while still carrying
 * the dense part of the ladder above and below, and the floor below never crops the candles
 * whatever this is set to. */
const DEFAULT_AWAY = 0.15;

function fitPriceRange(candles, buckets, mark) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of candles) {
    if (c.l < lo) lo = c.l;
    if (c.h > hi) hi = c.h;
  }
  const rows = saneBuckets(buckets, mark)
    .map((b) => ({ price: b.price, n: (b.longNotional || 0) + (b.shortNotional || 0) }))
    .filter((b) => Number.isFinite(b.price) && b.n > 0)
    .sort((a, b) => a.price - b.price);
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (total > 0) {
    /* A tenth from each end rather than a fiftieth. At 2% the band still reached -90%/+175%,
       because the notional really is spread that wide; the trim has to be strong enough to
       describe where the WEIGHT is. */
    const lim = total * 0.10;
    let acc = 0;
    let loIdx = 0;
    let hiIdx = rows.length - 1;
    for (let i = 0; i < rows.length; i++) { acc += rows[i].n; if (acc >= lim) { loIdx = i; break; } }
    acc = 0;
    for (let i = rows.length - 1; i >= 0; i--) { acc += rows[i].n; if (acc >= lim) { hiIdx = i; break; } }
    lo = Math.min(lo, rows[loIdx].price);
    hi = Math.max(hi, rows[hiIdx].price);
  }
  if (Number.isFinite(mark) && mark > 0) {
    lo = Math.min(lo, mark);
    hi = Math.max(hi, mark);
    /* Never open wider than the default reach - but never crop the candles either. The price
       action is the thing the levels are read AGAINST; a band that hides it is not a chart. */
    let cLo = Infinity;
    let cHi = -Infinity;
    for (const c of candles) { if (c.l < cLo) cLo = c.l; if (c.h > cHi) cHi = c.h; }
    const capLo = Math.min(mark * (1 - DEFAULT_AWAY), Number.isFinite(cLo) ? cLo : Infinity);
    const capHi = Math.max(mark * (1 + DEFAULT_AWAY), Number.isFinite(cHi) ? cHi : -Infinity);
    lo = Math.max(lo, capLo);
    hi = Math.min(hi, capHi);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi) return null;
  const pad = (hi - lo) * 0.04;
  return [Math.max(0, lo - pad), hi + pad];
}

/* ------------------------------------------------------------------ state */

let st = null; // the whole live view; null when closed

/* One map per mount - see the note in flows-view. `st` stays for the single-tab path that every
   handler in this module already closes over; the set is what lets a caller with no handle sweep,
   and what will let the grid hold two maps at once. */
const live = new Set();

/* WHICH COIN THE MAP IS ON, for anyone outside it who needs to carry the map somewhere.
 *
 * The coin lives in this view's own state and nothing else could read it, so dragging a Liq Map
 * tab into a split re-opened the map on the default rather than on the market you were looking at
 * - the tab knew it was a map, and nothing knew WHICH map. null when no map is mounted, which is
 * the honest answer and lets the caller fall back.
 */
export function liqmapCoin() {
  return st ? st.coin || null : null;
}

export function closeLiqmapView() {
  for (const inst of [...live]) inst.destroy();
  if (!st) return;
  clearInterval(st.timer);
  st.offKey?.();
  st.ro?.disconnect();
  st.root.remove();
  st = null;
}

/* The heatmap's three choices persist: a reading tool whose contrast and window reset every time
   the tab is opened is a tool nobody tunes. localStorage rather than the settings tree because
   they belong to this view, not to the chart. */
const K_WIN = 'orderflow.liqheat.window';
const K_RAMP = 'orderflow.liqheat.ramp';
const K_GAIN = 'orderflow.liqheat.gain';
const K_SIDE = 'orderflow.liqheat.side';
const K_HITS = 'orderflow.liqheat.hits';
const read = (k, dflt) => {
  try { return localStorage.getItem(k) ?? dflt; } catch { return dflt; }
};
const write = (k, v) => {
  try { localStorage.setItem(k, String(v)); } catch { /* private mode - the view still works */ }
};

export function renderLiqmap(host, handlers = {}) {
  closeLiqmapView();
  const root = el('div', 'lv-root');
  host.appendChild(root);

  st = {
    root,
    coin: handlers.coin ? String(handlers.coin).toUpperCase() : (st?.coin || 'BTC'),
    coins: [],
    m: null,
    candles: [],
    mode: 'wall',   // 'wall' (the live map) | 'heat' (the archive as time x price)
    history: null,  // { snapshots } once loaded for the current coin
    heatCandles: [],// the price path over the heat window, at that window's resolution
    hits: null,    // realised liquidations over the heat window; null = not read yet
    marks: null,   // those hits merged in pixel space, keyed on the geometry that made them
    flash: null,   // a short-lived confirmation drawn on the canvas
    selectedPrice: null, // the level the drill-in window is open on, lit like a hover
    pinch: null,   // a two-finger gesture in progress
    overCanvas: false, // the pointer is over the plot, which is what arms the keyboard
    offKey: null,
    showHits: read(K_HITS, '1') !== '0',
    heatDays: null, // which UTC days the archive holds for this coin
    heatField: null,// the built raster, keyed on everything it is a picture of
    heatWin: read(K_WIN, '24h'),
    ramp: read(K_RAMP, 'viridis'),
    heatGain: Number(read(K_GAIN, '')) || 1,
    heatSide: read(K_SIDE, 'both'),
    tf: '1h',
    view: null,        // { t0, t1 } ms, null = full
    priceZoom: 1,
    priceOff: 0,
    hover: null,
    drag: null,
    priceDrag: null,
    geom: null,
    timer: 0,
    /* null = not read yet; { empty: true } = read and there are none. The panel says different
       things for those two and must be able to tell them apart. */
    stops: null,
    ro: null,
  };

  /* ---- head: back, name, coin search + pills, tracked count ---- */
  const head = el('div', 'lv-head');
  if (handlers.onBack) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => { closeLiqmapView(); handlers.onBack(); });
    head.appendChild(back);
  }
  const title = el('div', 'lv-title');
  /* Two spellings of one name, and the CSS picks. A title that ellipsises to "Liquida" is worse
     than a short one: the reader gets a word that is not a word and still learns nothing. */
  const nameEl = el('span', 'lv-name', 'Liquidation Map');
  const shortEl = el('span', 'lv-name lv-name-short', 'Liq Map');
  title.append(nameEl, shortEl);
  const status = el('span', 'lv-status', '');
  /* ONE place decides what this says. It was set only inside loadMap, so switching tabs left the
     other tab's sentence sitting over the panel until the next twenty-second refresh. */
  const syncStatus = () => {
    status.textContent = st.mode === 'stops'
      ? (st.stops && !st.stops.empty
        ? `Hyperliquid - ${st.stops.walletCount} account${st.stops.walletCount === 1 ? '' : 's'} with resting stops`
        : 'Hyperliquid - resting stops')
      : (st.m ? `Hyperliquid - ${st.m.whaleCount} accounts tracked` : '');
  };
  title.appendChild(status);
  head.appendChild(title);

  const wrap = el('span', 'im-searchwrap lv-search');
  wrap.appendChild(lucide('search', 14));
  const inp = el('input', 'search im-search');
  inp.placeholder = 'Coin';
  wrap.appendChild(inp);
  head.appendChild(wrap);
  const pillrow = el('span', 'lv-pills');
  head.appendChild(pillrow);
  root.appendChild(head);

  /* ---- body: the map canvas with its overlays, and the wallet board beside it ---- */
  const body = el('div', 'lv-body');
  const stage = el('div', 'lv-stage');
  const cv = document.createElement('canvas');
  cv.className = 'lv-canvas';
  stage.appendChild(cv);

  /* THE MAP TAB IS HIS PAGE.
   *
   * There were two liquidation maps in the new-tab list - "we have two liquidation heat maps now,
   * and I only want one" - because the HyperDiscipline page had been built as a view of its own
   * beside this one. They answer the same question, so they are one instrument now: the page is
   * the tab you land on, and the field and the stops are a tab away. What the Map tab used to draw
   * - a wall of levels over candles, under a search field and a rail of coin chips - is the thing
   * he called generated. His page is a document with a hierarchy; that was a control panel with a
   * picture in it.
   *
   * It goes INSIDE the stage rather than beside it, so the Map / Heatmap / Stops strip floats over
   * the page exactly as it floats over the canvas and the three tabs never move. */
  const page = el('div', 'lv-page');
  page.hidden = true;
  stage.appendChild(page);

  /* Wall or Heatmap: the live map answers "where are the walls NOW"; the heat view answers
     "which walls did price walk into" - the archive the server has been writing every five
     minutes since the sweep began, drawn as time x price. */
  const moderow = el('div', 'lv-moderow');
  /* The words follow the owner's, and the reference's. The liquidation chart he asks for by name
     - levels drawn across the plot with price on top - is what HyperDiscipline called the HEATMAP,
     so that is what the tab says. The other view is the recorded sweep played back over time,
     which is a history, and calling THAT the heatmap is what sent him to the wrong tab. */
  /* STOPS is the third: where traders have said they will get out, against the other two, which
     say where the venue will do it for them. The reference carries it as a sibling tab and it is
     the same question asked one step earlier, so it sits beside them rather than in a window. */
  /* THE WORDS THE MARKET USES, which is not the words the first port used.
   *
   * These read Heatmap / History / Stops, where 'Heatmap' opened the live wall of levels and the
   * time-by-price field - the thing every trader on earth means by a liquidation heatmap - was
   * filed under 'History'. Somebody looking for the heatmap therefore found the other view and
   * concluded we did not have one. CoinGlass ships both instruments under exactly these two
   * names, MAP for where the walls are right now and HEATMAP for the field over time, so those
   * are the names.
   *
   * Recorded because it has been the other way round once already: the earlier note here argued
   * that HyperDiscipline called the wall view its heatmap and that renaming it 'sent him to the
   * wrong tab'. That was true of a build with only two tabs and no field worth looking at. */
  for (const m of [['wall', 'Map'], ['heat', 'Heatmap'], ['stops', 'Stops']]) {
    const b = el('button', 'lv-tf' + (st.mode === m[0] ? ' on' : ''), m[1]);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (st.mode === m[0]) return;
      st.mode = m[0];
      for (const x of moderow.children) x.classList.toggle('on', x.textContent === m[1]);
      syncMode();
      st.view = null;
      st.priceZoom = 1;
      st.priceOff = 0;
      if (st.mode === 'heat') {
        if (!st.history) loadHistory();
        if (!st.heatCandles.length) loadHeatCandles();

        if (st.showHits && st.hits == null) loadHits();
      }
      if (st.mode === 'stops' && !st.stops) loadStops();
      render();
      paintSide();
      syncStatus();
    });
    moderow.appendChild(b);
  }
  /* ONE ROW HOLDS BOTH. They were positioned independently, the mode tabs at left:8 and the
     timeframes at a hard-coded left:138 - which is the width two mode tabs happened to occupy. A
     third tab overflowed under the timeframe pills, and because the pills sit on top they SWALLOWED
     the click: the Stops tab rendered perfectly and could not be pressed. A flex row with a gap
     cannot develop that problem again whatever either group grows to hold. */
  const toprow = el('div', 'lv-toprow lv-strip');
  toprow.appendChild(moderow);

  /* A CONFIRMATION IS NOT A DECISION. Drawn on the canvas for a couple of seconds and gone -
     a window that has to be dismissed to get back to the thing you just captured is the wrong
     weight for "done". Failures still open a window, because those have to be read. */
  const flash = (text) => {
    st.flash = { text, until: Date.now() + 2600 };
    render();
    setTimeout(() => {
      if (st && st.flash && Date.now() >= st.flash.until) { st.flash = null; render(); }
    }, 2700);
  };

  /* THE PICTURE HAS TO BE ABLE TO LEAVE. Every liquidation heatmap anybody has ever seen, they saw
     as a screenshot - that is how this instrument travels. Until now the only way to make one was
     the reader's own snipping tool, which crops badly, keeps no context and carries no
     attribution. On the tab row rather than the heatmap's own control line, because the map and
     the stops are just as worth posting. */
  const shot = el('button', 'lv-shot');
  shot.type = 'button';
  shot.title = 'Copy this view as an image';
  shot.appendChild(lucide('camera', 14));
  shot.addEventListener('click', async () => {
    if (shot.disabled) return;
    shot.disabled = true;
    const instrument = st.mode === 'heat' ? 'Liquidation heatmap'
      : st.mode === 'stops' ? 'Stop map' : 'Liquidation map';
    const what = await shareShot(cv, {
      coin: st.coin,
      instrument,
      window: st.mode === 'heat' ? heatWin().label : st.tf.toUpperCase(),
      ms: Date.now(),
      host: location.host || 'liquiditycharts.xyz',
      /* Cut the band the DOM controls float over. On the heatmap that is two rows; elsewhere it
         is one, and the legend under it is drawn on the canvas and has to survive. */
      cropTop: st.mode === 'heat' ? HEAT_HEAD - 16 : TOP_PAD + 14,
    });
    shot.disabled = false;
    /* Say which one happened - telling somebody their image is on the clipboard when it is in
       their downloads folder is worse than saying nothing. A success is a pill on the canvas
       rather than a window: it is a confirmation, not a decision, and a modal that has to be
       dismissed to get back to the thing you just captured is the wrong weight for it. */
    if (what === 'copied') flash('Image copied - paste it anywhere');
    else if (what === 'downloaded') flash('Image saved to your downloads');
    else notice('Could not make an image', 'This browser would not read the canvas back.');
  });
  stage.appendChild(toprow);

  // timeframe row, top-left on the plot - the reference's own placement
  const tfrow = el('div', 'lv-tfrow');
  for (const o of TF_OPTS) {
    const b = el('button', 'lv-tf' + (o.id === st.tf ? ' on' : ''), o.id);
    b.type = 'button';
    b.addEventListener('click', () => {
      st.tf = o.id;
      st.view = null;
      st.priceZoom = 1;
      st.priceOff = 0;
      for (const x of tfrow.children) x.classList.toggle('on', x === b);
      loadCandles();
    });
    tfrow.appendChild(b);
  }
  toprow.appendChild(tfrow);
  toprow.appendChild(shot);

  /* ---- the heatmap's own controls: how far back, which ramp, how hot ----

     Three, and no more. The reference for this instrument carries a window, a set of ramp
     swatches and one intensity slider; everything else it offers belongs to a different question.
     They sit on their own line under the tabs rather than beside them, because the tab row is
     already the widest thing on this canvas at split-screen width. */
  const heatrow = el('div', 'lv-heatrow');
  heatrow.hidden = st.mode !== 'heat';

  const winrow = el('div', 'lv-tfrow');
  for (const wo of HEAT_WINDOWS) {
    const b = el('button', 'lv-tf' + (wo.id === st.heatWin ? ' on' : ''), wo.label);
    b.type = 'button';
    b.title = `Show the last ${wo.label.toLowerCase()} of the archive`;
    b.addEventListener('click', () => {
      if (st.heatWin === wo.id) return;
      st.heatWin = wo.id;
      write(K_WIN, wo.id);
      for (const x of winrow.children) x.classList.toggle('on', x === b);
      st.history = null;
      st.heatField = null;
      st.view = null;
      render();
      loadHistory();
      loadHeatCandles();
      loadHits();
    });
    winrow.appendChild(b);
  }
  heatrow.appendChild(winrow);

  heatrow.appendChild(el('span', 'lv-hsep'));

  /* WHICH SIDE. Our own edge, and the reason to build this on real positions rather than on a
     leverage model: every streak here belongs to an account that is long or short, so the field
     can be asked to show only one of them. A modelled heatmap cannot answer this at all. */
  const siderow = el('div', 'lv-tfrow');
  for (const so of [['both', 'Both'], ['long', 'Longs'], ['short', 'Shorts']]) {
    const b2 = el('button', 'lv-tf' + (so[0] === st.heatSide ? ' on' : ''), so[1]);
    b2.type = 'button';
    b2.title = so[0] === 'long' ? 'Only long liquidations - forced selling, below the mark'
      : so[0] === 'short' ? 'Only short liquidations - forced buying, above the mark'
        : 'Both sides of the book';
    b2.addEventListener('click', () => {
      if (st.heatSide === so[0]) return;
      st.heatSide = so[0];
      write(K_SIDE, so[0]);
      for (const x of siderow.children) x.classList.toggle('on', x === b2);
      st.heatField = null;
      render();
    });
    siderow.appendChild(b2);
  }
  heatrow.appendChild(siderow);

  /* The one control that turns the two halves of the instrument on and off against each other:
     the levels are what COULD happen, the hits are what did. */
  const hitsBtn = el('button', 'lv-tf lv-hits' + (st.showHits ? ' on' : ''), 'Hits');
  hitsBtn.type = 'button';
  hitsBtn.title = 'Liquidations that actually happened, at the price and minute they printed';
  hitsBtn.addEventListener('click', () => {
    st.showHits = !st.showHits;
    write(K_HITS, st.showHits ? '1' : '0');
    hitsBtn.classList.toggle('on', st.showHits);
    if (st.showHits && st.hits == null) loadHits();
    render();
  });
  heatrow.appendChild(hitsBtn);

  heatrow.appendChild(el('span', 'lv-hsep'));

  const ramprow = el('div', 'lv-ramprow');
  for (const [id, r] of Object.entries(liqheat.RAMPS)) {
    const b = el('button', 'lv-ramp' + (id === st.ramp ? ' on' : ''));
    b.type = 'button';
    b.title = r.label;
    b.style.background = `linear-gradient(90deg, ${r.stops.join(', ')})`;
    b.addEventListener('click', () => {
      st.ramp = id;
      write(K_RAMP, id);
      for (const x of ramprow.children) x.classList.toggle('on', x === b);
      st.heatField = null;
      render();
    });
    ramprow.appendChild(b);
  }
  heatrow.appendChild(ramprow);

  heatrow.appendChild(el('span', 'lv-hsep'));

  /* Drawn, not native - the same rule the rest of this app holds to, and the same shape the
     drawing bar's opacity control uses. Turning it up lowers the notional the bright end of the
     ramp stands for, which lifts the ordinary ladder out of the floor colour. */
  const gainWrap = el('div', 'lv-gain');
  gainWrap.appendChild(el('span', 'lv-gainlbl', 'Intensity'));
  const gtrack = el('div', 'lv-gaintrack');
  const gfill = el('div', 'lv-gainfill');
  const gthumb = el('div', 'lv-gainthumb');
  gtrack.append(gfill, gthumb);
  gainWrap.appendChild(gtrack);
  /* gain 1/3 .. 3, geometric, so the middle of the travel is exactly "as measured". */
  const gainToPct = (g) => clampN(50 + (Math.log(g) / Math.log(3)) * 50, 0, 100);
  const pctToGain = (v) => Math.pow(3, (v - 50) / 50);
  const paintGain = (pct) => {
    gfill.style.width = `${pct}%`;
    gthumb.style.left = `${pct}%`;
  };
  paintGain(gainToPct(st.heatGain));
  let gdrag = false;
  const gainAt = (x) => {
    const r = gtrack.getBoundingClientRect();
    return clampN(((x - r.left) / Math.max(1, r.width)) * 100, 0, 100);
  };
  const setGain = (pct, commit) => {
    paintGain(pct);
    st.heatGain = pctToGain(pct);
    st.heatField = null;
    render();
    if (commit) write(K_GAIN, st.heatGain);
  };
  gtrack.addEventListener('pointerdown', (e) => {
    gdrag = true;
    gtrack.setPointerCapture(e.pointerId);
    setGain(gainAt(e.clientX), false);
  });
  gtrack.addEventListener('pointermove', (e) => { if (gdrag) setGain(gainAt(e.clientX), false); });
  const gainEnd = (e) => {
    if (!gdrag) return;
    gdrag = false;
    try { gtrack.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    setGain(gainAt(e.clientX), true);
  };
  gtrack.addEventListener('pointerup', gainEnd);
  gtrack.addEventListener('pointercancel', gainEnd);
  heatrow.appendChild(gainWrap);

  /* ONE STRIP, NOT TWO ROWS OF FLOATING CHIPS.
   *
   * The tabs, the timeframes and the heatmap's own controls were three separate groups scattered
   * on the plot, each chip carrying its own little background - and on the heatmap they took two
   * lines, so the field started sixty-six pixels down. Loose chips on a picture is the look he
   * keeps calling generated; a toolbar is a strip with one edge and one ground. Putting the heat
   * controls in the same row also gives the field back thirty-two pixels of height. */
  toprow.insertBefore(heatrow, shot);

  /* THE CONTROL ROW GIVES WAY BY THE STAGE'S WIDTH, NOT THE WINDOW'S.
   *
   * A media query is the wrong instrument here: this view is a panel in a split grid, so the plot
   * can be four hundred pixels wide inside a sixteen-hundred-pixel window and a viewport query
   * sees nothing wrong while the row runs off the canvas and over the wallet board. Measured off
   * the stage, the same rule holds in a cell, in a phone and full screen.
   *
   * The order things go in is the order they matter: the ramp only changes which colours the
   * field is seen in, so it goes first; the intensity label is a word for a control that is
   * legible without it; the intensity itself is the last to leave, and the window and the side
   * never do, because both change what can be SEEN. */
  const fitHeatRow = (sw) => {
    heatrow.classList.toggle('n1', sw < 790);
    heatrow.classList.toggle('n2', sw < 660);
    heatrow.classList.toggle('n3', sw < 540);
  };

  /* THE BOARD GOES UNDER THE MAP WHEN THERE IS NO ROOM BESIDE IT.
   *
   * The board is a fixed 290px column and the stage takes what is left, which on a phone is about
   * a hundred pixels - so the whole instrument was a sliver of colour beside a list, and the
   * heatmap, which is the reason to open this at all, could not be read. Stacked, the map gets the
   * full width and the board is a scroll away, which is the ordinary answer and the right one.
   *
   * Measured off the ROOT rather than the viewport for the same reason the control row is: this
   * view is a panel in a split grid, and a window-width query cannot tell a phone from a narrow
   * cell in a wide window. Both need the same thing. */
  const fitBody = () => {
    const rw = root.getBoundingClientRect().width;
    if (!rw) return;
    root.classList.toggle('lv-narrow', rw < 720);
    /* 560, not 460: at exactly the old threshold the long title was still on and still did not
       fit, so the header read "Liquidati". A truncated name is worse than a short one. */
    root.classList.toggle('lv-tight', rw < 560);
  };


  const reset = el('button', 'lv-reset', 'Reset');
  reset.type = 'button';
  reset.hidden = true;
  reset.addEventListener('click', () => {
    st.view = null;
    st.priceZoom = 1;
    st.priceOff = 0;
    render();
  });
  stage.appendChild(reset);

  const card = el('div', 'lv-card');
  card.hidden = true;
  stage.appendChild(card);

  body.appendChild(stage);

  const side = el('div', 'lv-side');
  body.appendChild(side);
  root.appendChild(body);

  /* ------------------------------------------------------------- painting */

  /* Hyperliquid's HIP-3 builder dexes namespace their assets - the S&P index arrives as
     "xyz:SP500", crude as "xyz:CL". The prefix names the dex that lists it, which is not what a
     chip is for, so the ticker shows and the full id stays on the control for anyone who needs
     it. Same rule the reference build used. */
  const dispTicker = (c) => (c && String(c).includes(':') ? String(c).split(':').slice(1).join(':') : c);

  const paintPills = (needle) => {
    pillrow.innerHTML = '';
    const q = (needle || '').trim().toUpperCase();
    const list = st.coins.filter((c) => !q || c.includes(q));
    for (const c of [st.coin, ...list.filter((c2) => c2 !== st.coin)].slice(0, 12)) {
      const b = el('button', 'ip-pill' + (c === st.coin ? ' on' : ''), dispTicker(c));
      if (c !== dispTicker(c)) b.title = c;
      b.addEventListener('click', () => {
        st.coin = c;
        st.view = null;
        st.priceZoom = 1;
        st.priceOff = 0;
        st.history = null;
        st.heatField = null;
        st.heatCandles = [];
        st.hits = null;
        st.selectedPrice = null;
        st.marks = null;
        /* Cleared HERE and nowhere else. loadMap keeps the last good map through a failed refresh,
           which is right for a blip and very wrong across a coin change - BTC's ladder drawn under
           ETH's name for one tick is a worse lie than an empty pane. */
        st.m = null;
        st.candles = [];
        st.stops = null;
        loadMap();
        loadCandles();
        if (st.mode === 'heat') { loadHistory(); loadHeatCandles(); loadHits(); }
        if (st.mode === 'stops') loadStops();
        paintPills(inp.value);
      });
      pillrow.appendChild(b);
    }
  };
  inp.addEventListener('input', () => paintPills(inp.value));
  /* Enter commits the first match - a search you can only click out of is half a control. */
  inp.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const q = inp.value.trim().toUpperCase();
    const hit = st.coins.find((c) => c === q) || st.coins.find((c) => c.includes(q));
    if (!hit) return;
    st.coin = hit;
    st.view = null;
    st.priceZoom = 1;
    st.priceOff = 0;
    st.history = null;
    st.heatField = null;
    st.heatCandles = [];
    st.hits = null;
    st.marks = null;
    st.m = null;
    st.candles = [];
    st.stops = null;
    inp.value = '';
    loadMap();
    loadCandles();
    if (st.mode === 'heat') { loadHistory(); loadHeatCandles(); loadHits(); }
    if (st.mode === 'stops') loadStops();
    paintPills('');
  });

  /* THE SIDE PANEL, PORTED FROM LiqSidePanel.jsx.
   *
   * What stood here was ours, not the reference's: a cumulative profile, a Totals row and one
   * merged "Largest positions" list. HyperDiscipline's panel is a different object and the owner
   * asked for that one - the total, then ONE split bar carrying the long/short share, then the two
   * sides as SEPARATE ranked lists. The split bar is the point: two stacked bars make you compare
   * lengths, one divided bar shows the balance in a single glance, which is the question.
   *
   * The rows are its rows too: what they hold and where it goes, in white, over the wallet in
   * small grey; the notional and a tinted distance chip on the right. Five a side, the rest behind
   * a toggle, because a ranked list nobody scrolls is a list of five. */
  const LIQ_PREVIEW = 5;
  const dispCoin = (c) => (c && String(c).includes(':') ? String(c).split(':').slice(1).join(':') : c || '');
  const szText = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
  const pxText = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 1 ? v.toFixed(2) : v.toPrecision(5));

  const liqList = (rows, mark, coin) => {
    const wrap = el('div', 'lvs-list');
    if (!rows.length) {
      wrap.appendChild(el('div', 'lvs-none', 'No tracked liquidations on this side.'));
      return wrap;
    }
    let expanded = false;
    const paint = () => {
      wrap.innerHTML = '';
      for (const r of (expanded ? rows : rows.slice(0, LIQ_PREVIEW))) {
        const row = el('button', 'lvs-row');
        row.type = 'button';
        row.title = 'Open wallet inspector';
        row.addEventListener('click', () => openWallet(r.address));

        const left = el('span', 'lvs-left');
        const sz = r.liqPx ? r.notional / r.liqPx : null;
        const lead = el('span', 'lvs-sz');
        lead.appendChild(el('span', null, sz != null ? `${szText(sz)} ${dispCoin(coin)}` : '--'));
        lead.appendChild(el('span', 'lvs-at', sz != null ? ` @ ${pxText(r.liqPx)}` : ''));
        left.appendChild(lead);
        left.appendChild(el('span', 'lvs-addr', `${r.address.slice(0, 6)}…${r.address.slice(-4)}`));
        row.appendChild(left);

        const right = el('span', 'lvs-right');
        right.appendChild(el('span', 'lvs-usd', fmtUsd(r.notional)));
        if (Number.isFinite(mark) && mark > 0) {
          const away = ((r.liqPx - mark) / mark) * 100;
          right.appendChild(el('span', `lvs-away ${r.side}`,
            `${away >= 0 ? '+' : ''}${away.toFixed(Math.abs(away) >= 10 ? 0 : 1)}%`));
        }
        row.appendChild(right);
        wrap.appendChild(row);
      }
      if (rows.length > LIQ_PREVIEW) {
        const more = el('button', 'lvs-more', expanded ? 'Show less' : `Show ${rows.length - LIQ_PREVIEW} more`);
        more.type = 'button';
        more.addEventListener('click', () => { expanded = !expanded; paint(); });
        wrap.appendChild(more);
      }
    };
    paint();
    return wrap;
  };

  /* The stop list. Same row as the liquidation list - what it holds and where it goes over the
     wallet, notional and distance on the right - because it is the same act of reading, and two
     lists that answer the same shape of question should not need to be learned twice. The size
     comes from the order itself rather than being divided out of a notional, which is the one real
     difference: a stop states its own size. */
  const stopList = (rows, mark, coin) => {
    const wrap = el('div', 'lvs-list');
    if (!rows.length) {
      wrap.appendChild(el('div', 'lvs-none', 'No tracked stops on this side.'));
      return wrap;
    }
    let expanded = false;
    const paint = () => {
      wrap.innerHTML = '';
      for (const r of (expanded ? rows : rows.slice(0, LIQ_PREVIEW))) {
        const row = el('button', 'lvs-row');
        row.type = 'button';
        row.title = 'Open wallet inspector';
        row.addEventListener('click', () => openWallet(r.address));

        const left = el('span', 'lvs-left');
        const lead = el('span', 'lvs-sz');
        lead.appendChild(el('span', null, `${szText(r.sz)} ${dispCoin(coin)}`));
        lead.appendChild(el('span', 'lvs-at', ` @ ${pxText(r.triggerPx)}`));
        left.appendChild(lead);
        left.appendChild(el('span', 'lvs-addr', `${r.address.slice(0, 6)}…${r.address.slice(-4)}`));
        row.appendChild(left);

        const right = el('span', 'lvs-right');
        right.appendChild(el('span', 'lvs-usd', fmtUsd(r.notional)));
        if (Number.isFinite(mark) && mark > 0) {
          const away = ((r.triggerPx - mark) / mark) * 100;
          /* The chip's tint follows the DIRECTION, matching the bars and the totals above: a sell
             stop is the red side, a buy stop the green one, on every element. */
          right.appendChild(el('span', `lvs-away ${r.side === 'sell' ? 'down' : 'up'}`,
            `${away >= 0 ? '+' : ''}${away.toFixed(Math.abs(away) >= 10 ? 0 : 1)}%`));
        }
        row.appendChild(right);
        wrap.appendChild(row);
      }
      if (rows.length > LIQ_PREVIEW) {
        const more = el('button', 'lvs-more', expanded ? 'Show less' : `Show ${rows.length - LIQ_PREVIEW} more`);
        more.type = 'button';
        more.addEventListener('click', () => { expanded = !expanded; paint(); });
        wrap.appendChild(more);
      }
    };
    paint();
    return wrap;
  };

  const paintStopsSide = () => {
    const m = st.stops;
    if (!m) {
      side.appendChild(el('div', 'lvs-msg', 'Reading resting stops…'));
      return;
    }
    const buyUsd = m.buy?.notional || 0;
    const sellUsd = m.sell?.notional || 0;
    if (!buyUsd && !sellUsd) {
      side.appendChild(el('div', 'lvs-msg',
        `No resting stops tracked on ${dispCoin(st.coin)} yet.`));
      side.appendChild(el('div', 'lm-note',
        'Stops are read from the accounts the sweep is already visiting, and only from those '
        + 'holding a position. They are a far thinner dataset than liquidations - most coins carry '
        + 'a handful and a full pass of the board takes about twelve minutes.'));
      return;
    }

    side.appendChild(el('div', 'lvs-section first', 'Total Stop Orders'));
    const totalUsd = buyUsd + sellUsd || 1;
    /* Same drawn chevron as the liquidation panel's own totals - see the memo on sideRow there. */
    const sideRow = (label, dir, tot, cls) => {
      const wrap = el('div', 'lvs-trow');
      const top = el('div', 'lvs-tline');
      const name = el('span', `lvs-tname ${cls}`);
      name.appendChild(lucide(dir === 'up' ? 'chevronUp' : 'chevronDown', 13));
      name.appendChild(el('span', null, label));
      top.appendChild(name);
      const amt = tot.sz || 0;
      top.appendChild(el('span', 'lvs-tsize',
        `${amt >= 1000 ? Math.round(amt).toLocaleString('en-US') : amt.toFixed(2)} ${dispCoin(st.coin)}`));
      wrap.appendChild(top);
      const sub = el('div', 'lvs-tsub');
      sub.appendChild(el('span', null, `${tot.orders} order${tot.orders === 1 ? '' : 's'}`));
      sub.appendChild(el('span', 'lvs-tusd', fmtUsd(tot.notional || 0)));
      wrap.appendChild(sub);
      const bar = el('div', 'lvs-tbar');
      const fill = el('div', `lvs-tfill ${cls}`);
      fill.style.width = `${Math.max(2, ((tot.notional || 0) / totalUsd) * 100)}%`;
      bar.appendChild(fill);
      wrap.appendChild(bar);
      return wrap;
    };
    /* Buy stops arm ABOVE and sell stops BELOW, so the arrows point the way price has to travel to
       reach them - the same reading as the Longs/Shorts rows on the other tab. */
    /* A buy stop arms ABOVE the mark and a sell stop below, so the chevron points the way price
       has to go to trip it - the same rule the liquidation totals use. */
    side.appendChild(sideRow('Buy Stops', 'up', m.buy || { orders: 0, sz: 0, notional: 0 }, 'up'));
    side.appendChild(sideRow('Sell Stops', 'down', m.sell || { orders: 0, sz: 0, notional: 0 }, 'down'));

    const bySize = (a, b) => (Number(b.notional) || 0) - (Number(a.notional) || 0);
    const mk = st.m?.mark ?? m.mark;
    side.appendChild(el('div', 'lvs-section', 'Top Buy Stops'));
    side.appendChild(stopList([...(m.topBuy || [])].sort(bySize), mk, st.coin));
    side.appendChild(el('div', 'lvs-section', 'Top Sell Stops'));
    side.appendChild(stopList([...(m.topSell || [])].sort(bySize), mk, st.coin));

    side.appendChild(el('div', 'lm-note',
      'A sell stop sits below price and fires as forced selling; a buy stop sits above and fires as '
      + 'forced buying. Take-profit orders are excluded - they rest on the opposite side and would '
      + 'cancel the picture out.'));
  };

  /* WHICH MAP THE CANVAS IS SHOWING - asked in one place, because three separate readers of it
   * disagreeing is precisely how a hover card ends up describing the other tab's data.
   *
   * STOPS reuse this canvas whole: same price axis, same candles, same bars from the wall. They are
   * the same KIND of thing drawn from a different source - resting size at a price that fires
   * without anyone deciding to send it - so only the bucket source changes, and the sides map onto
   * the liq map's colours by meaning rather than by convention. A SELL stop arms below the mark and
   * is forced selling, which is what a long liquidation is, so it takes the long side's red; a BUY
   * stop arms above and is forced buying, the short side's green. Anything else would paint the
   * same event two colours on two tabs. */
  const activeMap = () => (st.mode === 'stops' ? st.stops : st.m);
  const activeBuckets = () => {
    const m = activeMap();
    if (st.mode !== 'stops') return m?.buckets || [];
    return (m?.buckets || []).map((b) => ({
      price: b.price,
      longNotional: b.sellNotional || 0,
      shortNotional: b.buyNotional || 0,
      count: b.count,
    }));
  };

  const paintSide = () => {
    /* The Map tab shows the page, and the page carries its own cluster cards and its own footer.
       Building a board nobody can see, every twenty seconds, is work for no reader. */
    if (st.mode === 'wall') { side.innerHTML = ''; return; }
    side.innerHTML = '';
    if (st.mode === 'stops') return paintStopsSide();
    const m = st.m;
    if (!m) {
      side.appendChild(el('div', 'lvs-msg', `No liquidation map for ${dispCoin(st.coin)} yet - the index is still building this market.`));
      return;
    }
    let longUsd = 0;
    let shortUsd = 0;
    for (const b of m.buckets) {
      longUsd += b.longNotional;
      shortUsd += b.shortNotional;
    }

    /* TWO ROWS, NOT ONE DIVIDED BAR.
     *
     * The single split bar was HyperDiscipline's own arrangement and it is not what the reference
     * he is comparing against does. Hyperdash gives each side a row of its own: an arrow and the
     * side name, the size in COIN on the right, the count of liquidations underneath on the left
     * and the dollar value underneath on the right, then a bar carrying that side's share. A split
     * bar answers "which side is bigger"; two rows answer "how much, how many, and how far" -
     * which is three questions, and they are the ones being asked. */
    /* THE WORD "LIQUIDATIONS" IS TAKEN, and it means something else on this site.
     *
     * Nothing in this panel has been liquidated. Every row is an open position and the price at
     * which the venue would close it - a level, not an event. The feed two tabs away lists real
     * liquidations that have actually happened, and using the same word for both on the same
     * product is the kind of thing a trader notices in the first minute and does not forgive. */
    side.appendChild(el('div', 'lvs-section first', 'Liquidation levels'));
    const totalUsd = longUsd + shortUsd || 1;
    /* THE DIRECTION IS DRAWN. It was the characters U+2197 and U+2198 set in the interface face -
       a text arrow before a word, which is the decorative-glyph pattern this product's own rules
       rule out, and which arrives at a different weight and a different baseline in every font
       that has it. A chevron from the icon set is the same statement at the same stroke weight as
       every other mark in the chrome. It is worth keeping at all because it is the one fact a
       newcomer is missing: a long liquidating pushes price DOWN. */
    const sideRow = (label, dir, usdVal, rows, cls, count) => {
      const wrap = el('div', 'lvs-trow');
      const top = el('div', 'lvs-tline');
      const name = el('span', `lvs-tname ${cls}`);
      name.appendChild(lucide(dir === 'up' ? 'chevronUp' : 'chevronDown', 13));
      name.appendChild(el('span', null, label));
      top.appendChild(name);
      /* SAME POPULATION AS THE DOLLARS BESIDE IT. This summed the TOP list, which is capped at
         two hundred positions a side, while the dollar figure on the next line summed every
         bucket - so on any busy coin the two numbers on one card were measuring different sets,
         and the coin amount was quietly short. Both come off the buckets now. */
      const coinAmt = m.buckets.reduce((n, b) => {
        const v = cls === 'long' ? b.longNotional : b.shortNotional;
        return n + (b.price > 0 && v > 0 ? v / b.price : 0);
      }, 0);
      top.appendChild(el('span', 'lvs-tsize', `${coinAmt >= 1000 ? Math.round(coinAmt).toLocaleString('en-US') : coinAmt.toFixed(2)} ${dispCoin(st.coin)}`));
      wrap.appendChild(top);
      const sub = el('div', 'lvs-tsub');
      const nPos = Number.isFinite(count) ? count : rows.length;
      sub.appendChild(el('span', null, `${nPos.toLocaleString('en-US')} position${nPos === 1 ? '' : 's'}`));
      sub.appendChild(el('span', 'lvs-tusd', fmtUsd(usdVal)));
      wrap.appendChild(sub);
      const bar = el('div', 'lvs-tbar');
      const fill = el('div', `lvs-tfill ${cls}`);
      fill.style.width = `${Math.max(2, (usdVal / totalUsd) * 100)}%`;
      bar.appendChild(fill);
      wrap.appendChild(bar);
      return wrap;
    };
    /* Down for longs, up for shorts: the direction PRICE has to travel to reach that side's
       liquidations, which is the reading. Not the direction of the position. */
    side.appendChild(sideRow('Longs', 'down', longUsd, m.topLong || [], 'long', m.longCount));
    side.appendChild(sideRow('Shorts', 'up', shortUsd, m.topShort || [], 'short', m.shortCount));

    const bySize = (a, b) => (Number(b.notional) || 0) - (Number(a.notional) || 0);
    side.appendChild(el('div', 'lvs-section', 'Largest longs'));
    side.appendChild(liqList([...(m.topLong || [])].sort(bySize), m.mark, st.coin));
    side.appendChild(el('div', 'lvs-section', 'Largest shorts'));
    side.appendChild(liqList([...(m.topShort || [])].sort(bySize), m.mark, st.coin));

    side.appendChild(el('div', 'lm-note',
      'Longs liquidate below price as forced selling, shorts above as forced buying. '
      + 'Click a line on the map to see whose it is.'));
  };

  /* The stop map for this coin.
   *
   * A 404 is ORDINARY here in a way it is not for the liq map: stops are a far thinner dataset -
   * a few hundred orders across the whole board - and plenty of coins carry positions without a
   * single resting stop. So a miss sets an empty marker rather than leaving null, and the panel
   * says "none tracked" instead of "still loading", which are different claims and only one of
   * them is true. */
  const loadStops = async () => {
    if (!st) return;
    const coin = st.coin;
    try {
      const r = await fetch(`/api/stops?coin=${encodeURIComponent(coin)}`);
      const d = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;   // the coin changed while this was in flight
      st.stops = d && Array.isArray(d.buckets) ? d : { empty: true, buckets: [], topBuy: [], topSell: [] };
      render();
      paintSide();
      syncStatus();
    } catch {
      if (st && st.coin === coin) {
        st.stops = { empty: true, buckets: [], topBuy: [], topSell: [] };
        render();
        paintSide();
      }
    }
  };

  /* ------------------------------------------------------- the heat field

     Everything the heatmap needs that the wall view does not: its own time window (the archive
     runs for days, the wall is a snapshot), its own candles at a resolution that suits that
     window, and a raster built by lib/liqheat.js. The header of that file records why this is a
     field of colour rather than the grid of rectangles it used to be. */


  const loadHistory = async () => {
    if (!st) return;
    const win = heatWin();
    const to = new Date();
    const from = new Date(to.getTime() - win.ms);
    const coin = st.coin;
    try {
      /* max= is what makes the long windows possible at all. A month of five-minute snapshots is
         eight thousand of them carrying two hundred buckets each, and no plot has eight thousand
         columns - the server thins evenly and the picture is identical. */
      const r = await fetch(`/api/liqmap/history?coin=${encodeURIComponent(coin)}`
        + `&from=${from.toISOString().slice(0, 10)}&to=${to.toISOString().slice(0, 10)}&max=1600`);
      const d = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;
      st.heatDays = Array.isArray(d?.days) ? d.days : [];
      const snaps = Array.isArray(d?.snapshots) ? d.snapshots.filter((s) => s && Array.isArray(s.buckets)) : [];
      const cut = Date.now() - win.ms;
      const kept = liqheat.usableSnaps(snaps.filter((s) => s.t >= cut));
      st.history = kept.length ? { snapshots: kept } : null;
      st.heatField = null;
      render();
    } catch {
      if (st) { st.history = null; st.heatField = null; render(); }
    }
  };

  /* The heatmap draws the same candles the chart next door would, over its own window - the price
     path was a bare white polyline before, which is the one thing on a trading surface that reads
     as a placeholder. */
  /* WHAT ACTUALLY HAPPENED, drawn on the picture of what could.
   *
   * The field is a map of liquidation LEVELS - positions and the price at which the venue would
   * close them. It says where the fuel is. It cannot say whether any of it ever burned, and a
   * reader looking at a bright band has no way to tell a wall that has stood all week from one
   * that price walked into an hour ago.
   *
   * We have the other half already: this install records every Hyperliquid liquidation it sees,
   * with the wallet attached, to data/rekt/hyperliquid. Plotting those at the price and the minute
   * they happened puts the two halves on one surface - the wall, and the marks where it was hit.
   *
   * Neither reference can do this. CoinGlass infers its levels from volume and an assumed leverage
   * and has no realised events on the heatmap at all; Hyperdash has a liquidation feed and no
   * time-by-price field to put it on. */
  const loadHits = async () => {
    if (!st) return;
    const win = heatWin();
    const coin = st.coin;
    try {
      const days = Math.max(1, Math.min(7, Math.ceil(win.ms / 86_400_000)));
      const r = await fetch(`/api/flows/history?coin=${encodeURIComponent(coin)}&days=${days}&limit=5000`);
      const d = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;
      const cut = Date.now() - win.ms;
      /* Forced exits only. The same recording carries chosen closes - "trader closed $9.32M long,
         realizing +$2.03M" - and those are a different event: nobody was liquidated, so a mark for
         one on a liquidation map would be a lie in the only place it matters. */
      st.marks = null;
      st.hits = Array.isArray(d?.rekt)
        ? d.rekt.filter((h) => h && h.kind !== 'close' && h.ts >= cut && Number.isFinite(h.price) && h.price > 0)
        : [];
      render();
    } catch {
      if (st) { st.hits = []; st.marks = null; render(); }
    }
  };
  const loadHeatCandles = async () => {
    if (!st) return;
    const win = heatWin();
    const coin = st.coin;
    try {
      const url = `/api/hl/candles?coin=${encodeURIComponent(coin)}&interval=${win.res}`
        + `&lookbackMs=${Math.round(win.ms * 1.05)}`;
      let r = await fetch(url);
      /* ONE retry, once, after a beat. Hyperliquid's per-IP weight budget is shared by every lane
         on this box; a refusal here is nearly always one unlucky request rather than an outage,
         and the alternative is a heatmap that opens without its price path often enough to look
         broken. One retry is inside the budget; a loop would not be. */
      if (!r.ok) {
        await new Promise((res) => setTimeout(res, 1200));
        if (!st || st.coin !== coin) return;
        r = await fetch(url);
      }
      const d = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;
      /* KEEP THE LAST GOOD SET on a failure. Hyperliquid's per-IP budget is shared by everything
         on this box, so a 502 here is usually one refused request rather than a broken endpoint -
         and blanking the price path every time one is refused is how a working chart comes to
         look intermittent. */
      if (Array.isArray(d?.candles) && d.candles.length) {
        st.heatCandles = d.candles;
        st.heatField = null;
      }
      render();
    } catch {
      if (st) render();
    }
  };

  const heatMessage = (ctx, w, h, text) => {
    ctx.fillStyle = 'rgba(154,160,178,0.85)';
    ctx.font = cfont(12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  };

  /* WHICH SIDE THE FIELD IS SHOWING. Longs liquidate below the mark as forced selling, shorts
     above as forced buying, so the two barely overlap - but "show me only the side that would be
     selling into me" is a real question, and it is one only a map built from real positions can
     answer at all. */
  const sideOf = (b) => (st.heatSide === 'long' ? (b[1] || 0)
    : st.heatSide === 'short' ? (b[2] || 0)
      : (b[1] || 0) + (b[2] || 0));

  /* ONE CARD, wherever the reading comes from. The first line is the quiet one - a timestamp or a
     kind - and the rest are the facts; it is clamped inside the plot on both axes, because a
     readout that slides under the price axis at the live edge is a readout nobody reads. */
  const drawCard = (ctx, lines, hv, plotLeft, plotRight, plotTop, plotBottom) => {
    ctx.font = cfont(11, 600);
    let tw = 0;
    for (const l of lines) tw = Math.max(tw, ctx.measureText(l).width);
    const bw = tw + 16;
    const bh = 14 + lines.length * 14;
    const bx = Math.max(plotLeft + 4, Math.min(hv.x + 14, plotRight - bw - 4));
    const by = Math.min(Math.max(plotTop + 4, hv.y - bh - 10), plotBottom - bh - 4);
    ctx.fillStyle = 'rgba(14,17,24,0.94)';
    roundRect(ctx, bx, by, bw, bh, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillStyle = i === 0 ? 'rgba(154,160,178,0.85)' : '#e4e1e9';
      ctx.font = i === 0 ? cfont(10) : cfont(11, 600);
      ctx.fillText(lines[i], bx + 8, by + 14 + i * 14);
    }
  };

  /* THE BAR UNDER THE POINTER, MARKED - and the time it sits at, printed on the strip.
   *
   * Two things every chart does that neither of these views did. The band behind the hovered
   * candle is what makes a crosshair feel attached to the data rather than floating over it, and
   * the tag on the time axis is the other half of the price tag that was already there: a
   * crosshair that names one of its two coordinates is a crosshair that answers half a question.
   *
   * Drawn UNDER the candles and over the field, so it lifts the bar without covering it. */
  const drawBarMark = (ctx, g, candles, bodyW) => {
    if (!st.hover || !candles.length) return null;
    const { plotLeft, plotRight, plotTop, plotBottom, plotW, vt0, vt1 } = g;
    if (st.hover.x < plotLeft || st.hover.x > plotRight) return null;
    const span = (vt1 - vt0) || 1;
    const at = liqheat.candleAt(candles, vt0 + (st.hover.x / plotW) * span);
    if (!at) return null;
    const x = plotLeft + ((at.t - vt0) / span) * plotW;
    const w = Math.max(2, bodyW + 2);
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    ctx.fillRect(x - w / 2, plotTop, w, plotBottom - plotTop);
    return at;
  };

  /* The time under the crosshair, in the strip, in the same pill grammar as the price tag. */
  const drawTimeTag = (ctx, g, ms) => {
    const { plotLeft, plotRight, plotBottom } = g;
    const d = new Date(ms);
    const p2 = (v) => String(v).padStart(2, '0');
    const txt = `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} `
      + `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
    ctx.font = cfont(10, 600);
    const tw = ctx.measureText(txt).width;
    const bw = tw + 14;
    const x = clampN(st.hover.x - bw / 2, plotLeft, plotRight - bw);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, x, plotBottom + 2, bw, TIME_AXIS_H - 4, 3);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, x + 7, plotBottom + 2 + (TIME_AXIS_H - 4) / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
  };

  /* The confirmation pill: bottom centre of the plot, over whatever is there, gone on its own. */
  const drawFlash = (ctx, w, h) => {
    const f = st.flash;
    if (!f || Date.now() >= f.until) return;
    ctx.save();
    ctx.font = cfont(11, 600);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(f.text).width;
    const bw = tw + 26;
    const bh = 26;
    const bx = (w - PRICE_AXIS_W) / 2 - bw / 2;
    const by = h - TIME_AXIS_H - bh - 14;
    ctx.fillStyle = 'rgba(14,17,24,0.94)';
    roundRect(ctx, bx, by, bw, bh, 13);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e4e1e9';
    ctx.fillText(f.text, bx + bw / 2, by + bh / 2 + 0.5);
    ctx.restore();
  };

  const renderHeat = (ctx, w, h) => {
    const snaps = st.history?.snapshots || [];
    const plotLeft = 0;
    const plotRight = w - PRICE_AXIS_W;
    const plotTop = TOP_PAD + HEAT_HEAD;
    const plotBottom = h - TIME_AXIS_H;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    if (plotW < 40 || plotH < 40) return;

    if (!snaps.length) {
      st.geom = null;
      heatMessage(ctx, w, h, st.history === null && st.heatDays && !st.heatDays.length
        ? 'No archive for this coin yet - the sweep writes one snapshot every five minutes.'
        : st.history === null ? 'Loading the archive…' : 'Nothing archived in this window.');
      return;
    }

    const candles = (st.heatCandles || []).filter((c) => Number.isFinite(c.h) && Number.isFinite(c.l));
    const band = liqheat.fitHeatBand(snaps, candles);
    if (!band) { st.geom = null; return; }

    drawAxisFrame(ctx, w, h, plotRight, plotBottom);

    /* The user's stretch and pan ride on top of the fitted band, exactly as they do on the wall
       view, so the two panes behave the same way under the same gestures. */
    const c0 = (band[0] + band[1]) / 2;
    const half0 = (band[1] - band[0]) / 2 || 1;
    const half = half0 / st.priceZoom;
    const cMid = c0 + st.priceOff * half0;
    const loP = cMid - half;
    const hiP = cMid + half;
    const span = hiP - loP;

    const fullT0 = snaps[0].t;
    const fullT1 = Math.max(snaps[snaps.length - 1].t, candles.length ? candles[candles.length - 1].t : 0);
    const t0 = st.view ? st.view.t0 : fullT0;
    const t1 = st.view ? st.view.t1 : Math.max(fullT1, fullT0 + 60_000);
    const tSpan = t1 - t0 || 1;
    const yOf = (p) => plotTop + (1 - (p - loP) / span) * plotH;
    const xOf = (ms) => plotLeft + ((ms - t0) / tSpan) * plotW;
    st.geom = { plotLeft, plotRight, plotTop, plotBottom, plotW, plotH, yOf, loP, hiP, span,
      t0f: fullT0, t1f: fullT1, vt0: t0, vt1: t1 };
    try { window.__liqGeom = st.geom; } catch { /* not a browser */ }

    /* The raster. Rebuilt only when what it is a picture OF changes - band, window, ramp,
       intensity, size - because building it walks every bucket of every snapshot. */
    /* ONE RASTER PIXEL PER DEVICE PIXEL.
     *
     * This built the field 1.2x wider than the plot and let drawImage resample it down, which is
     * how a faint vertical seam appeared at whatever x the resampler's phase happened to land on -
     * indistinguishable, on a liquidation map, from a real moment when every level moved at once.
     * Matching the device grid means no resampling in x at all: the five-minute columns step the
     * way the data actually steps, and nothing is drawn that the archive did not say. */
    const dpr2 = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const cols = Math.max(64, Math.min(3000, Math.round(plotW * dpr2)));
    const rows = Math.max(64, Math.min(1600, Math.round(plotH * dpr2)));
    const key = `${loP.toFixed(2)}|${hiP.toFixed(2)}|${t0}|${t1}|${cols}|${rows}|${st.ramp}|${st.heatGain}|${st.heatSide}|${snaps.length}|${snaps[snaps.length - 1].t}`;
    if (!st.heatField || st.heatField.key !== key) {
      const f = liqheat.buildField(snaps, { lo: loP, hi: hiP, t0, t1, cols, rows,
        ramp: st.ramp, gain: st.heatGain, side: st.heatSide });
      st.heatField = { key, ...f };
    }
    const field = st.heatField;
    try { window.__liqDiag = { cols, rows, plotW: Math.round(plotW), plotH: Math.round(plotH), gaps: field.gaps, snaps: snaps.length, t0: new Date(t0).toISOString(), t1: new Date(t1).toISOString(), firstSnap: new Date(snaps[0].t).toISOString(), lastSnap: new Date(snaps[snaps.length - 1].t).toISOString(), candles: candles.length, lastCandle: candles.length ? new Date(candles[candles.length - 1].t).toISOString() : null, lo: Math.round(loP), hi: Math.round(hiP) }; } catch { /* not a browser */ }

    /* The floor colour under everything, so the plot is one continuous surface and a gap in the
       archive is the only thing that shows through as nothing. */
    ctx.fillStyle = liqheat.rampFloor(st.ramp);
    ctx.fillRect(plotLeft, plotTop, plotW, plotH);
    if (field.canvas) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotLeft, plotTop, plotW, plotH);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(field.canvas, 0, 0, field.cols, field.rows, plotLeft, plotTop, plotW, plotH);
      ctx.restore();
    }

    /* Grid over the field, not under it - on a filled surface a rung drawn first is invisible. */
    const pTicks = liqheat.priceTicks(loP, hiP, Math.max(3, Math.round(plotH / 90)));
    const tTicks = liqheat.timeTicks(t0, t1, Math.max(3, Math.round(plotW / 150)));
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.beginPath();
    for (const p of pTicks) {
      const y = Math.round(yOf(p)) + 0.5;
      if (y < plotTop || y > plotBottom) continue;
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
    }
    for (const tk of tTicks) {
      const x = Math.round(xOf(tk.ms)) + 0.5;
      if (x < plotLeft || x > plotRight) continue;
      ctx.moveTo(x, plotTop);
      ctx.lineTo(x, plotBottom);
    }
    ctx.stroke();

    /* Candles on top, drawn by the chart's own function so this pane and that one agree. */
    if (candles.length > 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotLeft, plotTop, plotW, plotH);
      ctx.clip();
      const vis = candles.filter((c) => c.t >= t0 - tSpan * 0.02 && c.t <= t1 + tSpan * 0.02);
      /* WIDTH COMES FROM TIME, NOT FROM A COUNT. Sized as plotWidth / howManyCandles, the bodies
         stayed the same width however far you zoomed in - and once the view could be pushed past
         the newest data, the count included bars that were off screen, so they got THINNER as you
         scrolled into empty space. */
      const bodyW = liqheat.candleWidth(candles, tSpan, plotW, 0.62);
      const cellW = bodyW / 0.62;
      drawBarMark(ctx, st.geom, candles, bodyW);
      const cfg = {
        candleMode: cellW < 3 ? 'HL' : 'Color Candle',
        candleBodyOpacity: 100,
        candleBorderWidth: 1,
        directionCandleThick: false,
        slimBody: false,
        candleGutterW: 0,
      };
      /* A hairline of near-black behind each candle: the field runs bright yellow in places and a
         red body over it loses its edge without one. */
      for (const c of vis) {
        const cx = xOf(c.t);
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = 'rgba(8,10,16,1)';
        ctx.fillRect(cx - bodyW / 2 - 1, yOf(c.h), bodyW + 2, Math.max(1, yOf(c.l) - yOf(c.h)));
        ctx.globalAlpha = 1;
        drawCandle(ctx, { open: c.o, high: c.h, low: c.l, close: c.c },
          { x: cx - bodyW / 2, w: bodyW, yOf }, cfg);
      }
      ctx.restore();
    }

    /* ---- the hits: liquidations that actually happened, where and when ----

       Drawn after the candles and before the mark, so a hit sits on the price action it belongs
       to rather than under it. Radius by notional on a cube root - the range across one day runs
       from four figures to eight, and a linear or even square-root radius makes every ordinary
       hit a dot and every cascade a disc that covers the plot. */
    const marks = heatMarks();
    if (marks.length) {
      let hiUsd = 0;
      for (const m of marks) hiUsd = Math.max(hiUsd, m.usd);
      const rOf = (usd) => {
        if (!(hiUsd > 0)) return 2.5;
        return 2.4 + Math.cbrt(Math.max(0, usd) / hiUsd) * 7.6;
      };
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotLeft, plotTop, plotW, plotH);
      ctx.clip();
      /* A dark seat under every mark, laid down for ALL of them first. The field runs to
         white-hot and these are drawn in the product's own two inks; without a seat a red disc on
         a yellow band disappears exactly where the story is, and seating each one immediately
         before its own disc would let the next mark's seat cut into the last mark's edge. */
      for (const m of marks) {
        ctx.beginPath();
        ctx.arc(m.x, m.y, rOf(m.usd) + 1.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(6,8,13,0.72)';
        ctx.fill();
      }
      for (const m of marks) {
        /* A LIQUIDATED LONG IS FORCED SELLING. The colour says what hit the tape - the same
           convention the map's bars and the feed both use - not the colour of the position
           that died. */
        const ink = m.side === 'long' ? inkLong() : inkShort();
        const r = rOf(m.usd);
        ctx.beginPath();
        ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
        ctx.fillStyle = hexA(ink, 0.34);
        ctx.fill();
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = hexA(ink, 0.95);
        ctx.stroke();
      }
      ctx.restore();
    }
    /* The mark, and its tag on the axis. */
    let mark = st.m?.mark;
    for (let i = snaps.length - 1; i >= 0 && !Number.isFinite(mark); i--) {
      if (Number.isFinite(snaps[i].mark) && snaps[i].mark > 0) mark = snaps[i].mark;
    }
    if (Number.isFinite(mark) && mark >= loP && mark <= hiP) {
      const y = yOf(mark);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    /* ---- the price axis, in its own column so nothing prints through it ---- */
    ctx.font = cfont(10);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const p of pTicks) {
      const y = yOf(p);
      if (y < plotTop - 1 || y > plotBottom + 1) continue;
      if (Number.isFinite(mark) && Math.abs(y - yOf(mark)) < 14) continue;
      ctx.fillStyle = 'rgba(154,160,178,0.9)';
      ctx.fillText(fmtPx(p), plotRight + 7, y + 0.5);
    }
    if (Number.isFinite(mark) && mark >= loP && mark <= hiP) {
      const y = yOf(mark);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      roundRect(ctx, plotRight + 2, y - 9, PRICE_AXIS_W - 4, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = cfont(10, 600);
      ctx.fillText(fmtPx(mark), plotRight + 7, y + 0.5);
    }

    /* ---- the time axis: the hour under every rung, the date only where the day turns ---- */
    ctx.font = cfont(10);
    ctx.textAlign = 'center';
    for (const tk of tTicks) {
      const x = xOf(tk.ms);
      if (x < plotLeft - 2 || x > plotRight - 8) continue;
      /* A DATE IS NEVER DROPPED FOR BEING NEAR THE EDGE. Midnight usually lands within a few
         pixels of the left edge on a twenty-four hour window, and skipping it left an axis of bare
         clock times with nothing anywhere saying which day they belong to. Clock times still give
         way at the margins - one of them missing costs nothing. */
      if (!tk.major && x < plotLeft + 16) continue;
      ctx.fillStyle = tk.major ? 'rgba(226,229,238,0.85)' : 'rgba(154,160,178,0.8)';
      const lw = ctx.measureText(tk.label).width;
      ctx.fillText(tk.label, Math.max(plotLeft + lw / 2 + 2, x), plotBottom + TIME_AXIS_H / 2 + 1);
    }

    /* ---- what the picture is of, and what its brightest end is worth ---- */
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    /* THE LEGEND FOLLOWS THE CROSSHAIR, which is what every chart does and neither of these views
       did: the numbers in the corner were the last bar on the tape whatever you were pointing at,
       so the one place you look to read a value never answered the question you were asking. */
    const hoverT = st.hover && st.hover.x >= plotLeft && st.hover.x <= plotRight
      ? t0 + (st.hover.x / plotW) * tSpan : null;
    const atC = hoverT != null ? liqheat.candleAt(candles, hoverT) : null;
    const lastC = atC || (candles.length ? candles[candles.length - 1] : null);
    ctx.font = cfont(10);
    let lx = plotLeft + 8;
    /* IT STOPS RATHER THAN RUNS OFF. On a phone the plot is a third of the width it was designed
       against, and this printed straight through the price-axis column and off the canvas - the
       last thing visible was "C77,495 -36.00 (-0.", a number cut mid-digit, which reads as a
       broken chart rather than a narrow one. Fields are already in order of importance, so
       dropping from the end is the right thing to lose. */
    const put = (t, col) => {
      const wNeeded = ctx.measureText(t).width;
      if (lx + wNeeded > plotRight - 4) return;
      ctx.fillStyle = col;
      ctx.fillText(t, lx, plotTop - 11);
      lx += wNeeded + 5;
    };
    /* WHAT TO DROP IS NOT "THE END".
     *
     * The fields are written in the order a chart legend is always written - ticker, window, open,
     * high, low, close - and that is the order of PLACEMENT, not of importance. Dropping from the
     * end on a narrow plot threw away the close, which is the one number anybody reads, and kept
     * the open, which almost nobody does. So a plot too narrow for the full line does not truncate
     * it: it prints a different, shorter line that still answers the question. */
    const dim = 'rgba(154,160,178,0.9)';
    const up = lastC ? lastC.c >= lastC.o : true;
    const full = [
      [`${dispTicker(st.coin)}/USD`, 'rgba(226,229,238,0.9)'],
      [`· ${heatWin().label} · Hyperliquid`, 'rgba(154,160,178,0.55)'],
      ...(lastC ? [
        [`O${fmtPx(lastC.o)}`, dim],
        [`H${fmtPx(lastC.h)}`, dim],
        [`L${fmtPx(lastC.l)}`, dim],
        [`C${fmtPx(lastC.c)}`, up ? inkShort() : inkLong()],
      ] : []),
    ];
    const short2 = [
      [`${dispTicker(st.coin)}/USD`, 'rgba(226,229,238,0.9)'],
      ...(lastC ? [[`${fmtPx(lastC.c)}`, up ? inkShort() : inkLong()]] : []),
    ];
    for (const [t, col] of (legendFits(ctx, full, lx, plotRight) ? full : short2)) put(t, col);
    if (field.vmax > 0) {
      /* Bottom left, clear of the axis, and only when there is room for its two labels. It gets a
         backing plate because the field runs to white-hot and a legend printed straight onto a
         yellow band is unreadable exactly when the map is most worth reading. */
      if (plotW > 420) {
        ctx.fillStyle = 'rgba(10,12,18,0.72)';
        roundRect(ctx, plotLeft + 6, plotBottom - 26, 300, 20, 5);
        ctx.fill();
        liqheat.drawColorbar(ctx, plotLeft + 122, plotBottom - 20, 108, 7, st.ramp, field.vmax, fmtUsd);
      }
    }

    /* ---- crosshair and the reading under it ---- */
    const hv = st.hover;
    if (hv && hv.x >= plotLeft && hv.x <= plotRight && hv.y >= plotTop && hv.y <= plotBottom) {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, hv.y);
      ctx.lineTo(plotRight, hv.y);
      ctx.moveTo(hv.x, plotTop);
      ctx.lineTo(hv.x, plotBottom);
      ctx.stroke();
      ctx.setLineDash([]);
      const pr = loP + (1 - (hv.y - plotTop) / plotH) * span;
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      roundRect(ctx, plotRight + 2, hv.y - 9, PRICE_AXIS_W - 4, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#e4e1e9';
      ctx.font = cfont(10, 600);
      ctx.textAlign = 'left';
      ctx.fillText(fmtPx(pr), plotRight + 7, hv.y + 0.5);
      drawTimeTag(ctx, st.geom, t0 + (hv.x / plotW) * tSpan);

      /* Which snapshot the pointer is over, and the level nearest it there. */
      const tx = t0 + (hv.x / plotW) * tSpan;
      let si = 0;
      for (let i = 0; i < snaps.length; i++) { if (snaps[i].t <= tx) si = i; else break; }
      const sn = snaps[si];
      let best = null;
      for (const b of sn.buckets) {
        if (b[0] < loP || b[0] > hiP) continue;
        if (!best || Math.abs(b[0] - pr) < Math.abs(best[0] - pr)) best = b;
      }
      const dte = new Date(sn.t);
      const when = `${dte.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} `
        + `${String(dte.getUTCHours()).padStart(2, '0')}:${String(dte.getUTCMinutes()).padStart(2, '0')}`;
      /* A HIT OUTRANKS THE LEVEL UNDER IT. If the pointer is on a liquidation that actually
         happened, that is the more specific fact and the one worth printing - who, how much, and
         which way it hit the tape - with the level it landed on as context underneath. */
      const hh = hitAt(hv.x, hv.y);
      if (hh) {
        const hd = new Date(hh.ts);
        const hwhen = `${hd.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} `
          + `${String(hd.getUTCHours()).padStart(2, '0')}:${String(hd.getUTCMinutes()).padStart(2, '0')}`
          + `:${String(hd.getUTCSeconds()).padStart(2, '0')}`;
        const addr = hh.top && hh.top.address ? String(hh.top.address) : '';
        const who = addr ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : '';
        const hl = [
          hh.n > 1 ? `${hwhen} · ${hh.n} liquidations` : `${hwhen} · liquidated`,
          `${fmtUsd(hh.usd)} ${hh.side} at ${fmtPx(hh.price)}`,
          `${hh.side === 'long' ? 'forced selling' : 'forced buying'}`
            + (who ? ` · ${hh.n > 1 ? 'largest ' : ''}${who}` : ''),
        ];
        drawCard(ctx, hl, hv, plotLeft, plotRight, plotTop, plotBottom);
        ctx.textBaseline = 'alphabetic';
        return;
      }
      const lines = [when];
      if (best && Math.abs(yOf(best[0]) - hv.y) < 16) {
        lines.push(`${fmtPx(best[0])}`);
        lines.push(`${fmtUsd(sideOf(best))} · ${best[3] || 0} account${(best[3] || 0) === 1 ? '' : 's'}`);
      } else {
        lines.push(fmtPx(pr));
      }
      /* WHAT IT WOULD COST TO GET HERE.
       *
       * The question a liquidation map is actually opened to answer is not "how big is that one
       * band" - it is "if price runs to there, how much forced flow does it walk through on the
       * way". Every level between the mark and the pointer, summed, at the snapshot under the
       * pointer. Neither of the two products this instrument is modelled on prints it, and neither
       * of them can: they infer their levels from volume and an assumed leverage, so a sum over
       * them is a sum over a guess. Every number in this one is a real account's liquidation
       * price. */
      const mk = Number.isFinite(sn.mark) && sn.mark > 0 ? sn.mark : mark;
      if (Number.isFinite(mk)) {
        const up = pr >= mk;
        let cum = 0;
        let hits = 0;
        for (const b of sn.buckets) {
          if (up ? (b[0] > mk && b[0] <= pr) : (b[0] < mk && b[0] >= pr)) {
            const v = sideOf(b);
            if (v > 0) { cum += v; hits++; }
          }
        }
        if (hits) {
          lines.push(`${fmtUsd(cum)} between here and ${fmtPx(mk)}`);
          lines.push(`${up ? 'forced buying' : 'forced selling'} · ${hits} level${hits === 1 ? '' : 's'}`);
        }
      }
      drawCard(ctx, lines, hv, plotLeft, plotRight, plotTop, plotBottom);
    }
    ctx.textBaseline = 'alphabetic';
  };

  /* The render, following the reference top to bottom: heat lines, price on top, mark,
     axes, crosshair. */
  /* ONE REDRAW PER FRAME.
   *
   * render() was called straight from pointermove, which fires far faster than the screen
   * refreshes - so a drag queued several full redraws per frame and the browser painted whichever
   * finished, which reads as lag and stutter rather than as motion. The chart engine next door has
   * always done this; the map was the one surface still drawing synchronously. */
  let rafId = 0;
  const schedule = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => { rafId = 0; renderNow(); });
  };

  const renderNow = () => {
    if (!st) return;
    /* The Map tab has no canvas to paint. fitBody still runs, because the narrow-layout class it
       sets is what the OTHER two tabs come back to. */
    if (st.mode === 'wall') { fitBody(); return; }
    const r = stage.getBoundingClientRect();
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    if (!w || !h) return;
    fitHeatRow(w);
    fitBody();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    /* ONLY WHEN IT CHANGED.
     *
     * Assigning to canvas.width reallocates the backing store and clears it - even when the value
     * is identical. This ran on every render, and render ran on every pointermove, so dragging
     * threw away and rebuilt a full-size buffer a hundred times a second. That is most of what
     * "I can't move around much, it has glitches" was. */
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (cv.width !== cw || cv.height !== ch) {
      cv.width = cw;
      cv.height = ch;
      cv.style.width = w + 'px';
      cv.style.height = h + 'px';
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (st.mode === 'heat') {
      reset.hidden = !(st.view || st.priceZoom !== 1 || st.priceOff !== 0);
      renderHeat(ctx, w, h);
      drawFlash(ctx, w, h);
      return;
    }
    reset.hidden = !(st.view || st.priceZoom !== 1 || st.priceOff !== 0);

    const m = activeMap();
    const buckets = activeBuckets();
    /* The mark comes from the LIQ map even in stops mode: both are built from the same sweep on the
       same tick, and a coin can carry positions with no stops, so st.stops alone can be null while
       the price context is perfectly well known. */
    const mark = st.m?.mark ?? m?.mark;
    /* THE BAND STILL NEEDS A CENTRE WHEN THERE IS NO MARK YET.
     *
     * fitPriceRange caps its reach at a percentage OF THE MARK, and that cap is guarded on the
     * mark being finite - so on any paint where the sweep has not landed, or where Hyperliquid
     * reported no mark on that tick, there is no cap at all and the entire ladder arrives at once:
     * 24,800 to 138,200 with the candles as a hairline through the middle. That is not a rare
     * state. It is every first paint before the map request returns, which is why the pane can be
     * caught mid-explosion by anything that looks at it early - and why it reads as a flicker.
     *
     * The last traded price is a perfectly good centre to FIT around. It is deliberately not used
     * for the mark line or its tag: those say what the venue says, or say nothing.
     */
    const markForFit = Number.isFinite(mark) && mark > 0
      ? mark
      : (st.candles.length ? st.candles[st.candles.length - 1].c : mark);
    const auto = fitPriceRange(st.candles, buckets, markForFit);
    if (!auto) {
      /* NOTHING TO SCALE TO YET - say so rather than showing black.
       *
       * This is the gap between a coin being chosen and its map arriving, and it used to be filled
       * by the PREVIOUS coin's candles: they were not cleared, so the fit centred on BTC's price
       * while the chips said ETH, and the band snapped when the real data landed. Clearing them
       * makes the gap honest; a line makes it legible. */
      st.geom = null;
      ctx.fillStyle = 'rgba(154,160,178,0.85)';
      ctx.font = cfont(12);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Loading ${dispTicker(st.coin)}…`, (w - PRICE_AXIS_W) / 2, h / 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      return;
    }
    // the user's stretch and pan, applied around the auto band's centre
    const c0 = (auto[0] + auto[1]) / 2;
    const half0 = (auto[1] - auto[0]) / 2 || 1;
    const half = half0 / st.priceZoom;
    const cMid = c0 + st.priceOff * half0;
    const loP = cMid - half;
    const hiP = cMid + half;

    const plotLeft = 0;
    const plotRight = w - PRICE_AXIS_W;
    const plotTop = TOP_PAD + WALL_HEAD;
    const plotBottom = h - TIME_AXIS_H;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    const span = hiP - loP || 1;
    const yOf = (p) => plotTop + (1 - (p - loP) / span) * plotH;
    const t0f = st.candles.length ? st.candles[0].t : 0;
    const t1f = st.candles.length ? st.candles[st.candles.length - 1].t : 1;
    const vt0 = st.view ? st.view.t0 : t0f;
    const vt1 = st.view ? st.view.t1 : t1f;
    const tSpan = (vt1 - vt0) || 1;
    const xOf = (ms) => plotLeft + ((ms - vt0) / tSpan) * plotW;

    st.geom = { plotLeft, plotRight, plotTop, plotBottom, plotW, plotH, yOf, loP, hiP, span, t0f, t1f, vt0, vt1 };
    /* Published for probes. A navigation gesture is only testable against the SHAPE of the window
       it produced - "did something change" would have passed all the way through the report that
       this thing could not be scrolled to the right. */
    try { window.__liqGeom = st.geom; } catch { /* not a browser */ }

    drawAxisFrame(ctx, w, h, plotRight, plotBottom);

    /* 1) BARS FROM THE WALL, LENGTH BY SIZE.
     *
     * This has been both ways and the owner has now been explicit twice: "there shouldn't be
     * horizontal rays, they should be proportionate to what the size of the liquidation is...
     * like volume candles from the wall from the right side."
     *
     * Worth recording honestly, because it will come up again: HyperDiscipline's own source draws
     * FULL-WIDTH lines with opacity carrying the size (LiqHeatmapChart.jsx, `fillRect(plotLeft, y,
     * plotW, lw)`). I switched to that on a "make it HyperDiscipline" instruction and it was the
     * wrong read - what he remembers wanting and what that file does are not the same thing, and
     * the instruction that counts is the specific one. Bars anchored at the right wall, length by
     * notional, sqrt-scaled so an ordinary level is still visible beside a whale.
     *
     * Notional is max(long, short) rather than their sum, and the scale is the largest level ON
     * SCREEN - a bucket is nearly always one-sided, and scaling to something off-screen would
     * flatten everything in view. */
    const rows = buckets
      .map((b) => ({
        price: b.price,
        notional: Math.max(b.longNotional || 0, b.shortNotional || 0),
        isLong: (b.longNotional || 0) >= (b.shortNotional || 0),
        b,
      }))
      .filter((x) => Number.isFinite(x.price) && x.notional > 0 && x.price >= loP && x.price <= hiP)
      .sort((a2, b2) => a2.price - b2.price);
    const maxN = rows.reduce((mx, x) => Math.max(mx, x.notional), 0) || 1;

    /* THE ROW HEIGHT IS THE BUCKET'S OWN HEIGHT, and this is the change that makes the map read as
     * a surface instead of as a bar chart that happened to land on a chart.
     *
     * It used to be `plotH / max(18, rows.length * 1.25)` - a number with no meaning, tuned until
     * it looked acceptable at one zoom. Every consequence of that was visible: at a coarse view the
     * bars were fat slabs floating with gaps between them, at a fine one they overlapped and two
     * neighbouring levels merged into one wall that does not exist. Neither picture was true.
     *
     * A bucket covers a real band of price - the server rounds every liquidation price to a
     * bucketSize of about 0.4% of the mark, see src/liqmap/aggregate.ts - so the honest height of
     * its bar is that band in pixels. Levels then TILE: no gaps to invent structure, no overlap to
     * invent walls, and zooming the price axis makes the bars grow with it the way the candles do,
     * because they are measuring the same thing.
     *
     * The floor is one device pixel, for the zoomed-far-out case where a bucket is genuinely
     * thinner than the screen can draw. */
    const bandPx = Number.isFinite(m?.bucketSize) && m.bucketSize > 0
      ? (m.bucketSize / span) * plotH
      : plotH / Math.max(18, rows.length * 1.25);
    const barH = Math.max(1, bandPx);
    /* Published on the geometry so the click rule can ask "is the pointer inside a band" with the
       same number the renderer used to draw it. Assigned rather than passed into the literal above:
       it is derived from the rows, which are not known until here. */
    st.geom.bandPx = bandPx;
    /* A HAIRLINE OF GROUND BETWEEN NEIGHBOURS, but only once there is room for one. Tiling
       perfectly is right for the data and slightly wrong for the eye: a run of adjacent buckets
       becomes one block and the ladder inside it disappears. One pixel back, taken only when the
       band is at least four, keeps each level countable without ever opening a gap that reads as
       an empty price. */
    const drawH = barH >= 4 ? barH - 1 : barH;
    /* Published so the hover test can be ONE function - see bandAt. */
    st.geom.barH = barH;

    const hotPrice = st.hover && st.hover.x <= plotRight ? bandAt(st.hover.y)?.price ?? null : null;

    /* THE BAR'S FACE, ported from the build he is comparing against.
     *
     * HyperDiscipline's LiqOverlay drew these as right-flush bars with a FLAT fill and a one-pixel
     * rim in the same ink one step brighter, rounded on the left tip and square against the axis:
     *
     *     background: hexA(solid, 0.6)
     *     boxShadow:  inset 0 0 0 1px hexA(solid, 0.9)
     *     borderRadius: 2px 0 0 2px
     *
     * What stood here instead was a gradient fading off the wall. It is a defensible idea and it
     * is not the reference - "still not the best, it should be like hyperdash" - and the reason the
     * flat face wins is that a gradient has no edge, so a run of neighbouring levels blurs into one
     * smear and you cannot count the ladder. The rim gives every level a boundary; LENGTH alone
     * carries the size, which is what was asked for in the first place.
     *
     * LIT is the other half of his ask: "a yellow rectangle highlight when you hover". His build
     * used HD.warn - #e8b14d - for both the fill and the rim, on hover and on the selected level,
     * and that is the colour here. */
    const GOLD = '#e8b14d';
    /* Published for probes, so a headless pass can put the pointer on a real bar rather than at a
       fraction of the plot that happens to have one today. */
    try { window.__liqBars = rows.map((x) => ({ price: x.price, n: x.notional })); } catch { /* not a browser */ }
    for (const x of rows) {
      const yc = yOf(x.price);
      const y = yc - barH / 2;
      const frac = x.notional / maxN;
      const w = Math.max(6, frac * plotW * 0.92);
      const lit = (hotPrice != null && x.price === hotPrice)
        || (Number.isFinite(st.selectedPrice) && x.price === st.selectedPrice);
      const base = lit ? GOLD : (x.isLong ? inkLong() : inkShort());
      const x0 = plotRight - w;
      /* Rounded at the tip, square against the axis - the bar is anchored there, and a radius on
         that end would leave a sliver of ground between it and the price it names. */
      const r = drawH >= 5 ? 2 : 0;
      ctx.beginPath();
      ctx.moveTo(plotRight, y);
      ctx.lineTo(x0 + r, y);
      if (r) ctx.arcTo(x0, y, x0, y + r, r);
      ctx.lineTo(x0, y + drawH - r);
      if (r) ctx.arcTo(x0, y + drawH, x0 + r, y + drawH, r);
      ctx.lineTo(plotRight, y + drawH);
      ctx.closePath();
      ctx.fillStyle = hexA(base, lit ? 0.88 : 0.6);
      ctx.fill();
      /* The rim is drawn INSIDE the shape, which is what an inset box-shadow does and what keeps
         a one-pixel band from disappearing into its own outline. */
      if (drawH >= 3) {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = hexA(base, lit ? 1 : 0.9);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }

    /* OFF-RANGE MARKERS, his build's own. When the band is zoomed in, most of the ladder is
       outside it - and a map that simply stops at its edges reads as a map with nothing there.
       Plain coloured text, no pill, no arrow glyph, no "zoom out" call to action: his note on that
       line says those read as AI chrome. */
    if (buckets.length) {
      let aboveUsd = 0;
      let belowUsd = 0;
      for (const b of buckets) {
        const nUsd = (b.longNotional || 0) + (b.shortNotional || 0);
        if (!(nUsd > 0)) continue;
        if (b.price > hiP) aboveUsd += nUsd;
        else if (b.price < loP) belowUsd += nUsd;
      }
      ctx.font = cfont(10, 600);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;
      /* ONLY WHERE THERE IS ROOM. These are right-aligned to the axis and about 170px wide, so on
         a phone they reached back across half the plot and printed over the bars they were
         describing. The bars and the side panel below already say which way the book leans; this
         is the precise figure, and a precise figure lying on top of the picture is worse than no
         figure. Same threshold the colour bar uses. */
      if (plotW > 420) {
        if (aboveUsd > 0) {
          ctx.fillStyle = inkShort();
          ctx.fillText(`${fmtUsd(aboveUsd)} short liqs above`, plotRight - 10, plotTop + 14);
        }
        if (belowUsd > 0) {
          ctx.fillStyle = inkLong();
          ctx.fillText(`${fmtUsd(belowUsd)} long liqs below`, plotRight - 10, plotBottom - 14);
        }
      }
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
    }

    // 2) price on top - a line when the candle range is a sliver of the band, candles otherwise
    if (st.candles.length > 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotLeft, plotTop, plotW, plotH);
      ctx.clip();
      let cLo = Infinity;
      let cHi = -Infinity;
      for (const c of st.candles) {
        if (c.l < cLo) cLo = c.l;
        if (c.h > cHi) cHi = c.h;
      }
      /* CANDLES, ALWAYS, and the chart's own.
       *
       * There used to be a line here whenever the price range covered less than a fifth of the
       * band, which is most of the time on a liquidation map - so the pane the owner compared
       * against his BTCUSD chart was usually not showing candles at all. The real chart has no such
       * mode; when its bars get narrow it draws HL, and it draws it through the same function. That
       * rule is copied exactly rather than approximated, so the two panes agree at every width. */
      /* Same rule as the heatmap's: a candle is as wide as the time it covers. */
      const bodyW = liqheat.candleWidth(st.candles, tSpan, plotW, 0.62);
      const cellW = bodyW / 0.62;
      drawBarMark(ctx, st.geom, st.candles, bodyW);
      const cfg = {
        candleMode: cellW < 3 ? 'HL' : 'Color Candle',
        candleBodyOpacity: 100,
        candleBorderWidth: 1,
        directionCandleThick: false,
        slimBody: false,
        candleGutterW: 0,
      };
      for (const c of st.candles) {
        const cx = xOf(c.t);
        /* drawCandle takes the CELL, not the centre: x is its left edge and w its width. */
        drawCandle(ctx, { open: c.o, high: c.h, low: c.l, close: c.c },
          { x: cx - bodyW / 2, w: bodyW, yOf }, cfg);
      }
      ctx.restore();
    }

    /* 2b) WHERE PRICE HAS BEEN: the visible high and low, tagged where they happened.
     *
     * "Some things on the chart that show the price, bottom and lows when you zoom in and out, to
     * make it more clear and easy to know where price was." Zoomed out, a candle body is a pixel
     * and the extremes are unreadable - the axis says what range is on screen but not WHEN it was
     * touched. Two small tags, at the bar that made each. */
    if (st.candles.length > 1) {
      let hiC = null;
      let loC = null;
      for (const c of st.candles) {
        const x = xOf(c.t);
        if (x < plotLeft - 2 || x > plotRight + 2) continue;
        if (!hiC || c.h > hiC.h) hiC = c;
        if (!loC || c.l < loC.l) loC = c;
      }
      ctx.font = cfont(10, 600);
      ctx.textBaseline = 'middle';
      /* THE ELBOW IS DRAWN, NOT TYPED.
       *
       * It used to be the characters U+2310 and U+2514 set in the interface face, and that is a
       * hack with three separate failure modes: the two glyphs are not mirror images of each other
       * so the high tag and the low tag did not match, their weight and length are whatever the
       * font decided rather than the one hairline everything else on this canvas is drawn in, and
       * a face without box-drawing coverage renders the low one as a tofu box. Two lineTo calls
       * cost less and are the same mark at both ends, in the same ink as the grid. */
      const tag = (c, price, above) => {
        if (!c || !Number.isFinite(price)) return;
        const y = yOf(price);
        if (y < plotTop || y > plotBottom) return;
        const txt = fmtPx(price);
        const tw = ctx.measureText(txt).width;
        let x = xOf(c.t);
        x = Math.max(plotLeft + 4, Math.min(plotRight - tw - 16, x));
        /* The mark points back DOWN at the high it labels and UP at the low, because the label
           itself has been lifted clear of the bar to stay off the candles. */
        const ty = y + (above ? -8 : 8);
        ctx.strokeStyle = hexA(PALETTE.inkDim, 0.8);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, ty);
        ctx.lineTo(Math.round(x) + 0.5, y);
        ctx.lineTo(Math.round(x) + 4.5, y);
        ctx.stroke();
        ctx.fillStyle = hexA(PALETTE.inkDim, 0.95);
        ctx.textAlign = 'left';
        ctx.fillText(txt, x + 6, ty);
      };
      tag(hiC, hiC ? hiC.h : NaN, true);
      tag(loC, loC ? loC.l : NaN, false);
      ctx.textBaseline = 'alphabetic';
    }

    /* 2c) The OHLC line, in the reference's own order and grammar. */
    if (st.candles.length) {
      /* Same rule as the heatmap's: the corner reads the bar under the pointer. */
      const hoverT = st.hover && st.hover.x >= plotLeft && st.hover.x <= plotRight
        ? vt0 + (st.hover.x / plotW) * tSpan : null;
      const last = (hoverT != null && liqheat.candleAt(st.candles, hoverT))
        || st.candles[st.candles.length - 1];
      const chg = last.c - last.o;
      const pct = last.o ? (chg / last.o) * 100 : 0;
      ctx.font = cfont(10);
      ctx.textAlign = 'left';
      let x = plotLeft + 8;
      /* BELOW the control row, not through it. The mode tabs and timeframe pills are DOM sitting
         over this canvas, so drawing the legend at the top pad put it straight underneath them -
         "Heatmap History" and the OHLC in the same pixels. The reference puts its legend on the
         line under the controls, which is also the only place it fits. */
      /* On the head band now, not inside the plot. It used to be drawn over the levels, which is
         where the reference puts it only because the reference had nothing else up there. */
      const legendY = plotTop - 11;
      /* Same rule as the heat view's legend: drop from the end rather than paint past the axis. */
      const put = (t, col) => {
        const wNeeded = ctx.measureText(t).width;
        if (x + wNeeded > plotRight - 4) return;
        ctx.fillStyle = col;
        ctx.fillText(t, x, legendY);
        x += wNeeded + 5;
      };
      /* A SHORTER LINE, NOT A CUT ONE. The fields are in the order a legend is written, which is
         not the order they matter in: dropping from the end on a phone threw away the close and
         the change and kept the open, which almost nobody reads. */
      const up = chg >= 0;
      const dirCol = up ? PALETTE.candleUp : PALETTE.candleDown;
      const dimCol = 'rgba(154,160,178,0.9)';
      const chgText = `${up ? '+' : ''}${chg.toFixed(2)} (${up ? '+' : ''}${pct.toFixed(2)}%)`;
      const fullLegend = [
        [`${dispTicker(st.coin)}/USD`, dimCol],
        [`· ${st.tf.toUpperCase()} · Hyperliquid`, 'rgba(154,160,178,0.55)'],
        [`O${fmtPx(last.o)}`, dimCol],
        [`H${fmtPx(last.h)}`, dimCol],
        [`L${fmtPx(last.l)}`, dimCol],
        [`C${fmtPx(last.c)}`, dirCol],
        [chgText, dirCol],
      ];
      const briefLegend = [
        [`${dispTicker(st.coin)}/USD`, dimCol],
        [fmtPx(last.c), dirCol],
        [chgText, dirCol],
      ];
      for (const [t, col] of (legendFits(ctx, fullLegend, x, plotRight) ? fullLegend : briefLegend)) put(t, col);
    }

    // 3) the mark, dashed, with its tag on the price axis
    if (Number.isFinite(mark) && mark >= loP && mark <= hiP) {
      const y = yOf(mark);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      roundRect(ctx, plotRight + 2, y - 9, PRICE_AXIS_W - 4, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = cfont(10, 600);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtPx(mark), plotRight + 7, y + 0.5);
    }

    // 4) axes: six whisper rows with prices, five dates
    ctx.font = cfont(10);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    /* ROUND NUMBERS, like every chart. This stepped the band into six equal slices and printed
       wherever they landed - 100,329 / 92,564 / 84,799 - which is arithmetically fine and reads as
       a debug axis: nothing to anchor on, and the labels move as you pan because they are tied to
       the viewport rather than to the price. A 1/2/2.5/5 step lands on prices somebody would say
       out loud, and holds still while the band moves under it. */
    const rawStep = span / 6;
    const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const f = rawStep / pow;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
    const first = Math.ceil(loP / step) * step;
    for (let p = first; p <= hiP; p += step) {
      const y = yOf(p);
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      /* Suppressed by PIXELS, not by price. Half a step is a distance in dollars that has nothing
         to do with whether two labels touch - at a 5,000 step it hid 75,000 for a mark at 77,123,
         two thousand dollars and forty pixels away. What matters is whether the ink overlaps. */
      if (!(Number.isFinite(mark) && Math.abs(y - yOf(mark)) < 14)) {
        const ly = Math.max(plotTop + 6, Math.min(plotBottom - 2, y));
        ctx.fillStyle = 'rgba(154,160,178,0.9)';
        ctx.fillText(fmtPx(p), plotRight + 7, ly + 0.5);
      }
    }
    /* NO CANDLES, NO TIME AXIS - and it has to be said, not left to the arithmetic.
     *
     * The window falls back to t0f = 0 and t1f = 1 when the candle fetch has not answered, which
     * is the epoch, so the strip printed "Jan 1" six times under a map of live liquidation levels.
     * That is worse than an empty axis: it is a confident wrong answer, and it is exactly what the
     * pane looked like the afternoon the Hyperliquid candle proxy started returning 502s. The
     * levels are still true with no price context, so they keep drawing; the axis says what is
     * missing instead of inventing a date. */
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(154,160,178,0.9)';
    if (!st.candles.length) {
      ctx.fillText('price unavailable - liquidation levels only',
        plotLeft + plotW / 2, plotBottom + TIME_AXIS_H / 2 + 1);
    } else {
      /* THE SAME RUNGS THE HEATMAP USES: round clock times, the date only where the day turns.
         This sliced the window five ways and printed whatever the slices landed on, so the labels
         moved as you panned - and once the view could be pushed into empty space past the newest
         candle, they went on printing dates over a region with nothing in it. */
      for (const tk of liqheat.timeTicks(vt0, vt1, Math.max(3, Math.round(plotW / 150)))) {
        const x = xOf(tk.ms);
        if (x < plotLeft - 2 || x > plotRight - 8) continue;
        if (!tk.major && x < plotLeft + 16) continue;
        ctx.fillStyle = tk.major ? 'rgba(226,229,238,0.85)' : 'rgba(154,160,178,0.8)';
        const lw = ctx.measureText(tk.label).width;
        ctx.fillText(tk.label, Math.max(plotLeft + lw / 2 + 2, x), plotBottom + TIME_AXIS_H / 2 + 1);
      }
    }

    // 5) crosshair + price tag under the pointer
    if (st.hover && st.hover.x <= plotRight && st.hover.y >= plotTop && st.hover.y <= plotBottom) {
      const y = st.hover.y;
      const p = loP + (1 - (y - plotTop) / plotH) * span;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(st.hover.x, plotTop);
      ctx.lineTo(st.hover.x, plotBottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      roundRect(ctx, plotRight + 2, y - 9, PRICE_AXIS_W - 4, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#e4e1e9';
      ctx.font = cfont(10, 600);
      ctx.textAlign = 'left';
      ctx.fillText(fmtPx(p), plotRight + 7, y + 0.5);
      if (st.candles.length) drawTimeTag(ctx, st.geom, vt0 + (st.hover.x / plotW) * tSpan);
    }
    drawFlash(ctx, w, h);
  };


  /* Every existing caller keeps calling render(); it just no longer paints synchronously. */
  const render = schedule;

  /* Nearest bucket to a y pixel. Hover snaps within 18px so the card only speaks near a line;
     a click passes Infinity - anywhere in the band drills into the closest level. */
  /* WHICH HIT IS UNDER THE POINTER, in pixels rather than in price.
   *
   * A hit is a point in time AND price, so proximity has to be measured on the plot: two
   * liquidations a dollar apart are the same dot on a band twenty thousand wide, and two an hour
   * apart at the same price are not. Only ever consulted on the heatmap, where hits are drawn. */
  /* The marks, merged in PIXEL space and cached against the geometry that produced them, so the
     picture, the readout and the click target can never disagree about what is a mark. */
  const heatMarks = () => {
    const g = st.geom;
    if (st.mode !== 'heat' || !g || !st.showHits || !Array.isArray(st.hits) || !st.hits.length) return [];
    const key = `${g.vt0}|${g.vt1}|${g.loP.toFixed(2)}|${g.hiP.toFixed(2)}|${g.plotW}|${g.plotH}|${st.hits.length}`;
    if (st.marks && st.marks.key === key) return st.marks.rows;
    const span = Math.max(1, g.vt1 - g.vt0);
    const rows = liqheat.clusterHits(st.hits, (h) => {
      if (h.ts < g.vt0 || h.ts > g.vt1 || h.price < g.loP || h.price > g.hiP) return null;
      return [g.plotLeft + ((h.ts - g.vt0) / span) * g.plotW, g.yOf(h.price)];
    });
    st.marks = { key, rows };
    /* A probe hook, and nothing else reads it: a headless pass has to be able to put the pointer
       ON a mark rather than at a fraction of the plot that happens to have one today. */
    try { window.__liqMarks = rows; } catch { /* not a browser */ }
    return rows;
  };

  const hitAt = (px, py, tol = 11) => {
    let best = null;
    let bestD = tol * tol;
    for (const m of heatMarks()) {
      const dx = m.x - px;
      const dy = m.y - py;
      const d = dx * dx + dy * dy;
      if (d <= bestD) { bestD = d; best = m; }
    }
    return best;
  };

  /* WHICH BAND THE POINTER IS IN, asked once and answered once.
   *
   * The lit bar and the hover card were each doing their own hit test and disagreeing. The bar
   * measured against the band's own height; the card used a flat eighteen pixels. A band is
   * usually far thinner than that, so there was a ring around every level where the card appeared,
   * named a price and a size, and nothing on the map was highlighted - the reading pointed at
   * nothing. The card also searched EVERY bucket including ones outside the visible price range,
   * so it could name a level that is not drawn at all.
   *
   * Both go through this now, so the card is visible exactly when a bar is lit, by construction
   * rather than by keeping two numbers in step.
   */
  const bandAt = (y) => {
    const g = st.geom;
    if (!g || !Number.isFinite(g.barH)) return null;
    if (y < g.plotTop || y > g.plotBottom) return null;
    let best = null;
    let bestD = g.barH / 2 + 1;
    for (const b of activeBuckets()) {
      if (!Number.isFinite(b.price) || b.price < g.loP || b.price > g.hiP) continue;
      const d = Math.abs(g.yOf(b.price) - y);
      if (d <= bestD) { bestD = d; best = b; }
    }
    return best;
  };

  /* A CLICK reaches further than a hover on purpose: anywhere in the band drills into the closest
     level, because clicking is a decision and the pointer is already where you meant it. */
  const nearestBucket = (y, tol = 18) => {
    const g = st.geom;
    const buckets = activeBuckets();
    if (!g || !buckets.length) return null;
    let best = null;
    let bestD = Infinity;
    for (const b of buckets) {
      if (!Number.isFinite(b.price)) continue;
      const d = Math.abs(g.yOf(b.price) - y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best && bestD < tol ? best : null;
  };

  const paintCard = () => {
    if (st.mode === 'heat') { card.hidden = true; return; } // the heat view draws its own readout
    const hv = st.hover;
    const b = hv ? bandAt(hv.y) : null;
    if (!b) { card.hidden = true; return; }
    /* THE REFERENCE'S OWN CARD, word for word: a price RANGE on the first line - the bucket is a
       band, not a price, and saying "$73,800" for a band that runs to $73,900 is a small lie - and
       then the dominant side named in full on the second: "Long Liquidations: $27.28M". Ours read
       "$73,845  Long 27.28M · Short 0", which is the same numbers arranged as a debug print. */
    card.innerHTML = '';
    const width = activeMap()?.bucketSize || 0;
    /* HD's own three lines, checked against LiqOverlay.jsx rather than remembered: a dim label,
       the band, then the side and its size. Ours had the label inline as "Price: $78,000 -
       $78,100", which makes the longest line in the card the one carrying the least. */
    card.appendChild(el('div', 'lv-card-lbl', 'Price range'));
    card.appendChild(el('div', 'lv-card-px',
      width > 0 ? `$${fmtPx(b.price)} - $${fmtPx(b.price + width)}` : `$${fmtPx(b.price)}`));
    const isLong = (b.longNotional || 0) >= (b.shortNotional || 0);
    const total = isLong ? b.longNotional : b.shortNotional;
    const line = el('div', 'lv-card-n');
    /* NOTHING HERE HAS BEEN LIQUIDATED, and the card was the last place still saying it had. It
       read "Short Liquidations: $25.98M" for open positions and the price the venue would close
       them at - which is the exact error the side panel was corrected for, left standing on the
       same screen, so one surface disagreed with itself a hand's width apart. HD says "Short liqs"
       here; this product decided the honest noun is the position, and the panel beside it already
       counts them that way.

       The tab matters too: on Stops the same red band is a resting sell order, not a long's
       liquidation, which is the one place the two datasets could be confused for each other. */
    const what = st.mode === 'stops'
      ? `${isLong ? 'Sell' : 'Buy'} stops`
      : `${isLong ? 'Long' : 'Short'} positions`;
    line.appendChild(el('span', isLong ? 'long' : 'short', `${what}  ${fmtUsd(total)}`));
    card.appendChild(line);
    const left = hv.x > stage.clientWidth * 0.6;
    /* Clamped BELOW the control band, not to the top of the canvas: hovering the highest level
       used to slide the card up under the tab row, where it covered the very controls you would
       reach for next. */
    card.style.top = Math.max((st.geom?.plotTop ?? TOP_PAD) + 2, hv.y - 28) + 'px';
    card.style.left = left ? '' : (hv.x + 12) + 'px';
    card.style.right = left ? (stage.clientWidth - hv.x + 12) + 'px' : '';
    card.hidden = false;
  };

  /* --------------------------------------------------------- interactions */

  /* ------------------------------------------------------- moving around

     THE SAME GESTURES THE CHART NEXT DOOR HAS, and for the same reasons.

     What was here could pan and zoom, and still felt locked, because the right edge was welded to
     the newest data: `if (nt1 > t1f) nt1 = t1f`. Every real charting tool lets the last bar be
     dragged left into empty space, and on a liquidation map that space is the entire question -
     the walls are AHEAD of price. lib/liqheat.js owns the arithmetic (clampWindow / zoomWindow /
     panWindow, one whole screen of overscroll, the same constant the chart settled on), so the two
     views and the keyboard cannot drift apart. */

  /* Following, or a window. null means "pinned to the live edge", which is what keeps the view on
     the newest data as the sweep writes more of it. */
  const setWindow = (w) => {
    const g = st.geom;
    if (!g) return;
    st.view = liqheat.isFullWindow(w, g.t0f, g.t1f) ? null : w;
    render();
  };

  const zoomTime = (factor, anchorFrac) => {
    const g = st.geom;
    if (!g || !(g.t1f > g.t0f)) return;
    setWindow(liqheat.zoomWindow(g.vt0, g.vt1, g.t0f, g.t1f, factor, anchorFrac));
  };

  /* A step is a fraction of what is on screen, not a fixed number of minutes: an arrow key has to
     move the same amount of PICTURE whether the window is an hour or a month. */
  const panTime = (frac) => {
    const g = st.geom;
    if (!g || !(g.t1f > g.t0f)) return;
    setWindow(liqheat.panWindow(g.vt0, g.vt1, g.t0f, g.t1f, (g.vt1 - g.vt0) * frac));
  };

  const goLive = () => {
    const g = st.geom;
    if (!g) return;
    if (!st.view) return;
    const span = g.vt1 - g.vt0;
    setWindow(liqheat.clampWindow(g.t1f - span, g.t1f, g.t0f, g.t1f));
  };

  const goOldest = () => {
    const g = st.geom;
    if (!g) return;
    const span = g.vt1 - g.vt0;
    setWindow(liqheat.clampWindow(g.t0f, g.t0f + span, g.t0f, g.t1f));
  };

  const resetView = () => {
    st.view = null;
    st.priceZoom = 1;
    st.priceOff = 0;
    render();
  };

  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const g = st.geom;
    if (!g) return;
    const r = cv.getBoundingClientRect();
    const cx = e.clientX - r.left;
    /* Over the price axis the wheel is the price scale, which is where every chart puts it. */
    if (cx >= g.plotRight) {
      st.priceZoom = clampN(st.priceZoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 0.25, 12);
      render();
      return;
    }
    /* SHIFT, OR A TRACKPAD'S SIDEWAYS SWIPE, PANS. Holding shift to scroll horizontally is the
       convention everywhere, and a trackpad that reports deltaX means the user's fingers already
       moved sideways - zooming on that is the thing that makes a map feel like it is fighting
       back. deltaX wins outright when it is the larger of the two. */
    const sideways = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (sideways) {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      panTime((d / Math.max(1, g.plotW)) * 1.4);
      return;
    }
    zoomTime(e.deltaY < 0 ? 0.82 : 1 / 0.82, clampN((cx - g.plotLeft) / g.plotW, 0, 1));
  }, { passive: false });

  /* DOUBLE-CLICK AN AXIS TO RESET THAT AXIS - which is where every chart puts it, and the only
     place it can go here.
     *
     * It was on the plot first, and it could never fire: a single click on the plot opens the
     * level drill-in, so the first click of the pair put a window under the second. Axes have no
     * competing gesture, and "double-click the time strip to see everything again" is a thing
     * people already know from every other chart they use. */
  cv.addEventListener('dblclick', (e) => {
    const g = st.geom;
    if (!g) return;
    const r = cv.getBoundingClientRect();
    const cx = e.clientX - r.left;
    const cy = e.clientY - r.top;
    if (cx >= g.plotRight) {
      st.priceZoom = 1;
      st.priceOff = 0;
      render();
      return;
    }
    if (cy >= g.plotBottom) {
      st.view = null;
      render();
    }
  });

  /* ---- keyboard, the chart's own bindings ----

     A canvas takes no keys of its own, so this listens on the document and only acts while the
     pointer is over the map and nothing is being typed into. That is deliberately narrower than
     the chart's global handler: this view can sit in a split beside one, and two surfaces both
     answering the arrow keys is worse than one that sometimes does not. */
  const isTyping = (t) => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  const onKey = (e) => {
    if (!st || !st.overCanvas || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const big = e.shiftKey;
    switch (e.key) {
      case 'ArrowLeft': panTime(big ? -0.5 : -0.12); break;
      case 'ArrowRight': panTime(big ? 0.5 : 0.12); break;
      case 'ArrowUp': zoomTime(0.82, 0.5); break;
      case 'ArrowDown': zoomTime(1 / 0.82, 0.5); break;
      case 'Home': goOldest(); break;
      case 'End': goLive(); break;
      case '+': case '=': zoomTime(0.72, 0.5); break;
      case '-': case '_': zoomTime(1 / 0.72, 0.5); break;
      case '0': resetView(); break;
      default: return;
    }
    e.preventDefault();
  };
  document.addEventListener('keydown', onKey);
  st.offKey = () => document.removeEventListener('keydown', onKey);

  /* ---- touch: one finger drags, two pinch ----

     Pointer events give this for free as long as the second finger is tracked; the map had none of
     it, so on a phone the whole instrument was a picture you could look at and not move. */
  const touches = new Map();
  const pinchSpan = () => {
    const [a, b] = [...touches.values()];
    return Math.abs(a.x - b.x);
  };
  const pinchMid = () => {
    const [a, b] = [...touches.values()];
    return (a.x + b.x) / 2;
  };

  cv.addEventListener('pointerdown', (e) => {
    const g = st.geom;
    if (!g) return;
    const r = cv.getBoundingClientRect();
    const cx = e.clientX - r.left;
    cv.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: cx, y: e.clientY - r.top });
    if (touches.size === 2) {
      /* A second finger cancels the drag it interrupted and starts a pinch from where the two
         are NOW, so the picture does not jump on the frame the gesture changes kind. */
      st.drag = null;
      st.pinch = { span: pinchSpan(), mid: pinchMid(), vt0: g.vt0, vt1: g.vt1 };
      return;
    }
    if (cx >= g.plotRight) st.priceDrag = { startY: e.clientY, zoom: st.priceZoom };
    else st.drag = { startX: e.clientX, startY: e.clientY, vt0: g.vt0, vt1: g.vt1, off: st.priceOff, moved: false };
  });

  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect();
    st.hover = { x: e.clientX - r.left, y: e.clientY - r.top };
    st.overCanvas = true;
    const g = st.geom;
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: st.hover.x, y: st.hover.y });
    /* PINCH. Two fingers set the span from how far apart they are and keep the midpoint pinned,
       which is the same contract the wheel has - what is under you stays under you. */
    if (st.pinch && touches.size === 2 && g) {
      const span = pinchSpan();
      if (span > 8 && st.pinch.span > 8) {
        const factor = st.pinch.span / span;
        const frac = clampN(st.pinch.mid / Math.max(1, g.plotW), 0, 1);
        setWindow(liqheat.zoomWindow(st.pinch.vt0, st.pinch.vt1, g.t0f, g.t1f, factor, frac));
      }
      return;
    }
    const pd = st.priceDrag;
    if (pd) {
      st.priceZoom = clampN(pd.zoom * Math.exp(-(e.clientY - pd.startY) * 0.004), 0.25, 12);
      render();
      return;
    }
    const d = st.drag;
    if (d && g) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      const dspan = d.vt1 - d.vt0;
      /* THE DRAG MAY RUN PAST THE NEWEST DATA. This clamped the right edge to the last candle,
         which is the whole of "it will not even scroll to the right": the gesture ran, the
         picture stopped, and there was no way to put price anywhere but hard against the axis. */
      const w = liqheat.clampWindow(d.vt0 - (dx / g.plotW) * dspan,
        d.vt0 - (dx / g.plotW) * dspan + dspan, g.t0f, g.t1f);
      st.view = liqheat.isFullWindow(w, g.t0f, g.t1f) ? null : w;
      st.priceOff = clampN(d.off + (dy / g.plotH) * 1.5, -3, 3);
    }
    cv.style.cursor = st.priceDrag ? 'ns-resize'
      : st.drag ? 'grabbing'
        : (g && st.hover.x >= g.plotRight) ? 'ns-resize'
          : hitAt(st.hover.x, st.hover.y) ? 'pointer'
            : 'crosshair';
    render();
    paintCard();
  });

  cv.addEventListener('pointerup', (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) st.pinch = null;
    const d = st.drag;
    const pd = st.priceDrag;
    st.drag = null;
    st.priceDrag = null;
    if (d && !d.moved && !pd) {
      const r = cv.getBoundingClientRect();
      /* A HIT IS THE MORE SPECIFIC TARGET. Clicking a level asks "who is sitting here"; clicking a
         mark asks "who was that", and the mark already names one wallet - so it goes straight to
         the inspector rather than through a list of one. */
      const hh = hitAt(e.clientX - r.left, e.clientY - r.top);
      if (hh && hh.top && hh.top.address) { openWallet(hh.top.address); return; }
      /* ONLY WHEN THE POINTER IS ACTUALLY ON A LEVEL.
       *
       * This passed Infinity, so a click anywhere on the plot opened the nearest level however far
       * away it was. Two things followed: a window appeared over the map on every stray click, and
       * a DOUBLE-click could never reach the canvas at all - the first click put a window under the
       * second - so the double-click-to-reset gesture every chart has was unreachable here.
       *
       * The tolerance is the level's own band plus a couple of pixels of forgiveness, which is the
       * same rule that decides which bar lights up under the pointer. If it is lit, it is
       * clickable; if it is not, the click belongs to the chart. */
      const b = nearestBucket(e.clientY - r.top, st.geom?.bandPx ? st.geom.bandPx / 2 + 3 : 10);
      if (b && st.mode === 'stops') {
        const s = st.stops;
        /* Normalised onto the liquidation window's own field names, so one window serves both.
           A SELL stop is the red side there, the same way a long liquidation is - see activeMap. */
        if (s && !s.empty) {
          const conv = (rows, side) => (rows || []).map((r) => ({
            address: r.address, liqPx: r.triggerPx, notional: r.notional, side, leverage: 0,
          }));
          openLiqLevel(b, {
            coin: s.coin,
            bucketSize: s.bucketSize,
            mark: st.m?.mark ?? s.mark,
            topLong: conv(s.topSell, 'long'),
            topShort: conv(s.topBuy, 'short'),
          }, { kind: 'stops' });
        }
      } else if (b && st.m) openLiqLevel(b, st.m, st.mode === 'heat' ? { asOf: 'now' } : {});
      /* The level whose window is open stays lit, so it is findable again after the window has
         been dragged aside - his build did the same with the same gold. */
      st.selectedPrice = b ? b.price : null;
    }
    render();
  });

  cv.addEventListener('pointerleave', () => {
    st.hover = null;
    st.drag = null;
    st.priceDrag = null;
    st.pinch = null;
    /* The keyboard only answers while the pointer is over this map: it can sit in a split beside
       the chart, and two surfaces both taking the arrow keys is worse than one that sometimes
       does not. */
    st.overCanvas = false;
    touches.clear();
    card.hidden = true;
    render();
  });
  cv.addEventListener('pointerenter', () => { st.overCanvas = true; });
  cv.addEventListener('pointercancel', (e) => {
    touches.delete(e.pointerId);
    st.pinch = null;
    st.drag = null;
    st.priceDrag = null;
  });

  /* WHAT EACH TAB IS MADE OF, in one place.
   *
   * Three tabs and four things that can be on screen - the page, the canvas, the wallet board and
   * two rows of controls - is exactly the arithmetic that goes wrong when each tab sets its own
   * visibility at the point it switches. One function, called on every mode change and once at
   * open, so a tab cannot be reached in a state nobody wrote down.
   *
   * The Map tab is the PAGE: no canvas, no board, no timeframes (there are no candles on it) and
   * no camera (there is nothing on a canvas to photograph). And no view title either - the page
   * carries its own heading, the mark and the sentence, and printing 'Liquidation Map' in the head
   * above his own h1 is the same name twice. The coin control keeps its place on the right of the
   * head because it is the one thing the page cannot do for itself. */
  const syncMode = () => {
    if (!st) return;
    const wall = st.mode === 'wall';
    page.hidden = !wall;
    /* style, not the hidden attribute: .lv-canvas declares display:block and would win. */
    cv.style.display = wall ? 'none' : '';
    side.hidden = wall;
    title.hidden = wall;
    tfrow.hidden = st.mode !== 'stops';
    heatrow.hidden = st.mode !== 'heat';
    shot.hidden = wall;
    /* The arrow keys act on the plot only while the pointer is over it. A hidden canvas gets no
       pointerleave, so the flag has to be cleared by whoever hid it. */
    if (wall) st.overCanvas = false;
    if (wall) paintPage();
  };

  /* HIS PAGE, repainted from whatever the last good map was. renderLiqPage empties the host and
     draws the whole document, which is cheap at this size and means there is no second code path
     for 'the map changed' - the twenty-second refresh and a coin change are the same call. */
  const paintPage = () => {
    if (!st || st.mode !== 'wall') return;
    /* THE LAST TRADED PRICE, when the venue will not say what the mark is. Hyperliquid's refusals
       are bursty and global, and without a mark the page has nothing to measure distance against,
       nothing to filter the venue's nonsense liquidation prices with and nothing to sort by - so
       one refused tick turns the first screen into a ladder starting at $1,710. The candles are
       already on hand for the other two tabs; this is the same fallback the price axis uses. */
    const last = st.candles.length ? Number(st.candles[st.candles.length - 1].c) : 0;
    renderLiqPage(page, { coin: st.coin, map: st.m, mark: last || 0 });
  };

  /* --------------------------------------------------------------- loads */

  const loadMap = async () => {
    if (!st) return;
    try {
      if (!st.coins.length) {
        const r0 = await fetch('/api/liqmap/coins');
        const c = await r0.json();
        st.coins = Array.isArray(c.coins) ? c.coins : [];
        paintPills(inp.value);
      }
      const coin = st.coin;
      const r = await fetch(`/api/liqmap?coin=${encodeURIComponent(coin)}`);
      const m = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;   // the coin changed while this was in flight
      /* KEEP THE LAST GOOD MAP.
       *
       * This wrote null on any failure - a refused request, a restart mid-poll, a 502 out of the
       * shared Hyperliquid budget - and the map is refreshed every twenty seconds, so one unlucky
       * tick emptied the panel AND blew the price band open: with no mark, the axis fit stops
       * capping and the whole ladder from 40,000 to 140,000 arrives at once with the candles as a
       * thread through the middle. Then the next tick put it back. That flicker is most of what
       * "it has glitches" is describing.
       *
       * A liquidation map twenty seconds old is the same map. Only a coin that has never loaded
       * gets the empty state. */
      if (m && Array.isArray(m.buckets)) st.m = m;
      else if (!st.m) st.m = null;
      /* The status line names what the ACTIVE tab is built from. On the stops tab, "3000 accounts
         tracked" would be describing the liq map's sample while the panel shows a dozen orders. */
      syncStatus();
      paintSide();
      paintPage();
      render();
    } catch {
      /* Same rule: a network blip is not a market with no liquidation levels in it. */
      if (st) render();
    }
  };

  /* The Map tab's price path, on the same terms the heat field's already had.
   *
   * This was three defects the heat loader had already been taught about, kept apart only because
   * they are two functions:
   *
   *   NO RETRY. Hyperliquid's per-IP weight budget is shared by every lane on this box, so a
   *   refusal is nearly always one unlucky request rather than an outage. One retry after a beat
   *   is inside the budget; a loop would not be.
   *
   *   IT BLANKED THE PRICE ON ANY FAILURE. `st.candles = []` on a refused refresh is how a working
   *   chart comes to look intermittent - and it is what put the map behind "price unavailable"
   *   with no candles at all while the proxy was returning 502s. A refusal is not news about the
   *   market, so the last good set stays.
   *
   *   AND NO COIN GUARD. Nothing checked that the coin was still the one asked for, so a response
   *   arriving after the user had moved on overwrote the new market's price path with the old
   *   one's - the one failure here that is worse than showing nothing, because it is wrong rather
   *   than missing. Keeping the last good set makes that guard load-bearing rather than tidy:
   *   `candlesCoin` is what says whether the candles on hand belong to the coin being drawn.
   */
  const loadCandles = async () => {
    if (!st) return;
    const opt = TF_OPTS.find((o) => o.id === st.tf) || TF_OPTS[2];
    const coin = st.coin;
    /* A new market starts with no price rather than the previous one's. */
    if (st.candlesCoin !== coin) {
      st.candles = [];
      st.candlesCoin = null;
    }
    const url = `/api/hl/candles?coin=${encodeURIComponent(coin)}&interval=${opt.res}`
      + `&lookbackMs=${opt.lookbackMs}`;
    try {
      let r = await fetch(url);
      if (!r.ok) {
        await new Promise((res) => setTimeout(res, 1200));
        if (!st || st.coin !== coin) return;
        r = await fetch(url);
      }
      const d = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;   // the coin changed while this was in flight
      if (Array.isArray(d?.candles) && d.candles.length) {
        st.candles = d.candles;
        st.candlesCoin = coin;
        /* The page reads the last close as its fallback mark, so a price path that lands AFTER the
           map has to repaint it - otherwise the first screen stays unranked until the next tick. */
        paintPage();
      }
      render();
    } catch {
      if (st && st.coin === coin) render();
    }
  };

  st.ro = new ResizeObserver(() => { fitBody(); render(); });
  st.ro.observe(stage);
  st.ro.observe(root);
  st.timer = setInterval(() => {
    loadMap();
    /* NO PRICE PATH HEALS ON THE NEXT TICK, not on the next minute.
     *
     * Every deploy restarts the service with an empty candle cache, and if Hyperliquid happens to
     * be inside one of its global cooldowns at that moment the first viewers get a field with no
     * price on it. The loader's own single retry covers a one-off refusal; a cooldown outlasts it.
     * Asking again on the ordinary twenty-second tick, and only while the path is actually
     * missing, costs one request and takes the worst case from a minute to twenty seconds. */
    if (st && st.mode === 'heat' && !(st.heatCandles || []).length) loadHeatCandles();

    /* the archive grows one snapshot per five minutes; a minute-ish refresh is plenty */
    if (st && st.mode === 'heat' && Date.now() - (st.historyAt || 0) > 60_000) {
      st.historyAt = Date.now();
      loadHistory();
      loadHeatCandles();
      if (st.showHits) loadHits();
    }
    /* Stops change when the sweep next visits the account holding them, which is a twelve-minute
       cycle - so they refresh with the map rather than on a cadence of their own, and only while
       the tab that shows them is up. */
    if (st && st.mode === 'stops') loadStops();
  }, REFRESH_MS);
  syncMode();
  paintPills('');
  loadMap();
  loadCandles();
}
