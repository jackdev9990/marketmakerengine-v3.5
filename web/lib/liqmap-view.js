/* The Liquidation Map: two tabs over one Hyperliquid sweep.
 *
 *   Liquidations - where the walls are: candles, and every level the sweep can see drawn as a
 *   horizontal bar from the right edge. Replaced a time-by-price heat field on 2026-08-23 - "you're
 *   gonna remove the heat map and build a similar or same as the stop loss chart, but for
 *   liquidation... and then make them, like, smaller because also it's so too tall". The field was
 *   drawn from an archive sampled every few minutes, so it read as a grid of dashes with gaps in
 *   it; the wall it was picturing is a thing that exists NOW, at a price, and a bar at that price
 *   says so without inventing a history it does not have.
 *   Stops   - resting stop orders as bands over the price path.
 *
 * The canvas is hand-rolled for one reason: liquidation levels sit 30-90% away from price and no
 * chart library will scale its axis to show them, so the axis fits the candles UNION the central
 * 96% of liq notional and both are always on screen.
 *
 * Ported from HyperDiscipline (src/components/trade/LiqOverlay.jsx and LiqSidePanel.jsx). What
 * that build could not do and this keeps: any level clicks through to the wallet behind it.
 */

import { lucide } from './icons.js';
import { maxOf } from './extent.js';
/* The chart's own candle, not a second implementation of one: drawCandle is what app.js calls for
   every bar it paints, and PALETTE already carries the user's theme. */
import { drawCandle, PALETTE, cfont, snapTextOn } from './draw.js';
import { shareShot } from './liqshot.js';
/* The plot's own maths - candles against a window, zoom and pan, axis ticks. It grew as the
   heatmap's module and outlived it; the field builders in it went with the tab. */
import * as liqheat from './liqheat.js';
import { notice } from './ask.js';
import { openLiqLevel, profileCanvas } from './liqmap-panel.js';
import { openWallet } from './wallet-window.js';
import { softFocus } from './device.js';
import { setLiqmapCoin } from './liqmap-coin.js';

const REFRESH_MS = 20_000;

/* The reference's exact constants. */
const PRICE_AXIS_W = 62;
const TIME_AXIS_H = 22;
/* The tallest a level's bar may be drawn, however far the price axis is zoomed in. See the
   memo at the draw site: a wall is a price, and a slab is a claim about a range. */
const MAX_BAR_PX = 4;
/* What a hit has to be worth to be drawn - see loadHits. */
const HIT_MIN_USD = 50_000;
/* How many marks may be on the plot at once - see hitMarks. */
const MAX_MARKS = 60;
/* The plot begins under the toolbar band, and the two numbers are the same number: the band is
   30px with a hairline, and the picture starts on the far side of that edge. TOP_PAD is what is
   left over - the breathing room a top-of-band level needs so its bar is not drawn against the
   rule. */
const TOP_PAD = 8;
/* HOW MUCH ROOM THE CHROME NEEDS ABOVE THE PLOT: the toolbar strip, a gap, and the line of OHLC
   under it. Both tabs carry exactly one strip, so there is one number and they agree by
   construction. */

/* And the same for the map and the stops, which carry ONE row of controls. Without it the plot
   started at the very top of the canvas, so a level near the top of the band was drawn underneath
   the tab row, and the "$X short liqs above" marker printed through the timeframe pills. */
const WALL_HEAD = 31;
/* The application's own inks, read at DRAW time: app.js mutates PALETTE in place on a theme
   change, so a const here would freeze whatever the palette was at first import. Borrowed from the
   in-chart liquidation indicator so this pane and that one cannot drift apart. */
/* Hyperliquid names a HIP-3 dex's assets after the dex that lists them - "xyz:SP500", "xyz:CL".
   The prefix is not part of the name, so only the ticker is shown. */
const ticker = (c) => (c && String(c).includes(':') ? String(c).split(':').slice(1).join(':') : c || '');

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


const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const clampN = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/* ONE MONEY GRAMMAR ACROSS THE PRODUCT. This printed "$778k" beside "$95.39M" in the same column -
   a lowercase unit and a rounded thousand next to two decimals and a capital - which is two
   formatters wearing one column. The feed's rule (web/lib/flows-format.js) is the product's rule:
   always two decimals, always the capital, so a column of sizes reads down. */
const fmtUsd = (v) => {
  if (!Number.isFinite(v)) return '--';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  return `$${v.toFixed(0)}`;
};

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
/* Kept as a re-export so nothing that already imports it from here has to move; the value itself
   lives in liqmap-coin.js, because app.js needs it and app.js should not be pulling 131 KB of map
   onto the critical path of a chart to read one string. */
export { liqmapCoin } from './liqmap-coin.js';

export function closeLiqmapView() {
  for (const inst of [...live]) inst.destroy();
  setLiqmapCoin(null);
  if (!st) return;
  clearInterval(st.timer);
  st.offKey?.();
  st.ro?.disconnect();
  st.root.remove();
  st = null;
}

/* A reading choice persists: a tool whose settings reset every time the tab is opened is a tool
   nobody tunes. localStorage rather than the settings tree because it belongs to this view, not to
   the chart. */
const K_HITS = 'orderflow.liqmap.hits';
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

  const openOn = handlers.coin ? String(handlers.coin).toUpperCase() : (st?.coin || 'BTC');
  /* The shared value follows the view's own, from the moment it opens rather than from the first
     market change - see liqmap-coin.js. closeLiqmapView() one line up has just cleared it. */
  setLiqmapCoin(openOn);
  st = {
    root,
    coin: openOn,
    coins: [],
    totals: {},   // coin -> total liquidation notional, for the picker's own scale
    ctx: null,    // this market's mark, day move, volume, open interest and funding
    m: null,
    candles: [],
    mode: 'map',    // 'map' (liquidation levels) | 'stops' (resting stop orders)
    hits: null,    // liquidations that actually happened, over the window on screen; null = unread
    marks: null,   // those hits merged in pixel space, keyed on the geometry that made them
    showHits: read(K_HITS, '1') !== '0',
    flash: null,   // a short-lived confirmation drawn on the canvas
    selectedPrice: null, // the level the drill-in window is open on, lit like a hover
    pinch: null,   // a two-finger gesture in progress
    overCanvas: false, // the pointer is over the plot, which is what arms the keyboard
    offKey: null,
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

  /* ---- head: back, the three views, the market ---- */
  /* `panel-head` marks this as the panel's title bar: when the view is a cell in the shell's
     grid it boots bare, with no tab strip, so its header is the handle someone drags to move
     it. One class, so the page arms whichever view it mounted - see armPanelHandle. */
  const head = el('div', 'lv-head panel-head');
  if (handlers.onBack) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => { closeLiqmapView(); handlers.onBack(); });
    head.appendChild(back);
  }

  /* The three views belong to the whole instrument, so they sit in its header. Floating over the
     plot they lined up with nothing on the Map tab, which draws a centred document. */
  const moderow = el('div', 'lv-moderow');
  head.appendChild(moderow);

  const status = el('span', 'lv-status', '');
  /* One place decides what this says: it used to be set inside loadMap alone, so switching tabs
     left the other tab's sentence standing until the next refresh. */
  const syncStatus = () => {
    status.textContent = st.mode === 'stops'
      ? (st.stops && !st.stops.empty
        ? `Hyperliquid · ${st.stops.walletCount} account${st.stops.walletCount === 1 ? '' : 's'} with stops`
        : 'Hyperliquid · resting stops')
      : (st.m ? `Hyperliquid · ${st.m.whaleCount} accounts` : 'Hyperliquid');
  };
  head.appendChild(status);

  /* ONE control for the market. A search field plus a rail of twelve chips ran off the right edge
     of a 1440px window, and it was chrome for a decision taken once. */
  /* THE MARKET'S OWN NUMBERS, across the header.
   *
   * The head carried a name, a count and four hundred pixels of nothing, and the reference puts
   * exactly this strip over the same view - mark, the day's move, what has traded, what is open,
   * what it costs to hold. It is the context a level needs: a wall two per cent away means one
   * thing on a market that has moved half a per cent today and another on one that has moved nine.
   *
   * It is the first thing to go when the header is tight, because it is the only thing up there
   * that is not about liquidations. */
  const ctxStrip = el('div', 'lv-ctx');
  head.appendChild(ctxStrip);

  const market = el('button', 'lv-market');
  market.type = 'button';
  market.title = 'Change market';
  const marketLabel = el('span', 'lv-mklabel', '');
  market.append(marketLabel, lucide('chevronDown', 13));
  head.appendChild(market);
  root.appendChild(head);

  /* ---- body: the map canvas with its overlays, and the wallet board beside it ---- */
  const body = el('div', 'lv-body');
  const stage = el('div', 'lv-stage');
  const cv = document.createElement('canvas');
  cv.className = 'lv-canvas';
  stage.appendChild(cv);

  /* LIQUIDATIONS is where the walls are right now; STOPS is where traders have said they will get
     out. Two tabs, one instrument: the same candles, the same axis, the same bars drawn from the
     right edge - only the source of the wall changes. The reference names them the same way. */
  for (const m of [['map', 'Liquidations'], ['stops', 'Stops']]) {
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
      if (st.mode === 'stops' && !st.stops) loadStops();
      render();
      paintSide();
      syncStatus();
    });
    moderow.appendChild(b);
  }
  /* One flex row for whatever the active tab needs over the plot. Positioning these groups
     independently once put the Stops tab under the timeframe pills, which swallowed its clicks. */
  const toprow = el('div', 'lv-toprow lv-strip');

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

  /* THE PICTURE HAS TO BE ABLE TO LEAVE. Every liquidation map anybody has ever seen, they saw as
     a screenshot - that is how this instrument travels. Until now the only way to make one was the
     reader's own snipping tool, which crops badly, keeps no context and carries no attribution. */
  const shot = el('button', 'lv-shot');
  shot.type = 'button';
  shot.title = 'Copy this view as an image';
  shot.appendChild(lucide('camera', 14));
  shot.addEventListener('click', async () => {
    if (shot.disabled) return;
    shot.disabled = true;
    const instrument = st.mode === 'stops' ? 'Stop map' : 'Liquidation levels';
    const what = await shareShot(cv, {
      coin: st.coin,
      instrument,
      window: st.tf.toUpperCase(),
      ms: Date.now(),
      host: location.host || 'liquiditycharts.xyz',
      /* CUT EXACTLY THE BAND. The canvas under the toolbar is blank - the controls and the readout
         are DOM now - so the crop is the band's own height, and the picture starts where the plot
         does. It used to cut twenty-two of thirty-nine, which left seventeen pixels of empty
         canvas along the top of every image this thing has ever been shared as. */
      cropTop: WALL_HEAD - 2,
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
  /* ONE LATCH, and it earns its place: the marks are the layer that answers a different question
     from the bars, and somebody reading the walls alone should be able to put them away. */
  const hitsBtn = el('button', 'lv-tf' + (st.showHits ? ' on' : ''), 'Hits');
  hitsBtn.type = 'button';
  hitsBtn.title = 'Liquidations that actually happened';
  hitsBtn.addEventListener('click', () => {
    st.showHits = !st.showHits;
    write(K_HITS, st.showHits ? '1' : '0');
    hitsBtn.classList.toggle('on', st.showHits);
    st.marks = null;
    if (st.showHits && st.hits == null) loadHits();
    render();
  });
  toprow.appendChild(tfrow);
  /* A HAIRLINE BETWEEN TWO KINDS OF CONTROL. The timeframes are a scale - one of them is true -
     and Hits is a layer that is on or off; drawn identically and set side by side they read as six
     periods, one of which is spelled oddly. */
  toprow.appendChild(el('span', 'lv-sep'));
  toprow.appendChild(hitsBtn);
  /* THE LEGEND BELONGS TO THE CHROME, so it is drawn by the chrome.
   *
   * It was painted on the canvas under the floating controls, at a left inset of its own, in a
   * ten-pixel font - a line that reads as debug output no matter what it says. In the band it
   * lines up with everything else, takes the interface's own type, and the numbers sit in tabular
   * figures so they stop moving as the price does. It still reads the bar under the pointer. */
  const legend = el('div', 'lv-legend');
  toprow.appendChild(legend);
  /* The camera is the band's last word: it acts on everything to its left. */
  toprow.appendChild(shot);

  /* THE BOARD GOES UNDER THE MAP WHEN THERE IS NO ROOM BESIDE IT.
   *
   * The board is a fixed 290px column and the stage takes what is left, which on a phone is about
   * a hundred pixels - so the whole instrument was a sliver of colour beside a list, and the
   * map, which is the reason to open this at all, could not be read. Stacked, it gets the
   * full width and the board is a scroll away, which is the ordinary answer and the right one.
   *
   * Measured off the ROOT rather than the viewport for the same reason the control row is: this
   * view is a panel in a split grid, and a window-width query cannot tell a phone from a narrow
   * cell in a wide window. Both need the same thing. */
  const fitBody = () => {
    const rw = root.getBoundingClientRect().width;
    if (!rw) return;
    root.classList.toggle('lv-narrow', rw < 720);
    /* THE READOUT GIVES WAY FIRST, and earlier than anything else does. It shares the band with
       the controls and the panel takes 290 of whatever is left, so at three-quarters of a screen
       there is room for the symbol and the close and not for the open, high and low - which
       truncated mid-number, "L 7", which is worse than not printing them. */
    root.classList.toggle('lv-lgtight', rw < 980);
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

  /* Everything a coin change has to forget. It was written out twice - once for a chip, once for
     the search box's Enter - and the two copies had already drifted apart by one field. */
  const setCoin = (c) => {
    if (!c || c === st.coin) return;
    st.coin = c;
    setLiqmapCoin(c);
    st.view = null;
    st.priceZoom = 1;
    st.priceOff = 0;
    st.hits = null;
    st.marks = null;
    st.selectedPrice = null;
    /* Cleared here and nowhere else. loadMap keeps the last good map through a failed refresh,
       which is right for a blip and wrong across a coin change: BTC's ladder under ETH's name for
       one tick is a worse lie than an empty pane. */
    st.m = null;
    st.candles = [];
    st.stops = null;
    syncMarket();
    render();
    paintSide();
    syncStatus();
    loadMap();
    loadCandles();
    st.hits = null;
    st.marks = null;
    st.ctx = null;
    paintCtx();
    loadCtx();
    if (st.showHits) loadHits();
    if (st.mode === 'stops') loadStops();
  };

  const syncMarket = () => { marketLabel.textContent = ticker(st.coin) || '--'; };

  /* Read once per market and refreshed on the view's own tick - the figures move continuously and
     mean nothing at a finer resolution than a minute. */
  const paintCtx = () => {
    ctxStrip.textContent = '';
    const c = st.ctx;
    if (!c || !(c.mark > 0)) return;
    const cell = (label, value, cls) => {
      const one = el('span', 'lv-ctxcell');
      one.appendChild(el('span', 'lv-ctxk', label));
      one.appendChild(el('span', `lv-ctxv${cls ? ` ${cls}` : ''}`, value));
      ctxStrip.appendChild(one);
    };
    cell('Mark', fmtPx(c.mark));
    if (c.prevDayPx > 0) {
      const pct = ((c.mark - c.prevDayPx) / c.prevDayPx) * 100;
      cell('24h', `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`, pct >= 0 ? 'up' : 'down');
    }
    if (c.dayNtlVlm > 0) cell('Vol', fmtUsd(c.dayNtlVlm));
    if (c.openInterestUsd > 0) cell('OI', fmtUsd(c.openInterestUsd));
    /* Funding is quoted per hour as a fraction; the number people say is the percentage. */
    if (Number.isFinite(c.funding) && c.funding !== 0) {
      cell('Funding', `${(c.funding * 100).toFixed(4)}%`, c.funding >= 0 ? 'up' : 'down');
    }
  };

  const loadCtx = async () => {
    if (!st) return;
    const coin = st.coin;
    try {
      const r = await fetch(`/api/hl/ctx?coin=${encodeURIComponent(coin)}`);
      const c = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;
      st.ctx = c && c.mark > 0 ? c : null;
      paintCtx();
    } catch {
      /* the strip simply keeps its last reading, or stays empty */
    }
  };

  /* The market list, under the control that names it: a filter and the coins the sweep carries.
     Closes on pick, on Escape and on a click outside. */
  let mkMenu = null;
  const closeMarket = () => {
    if (!mkMenu) return;
    mkMenu.remove();
    mkMenu = null;
    document.removeEventListener('mousedown', onOutside, true);
    document.removeEventListener('keydown', onMenuKey, true);
  };
  const onOutside = (e) => {
    if (mkMenu && !mkMenu.contains(e.target) && !market.contains(e.target)) closeMarket();
  };
  const onMenuKey = (e) => { if (e.key === 'Escape') { closeMarket(); market.focus(); } };

  const openMarket = () => {
    if (mkMenu) { closeMarket(); return; }
    mkMenu = el('div', 'lv-mkmenu');
    const find = el('input', 'lv-mkfind');
    find.placeholder = 'Search markets';
    find.spellcheck = false;
    const list = el('div', 'lv-mklist');
    mkMenu.append(find, list);

    const fill = () => {
      list.innerHTML = '';
      const q = find.value.trim().toUpperCase();
      const rows = st.coins.filter((c) => !q || c.toUpperCase().includes(q));
      if (!rows.length) { list.appendChild(el('div', 'lv-mkempty', 'No market matches that.')); return; }
      for (const c of rows) {
        const row = el('button', 'lv-mkrow' + (c === st.coin ? ' on' : ''));
        row.type = 'button';
        row.appendChild(el('span', 'lv-mkticker', ticker(c)));
        /* The dex that lists a HIP-3 asset, where there is one. It is not part of the name, so it
           follows in the dim ink rather than inside the ticker. */
        if (c !== ticker(c)) row.appendChild(el('span', 'lv-mkdex', c.split(':')[0]));
        /* WHAT THE MARKET IS CARRYING, in the ink of a footnote. The list was already ordered by
           this figure and then threw it away, so the reader got a ranking with no scale on it -
           knowing ZEC sorts above SUI says nothing about whether either has anything on it. */
        const tot = st.totals?.[c];
        if (tot > 0) row.appendChild(el('span', 'lv-mktot', fmtUsd(tot)));
        row.addEventListener('click', () => { closeMarket(); setCoin(c); });
        list.appendChild(row);
      }
    };
    find.addEventListener('input', fill);
    find.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const first = list.querySelector('.lv-mkrow');
      if (first) first.click();
    });
    fill();

    /* Positioned against the button in viewport coordinates: this view can be a cell in a split,
       so anything measured from the document would be wrong by the panel's offset. */
    document.body.appendChild(mkMenu);
    const r = market.getBoundingClientRect();
    const m = mkMenu.getBoundingClientRect();
    mkMenu.style.left = `${Math.max(8, Math.min(r.right - m.width, innerWidth - m.width - 8))}px`;
    mkMenu.style.top = `${Math.min(r.bottom + 6, innerHeight - m.height - 8)}px`;
    softFocus(find);
    document.addEventListener('mousedown', onOutside, true);
    document.addEventListener('keydown', onMenuKey, true);
  };
  market.addEventListener('click', openMarket);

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
  /* Three a side, which is what the reference shows and what fits above the fold beside the plot -
   the rest are one click away and the click is remembered while the panel is open. */
const LIQ_PREVIEW = 3;
  const szText = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
  const pxText = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 1 ? v.toFixed(2) : v.toPrecision(5));

  /* THE TWO SIDES, EACH WITH ITS OWN LINE AND ITS OWN BAR.
   *
   * This replaces a legend and one divided bar. The divided bar is the better picture of BALANCE -
   * which way the book leans, in one glance - and it cannot carry what the reference's panel
   * carries: how many coins, how many positions, how many dollars, per side. He put their panel
   * beside ours and asked for it one to one, so the balance is now read from the two bars' lengths
   * against each other, and every figure that was missing is on the row it belongs to.
   *
   * Both tabs use it. A stop order and a liquidation level are the same kind of thing - resting
   * size at a price that fires without anyone deciding to send it - so the panel that describes
   * them should be one panel with two labels rather than two panels that drift apart. */
  /* HOW OLD THE PICTURE IS, said out loud.
   *
   * Both maps are built by a rolling sweep, so a level can have been read minutes ago and there
   * was nothing on the panel that admitted it - "it can still be old... doesn't really show all
   * data or wrong data". The age is the honest half of the fix; the other half is the hot-stop
   * refresher in src/liqmap/worker.ts, which re-reads the accounts holding the drawn walls every
   * ninety seconds so this number stays small for the rows that matter. */
  const freshLine = (updatedAt, note) => {
    const secs = Math.max(0, Math.round((Date.now() - (Number(updatedAt) || 0)) / 1000));
    const age = !updatedAt ? '' : secs < 60 ? `read ${secs}s ago` : `read ${Math.round(secs / 60)}m ago`;
    const parts = [age, note].filter(Boolean);
    return el('div', 'lvs-fresh', parts.join(' · '));
  };

  const totalsBlock = (title, sides) => {
    const wrap = el('div', 'lvt');
    wrap.appendChild(el('div', 'lvs-section', title));
    const peak = Math.max(maxOf(sides, (x) => x.usd), 1);
    for (const x of sides) {
      const row = el('div', `lvt-side ${x.cls}`);
      const top = el('div', 'lvt-row');
      top.appendChild(el('span', 'lvt-name', x.label));
      /* The coin figure is the one the reference leads with, and it is the honest headline: a
         dollar total moves when price does, while "16,406 BTC" is the size that will actually be
         thrown at the book. */
      top.appendChild(el('span', 'lvt-sz', x.sz > 0 ? `${szText(x.sz)} ${ticker(st.coin)}` : ''));
      row.appendChild(top);
      const sub2 = el('div', 'lvt-sub');
      sub2.appendChild(el('span', 'lvt-n', x.n ? `${x.n.toLocaleString('en-US')} ${x.noun}` : ''));
      sub2.appendChild(el('span', 'lvt-usd', fmtUsd(x.usd)));
      row.appendChild(sub2);
      const bar = el('div', 'lvt-bar');
      const fill = el('div', 'lvt-fill');
      /* Against the BIGGER side, not against the total: two bars that always add up to the width
         say the same thing twice and lose the one fact worth reading, which is how much heavier
         one side is than the other. */
      fill.style.width = `${Math.max(2, (x.usd / peak) * 100)}%`;
      bar.appendChild(fill);
      row.appendChild(bar);
      wrap.appendChild(row);
    }
    return wrap;
  };

  /* WHAT IT TAKES TO REACH THEM - the question the whole instrument is opened to answer.
   *
   * The panel says how much is resting and where the biggest of it sits; a reader still has to do
   * the arithmetic that matters, which is "how much gets hit if this moves two per cent". The
   * levels and the mark are both already here, so the answer is a sum, and it is the one thing on
   * this surface the reference does not print.
   *
   * Cumulative, not per-band: price passing through 2% has already passed 1%, so the rows nest by
   * construction and reading down the column is reading the same move getting worse. */
  const LADDER = [0.01, 0.02, 0.05];
  /* PUT A PRICE RANGE ON SCREEN.
   *
   * The price axis is a zoom and an offset around whatever the fit chose, so framing a band means
   * working back through both. It exists for the ladder: a row that says two per cent takes eleven
   * million dollars is a sentence, and clicking it to SEE those levels is the same instrument
   * answering rather than a second one. */
  const framePrice = (lo, hi) => {
    const g = st.geom;
    if (!g || !(hi > lo) || !Number.isFinite(g.autoLo) || !Number.isFinite(g.autoHi)) return;
    const c0 = (g.autoLo + g.autoHi) / 2;
    const half0 = (g.autoHi - g.autoLo) / 2 || 1;
    /* A little air either side, so the outermost level is not drawn against the frame. */
    const half = ((hi - lo) / 2) * 1.15;
    st.priceZoom = clampN(half0 / half, 0.25, 12);
    st.priceOff = clampN((((lo + hi) / 2) - c0) / half0, -3, 3);
    render();
  };

  const ladderBlock = (title, buckets, mark, upKey, downKey, upLabel, downLabel) => {
    if (!Number.isFinite(mark) || mark <= 0 || !buckets.length) return null;
    const rows = LADDER.map((pct) => {
      let up = 0;
      let down = 0;
      for (const b of buckets) {
        if (!Number.isFinite(b.price)) continue;
        if (b.price > mark && b.price <= mark * (1 + pct)) up += Number(b[upKey]) || 0;
        else if (b.price < mark && b.price >= mark * (1 - pct)) down += Number(b[downKey]) || 0;
      }
      return { pct, up, down };
    });
    /* SHOWN EVEN WHEN IT IS ALL DASHES, and that is the point rather than an oversight: "nothing
       within five per cent" is a fact about this market - it is the difference between a book with
       a wall against it and one with clear air either side - and hiding the table turns that fact
       into an absence the reader has to notice. HYPE was the case: every level more than nine per
       cent away, and the panel simply ended early. */
    const wrap = el('div', 'lvl');
    wrap.appendChild(el('div', 'lvs-section', title));
    const head = el('div', 'lvl-row lvl-head');
    head.appendChild(el('span', 'lvl-pct', 'Move'));
    head.appendChild(el('span', 'lvl-up', upLabel));
    head.appendChild(el('span', 'lvl-down', downLabel));
    wrap.appendChild(head);
    for (const r of rows) {
      /* A BUTTON, because the row is an answer you can look at: it frames exactly the band it is
         describing on the plot beside it. Rows with nothing in them stay text - a control that
         does nothing when pressed is worse than a figure. */
      const live = r.up > 0 || r.down > 0;
      const row = el(live ? 'button' : 'div', `lvl-row${live ? ' opens' : ''}`);
      if (live) {
        row.type = 'button';
        row.title = `Show ${(r.pct * 100).toFixed(0)}% either side of the mark`;
        row.addEventListener('click', () => framePrice(mark * (1 - r.pct), mark * (1 + r.pct)));
      }
      row.appendChild(el('span', 'lvl-pct', `${(r.pct * 100).toFixed(0)}%`));
      /* ZERO, NOT A DASH. A dash is the glyph for "not known" and this is known: the sweep read
         every account holding this coin and none of them get closed out inside one per cent. On
         BTC that is two of the six cells on a normal morning, and as dashes the table read like
         something that had failed to load rather than a market with clear air around the mark. */
      row.appendChild(el('span', `lvl-up${r.up > 0 ? '' : ' nil'}`, r.up > 0 ? fmtUsd(r.up) : '$0'));
      row.appendChild(el('span', `lvl-down${r.down > 0 ? '' : ' nil'}`, r.down > 0 ? fmtUsd(r.down) : '$0'));
      wrap.appendChild(row);
    }
    return wrap;
  };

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
        /* THE VENUE STATES THE SIZE, so it is not divided out of anything. `notional` is the
           position valued at the MARK, and dividing it by the LIQUIDATION price answers a
           question nobody asked - the quantity you would hold if the position were worth its
           notional at the price it dies at. For a long, whose liq price is below the mark, that
           inflates every row; for a short it shrinks them. Measured against a live board: the 56
           long rows summed to 16,582 BTC under a heading that said 7,172, while the venue’s own
           sz summed to 7,172 exactly. The panel was contradicting its own total in public.
           The fallback stays for a row that arrives without a size, which is the only case the
           division was ever right for. */
        const sz = Number.isFinite(r.sz) && r.sz > 0
          ? r.sz
          : (r.liqPx ? r.notional / r.liqPx : null);
        const lead = el('span', 'lvs-sz');
        lead.appendChild(el('span', null, sz != null ? `${szText(sz)} ${ticker(coin)}` : '--'));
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
        lead.appendChild(el('span', null, `${szText(r.sz)} ${ticker(coin)}`));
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

  /* Same arrangement as the liquidation panel above: a total, one divided bar, then the two sides
     as ranked lists. It carried the older two-row layout, so the two tabs of one instrument were
     laid out by two different rules. */
  const paintStopsSide = () => {
    const m = st.stops;
    if (!m) {
      side.appendChild(el('div', 'lvs-msg', 'Reading resting stops…'));
      return;
    }
    const buyUsd = m.buy?.notional || 0;
    const sellUsd = m.sell?.notional || 0;
    if (!buyUsd && !sellUsd) {
      side.appendChild(el('div', 'lvs-msg', `No resting stops tracked on ${ticker(st.coin)} yet. They are `
        + 'read from the accounts the sweep is already visiting, and a full pass takes about twelve minutes.'));
      return;
    }

    const head = el('div', 'lvs-head');
    head.appendChild(el('span', 'lvs-hlabel', `Stop orders \u00b7 ${ticker(st.coin)}`));
    if (m.walletCount) {
      head.appendChild(el('span', 'lvs-whales', `${m.walletCount.toLocaleString('en-US')} accounts`));
    }
    side.appendChild(head);
    side.appendChild(el('div', 'lvs-total', fmtUsd(buyUsd + sellUsd)));
    /* The floor is stated because the map is not everything resting on this book, and a panel that
       does not say so is claiming a completeness it does not have. */
    side.appendChild(freshLine(m.updatedAt, m.minOrderUsd ? `${fmtUsd(m.minOrderUsd)} minimum` : ''));

    /* A sell stop fires as forced SELLING, so it takes the long side's red; a buy stop fires as
       forced buying and takes the short side's green. Same event, same colour, on both tabs. */
    side.appendChild(totalsBlock('Total stop orders', [
      { cls: 'short', label: 'Buy stops', sz: m.buy?.sz || 0, n: m.buy?.orders || 0, noun: 'orders', usd: buyUsd },
      { cls: 'long', label: 'Sell stops', sz: m.sell?.sz || 0, n: m.sell?.orders || 0, noun: 'orders', usd: sellUsd },
    ]));

    const bySize = (x, y) => (Number(y.notional) || 0) - (Number(x.notional) || 0);
    const mk = st.m?.mark ?? m.mark;
    side.appendChild(el('div', 'lvs-section', 'Top buy stops'));
    side.appendChild(stopList([...(m.topBuy || [])].sort(bySize), mk, st.coin));
    side.appendChild(el('div', 'lvs-section', 'Top sell stops'));
    side.appendChild(stopList([...(m.topSell || [])].sort(bySize), mk, st.coin));
    /* Buy stops arm above the mark and fire as forced buying; sell stops arm below. */
    const ladder = ladderBlock('If price moves', m.buckets, mk,
      'buyNotional', 'sellNotional', 'Buys fire', 'Sells fire');
    if (ladder) side.appendChild(ladder);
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

  /* HyperDiscipline's own arrangement (LiqSidePanel.jsx): the total, ONE divided bar carrying the
     long/short balance, then the two sides as ranked lists. It had been replaced by two stacked
     rows with a bar each, which is Hyperdash's panel, not his.

     One departure, in the header word. Nothing in here has been liquidated: every row is an open
     position and the price at which the venue would close it. The feed one row down in the new-tab
     menu lists liquidations that actually happened. */
  const paintSide = () => {
    side.innerHTML = '';
    if (st.mode === 'stops') return paintStopsSide();
    const m = st.m;
    if (!m) {
      side.appendChild(el('div', 'lvs-msg', `No liquidation map for ${ticker(st.coin)} yet - the index is still building this market.`));
      return;
    }
    let longUsd = 0;
    let shortUsd = 0;
    for (const b of m.buckets) {
      longUsd += b.longNotional;
      shortUsd += b.shortNotional;
    }

    const head = el('div', 'lvs-head');
    head.appendChild(el('span', 'lvs-hlabel', `Liquidation levels \u00b7 ${ticker(st.coin)}`));
    if (m.whaleCount) {
      head.appendChild(el('span', 'lvs-whales', `${m.whaleCount.toLocaleString('en-US')} accounts`));
    }
    side.appendChild(head);
    side.appendChild(el('div', 'lvs-total', fmtUsd(longUsd + shortUsd)));
    side.appendChild(freshLine(m.updatedAt, ''));

    /* Sizes come off the buckets when the payload carries them - a map built by an older server,
       or one still in a cache, has notionals and no sizes, and a missing figure is better left off
       the row than guessed at by dividing by a price that is not the one it was measured at. */
    let longSz = Number(m.longSz) || 0;
    let shortSz = Number(m.shortSz) || 0;
    if (!longSz && !shortSz) {
      for (const b of m.buckets) {
        longSz += Number(b.longSz) || 0;
        shortSz += Number(b.shortSz) || 0;
      }
    }
    side.appendChild(totalsBlock('Total liquidations', [
      { cls: 'long', label: 'Longs', sz: longSz, n: m.longCount || 0, noun: 'positions', usd: longUsd },
      { cls: 'short', label: 'Shorts', sz: shortSz, n: m.shortCount || 0, noun: 'positions', usd: shortUsd },
    ]));

    const bySize = (x, y) => (Number(y.notional) || 0) - (Number(x.notional) || 0);
    side.appendChild(el('div', 'lvs-section', 'Top long liquidations'));
    side.appendChild(liqList([...(m.topLong || [])].sort(bySize), m.mark, st.coin));
    side.appendChild(el('div', 'lvs-section', 'Top short liquidations'));
    side.appendChild(liqList([...(m.topShort || [])].sort(bySize), m.mark, st.coin));
    /* A short liquidates on the way UP and a long on the way DOWN, so each column sums the side
       that the move in its own direction would actually take out. */
    const ladder = ladderBlock('If price moves', m.buckets, m.mark,
      'shortNotional', 'longNotional', 'Shorts out', 'Longs out');
    if (ladder) side.appendChild(ladder);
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

  /* The render, following the reference top to bottom: level bars, price on top, mark,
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

  /* The OHLC readout: the bar under the pointer, or the last one. Written into the band rather
     than drawn, so it cannot collide with the controls beside it or with the picture below. */
  const paintLegend = () => {
    legend.textContent = '';
    if (!st || !st.candles.length) return;
    const g = st.geom;
    const hoverT = g && st.hover && st.hover.x >= g.plotLeft && st.hover.x <= g.plotRight
      ? g.vt0 + ((st.hover.x - g.plotLeft) / Math.max(1, g.plotW)) * (g.vt1 - g.vt0)
      : null;
    const bar = (hoverT != null && liqheat.candleAt(st.candles, hoverT))
      || st.candles[st.candles.length - 1];
    if (!bar) return;
    const chg = bar.c - bar.o;
    const up = chg >= 0;
    const pct = bar.o ? (chg / bar.o) * 100 : 0;
    legend.appendChild(el('span', 'lv-lg-sym', `${ticker(st.coin)}/USD`));
    legend.appendChild(el('span', 'lv-lg-tf', st.tf.toUpperCase()));
    for (const [k, val] of [['O', bar.o], ['H', bar.h], ['L', bar.l]]) {
      const cell = el('span', 'lv-lg-cell');
      cell.appendChild(el('span', 'lv-lg-k', k));
      cell.appendChild(el('span', 'lv-lg-v', fmtPx(val)));
      legend.appendChild(cell);
    }
    const close = el('span', `lv-lg-cell ${up ? 'up' : 'down'}`);
    close.appendChild(el('span', 'lv-lg-k', 'C'));
    close.appendChild(el('span', 'lv-lg-v', fmtPx(bar.c)));
    legend.appendChild(close);
    legend.appendChild(el('span', `lv-lg-chg ${up ? 'up' : 'down'}`,
      `${up ? '+' : ''}${chg.toFixed(2)} (${up ? '+' : ''}${pct.toFixed(2)}%)`));
  };

  /* THE SHAPE OF THE ANSWER, WHILE THE ANSWER IS COMING.
   *
   * This gap - a coin chosen, its map not yet arrived - was filled with the words "Loading BTC" in
   * the middle of a black rectangle, which is the placeholder a page uses when nobody decided what
   * should be there. The layout is known before the data is: an axis on the right, a time strip
   * under it, and levels reaching in from the wall. Drawing that, in the ground's own ink, means
   * the picture ARRIVES rather than replacing something unrelated - and there is nothing to
   * animate, because a shimmer is a decoration that says the same thing more loudly.
   *
   * The bars are deliberately regular. A skeleton that varies its lengths is pretending to know
   * the data it is standing in for; even spacing reads as a frame waiting to be filled. */
  const drawSkeleton = (ctx, w, h, name) => {
    const plotRight = w - PRICE_AXIS_W;
    const plotBottom = h - TIME_AXIS_H;
    const plotTop = TOP_PAD + WALL_HEAD;
    drawAxisFrame(ctx, w, h, plotRight, plotBottom);
    const rows = 9;
    const gap = (plotBottom - plotTop) / (rows + 1);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (let i = 1; i <= rows; i++) {
      const y = Math.round(plotTop + gap * i) + 0.5;
      const len = plotRight * (i % 3 === 0 ? 0.52 : i % 2 === 0 ? 0.34 : 0.2);
      ctx.fillRect(plotRight - len, y, len, 3);
    }
    ctx.fillStyle = 'rgba(154,160,178,0.55)';
    ctx.font = cfont(11);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Reading ${name}`, plotRight / 2, plotTop + (plotBottom - plotTop) / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  };

  const renderNow = () => {
    if (!st) return;
    const r = stage.getBoundingClientRect();
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    if (!w || !h) return;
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
    /* Every label this view draws lands on the pixel grid - the gate requires the text pass to be
       wrapped, and the legend was the one surface still drawing raw. */
    const ctx = snapTextOn(cv.getContext('2d'));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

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
    /* A THIRD SOURCE FOR THE CENTRE, and it is the one that saves the picture when the other two
       are missing at the same time.
     *
       Caught on production during a restart: the candle proxy answered 502 and the sweep had not
       yet read a mark, so there was no centre at all - the cap in fitPriceRange is guarded on a
       finite mark - and the whole ladder arrived at once, 25,000 to 140,000, with no price on it.
       The header strip had the venue's own mark the entire time. */
    const markForFit = Number.isFinite(mark) && mark > 0
      ? mark
      : (st.candles.length ? st.candles[st.candles.length - 1].c
        : (st.ctx && st.ctx.mark > 0 ? st.ctx.mark : mark));
    const auto = fitPriceRange(st.candles, buckets, markForFit);
    if (!auto) {
      /* NOTHING TO SCALE TO YET - say so rather than showing black.
       *
       * This is the gap between a coin being chosen and its map arriving, and it used to be filled
       * by the PREVIOUS coin's candles: they were not cleared, so the fit centred on BTC's price
       * while the chips said ETH, and the band snapped when the real data landed. Clearing them
       * makes the gap honest; a line makes it legible. */
      st.geom = null;
      drawSkeleton(ctx, w, h, ticker(st.coin));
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

    st.geom = { plotLeft, plotRight, plotTop, plotBottom, plotW, plotH, yOf, loP, hiP, span, t0f, t1f, vt0, vt1,
      /* The band the fit CHOSE, before the reader's own stretch and pan - anything that wants to
         frame a price range has to work back through those two numbers, and they are not
         recoverable from what is on screen. */
      autoLo: auto[0], autoHi: auto[1] };
    /* Published for probes. A navigation gesture is only testable against the SHAPE of the window
       it produced - "did something change" would have passed all the way through the report that
       this thing could not be scrolled to the right. */
    try { window.__liqGeom = st.geom; } catch { /* not a browser */ }

    drawAxisFrame(ctx, w, h, plotRight, plotBottom);
    paintLegend();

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
    /* A LEVEL IS A LINE, NOT A SLAB, and this cap is where the picture stopped looking generated.
     *
     * The paragraph above is right about the arithmetic - a bucket really does cover 0.4% of the
     * mark - and wrong about what to do with it. Zoomed into a few per cent of price, that band is
     * twenty or thirty pixels, so every level arrived as a fat horizontal slab and eight of them
     * filled the plot: "I feel like we made them too big coming from the right side... make them
     * thinner and smaller, more clean and crisp". The reference draws hairlines, and the reason it
     * reads better is not taste - a wall is a PRICE, and a slab thirty pixels tall says the wall is
     * a range that wide, which is a claim the data does not make.
     *
     * So the band is still what the bar CANNOT exceed - it never overlaps its neighbour - and four
     * pixels is what it may reach. Below that, tiling still happens and the ladder still reads.
     * The hit test keeps using the band rather than the bar, so a level stays as easy to point at
     * as it ever was; only the ink got quieter. */
    const barH = Math.max(1, Math.min(bandPx, MAX_BAR_PX));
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

    /* The bar's face, from HyperDiscipline's LiqOverlay: right-flush, FLAT fill, a one-pixel rim
     * one step brighter, rounded on the left tip and square against the axis:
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
      /* LENGTH IS THE SQUARE ROOT OF SIZE, not size.
       *
       * Liquidation notional is heavily tailed - one wallet at ninety-eight million sits beside two
       * hundred levels at one or two - and on a straight scale that one bar takes the whole plot
       * while everything else is a six-pixel stub against the axis. Which is arithmetically true
       * and useless to look at: the reader's question is WHERE the levels are, and a level too
       * short to see does not answer it.
       *
       * A square root keeps the ordering exact and the biggest bar still the biggest by a distance
       * - a level a hundredth the size is a tenth the length, not a hundredth - and the number
       * itself is never inferred from the bar anyway: it is on the bar's hover card and ranked in
       * the panel beside it. */
      const frac = Math.sqrt(Math.max(0, x.notional) / maxN);
      const w = Math.max(10, frac * plotW * 0.92);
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
      /* Named for the dataset actually on the plot. On the stops tab this said "short liqs above"
         over a chart with no liquidations on it at all. */
      const above = st.mode === 'stops' ? 'buy stops above' : 'short liqs above';
      const below = st.mode === 'stops' ? 'sell stops below' : 'long liqs below';
      /* A SEAT UNDER EACH READOUT. These are drawn over the plot and the plot is full of bars: on
         a busy market the line printed straight through a level and both became unreadable. The
         seat is the frame's own grey at the ground's opacity - the same trick the hit marks use -
         so the text sits ON the picture rather than in it. */
      const seat = (text, x, y2) => {
        const wText = ctx.measureText(text).width;
        ctx.save();
        ctx.fillStyle = 'rgba(19,23,34,0.82)';
        roundRect(ctx, x - wText - 6, y2 - 9, wText + 12, 18, 3);
        ctx.fill();
        ctx.restore();
      };
      if (plotW > 420) {
        if (aboveUsd > 0) {
          const t = `${fmtUsd(aboveUsd)} ${above}`;
          seat(t, plotRight - 10, plotTop + 14);
          ctx.fillStyle = inkShort();
          ctx.fillText(t, plotRight - 10, plotTop + 14);
        }
        if (belowUsd > 0) {
          const t = `${fmtUsd(belowUsd)} ${below}`;
          seat(t, plotRight - 10, plotBottom - 14);
          ctx.fillStyle = inkLong();
          ctx.fillText(t, plotRight - 10, plotBottom - 14);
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
      /* A candle is as wide as the time it covers. */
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

    /* ---- what actually happened: liquidations, where and when ----
     *
     * The bars say where the walls are; these say where price ran into one. It is the whole reason
     * this instrument is worth having beside the reference's - they draw the same wall, and none
     * of them draws the event. Every mark is clickable through to the wallet that took it.
     *
     * Drawn after the candles so a hit sits ON the price action it belongs to, and radius by
     * notional on a CUBE ROOT: a day's hits run from four figures to eight, and a linear or even
     * square-root radius makes every ordinary hit a dot and every cascade a disc that covers the
     * plot. */
    const marks = hitMarks();
    if (marks.length) {
      let hiUsd = 0;
      for (const m of marks) hiUsd = Math.max(hiUsd, m.usd);
      const rOf = (usd) => (hiUsd > 0 ? 2.2 + Math.cbrt(Math.max(0, usd) / hiUsd) * 5.4 : 2.4);
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotLeft, plotTop, plotW, plotH);
      ctx.clip();
      /* A dark seat under every mark, laid down for ALL of them first: seating each one
         immediately before its own disc lets the next mark's seat cut into the last one's edge. */
      for (const m of marks) {
        ctx.beginPath();
        ctx.arc(m.x, m.y, rOf(m.usd) + 1.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(6,8,13,0.7)';
        ctx.fill();
      }
      for (const m of marks) {
        /* A LIQUIDATED LONG IS FORCED SELLING. The colour says what hit the tape - the same
           convention the bars and the feed use - not the colour of the position that died. */
        const ink = m.side === 'long' ? inkLong() : inkShort();
        const r = rOf(m.usd);
        ctx.beginPath();
        ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
        ctx.fillStyle = hexA(ink, 0.34);
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = hexA(ink, 0.95);
        ctx.stroke();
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

    // 3) the mark, dashed, with its tag on the price axis
    if (Number.isFinite(mark) && mark >= loP && mark <= hiP) {
      /* THE SAME TAG THE CHART DRAWS, because it is the same fact.
       *
       * This was a white line at half alpha with a translucent white chip on the axis - generic
       * furniture that belongs to no application. The chart in this product draws its last price
       * as a SOLID tag in the direction's colour with white text (app.js, axisTag), and a reader
       * moving between the two surfaces should not have to learn two conventions for the one
       * number they both centre on. */
      const y = yOf(mark);
      const lastBar = st.candles[st.candles.length - 1];
      const up = !lastBar || lastBar.c >= lastBar.o;
      const dirCol = up ? PALETTE.buy : PALETTE.sell;
      ctx.strokeStyle = hexA(dirCol, 0.62);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, y + 0.5);
      ctx.lineTo(plotRight, y + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      /* Square against the plot, rounded away from it - the tag is anchored to the line it names.
         An even height so the number inside centres on a whole pixel rather than on a seam. */
      ctx.fillStyle = dirCol;
      roundRect(ctx, plotRight + 1, y - 9, PRICE_AXIS_W - 2, 18, 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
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
      /* A LABEL UNDER A TAG IS A RENDERING FAULT, whichever tag it is. The mark's tag was already
         accounted for; the pointer's was not, so at the top of the axis "90,000" and "89,811" were
         printed in the same fourteen pixels. Both tags are the same object as far as the axis is
         concerned: something opaque sits there, so the label stands down. */
      const underTag = (Number.isFinite(mark) && Math.abs(y - yOf(mark)) < 14)
        || (st.hover && st.hover.x <= plotRight && Math.abs(y - st.hover.y) < 14);
      if (!underTag) {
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
      /* THE POINTER'S TAG IS AN OBJECT, not a wash. A ten-per-cent white rectangle takes its
         colour from whatever is behind it, which on the axis is a grey slab - so the tag read as a
         smudge with a number in it, and the axis label underneath showed through. Solid ground, a
         hairline, the interface's ink: the same tag the chart draws for a level, which is what
         this is. */
      ctx.fillStyle = PALETTE.panel2;
      roundRect(ctx, plotRight + 1, y - 9, PRICE_AXIS_W - 2, 18, 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      roundRect(ctx, plotRight + 1.5, y - 8.5, PRICE_AXIS_W - 3, 17, 2);
      ctx.stroke();
      ctx.fillStyle = PALETTE.ink;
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
   * apart at the same price are not. Only ever consulted on the levels tab, where hits are drawn. */
  /* The marks, merged in PIXEL space and cached against the geometry that produced them, so the
     picture, the readout and the click target can never disagree about what is a mark. */
  const hitMarks = () => {
    const g = st.geom;
    /* LIQUIDATIONS BELONG ON THE LIQUIDATIONS TAB. Drawn over the stop map they are marks of a
       different event entirely on a chart whose whole subject is resting orders - and a reader
       would reasonably take them for stops that fired. */
    if (st.mode === 'stops') return [];
    if (!g || !st.showHits || !Array.isArray(st.hits) || !st.hits.length) return [];
    const key = `${g.vt0}|${g.vt1}|${g.loP.toFixed(2)}|${g.hiP.toFixed(2)}|${g.plotW}|${g.plotH}|${st.hits.length}`;
    if (st.marks && st.marks.key === key) return st.marks.rows;
    const span = Math.max(1, g.vt1 - g.vt0);
    const rows = liqheat.clusterHits(st.hits, (h) => {
      if (h.ts < g.vt0 || h.ts > g.vt1 || h.price < g.loP || h.price > g.hiP) return null;
      return [g.plotLeft + ((h.ts - g.vt0) / span) * g.plotW, g.yOf(h.price)];
    });
    /* THE LOUDEST SIXTY, AND NO MORE.
     *
     * Clustering merges what overlaps, which answers a cascade at one price; it cannot answer a
     * week of ordinary liquidations spread along the path, and that is what the feed's new
     * coverage produces - a swarm of equal dots tracing the candles, which says only that price
     * moved. Ranked by notional and cut there, so zooming OUT shows the events that mattered and
     * zooming IN reveals the rest: the number of marks follows how closely you are looking. */
    const capped = rows.length > MAX_MARKS
      ? rows.slice().sort((a, b) => b.usd - a.usd).slice(0, MAX_MARKS)
      : rows;
    st.marks = { key, rows: capped };
    /* A probe hook, and nothing else reads it: a headless pass has to be able to put the pointer
       ON a mark rather than at a fraction of the plot that happens to have one today. */
    try { window.__liqMarks = capped; } catch { /* not a browser */ }
    return capped;
  };

  const hitAt = (px, py, tol = 11) => {
    let best = null;
    let bestD = tol * tol;
    for (const m of hitMarks()) {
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
    /* THE TARGET IS THE BAND, NOT THE INK. Capping the bar at four pixels made it a line; if the
       hit test followed it, a level would need a three-pixel-accurate pointer to read - which is
       how a thinner picture would have quietly become an unusable one. The band is what the bucket
       actually covers and it is what the click rule already used, so both agree again. */
    let bestD = Math.max(4, (Number.isFinite(g.bandPx) ? g.bandPx : g.barH) / 2 + 2);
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
          /* `sz` travels too. A stop’s notional IS sz x triggerPx, so dividing it back out
             happened to be exact here - but the window no longer has to rely on that identity
             holding, and it does not hold on the liquidation side. */
          const conv = (rows, side) => (rows || []).map((r) => ({
            address: r.address, liqPx: r.triggerPx, notional: r.notional, sz: r.sz, side, leverage: 0,
          }));
          openLiqLevel(b, {
            coin: s.coin,
            bucketSize: s.bucketSize,
            mark: st.m?.mark ?? s.mark,
            topLong: conv(s.topSell, 'long'),
            topShort: conv(s.topBuy, 'short'),
          }, { kind: 'stops' });
        }
      /* No `asOf` note any more. That line existed for the heatmap, where a click could land on
         a band twenty hours old while the accounts listed were the ones standing there now. The
         map draws current levels only, so the question and the answer share a clock again - and
         the test it was guarded by could not be true once the heat mode went. */
      } else if (b && st.m) openLiqLevel(b, st.m, {});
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

  /* Which control rows the active tab owns. One place, called on every switch and once at open,
     so a tab cannot be reached in a state nobody wrote down. */
  const syncMode = () => {
    if (!st) return;
    /* Both tabs are the same instrument now - candles with a wall drawn on them - so the
       timeframe belongs to both. It used to be hidden on the heat tab, which had a window of its
       own. */
    tfrow.hidden = false;
    /* The layer the latch controls does not exist on the stop map, so neither does the latch. */
    hitsBtn.hidden = st.mode === 'stops';
  };

  /* --------------------------------------------------------------- loads */

  /* WHAT ACTUALLY HAPPENED, over the same window the candles cover.
   *
   * The wall is what MIGHT happen; a hit is what did, and putting the two on one surface is the
   * whole argument for this instrument existing beside the reference's. It reads the feed's own
   * recording - the same rows the Liquidations feed shows - so every mark can be clicked through
   * to the wallet that took it.
   *
   * Forced exits only. The recording also carries chosen closes, and a mark for one of those on a
   * liquidation chart would be a lie in the one place it matters. */
  const loadHits = async () => {
    if (!st) return;
    const coin = st.coin;
    try {
      const r = await fetch(`/api/flows/history?coin=${encodeURIComponent(coin)}&days=7&limit=5000`);
      const d = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;
      st.marks = null;
      /* A FLOOR, and it is the feed's own. The detector went from publishing a seventh of what
         happened to publishing nearly all of it, which turned this layer from a dozen marks into a
         swarm following the price path - every four-figure liquidation drawn at the same weight as
         the ones that moved the book. Fifty thousand dollars is where the feed publishes and where
         the reference channel publishes, so a mark here means the same thing a row there does. */
      st.hits = Array.isArray(d?.rekt)
        ? d.rekt.filter((h) => h && h.kind !== 'close' && h.kind !== 'imminent' && h.kind !== 'twap'
          && Number.isFinite(h.price) && h.price > 0 && (Number(h.usd) || 0) >= HIT_MIN_USD)
        : [];
      render();
    } catch {
      if (st) { st.hits = []; st.marks = null; render(); }
    }
  };

  const loadMap = async () => {
    if (!st) return;
    try {
      if (!st.coins.length) {
        const r0 = await fetch('/api/liqmap/coins');
        const c = await r0.json();
        st.coins = Array.isArray(c.coins) ? c.coins : [];
        st.totals = c.totals && typeof c.totals === 'object' ? c.totals : {};
      }
      const coin = st.coin;
      const r = await fetch(`/api/liqmap?coin=${encodeURIComponent(coin)}`);
      const m = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;   // the coin changed while this was in flight
      /* Keep the last good map. Writing null on any failed refresh emptied the panel every twenty
         seconds AND blew the price band open (no mark means the axis fit stops capping), then the
         next tick put it back. A map twenty seconds old is the same map; only a coin that has
         never loaded gets the empty state. */
      if (m && Array.isArray(m.buckets)) st.m = m;
      else if (!st.m) st.m = null;
      /* The status line names what the ACTIVE tab is built from. On the stops tab, "3000 accounts
         tracked" would be describing the liq map's sample while the panel shows a dozen orders. */
      syncStatus();
      paintSide();
      render();
    } catch {
      /* Same rule: a network blip is not a market with no liquidation levels in it. */
      if (st) render();
    }
  };

  /* The stops tab's price path. Three rules, all learned from Hyperliquid's bursty refusals: one
     retry after a beat (never a loop - the per-IP budget is shared by every lane on this box), the
     last good set stays on a failure, and `candlesCoin` guards against a late response painting
     the previous market's price under this one's name. */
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
    /* Stops change when the sweep next visits the account holding them, which is a twelve-minute
       cycle - so they refresh with the map rather than on a cadence of their own, and only while
       the tab that shows them is up. */
    if (st && st.mode === 'stops') loadStops();
    /* The hits are a recording and it only ever grows; re-reading it on the same tick keeps the
       newest liquidation on the chart within twenty seconds of the feed publishing it. */
    if (st && st.showHits) loadHits();
    loadCtx();
  }, REFRESH_MS);
  syncMode();
  syncMarket();
  loadMap();
  loadCandles();
  /* The tab the view OPENS on has to fetch what it draws, not only the one it is switched to. */
  if (st.mode === 'stops') loadStops();
  if (st.showHits) loadHits();
  loadCtx();
}
