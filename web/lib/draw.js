/* Canvas renderer.
 *
 * Every cluster type, candle type and text mode Exocharts documents is implemented here as a pure
 * draw function. Nothing is stubbed: if a mode appears in the settings tree it draws something
 * real, because a dead control is worse than a missing one.
 *
 * Perf shape (from the plan's measured budgets):
 *  - fills are grouped so the context does the minimum state changes
 *  - text is only drawn when a cell is genuinely readable, since text costs roughly 10x a rect
 *  - only the visible bar slice is ever iterated
 */

export const PALETTE = {
  bg: '#141414',
  panel: '#1d1d1d',
  panel2: '#222222',
  line: '#2a2a2a',
  grid: '#1e1e1e',
  ink: '#d4d4d4',
  inkDim: '#989898',
  inkFaint: '#6d6d6d',
  /* THE SOFT PAIR (21z.49). The 21u solid pair below its old self: the owner ran the whole chart
     and asked for "a lighter kind of colour... more bland... all, all colours" - candles, volume,
     indicators, CPR, everything. Same hues, one step up the lightness dial and a third off the
     saturation: #4fc08d / #e2857f. The pair his Exo wears is still the ancestor - Familiar and
     Own identity keep the 21u values in appearance.js on purpose, which is what lets a stored
     install holding #22c55e/#ef4444 rewrite itself at the next boot (the untouched rule counts a
     value another theme owns as not hand-picked). buyHi/sellHi stay the lighter steps of the same
     hues - they carry SIGNED TEXT, so contrast against the ground is their job. POC stays the
     reference's yellow #fff978 - the one colour he has named with affection twice. */
  buy: '#4fc08d',
  buyHi: '#8fdcb4',
  sell: '#e2857f',
  sellHi: '#f0b3ae',
  poc: '#fff978',
  pocHi: '#e0d652',
  vwap: '#9db1f0',
  va: '#232323',
  cvd: '#e8c76f',
  oi: '#8aa9ef',
  /* Open interest gets its own pair. Rising OI is positions being OPENED and falling OI is
     positions being CLOSED - on either side - so it must not borrow the bid-ask colours. The
     blue stays blue, one step lighter with everything else; the red joins the one red the
     software owns. */
  oiUp: '#7ba3e0',
  oiDown: '#e2857f',
  nl: '#4fc08d',
  ns: '#e2857f',
  candleUp: '#4fc08d',
  candleDown: '#e2857f',
  volUp: '#4fc08d',
  volDown: '#e2857f',
  pocFill: '#fff978',
  imbBuy: '#4fc08d',
  imbSell: '#e2857f',
  rektLong: '#e2857f',
  rektShort: '#4fc08d',
  sessionMarker: '#5a5a61',
  dayMarker: '#7a7a82',
  mono: '"Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  /* The INTERFACE face, for the things on the canvas that are chrome rather than data: pane
     names, legend rows, empty-state notes. Setting those in the monospace face is what makes a
     chart look like a terminal someone is still building - the reference tools set their legends
     in the same UI face as the rest of the application, and only the DIGITS in mono. */
  ui: '"Plex Sans", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  /* The same face with tabular figures baked in, for anything on the canvas that is a NUMBER.
     Canvas2D cannot inherit font-feature-settings, so a proportional face makes every readout
     reflow as its digits change width - which on a live chart is every tick. */
  uiNum: '"Plex Sans Tabular", "Plex Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
};

/* One canvas font string, from one place.
 *
 * Canvas2D takes a shorthand and nothing else, so twenty-one call sites across the liquidation
 * views each wrote their own - every one of them naming a family in a literal. When the product's
 * face changed, the chart changed and those views did not, which is the exact shape of a bug
 * nobody files and everybody sees. They call this instead.
 *
 * Always the TABULAR cut: canvas text in this application is nearly always a readout, and the
 * feature is a no-op on a string with no digits.
 */
export function cfont(px, weight = 400) {
  return `${weight === 400 ? '' : `${weight} `}${px}px ${PALETTE.uiNum}`;
}

/* Three families, as the reference offers. Monospace is the default because footprint numbers only
 * line up into readable columns when every glyph is the same width. */
export function fontStack(name) {
  if (name === 'System') return '"Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
  if (name === 'Condensed') return '"Roboto Condensed", "Arial Narrow", ui-monospace, monospace';
  return PALETTE.mono;
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/* One parser for a colour. Three copies of this existed inline - in lighten, in shade and in the
 * luminance cache - each accepting a slightly different set of spellings, which is how a value
 * that works in one place silently fails in another. */
function rgbOf(color) {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(color);
  if (m) return [+m[1], +m[2], +m[3]];
  const h = String(color).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((ch) => ch + ch).join('') : h, 16);
  if (!Number.isFinite(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* The palette is a live object rather than a frozen constant: every draw call reads it at the
 * moment it paints, so pushing user colours into it repaints the whole chart with no other wiring.
 * `buyHi` / `sellHi` are derived rather than exposed, because two separate controls for a colour
 * and its highlight is a setting nobody wants to keep in sync by hand. */
/* Exported for the shell's legend band (app.js drawLegend) - the stat strip's ground is the
 * canvas one step of light up, the same derivation everywhere. */
export function lighten(hex, amount) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c) => Math.round(c + (255 - c) * amount);
  return (
    '#' +
    [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map((c) => mix(c).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Push the `colors` settings group into the live palette. */
/* The neutral family follows the GROUND.
 *
 * bg, buy, sell and the rest are settings; panel, line, ink and the greys were constants, chosen
 * once for a dark chart. Point the background at white and every piece of furniture stayed dark -
 * the profile gutter was a grey slab, the labels were near-white on cream, the gridlines
 * vanished. A theme that changes the ground has to change what sits on it, so these are derived
 * rather than declared, and any light theme works without a second table of neutrals. */
/** Mix a hex toward black by a fraction - the counterpart of lighten(). */
function shade(hex, amount) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c) => Math.round(c * (1 - amount));
  return (
    '#' +
    [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map((c) => mix(c).toString(16).padStart(2, '0'))
      .join('')
  );
}

function neutralsFor(bg) {
  const h = String(bg).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  // perceptual luminance: green carries most of it, which matters on tinted grounds
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  /* The furniture is DERIVED from the ground, not a constant family. The constants were chosen
     once for a neutral near-black, so a blue-black TradingView ground kept neutral-grey panels
     and gridlines - furniture in a different hue than the room. Deriving keeps any ground and
     its furniture in one family, which is also why the light branch works for cream as well as
     white. Ink stays constant per side of the split: text contrast is not a place to be clever. */
  if (lum < 0.5) {
    return { panel: lighten(bg, 0.03), panel2: lighten(bg, 0.07), line: lighten(bg, 0.10),
      grid: lighten(bg, 0.05), va: lighten(bg, 0.09),
      ink: '#d1d4dc', inkDim: '#9598a1', inkFaint: '#6a6d78' };
  }
  return { panel: shade(bg, 0.05), panel2: shade(bg, 0.09), line: shade(bg, 0.34),
    grid: shade(bg, 0.14), va: shade(bg, 0.11),
    ink: '#101010', inkDim: '#4a4a48', inkFaint: '#7c7c78' };
}

export function applyPalette(fields) {
  if (!fields) return;
  const v = (k) => fields[k] && fields[k].value;
  const set = (pk, sk) => {
    const c = v(sk);
    if (c) PALETTE[pk] = c;
  };
  set('bg', 'background');
  Object.assign(PALETTE, neutralsFor(PALETTE.bg));
  set('grid', 'grid');   // an explicit grid colour still wins over the derived one
  set('buy', 'buy');
  set('sell', 'sell');
  set('candleUp', 'candleUp');
  set('candleDown', 'candleDown');
  set('volUp', 'volUp');
  set('volDown', 'volDown');
  set('poc', 'poc');
  set('pocFill', 'pocFill');
  set('imbBuy', 'imbBuy');
  set('imbSell', 'imbSell');
  set('vwap', 'vwap');
  set('cvd', 'cvd');
  set('oi', 'oi');
  set('oiUp', 'oiUp');
  set('oiDown', 'oiDown');
  set('rektLong', 'rektLong');
  set('rektShort', 'rektShort');
  set('sessionMarker', 'sessionMarker');
  set('dayMarker', 'dayMarker');
  /* The HIGHLIGHT pair moves AWAY from the ground, not always toward white.
   *
   * These are the colours the side is carried in when a number sits on bare chart - the delta
   * digits, the stacked-imbalance marks - so they have to be legible against whatever the chart
   * is. Lightening by a fixed amount is right on a dark ground and exactly wrong on a light one:
   * a teal lightened 22% measured 2.32:1 on white, well under the 3:1 floor for text this size,
   * and every "I cannot read the values" report on the light themes came through here. */
  const lightGround = luminanceOf(PALETTE.bg) > 0.5;
  PALETTE.buyHi = lightGround ? shade(PALETTE.buy, 0.24) : lighten(PALETTE.buy, 0.22);
  PALETTE.sellHi = lightGround ? shade(PALETTE.sell, 0.24) : lighten(PALETTE.sell, 0.22);
  PALETTE.nl = PALETTE.buy;
  PALETTE.ns = PALETTE.sell;
}

/* Cached Intl formatters. `toLocaleString(locale, options)` constructs an Intl.NumberFormat on
 * EVERY call, and the profiler put that construction at the top of the whole frame - two hundred
 * and sixty milliseconds of a pan spent instantiating the same formatter to print the same kinds
 * of number. The formatter is a constant per digit count; build each once and call .format(). */
const FMT = new Map();
const fmt = (d) => {
  let f = FMT.get(d);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    FMT.set(d, f);
  }
  return f;
};

/** Trailing zeros off, and the point with them, without touching a number that has no point. */
const trim = (s) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);

/**
 * THREE SIGNIFICANT FIGURES, not "round it to a whole number".
 *
 * The rounding was invisible for as long as the only instrument here was an inverse contract,
 * where a cell holds thousands of dollars and the fraction means nothing. On a linear contract
 * the venue counts the base asset instead - a 20-tick row of Binance BTCUSDT holds something
 * between 0.004 and 15 BTC - and rounding printed a whole ladder as "0", "1", "0", "0". The
 * numbers were right and the footprint was unreadable, which is worse than being wrong loudly.
 *
 * A count of contracts is unchanged by this: 517 stays "517", 5 stays "5". Only a number that
 * HAS a fraction shows one.
 */
export const short = (n) => {
  if (!Number.isFinite(n)) return '-';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(0) + 'k';
  if (a >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  if (a >= 100 || n === 0) {
    const r = Math.round(n);
    /* 999.6 rounds to a thousand, and a thousand belongs in the branch above rather than being
       printed as "1,000" three glyphs wider than everything around it. */
    return Math.abs(r) >= 1e3 ? (r / 1e3).toFixed(1) + 'k' : String(r);
  }
  const dp = a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.1 ? 3 : a >= 0.01 ? 4 : a >= 0.001 ? 5 : 6;
  return trim(n.toFixed(dp));
};

export const full = (n, d = 0) => (Number.isFinite(n) ? fmt(d).format(n) : '-');

/* ------------------------------------------------------------------ shading
 * Exo documents three shade calculations. `Adaptive` normalises against surrounding candles,
 * `Current rotation` against the candle itself, `Fixed volume` against a user number. */
export function shadeBasis(bars, mode, fixedVolume, memory = 0) {
  if (mode === 'Fixed volume' && fixedVolume > 0) return () => fixedVolume;
  if (mode === 'Current rotation') {
    return (bar) => bar.cells.reduce((m, c) => Math.max(m, c.bidVol + c.askVol), 1);
  }
  /* Adaptive: one basis over the last `memory` bars rather than the whole window. The lookback
     matters more than it sounds - a short memory makes a quiet stretch look busy and a long one
     flattens a busy stretch, because every cell is shaded relative to whatever the loudest cell
     in that window was.
     
     And the basis is a PERCENTILE, not the maximum. Taking the maximum let one outlying print -
     a cascade, a single 1.2M level - set the scale for every other cell on screen: the whole
     ladder shaded to the bottom of the ramp and the footprint came out uniformly pale with one
     bright cell in it, which is exactly how it looked. Every heat scale that has to survive real
     market data clips its top end. The busy levels stay bright and the genuine outlier simply
     saturates, which is the correct reading of an outlier. */
  const window = memory > 0 ? bars.slice(-memory) : bars;
  const vols = [];
  /* Sampled above a few thousand cells: the answer is a distribution statistic, it does not
     change when it is read from every other cell, and this runs once per frame. */
  let total = 0;
  for (const b of window) total += b.cells.length;
  const stride = total > 6000 ? Math.ceil(total / 6000) : 1;
  let n = 0;
  for (const b of window) {
    for (const c of b.cells) {
      if (n++ % stride) continue;
      const v = c.bidVol + c.askVol;
      if (v > 0) vols.push(v);
    }
  }
  if (!vols.length) return () => 1;
  vols.sort((a, b) => a - b);
  const max = Math.max(1, vols[Math.min(vols.length - 1, Math.floor(vols.length * 0.9))]);
  return () => max;
}

/* --------------------------------------------------- the bases a bar needs
 *
 * A cluster and a profile ask different questions, and they were being answered with one number.
 *
 *  - SHADE is normalised across neighbouring candles. That is the whole point of comparing heat
 *    between bars, and it is what `shadeBasis` above returns.
 *  - LENGTH belongs to the bar. A profile bar has to fill the slot it is drawn in or it says
 *    nothing, and the renderer was scaling it by the shade basis: one loud print anywhere in the
 *    last fifty candles turned every other candle's profile into a two-pixel stub sitting beside
 *    a centred number with nothing under it. That is the "the profiles are chopped" report, and
 *    it is why the profile modes looked broken while the cluster modes only looked wrong.
 *  - SIDE is the largest single side in the bar, for the two-column profile, so a one-sided bar
 *    still fills its half.
 *
 * The reference keeps the two controls apart for exactly this reason - "bar width sensitivity ...
 * can be adjusted for any cluster mode that utilises a profile" is a separate setting from the
 * shade calculation. Resolved once per bar and handed to both the fill pass and the text pass,
 * because a threshold answered differently in the two is a number printed as though it were on a
 * bar that was never drawn.
 */
export function clusterBases(bar, cfg, shade) {
  let level = 1;
  let side = 1;
  let delta = 1;
  for (const c of bar.cells) {
    const v = c.bidVol + c.askVol;
    if (v > level) level = v;
    if (c.bidVol > side) side = c.bidVol;
    if (c.askVol > side) side = c.askVol;
    const d = Math.abs(c.delta);
    if (d > delta) delta = d;
  }
  /* "Higher = less sensitive": a larger basis makes every bar shorter. Three - the shipped value
     - is unity, so the default is the honest length and the control moves either way from it. */
  const s = Math.max(1, Math.min(20, cfg.barWidthSensitivity || 3));
  const sens = 0.55 + 0.15 * s;
  const mode = cfg.barWidthMode ?? 'Current rotation';
  const adaptive = mode === 'Adaptive' || mode === 'Fixed volume';
  const base = adaptive ? shade : level;
  return {
    shade,
    len: Math.max(1, base * sens),
    side: Math.max(1, side * sens),
    /* DELTA has its own scale. It is a difference, not a total: on ordinary tape it runs at a
       few per cent of the volume at the same level, so measuring a delta bar against the volume
       basis drew every one of them at a few pixels - a column of specks where a profile should
       be. Delta Profile was in the "chopped" list for exactly this reason, and it is not the same
       bug as the shade basis: this one survives even when every candle is scaled to itself. */
    delta: Math.max(1, (adaptive ? Math.max(delta, shade * 0.25) : delta) * sens),
  };
}

/* ------------------------------------------------------- rows that merge instead of vanishing
 *
 * THE PROBLEM THIS SOLVES, in the owner's words: "I have to zoom in a lot to see the cluster."
 *
 * A footprint row is one tick tall in PRICE, which means its height in PIXELS is decided by the
 * zoom, not by the chart. Zoom out on a one-minute chart and the same ladder that was eleven
 * pixels a rung is half a pixel a rung - and half a pixel is not a rung, it is an antialiased
 * smear of every level onto its neighbours. So the renderer gave up below a floor and drew plain
 * candles, which is the disappearance being reported: the mode is on, the data is there, and the
 * screen shows nothing of it.
 *
 * Merging is the answer a footprint reader already knows, because it is what the tick multiplier
 * does by hand: draw K adjacent ticks as ONE row, summing the two sides. The picture stays a
 * delta cluster all the way out - coarser, and true - instead of stopping being one.
 *
 * Three rules keep it honest:
 *  - The merged lattice is the SAME lattice the accumulator buckets on, floor(price / step), so a
 *    row covers the same band of prices whatever is on screen and panning cannot make the bands
 *    shimmer between frames.
 *  - Volume is conserved exactly. A merged row is the sum of its ticks and nothing else, so the
 *    shape you read zoomed out is the shape you read zoomed in, with less resolution.
 *  - It is display-only and NUMBERS NEVER MERGE. The cell text has its own floor, seven pixels,
 *    which no merged row ever reaches - so a printed figure is always one tick's figure, and the
 *    long-settled argument about our numbers matching the reference tool's at the same tick is
 *    untouched. See the tick contract in verify-tick.
 */
const mergeCache = new WeakMap();

export function mergeCells(bar, k, tick) {
  if (!(k > 1) || !bar || !bar.cells || bar.cells.length < 2) return bar;
  /* Keyed on what a live bar CHANGES. The forming bar grows a level and re-weights the ones it
     has on every print, and a cache that only watched the row count would keep serving the
     picture from the moment the level first appeared. */
  const sig = `${k}|${tick}|${bar.cells.length}|${bar.volume}|${bar.trades}`;
  const hit = mergeCache.get(bar);
  if (hit && hit.sig === sig) return hit.out;
  const step = tick * k;
  /* Through the TICK INDEX, never the price. A price is an exact multiple of the tick and a
     fraction of a step - dividing 79000.5 by a step of 2.5 in binary floating point is how a row
     lands one band out at exactly the levels a round number sits on. */
  const byBand = new Map();
  const order = [];
  for (const c of bar.cells) {
    const band = Math.floor(Math.round(c.price / tick) / k);
    let m = byBand.get(band);
    if (!m) {
      m = { price: band * step, bidVol: 0, askVol: 0, delta: 0, trades: 0 };
      byBand.set(band, m);
      order.push(m);
    }
    m.bidVol += c.bidVol;
    m.askVol += c.askVol;
    m.trades += c.trades ?? 0;
  }
  for (const m of order) m.delta = m.askVol - m.bidVol;
  /* High to low, the order the ladder is stored in and every consumer walks. */
  order.sort((a, b) => b.price - a.price);
  const out = { ...bar, cells: order };
  mergeCache.set(bar, { sig, out });
  return out;
}

/* How many ticks are drawn as one row.
 *
 * OFF THE TICK LADDER, not off the division. Two reasons, and both are about the picture being
 * steady rather than merely present. A footprint reader thinks in round bands - twenty-five
 * cents, a dollar, ten dollars - so a merge that lands on seven ticks is a grid of $3.50 rows,
 * which is a number nobody holds in their head. And a ladder has few rungs: pushing the zoom
 * about re-lattices the ladder a handful of times across the whole range instead of on every
 * wheel notch, so the rows stay put while the chart moves.
 *
 * Capped at the top of the ladder, because a merge deep enough to matter has stopped being a
 * footprint: past a hundred ticks a row the cluster is a bar chart of the day, and the honest
 * picture at that zoom is candles.
 */
const MERGE_RUNGS = [1, 2, 4, 5, 10, 20, 25, 50, 100];
export function mergeFactor(cellPx, targetPx) {
  if (!(cellPx > 0) || !(targetPx > 0) || cellPx >= targetPx) return 1;
  for (const k of MERGE_RUNGS) if (cellPx * k >= targetPx) return k;
  return MERGE_RUNGS[MERGE_RUNGS.length - 1];
}

/** Quantise intensity into `steps` bands, capped at `stopPct`, as Exo's tint controls describe. */
function tint(t, steps, stopPct) {
  const capped = clamp(t, 0, 1) * (stopPct / 100);
  const q = steps > 1 ? Math.round(capped * (steps - 1)) / (steps - 1) : capped;
  return 0.12 + 0.78 * q;
}

/* ---------------------------------------------------------------- clusters */

/**
 * Draw one bar's price-level clusters.
 * geom: { x, w, yOf(price), cellH, tick }
 */
/* Mix a colour most of the way to the ink, cached because it runs per cell per frame. A footprint
 * reads as an object when its fills are washes and its landmarks are saturated; the reverse - full
 * strength everywhere - is what makes one look cheap. */
/* Low-to-high ramp with the same quantisation the alpha tint uses, so "20 steps" means the same
 * thing whether weight is carried by transparency or by colour. Low is a single neutral; the two
 * high ends are the sides, which is why there are three stops and not two. */
/* --------------------------------------------------- the grid the SCREEN has
 *
 * A CSS pixel is not a device pixel, and on Windows it usually is not even close: at the 125% and
 * 150% display scaling most laptops ship with, a coordinate rounded to a whole CSS pixel lands on
 * 1.25 or 1.5 device pixels, and the renderer draws a soft edge there whatever the code intended.
 * Every row boundary in the footprint was rounded that way, so on those machines the whole ladder
 * carried a blurred seam along the top and bottom of every cell - at 100% and 200% it looked
 * exactly as sharp as it was meant to, which is why it survived so long.
 *
 * Snapping to the DEVICE grid instead costs nothing and is the difference between a printed cell
 * and a photographed one. The cap matches the backing store the canvas is actually sized to, so
 * the two agree about what a pixel is; in node - the gates - there is no ratio and everything
 * stays on whole numbers exactly as before.
 */
export const deviceRatio = (geom) => {
  const d = geom && geom.dpr;
  if (d > 0) return Math.min(2, d);
  const g = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(2, g);
};

/** Round to the nearest whole DEVICE pixel, expressed back in CSS units. */
export const snapTo = (v, dpr) => Math.round(v * dpr) / dpr;

/**
 * A stroke whose BOTH EDGES land on device-pixel boundaries.
 *
 * The half-pixel trick - round the coordinate, add 0.5 - is only correct at a device ratio of one
 * or two. At 1.5 a one-CSS-pixel line is one and a half device pixels wide, and no placement can
 * make that crisp: half a pixel of it always spills into the neighbour and the renderer softens
 * the whole line to pay for it. The width has to be quantised as well as the position, which is
 * why this returns both.
 *
 * Widths come back in CSS units because that is what lineWidth takes, and a line asked to be one
 * pixel gets one DEVICE pixel - the finest thing the screen can actually draw, and the difference
 * between a rule and a smudge.
 */
export function crispStroke(v, dpr, wCss = 1) {
  const wDev = Math.max(1, Math.round(wCss * dpr));
  const edge = Math.round(v * dpr - wDev / 2);
  return { pos: (edge + wDev / 2) / dpr, width: wDev / dpr };
}

/**
 * Make every glyph this context ever draws land on a whole device pixel.
 *
 * THE CAMERA MAY BE FRACTIONAL. GLYPHS MAY NOT.
 *
 * The renderer deliberately draws at sub-pixel positions while the view is moving and snaps to the
 * grid the moment it stops - see `still` in app.js. For geometry that is right: quantising a bar
 * edge mid-drag makes the whole ladder advance in visible steps, which is the choppy pan that
 * argument was written to avoid. Text does not behave like that. A glyph is not a shape that
 * slides, it is a shape the rasteriser re-renders from scratch every frame, and at a fractional
 * offset it re-renders DIFFERENTLY every frame: stems land between pixel centres, the hinting
 * picks a different compromise, and the whole label crawls and fizzes as you move. That is the
 * "cheap and glitchy when I move around" report, and it is invisible in a screenshot because a
 * screenshot is one frame and the fizz is the difference BETWEEN frames.
 *
 * A glyph advancing in whole device pixels reads as sharp text moving. A glyph advancing in
 * thirds of one reads as mush. So this is unconditional - not gated on the still flag - and it is
 * applied to the context rather than to the call sites, of which there are over a hundred across a
 * dozen modules. A rule enforced in one place cannot be forgotten in the hundred-and-first.
 *
 * The snap uses the context's LIVE transform, so it is correct under whatever scale and offset the
 * caller has set: a device coordinate is `a * x + e`, and the whole-pixel position nearest it maps
 * back to `(round(a * x + e) - e) / a`. Rotation and skew are left alone, because a rotated glyph
 * has no axis-aligned grid to snap to and this chart never rotates text anyway.
 */
export function snapTextOn(ctx) {
  if (!ctx || ctx.__textSnapped) return ctx;
  ctx.__textSnapped = true;
  for (const name of ['fillText', 'strokeText']) {
    /* Not every context has both - the render gate's recording stub implements only what the
       renderers call - and a helper that insists on a method it was not given is a helper that
       cannot be used to check the renderers. */
    if (typeof ctx[name] !== 'function') continue;
    const original = ctx[name].bind(ctx);
    ctx[name] = function snapped(text, x, y, maxWidth) {
      const m = ctx.getTransform();
      /* Skewed or rotated: no grid to land on, so draw it exactly as asked. */
      if (m.b || m.c || !m.a || !m.d) {
        return maxWidth === undefined ? original(text, x, y) : original(text, x, y, maxWidth);
      }
      const sx = (Math.round(x * m.a + m.e) - m.e) / m.a;
      const sy = (Math.round(y * m.d + m.f) - m.f) / m.d;
      return maxWidth === undefined ? original(text, sx, sy) : original(text, sx, sy, maxWidth);
    };
  }
  return ctx;
}

/* DEVICE-WHOLE TYPE. Windows at 125% or 150% hands every canvas a fractional pixel grid: a 10px
 * face is 12.5 device pixels tall and the glyphs land across the half, which is the soft small
 * text the owner read as "a bit blurry". Rounding the size onto the device grid (10 CSS px at
 * 1.25 becomes 10.4 = exactly 13 device pixels) puts every glyph row on whole pixels. Positions
 * were already grid-locked by snapTextOn; the size is the other half of the same rule. At a
 * ratio of 1 this is the identity, so nothing changes on unscaled displays. */
export function crispFont(px, dpr) {
  const d = dpr || (typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1);
  return Math.max(7, Math.round(px * d) / d);
}

/* A LINE OF ONE POINT IS NO LINE. A polyline whose series holds a single value is a lone
 * moveTo, and canvas strokes nothing at it - the pane renders as an empty black rectangle
 * where the line should be. At the coarse ticks this chart runs (x80 and up, one bar can fill
 * the whole window) that state is ROUTINE, and a drag that lands the view on one bar made the
 * CVD line "disappear / go dark like black" mid-pan, with the OI and oscillator lines the same
 * (owner, 21z.48). The value exists, so the line exists: a short horizontal dash at it, in the
 * caller's stroke style, reads as the line arriving from off-scale until a second bar joins
 * the window. runPx is the dash length; callers size it off the bar slot. */
export function strokeLonePoint(ctx, x, y, runPx) {
  const run = Math.max(8, runPx) / 2;
  ctx.beginPath();
  ctx.moveTo(x - run, y);
  ctx.lineTo(x + run, y);
  ctx.stroke();
}

const rampCache = new Map();

/* ------------------------------------------------------------------ OKLab
 *
 * THE RAMP IS MIXED IN A PERCEPTUAL SPACE, NOT IN sRGB.
 *
 * A footprint's heat ramp runs from the chart's own ground - a near-black navy - to a saturated
 * base colour, and mixing those channel by channel is what makes the middle of the scale go
 * BROWN. Halfway between #131722 and #ef5350 in sRGB is rgb(129,51,57): a muddy brick that
 * belongs to no hue on the pane. Stack forty of those in a ladder and the instrument reads as
 * cheap, because the eye is being asked to accept a scale whose middle is dirt.
 *
 * OKLab is built so that a straight line between two colours passes through the colours a person
 * would call "between" them. The same midpoint comes out chromatic and clean, the ramp reads as
 * one colour gaining strength rather than as a slide through mud, and both ends are untouched -
 * the ground is still the ground and the base is still the base, which is what the cluster rules
 * require.
 *
 * The transfer function is the real sRGB one, not a 2.2 approximation: the low end of this ramp
 * is exactly where the two differ, and the low end is most of the ladder.
 */
const srgbToLinear = (u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (u) => (u <= 0.0031308 ? u * 12.92 : 1.055 * u ** (1 / 2.4) - 0.055);

function rgbToOklab(r, g, b) {
  const R = srgbToLinear(r / 255);
  const G = srgbToLinear(g / 255);
  const B = srgbToLinear(b / 255);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function oklabToRgb(L, a, bb) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * bb) ** 3;
  const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const B = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  const to8 = (u) => Math.max(0, Math.min(255, Math.round(linearToSrgb(Math.max(0, Math.min(1, u))) * 255)));
  return [to8(R), to8(G), to8(B)];
}
export function rampColor(t, steps, stopPct, cfg, delta) {
  const low = lowColor(cfg);
  const high = (delta >= 0 ? cfg.colorHighPos : cfg.colorHighNeg)
    ?? (delta >= 0 ? PALETTE.buy : PALETTE.sell);
  const capped = Math.max(0, Math.min(1, t)) * ((stopPct ?? 90) / 100);
  /* The band INDEX is the cache key, not the fraction it works out to: it is already an integer,
     and formatting a float for a key on a path that runs per cell per frame costs more than the
     mix it saves. */
  const band = steps > 1 ? Math.round(capped * (steps - 1)) : Math.round(capped * 1000);
  const q = steps > 1 ? band / (steps - 1) : capped;
  const key = low + high + band;
  const hit = rampCache.get(key);
  if (hit) return hit;
  const [r1, g1, b1] = rgbOf(low);
  const [r2, g2, b2] = rgbOf(high);
  const A = rgbToOklab(r1, g1, b1);
  const Bl = rgbToOklab(r2, g2, b2);
  /* LIGHTNESS ON SCHEDULE, COLOUR HELD BACK.
   *
   * Every traded level has to paint a rung you can count - that rule stands, and lightness is what
   * delivers it. Colour is a different job: it is the mode's reading, and when the quiet end of
   * the ramp carries as much of it as the loud end, every cell on the pane is a coloured slab and
   * a screen of forty bars is a mosaic. Nothing rests, so nothing stands out, and a chart where
   * everything shouts is the one people call cheap.
   *
   * So chroma lags lightness: a level that traded almost nothing is a slate rung with the hue
   * present but quiet, and the cells worth seeing are the ones carrying full colour. The floor
   * keeps the hue readable all the way down - this is a delta ladder, and a cell that cannot say
   * which side it belongs to has lost the thing it is for - and the ends are untouched, so the
   * ground is still the ground and the base colour is still the base colour.
   */
  const CHROMA_FLOOR = 0.38;
  const ramp = Math.max(0, Math.min(1, (q - 0.12) / 0.5));
  const chroma = CHROMA_FLOOR + (1 - CHROMA_FLOOR) * (ramp * ramp * (3 - 2 * ramp));
  const [rr, gg, bb2] = oklabToRgb(
    A[0] + (Bl[0] - A[0]) * q,
    A[1] + (Bl[1] - A[1]) * q * chroma,
    A[2] + (Bl[2] - A[2]) * q * chroma,
  );
  const out = `rgb(${rr}, ${gg}, ${bb2})`;
  if (rampCache.size > 512) rampCache.clear();
  rampCache.set(key, out);
  return out;
}

/* ------------------------------------------------- one truth for a cell's ground
 *
 * The reference's documented intensity model (manual, Volume Cluster article): "the greater the
 * volume, the darker the cluster is filled, and the lower the volume, the more the cluster colour
 * tends towards a white". A ramp from near-white toward the side's base colour, at full opacity -
 * colour carries the weight, not transparency. That is what makes their ladder read as printed
 * cells instead of tinted shadows, and it is most of the distance between "expensive" and "cheap".
 *
 * Both the fill pass and the text pass resolve a cell through THIS function, so the ink that is
 * chosen to contrast with a fill is chosen against the fill that was actually painted. Two copies
 * of the formula is how they drift.
 */
export function cellGround(mode, c, vol, basis, cfg, side) {
  const steps = cfg.tintSteps ?? 20;
  const stop = cfg.tintStop ?? 90;
  const fade = cfg.fadeToOpacity === true;
  switch (mode) {
    /* ONE base colour, which is what separates this mode from Delta Cluster.
     *
     * The manual names them differently for a reason - "Volume cluster color: select a base
     * colour" against "Delta cluster color +/-" - and the renderer was shading both by the sign
     * of the delta, so the two menu entries drew the same picture and the calmer of the two modes
     * was never available. Total volume at a price has no side; colouring it green or red invents
     * a direction the number does not carry, and it is what turns a footprint into a red-green
     * checkerboard nobody can read a shape out of. */
    case 'Volume Cluster': {
      const t = cfg.calcMode === 'Delta based' ? Math.abs(c.delta) / basis : vol / basis;
      if (fade) return { color: PALETTE.inkDim, alpha: Math.max(0.30, tint(t, steps, stop)) };
      const one = { ...cfg, colorHighPos: cfg.volumeColor, colorHighNeg: cfg.volumeColor };
      return { color: rampColor(0.08 + 0.92 * Math.min(1, t), steps, stop, one, 1), alpha: 1 };
    }
    case 'Delta Cluster': {
      const t = cfg.calcMode === 'Delta based' || cfg.deltaShadeByDelta
        ? Math.abs(c.delta) / basis
        : vol / basis;
      const color = rampColor(0.08 + 0.92 * Math.min(1, t), steps, stop, cfg, c.delta);
      return { color, alpha: fade ? Math.max(0.30, tint(t, steps, stop)) : 1 };
    }
    case 'Boxed Cluster': {
      const t = cfg.calcMode === 'Delta based' || cfg.deltaShadeByDelta
        ? Math.abs(c.delta) / basis
        : vol / basis;
      return { color: rampColor(0.10 + 0.90 * Math.min(1, t), steps, stop, cfg, c.delta), alpha: 1 };
    }
    /* The ladder: TWO columns, each tinted by its OWN side's volume through the same
       white-to-base ramp - the manual's "delta clusters displayed in two columns". Painting only
       the delta's side left the other half bare, which put its number on the naked chart and made
       the ladder read gap-toothed. */
    case 'Delta Ladder':
    case 'Delta-Ladder Cluster': {
      const s = side ?? (c.delta >= 0 ? 'ask' : 'bid');
      const v = s === 'bid' ? c.bidVol : c.askVol;
      const t = Math.min(1, v / basis);
      const color = rampColor(0.08 + 0.92 * t, steps, stop, cfg, s === 'ask' ? 1 : -1);
      return { color, alpha: fade ? Math.max(0.30, tint(t, steps, stop)) : 1 };
    }
    /* The one-sided profiles. The bar grows from the LEFT edge and the digits are printed at the
       middle of the slot, so the question "is this number on the bar" is "has the bar passed the
       digit column" - a little past halfway. Under that the digits sit on bare chart and the side
       colour carries them; over it they take the contrast ink, because side-coloured digits on a
       side-coloured bar is the "I cannot read the values" report verbatim. */
    case 'Volume Profile':
    case 'Delta Profile': {
      const v = mode === 'Delta Profile' ? Math.abs(c.delta) : vol;
      if (Math.min(1, v / basis) < 0.62) return null;
      return {
        color: c.delta >= 0 ? PALETTE.buy : PALETTE.sell,
        alpha: mode === 'Delta Profile' ? 0.78 : 0.72,
      };
    }
    /* The two length-encoded ladders. Both grow from the centre split, so a bar always covers the
       part of its half-column nearest the middle - which is exactly where that side's digits are
       printed. A side whose bar reaches under its own number answers with the bar; a shorter one
       leaves the digits on bare chart, where the side colour carries them.
       
       `basis` here is the basis for THAT mode - the level basis for the bid-ask profile, the side
       basis for the ladder profile - passed in by the caller, so the fraction below is the same
       fraction the fill pass drew. It was a different one in each, which is how a number came to
       be inked for a bar that was never drawn under it. */
    case 'Delta Ladder Profile':
    case 'Delta-Ladder Profile':
    case 'Bid-Ask Profile': {
      if (!side) return null;
      const v = side === 'bid' ? c.bidVol : c.askVol;
      /* The bid-ask profile measures its bar against the whole slot and the ladder profile
         against its half, so the fraction that means "this bar reaches under its own digits" is
         twice as large in one as in the other. */
      const reach = (v / basis) * (mode === 'Bid-Ask Profile' ? 2 : 1);
      if (Math.min(1, reach) < 0.7) return null;
      return { color: side === 'bid' ? PALETTE.sell : PALETTE.buy, alpha: mode === 'Bid-Ask Profile' ? 0.8 : 0.85 };
    }
    default:
      return null;
  }
}

/* Ink that survives on a ground. Effective luminance = the fill composited over the chart
 * background at its alpha; above the split the digits go DARK (the reference's black-on-cream),
 * below it they stay the light ink. Cached: the ramp is quantised, so the set of grounds a frame
 * produces is tiny. */
const lumCache = new Map();
function luminanceOf(color) {
  let l = lumCache.get(color);
  if (l !== undefined) return l;
  const [r, g, b] = rgbOf(color);
  l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lumCache.size > 256) lumCache.clear();
  lumCache.set(color, l);
  return l;
}

const DARK_INK = '#11161d';

/* TRUE relative luminance - the sRGB channels linearised before they are weighted, per WCAG.
 *
 * luminanceOf() above weights the GAMMA-ENCODED channels, which overstates how bright a dark
 * colour is and understates how bright a saturated one is. It is fine for the rough "is this
 * ground light or dark" questions it was written for, and it is not fine for choosing ink,
 * because the answer it gives is wrong exactly where it matters: on the hot cells. */
const relLumCache = new Map();
function relLuminance(color) {
  let l = relLumCache.get(color);
  if (l !== undefined) return l;
  const [r, g, b] = rgbOf(color);
  l = 0.2126 * srgbToLinear(r / 255) + 0.7152 * srgbToLinear(g / 255) + 0.0722 * srgbToLinear(b / 255);
  if (relLumCache.size > 256) relLumCache.clear();
  relLumCache.set(color, l);
  return l;
}

const contrastOn = (ink, groundLum) => {
  const a = relLuminance(ink);
  const hi = Math.max(a, groundLum) + 0.05;
  const lo = Math.min(a, groundLum) + 0.05;
  return hi / lo;
};

/* WHEN ONE INK IS FORCED, THE RAMP STOPS WHERE THAT INK IS STILL READABLE.
 *
 * inkFor() keeps every number legible by CHOOSING an ink per cell - white nearly everywhere, near
 * black on the few genuinely hot cells. Forcing a single colour ("make the numbers white") takes
 * that choice away, and on the top band of the heat ramp white measures 2.73:1 where the floor is
 * three. The digit cannot move, so the CELL does: the tint stop comes down until the hottest cell
 * the ramp can produce still carries the chosen ink.
 *
 * Only the top of the ramp moves, and only while an ink is forced. A chart with per-cell ink is
 * untouched, and so is one whose forced ink already clears the floor - a mid grey, say, or the
 * dark ink on a light theme.
 *
 * Once per frame at most: the answer depends on four colours and two numbers, none of which
 * change while the mouse moves.
 */
const stopCache = new Map();
export function inkSafeTintStop(ink, cfg) {
  const want = cfg.tintStop ?? 90;
  if (!ink) return want;
  const key = `${ink}|${cfg.colorHighPos}|${cfg.colorHighNeg}|${cfg.tintSteps}|${want}|${PALETTE.bg}|${lowColor(cfg)}`;
  const hit = stopCache.get(key);
  if (hit !== undefined) return hit;
  /* The gate every number on this pane is held to. Same figure as verify:clusters asserts, and
     the same figure inkFor() calls the floor. */
  const FLOOR = 3;
  /* Five-point steps down to a sensible bottom. Below about forty the ramp has stopped being a
     heat scale, and a chart that dims itself into monochrome to satisfy a text colour has
     answered the wrong question - the honest move there is to keep the ramp and let the reader
     pick a different ink. */
  let out = want;
  for (let stop = want; stop >= 40; stop -= 5) {
    const worst = Math.min(
      contrastOn(ink, relLuminance(rampColor(1, cfg.tintSteps ?? 20, stop, cfg, 1))),
      contrastOn(ink, relLuminance(rampColor(1, cfg.tintSteps ?? 20, stop, cfg, -1))),
    );
    out = stop;
    if (worst >= FLOOR) break;
  }
  if (stopCache.size > 64) stopCache.clear();
  stopCache.set(key, out);
  return out;
}

export function inkFor(ground) {
  if (!ground) return PALETTE.ink;
  /* A ground is either the {color, alpha} a mode describes or the finished colour it was painted
     in. Both spellings resolve to one luminance, so the ink is always chosen against the pixel
     that is actually on the canvas. */
  const color = typeof ground === 'string' ? ground : ground.color;
  const a = typeof ground === 'string' ? 1 : (ground.alpha ?? 1);
  /* PURE white on the dark side, not the interface's soft ink: a saturated red cell sits right
     at the contrast dead zone, and #d1d4dc on it measured 1.9:1 where #ffffff clears 3:1. On a
     PAINTED ground the digits are data on a field, and data gets the full range. */
  /* WHICHEVER INK CONTRASTS MORE, measured, rather than a threshold tuned by eye.
   *
   * The threshold was 0.52 against a luminance that weights gamma-encoded channels, and between
   * them they kept white on cells where dark ink is visibly better: white on the hot red measures
   * 3.5:1 where near-black measures 5.2:1, and on the hot teal 3.0:1 against 6.1:1. Three to one
   * is the floor a number has to clear, not the standard it should be held to - and a wall of
   * cells whose loudest members carry the weakest text is most of what reads as cheap. Measuring
   * both puts dark digits on the hot cells and leaves white everywhere else, which is the printed
   * black-on-colour the reference gets and the comment above was already asking for.
   *
   * A translucent ground is composited first, so the ratio is taken against the pixel that ends
   * up on the canvas rather than against the colour the mode asked for. */
  const groundLum = a * relLuminance(color) + (1 - a) * relLuminance(PALETTE.bg);
  /* AND IT ONLY FLIPS WHEN THE FLIP IS WORTH IT.
   *
   * The two inks cross over somewhere in the upper third of the ramp, and around the crossing they
   * are within a per cent or two of each other - which on a ladder means a column whose digits go
   * white, dark, white, dark down neighbouring rows for no reason a reader can see. Steady beats
   * marginally-optimal: dark ink has to win by a clear margin before a row breaks ranks, so the
   * flip happens on the cells that are genuinely hot and nowhere else. */
  const FLIP_MARGIN = 1.15;
  return contrastOn(DARK_INK, groundLum) > contrastOn('#ffffff', groundLum) * FLIP_MARGIN
    ? DARK_INK
    : '#ffffff';
}

/* The finished colour a cell was painted in: the mode's ground, the mode's own weight and the
 * value-area dim, resolved once. The fill pass and the text pass both come through here, which is
 * the only way the ink chosen to contrast with a fill is chosen against the fill that was really
 * drawn. Two copies of the formula is how they drift, and drifting shows up as black digits on a
 * dark cell. */
export function groundOf(mode, c, vol, basis, cfg, side, dim) {
  const g = cellGround(mode, c, vol, basis, cfg, side);
  if (!g) return null;
  return dimmed(g.color, (g.alpha ?? 1) * (dim ?? 1));
}

/* Measured text widths, cached per font+string. The strip and the cluster grid re-measure the
 * same few hundred short digit strings every frame, and measureText was the top self-time in the
 * pan profile - the answer is a constant for a given font, so ask once. */
const measureCache = new Map();
export function textW(ctx, txt) {
  const key = ctx.font + '|' + txt;
  let v = measureCache.get(key);
  if (v === undefined) {
    v = ctx.measureText(txt).width;
    if (measureCache.size > 8000) measureCache.clear();
    measureCache.set(key, v);
  }
  return v;
}

/* ---------------------------------------------------------- quieting a cell
 *
 * Outside the value area a cell has to RECEDE without stopping being the cell it is. Doing that
 * with globalAlpha composites the fill over the chart ground, and a pale fill at sixty per cent
 * over a dark ground is grey - so the outside-VA half of every ladder came out as a run of opaque
 * grey slabs beside pale ones. That is most of what "the clusters look glitchy and AI-generated"
 * was pointing at, and it is visible in every screenshot of the mode.
 *
 * Mixing the colour toward the GROUND instead lowers its contrast and keeps its hue: a quiet cell
 * reads as the same cell, quieter. It also removes the per-rect alpha blending entirely, which is
 * worth as much again - two translucent rectangles sharing an edge blend twice along that edge,
 * and a whole ladder of those is the soft seam between rows that no amount of pixel snapping
 * could fix while the fills were transparent.
 */
const dimCache = new Map();
let dimGround = '';
export function dimmed(color, weight, ground) {
  if (weight >= 0.999) return color;
  /* Quantised to 128 steps and keyed on a NUMBER rather than a formatted string. This runs once
     per cell per frame - several thousand times at a dense zoom - and toFixed() on that path was
     costing more than the mix it was guarding. 128 steps is finer than a screen can show. */
  const q = weight <= 0 ? 0 : (weight * 128) | 0;
  /* The ground is part of the answer, so a theme change has to invalidate the cache. Keying every
     entry on it would pay for that on every lookup; noticing the change once does not. */
  if (dimGround !== PALETTE.bg) { dimGround = PALETTE.bg; dimCache.clear(); }
  /* A gutter that paints its own panel is a different GROUND, and a colour mixed toward the chart
     instead comes out a shade off the thing it is sitting on. The hot path - the cluster grid -
     passes nothing and keeps the two-part key. */
  const key = ground ? color + q + ground : color + q;
  const hit = dimCache.get(key);
  if (hit) return hit;
  const [r, g, b] = rgbOf(color);
  const [gr, gg, gb] = rgbOf(ground || PALETTE.bg);
  const w = q / 128;
  const mix = (c, d) => Math.round(d + (c - d) * w);
  const out = `rgb(${mix(r, gr)}, ${mix(g, gg)}, ${mix(b, gb)})`;
  if (dimCache.size > 2048) dimCache.clear();
  dimCache.set(key, out);
  return out;
}

/* The ramp's LOW end belongs to the GROUND, not to a constant.
 *
 * The reference's recipe - "the lower the volume, the more the cluster colour tends towards a
 * white" - is written for a white chart. Shipped as a constant on a dark one it inverts the whole
 * instrument: every traded level paints a near-white slab, the footprint becomes a bright block
 * on a dark pane, and nothing about it reads as the tool people arrived from. Deriving the low
 * end from the background gives the same recipe on either ground - start at the chart and climb
 * toward the side colour - and is why one ramp can serve a dark theme and a light one.
 *
 * A user who picks their own low colour turns the switch off and keeps it. */
const LOW_LIGHT = '#e8e8e8';
export function lowColor(cfg) {
  if (cfg && cfg.autoLowColor === false && cfg.colorLow) return cfg.colorLow;
  const [r, g, b] = rgbOf(PALETTE.bg);
  if ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.5) return LOW_LIGHT;
  /* Lifted off the ground by just enough that a quiet level is still a countable rung and not a
     hole in the ladder. Below about five per cent the row disappears; above about twelve the
     empty end of the ramp starts competing with the busy end. */
  const lift = (c) => Math.round(c + (255 - c) * 0.075);
  return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
}

const washCache = new Map();
export function washed(hex, amount = 0.72) {
  const key = hex + amount;
  const hit = washCache.get(key);
  if (hit) return hit;
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((ch) => ch + ch).join('') : h, 16);
  const mix = (channel) => Math.round(channel + (238 - channel) * amount);
  const out = `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
  if (washCache.size > 64) washCache.clear();
  washCache.set(key, out);
  return out;
}

/* WHAT A MODE BECOMES WHEN THERE IS NO WIDTH TO READ IT IN.
 *
 * Half the cluster types encode their value as a horizontal LENGTH - the profiles and the two
 * ladders - and a length needs pixels to be a length. At three pixels a bar every level draws
 * either nothing or the whole slot, so the mode answers no question at all and the column comes
 * out as noise. The colour-encoded cell asks the same question and needs no width: intensity is
 * readable in one pixel.
 *
 * So below the width where a length says anything, a profile draws its own cluster. Volume keeps
 * volume's single base colour and delta keeps delta's two, because which of those two questions
 * the pane is answering is the one thing that must not change under a zoom. This is a rendering
 * fallback, not a settings change: the mode on the toolbar is still the mode, and it comes back
 * the moment the bars are wide enough to draw it.
 */
const NARROW_EQUIV = {
  'Volume Profile': 'Volume Cluster',
  'Delta Profile': 'Delta Cluster',
  'Bid-Ask Profile': 'Delta Cluster',
  'Delta Ladder Profile': 'Delta Cluster',
  'Delta-Ladder Profile': 'Delta Cluster',
  'Delta Ladder': 'Delta Cluster',
  'Delta-Ladder Cluster': 'Delta Cluster',
};
/* Six pixels: below this a two-column split gives each side under three, and a profile bar has
   fewer steps of length than the ramp has bands of colour. */
export const NARROW_PX = 6;

export function drawClusters(ctx, bar, geom, cfg, basisFor) {
  if (cfg.clusterMode === 'Void') return;

  const { yOf, tick } = geom;
  const dpr = deviceRatio(geom);
  const px = 1 / dpr; // one device pixel, in the units this context draws in
  /* HORIZONTAL POSITION IS QUANTISED ONLY WHEN THE VIEW IS STILL.
   *
   * Sub-pixel x is what makes a drag look continuous - quantise it and the bars advance in
   * visible steps - and at rest it buys nothing while costing every vertical edge in the ladder,
   * which lands on a fraction of a pixel and gets washed across two. Fractional while it moves,
   * on the grid the moment it stops; see where `crisp` is set. */
  const x = geom.crisp === false ? geom.x : snapTo(geom.x, dpr);
  const w = geom.crisp === false ? geom.w : Math.max(px, snapTo(geom.x + geom.w, dpr) - x);
  /* Resolved from the WIDTH THAT WAS ACTUALLY MEASURED, after the snap, so the swap happens at
     the same bar for every bar on the screen rather than at whichever ones rounded up. */
  const mode = w < NARROW_PX ? (NARROW_EQUIV[cfg.clusterMode] ?? cfg.clusterMode) : cfg.clusterMode;
  const basis = basisFor(bar);
  /* Two bases, because a cluster and a profile ask different questions. The SHADE basis is
     normalised across neighbouring candles - that is the whole point of comparing heat between
     bars - while a profile bar has to fill the slot it is drawn in, or it says nothing. */
  const B = clusterBases(bar, cfg, basis);
  /* THE MIDLINE OF A SPLIT CELL, on the grid. The bid-ask and ladder modes hang both of their
     columns off this one value, so an unsnapped half-width put a soft seam down the middle of
     every cell in those modes no matter how carefully the lengths either side were placed. */
  const half = geom.crisp === false ? w / 2 : snapTo(w / 2, dpr);
  /* A hairline between rows is what makes them read as separate price levels rather than one
     block; removing it is a deliberate choice, not the default. */
  const margin = cfg.removeMargin ? 0 : 1;
  const passes = (c) => {
    if (!cfg.filterEnable || !cfg.filterThreshold) return true;
    const v = cfg.filterBy === 'Delta' ? Math.abs(c.delta)
      : cfg.filterBy === 'Trades' ? (c.trades ?? 0)
        : c.bidVol + c.askVol;
    return v >= cfg.filterThreshold;
  };
  /* The filter re-COLOURS rather than hides: a cell that clears the threshold separates itself
     from the noise, and one that does not is still part of the shape you are reading. */
  const filtered = (c, fallback) => {
    if (!cfg.filterEnable || !passes(c)) return fallback;
    if (cfg.filterBy === 'Delta') return c.delta >= 0 ? cfg.filterColorPos : cfg.filterColorNeg;
    return cfg.filterColorVolume;
  };

  /* EVERY fill on this pane is opaque. Weight is carried by the colour, mixed toward the chart
     ground, rather than by globalAlpha - see dimmed(). Two consequences, and both are the
     difference between this reading as printed cells and reading as a smear: a pale fill dimmed
     for the value area no longer composites to grey, and two rows sharing an edge no longer
     blend twice along it. */
  ctx.globalAlpha = 1;

  /* THE LADDER NEVER VANISHES (21w). Side by side with the reference at the same zoom, ours drew
     a plain candle where Exo still showed ticks. Two causes, both about ROW height rather than
     bar width: the 21u solid-sign far view only fired when the SLOT went under six pixels wide,
     so at any wider-but-far zoom the cells still ran the heat ramp - whose quiet end mixes toward
     the ground, i.e. invisible; and once a price row dropped under one device pixel, hundreds of
     near-ground rows painted over each other into nothing. The reference's distant ladder is
     SOLID: every traded level is a green/red tick, whatever the zoom. So:
       - rows under one device pixel are BUCKETED per device-pixel row, the bucket's summed delta
         picks the tick's colour, and the bucket paints solid across the slot - the merged look
         the reference shows;
       - rows under FAR_ROW_PX (four device pixels - too short to grade a ramp across anyway)
         paint solid sign colour instead of the heat ramp, regardless of bar width;
       - the ramp itself stays exactly as it is once rows are tall enough to be cells. */
  const farRow = 4 * px;
  {
    const c0 = bar.cells[0];
    if (c0 && mode === 'Delta Cluster') {
      const p0 = Math.max(px, snapTo(yOf(c0.price), dpr) - snapTo(yOf(c0.price + tick), dpr));
      if (p0 < px) {
        /* One tick per device-pixel row: sum the rows that share it, sign of the sum wins. */
        let cur = null;
        const buckets = [];
        for (let i = 0; i < bar.cells.length; i++) {
          const c = bar.cells[i];
          const yTop = snapTo(yOf(c.price + tick), dpr);
          const yBot = snapTo(yOf(c.price), dpr);
          if (yBot < geom.clipTop || yTop > geom.clipBottom) continue;
          if (!cur || yBot !== cur.yBot) {
            cur = { yTop, yBot, delta: 0, bid: 0, ask: 0, price: c.price };
            buckets.push(cur);
          }
          cur.delta += typeof c.delta === 'number' ? c.delta : c.askVol - c.bidVol;
          cur.bid += c.bidVol;
          cur.ask += c.askVol;
        }
        for (const b of buckets) {
          if (!(b.bid + b.ask)) continue;
          const inVa = !cfg.showVa || !geom.va || (b.price <= geom.va.high && b.price >= geom.va.low);
          const bdim = inVa ? 1 : (cfg.outsideVaOpacity ?? 100) / 100;
          const proxy = { delta: b.delta, bidVol: b.bid, askVol: b.ask };
          ctx.fillStyle = dimmed(filtered(proxy, b.delta >= 0 ? PALETTE.buy : PALETTE.sell), bdim);
          ctx.fillRect(x, b.yTop, w, Math.max(px, b.yBot - b.yTop));
        }
        return;
      }
    }
  }

  for (let i = 0; i < bar.cells.length; i++) {
    const c = bar.cells[i];
    const yTop = yOf(c.price + tick);
    const yBot = yOf(c.price);
    if (yBot < geom.clipTop || yTop > geom.clipBottom) continue;
    const vol = c.bidVol + c.askVol;
    if (!vol && !cfg.showZeroClusters) continue;
    const inVa = !cfg.showVa || !geom.va || (c.price <= geom.va.high && c.price >= geom.va.low);
    const dim = inVa ? 1 : (cfg.outsideVaOpacity ?? 100) / 100;

    /* ONE INTEGER LATTICE. Both edges are rounded, so adjacent rows share a boundary exactly:
       no overlap, no gap, no fractional height. The previous version subtracted the half-pixel
       margin AFTER rounding, which put the bottom edge of every single row on a half pixel - a
       soft antialiased line under all of them, on every bar, at every zoom. That is a ladder of
       blurred seams, and it is what the comment above it was trying to prevent.

       The margin is an integer pixel now, and only taken when the row can spare it: below four
       pixels a row that gives one up is a third shorter, and the ladder starts to flicker as
       rows cross the threshold at different moments through a zoom.

       X stays fractional on purpose - sub-pixel horizontal position is what makes a pan look
       continuous, and snapping it brings back the choppy-squares drag. */
    /* On the DEVICE grid, and the separator is ONE DEVICE PIXEL rather than one CSS pixel. At a
       2x backing store a one-CSS-pixel margin is a two-pixel gutter, which is what turned a
       ladder of cells into a stack of separate lozenges; a single device pixel reads as a rule
       between rows, which is what it is. */
    const ry = snapTo(yTop, dpr);
    const rowH = Math.max(px, snapTo(yBot, dpr) - ry);
    const gap = margin && rowH >= 4 * px ? px : 0;
    const rh = Math.max(px, rowH - gap);
    const paint = (color, weight) => dimmed(color, (weight ?? 1) * dim);

    switch (mode) {
      /* Two-sided: bid grows LEFT from the centre, ask grows right, both against the same basis -
         the manual's "divides the volume profile into two columns where one shows the amount of
         bids and the other the asks". One basis for both sides is what makes the split readable:
         the two halves of a level together span what that level would have spanned as a volume
         profile, so a lopsided level is visibly lopsided instead of two bars scaled
         independently to look alike. */
      case 'Bid-Ask Profile': {
        /* Scaled against the FULL width, not the half. The busiest level's two bars together span
           the whole slot - which is what "divides the volume profile into two columns" means, and
           what makes the split readable: an even level meets the middle of each half, a one-sided
           one runs one bar out to the edge with nothing opposite it. Scaling each side against
           the half width instead quartered every bar and gave the row of stubs. */
        /* Lengths ROUND to whole pixels. A bar computed at six tenths of a pixel is drawn by the
           canvas as an antialiased sliver, and a ladder of those is a column of grey specks down
           the middle of every bar - which is most of what made the two-column modes look like a
           rendering fault. A level either gets a pixel of bar or it gets none. */
        /* THE LENGTH IS THE READING in a profile-shaped cell - the whole point of these modes is
           that the bar's reach encodes the volume - and it was the one dimension rounded to a
           whole CSS pixel while the rows above it were snapped to the device. On a scaled display
           that puts a soft edge on exactly the end the eye measures. */
        const bw = snapTo(Math.min(half, (c.bidVol / B.len) * w), dpr);
        const aw = snapTo(Math.min(half, (c.askVol / B.len) * w), dpr);
        if (bw >= 1) {
          ctx.fillStyle = paint(PALETTE.sell, 0.8);
          ctx.fillRect(x + half - bw, ry, bw, rh);
        }
        if (aw >= 1) {
          ctx.fillStyle = paint(PALETTE.buy, 0.8);
          ctx.fillRect(x + half, ry, aw, rh);
        }
        break;
      }
      /* one-sided horizontal histograms */
      case 'Volume Profile': {
        /* THE LENGTH IS THE READING in a profile-shaped cell - the whole point of these modes is
           that the bar's reach encodes the volume - and it was the one dimension rounded to a
           whole CSS pixel while the rows above it were snapped to the device. On a scaled display
           that puts a soft edge on exactly the end the eye measures. */
        const bw = snapTo(Math.min(w, (vol / B.len) * w), dpr);
        if (bw < 1) break;
        ctx.fillStyle = paint(filtered(c, c.delta >= 0 ? PALETTE.buy : PALETTE.sell), 0.72);
        ctx.fillRect(x, ry, bw, rh);
        break;
      }
      case 'Delta Profile': {
        /* THE LENGTH IS THE READING in a profile-shaped cell - the whole point of these modes is
           that the bar's reach encodes the volume - and it was the one dimension rounded to a
           whole CSS pixel while the rows above it were snapped to the device. On a scaled display
           that puts a soft edge on exactly the end the eye measures. */
        const bw = snapTo(Math.min(w, (Math.abs(c.delta) / B.delta) * w), dpr);
        if (bw < 1) break;
        ctx.fillStyle = paint(filtered(c, c.delta >= 0 ? PALETTE.buy : PALETTE.sell), 0.78);
        ctx.fillRect(x, ry, bw, rh);
        break;
      }
      /* Full-width shaded cells.
       *
       * The recipe is the reference's own, documented in its manual: the cell colour runs from
       * the chart's own ground at low volume toward the base colour at high, at FULL opacity -
       * colour carries the weight. Every traded level paints a visible, countable rung. The alpha
       * path survives behind the "Fade to opacity" switch for anyone who prefers tinted shadows. */
      case 'Volume Cluster':
      case 'Delta Cluster': {
        /* THE FAR VIEW IS SOLID (21u: narrow slots; 21w: short rows). The heat ramp reads as grey
         * weather from a distance: the pale low end swallows quiet levels, so the footprint only
         * appears once a bar is wide enough to read as numbers - which is the "I have to zoom in
         * a lot to start seeing ticks" report. The reference stays legible from across the room
         * because its distant footprint is a SOLID bar: green where asks won the level, red where
         * bids did. Below six pixels a slot cannot carry a ramp or a number anyway - and below
         * four device pixels a ROW cannot carry a ramp either (21w: this is the side-by-side-with-
         * Exo distance), so the ramp steps aside for the sign on either count. The filters still
         * win (they re-colour, they do not hide), and the wider, taller view keeps the ramp and
         * its numbers untouched. */
        if ((w < NARROW_PX || rowH < farRow) && mode === 'Delta Cluster') {
          const d = typeof c.delta === 'number' ? c.delta : c.askVol - c.bidVol;
          ctx.fillStyle = paint(filtered(c, d >= 0 ? PALETTE.buy : PALETTE.sell), 1);
          ctx.fillRect(x, ry, w, rh);
          break;
        }
        const gnd = cellGround(mode, c, vol, basis, cfg, null);
        ctx.fillStyle = paint(filtered(c, gnd.color), gnd.alpha);
        ctx.fillRect(x, ry, w, rh);
        break;
      }
      /* NATIVE: every level is a drawn CELL - a heat fill inside a hairline border.
       *
       * The identity this belongs to is a desk instrument, not a web page: the cell is the unit,
       * the border is what makes a column of levels read as a ladder you can count rather than a
       * gradient you squint at, and colour is spent only where it carries a value. */
      case 'Boxed Cluster': {
        const bx = Math.round(x);
        const bw2 = Math.max(1, Math.round(x + w) - bx);
        ctx.fillStyle = paint(filtered(c, cellGround(mode, c, vol, basis, cfg, null).color), 1);
        ctx.fillRect(bx, ry, bw2, rh);

        /* The hairline separates levels. Drawn in the CHART background rather than a grey rule,
           so it reads as space between cells instead of as a table someone laid over the data.
           At a half-pixel offset, which for a one-pixel stroke is the only position that gives
           one crisp line rather than a two-pixel smear. */
        /* And WIDE enough. A one-pixel rim around a three-pixel cell is the cell: the column
           turns into a grey grid with a hint of colour trapped inside it, which is the opposite
           of what a zoomed-out cluster is for. */
        if (rh >= 3 && bw2 >= 5) {
          /* Mixed toward the CELL, not the chart: the rim has to separate this cell from the one
             above it whatever colour the fill came out, and a rim mixed toward the ground
             disappears into exactly the saturated cells worth counting. */
          const fill = ctx.fillStyle;
          ctx.strokeStyle = dimmed(cfg.boxBorderColor || PALETTE.inkFaint,
            ((cfg.boxBorderOpacity ?? 70) / 100) * dim, fill);
          ctx.lineWidth = 1;
          ctx.strokeRect(bx + 0.5, ry + 0.5, bw2 - 1, rh - 1);
        }
        break;
      }

      /* CLUSTER, not profile: the cell is filled and its INTENSITY encodes the side's volume.
       * The manual defines Delta Ladder as "delta clusters displayed in two columns", against
       * Delta Ladder Profile's "delta displayed in two column horizontal bars" - so this one is
       * a background the numbers stay legible on, and length encoding belongs to the profile
       * below, which keeps it. */
      case 'Delta Ladder':
      case 'Delta-Ladder Cluster': {
        /* Two halves on the SAME lattice, meeting at one rounded centre line. They used to be
           inset by a pixel each, which left a two-pixel trench down the middle of every row and
           another around every cell: the two columns floated rather than reading as one row of
           one table, and at small row heights the insets ate the row. The split is a single
           background pixel now, and only where there is height to spare. */
        /* The three boundaries of a two-column cell, on the DEVICE grid rather than the CSS one.
           They are what makes the pair read as one row of one table, and a third of a pixel of
           drift in any of them puts a soft seam where the split is meant to be exact. */
        const lx = snapTo(x, dpr);
        const mx = snapTo(x + half, dpr);
        const rx = snapTo(x + w, dpr);
        const gb = cellGround(mode, c, vol, basis, cfg, 'bid');
        ctx.fillStyle = paint(gb.color, gb.alpha);
        ctx.fillRect(lx, ry, Math.max(px, mx - lx - (rh >= 4 * px ? px : 0)), rh);
        const ga = cellGround(mode, c, vol, basis, cfg, 'ask');
        ctx.fillStyle = paint(ga.color, ga.alpha);
        ctx.fillRect(mx, ry, Math.max(px, rx - mx), rh);
        break;
      }
      /* TWO columns of horizontal bars, one per side, each scaled by its own side's volume - the
       * manual's "delta displayed in two column horizontal bars". Bid grows left from the centre
       * split, ask grows right, on the bare ground.
       *
       * Scaling both sides against the largest SIDE in the bar is what separates this from
       * Bid-Ask Profile above, which scales against the largest LEVEL: here a bar whose volume
       * is one-sided still fills its half, so the mode answers "how did each side develop up the
       * ladder" rather than "how was this level split". */
      case 'Delta Ladder Profile':
      case 'Delta-Ladder Profile': {
        /* THE LENGTH IS THE READING in a profile-shaped cell - the whole point of these modes is
           that the bar's reach encodes the volume - and it was the one dimension rounded to a
           whole CSS pixel while the rows above it were snapped to the device. On a scaled display
           that puts a soft edge on exactly the end the eye measures. */
        const bLen = snapTo(Math.min(half, (c.bidVol / B.side) * half), dpr);
        const aLen = snapTo(Math.min(half, (c.askVol / B.side) * half), dpr);
        if (bLen >= 1) {
          ctx.fillStyle = paint(PALETTE.sell, 0.85);
          ctx.fillRect(x + half - bLen, ry, bLen, rh);
        }
        if (aLen >= 1) {
          ctx.fillStyle = paint(PALETTE.buy, 0.85);
          ctx.fillRect(x + half, ry, aLen, rh);
        }
        break;
      }
      default:
        break;
    }
  }
  ctx.globalAlpha = 1;
}

/** True when the cluster mode paints from the left edge rather than from the centre. */
export function isOneSided(mode) {
  return mode === 'Volume Profile' || mode === 'Delta Profile' || mode === 'Volume Cluster';
}

/* ------------------------------------------------------------------- text */

/** True when any rect in `rects` lands on the GLYPHS that would be printed in the band given.
 *
 *  Not on the cell - on the band the digits actually occupy. A cell is much wider than its
 *  number, and testing the cell suppressed readings a bar was nowhere near: a profile reaching
 *  sixty pixels into a hundred-and-fifty-pixel cell still leaves a centred four-glyph number
 *  completely clear, and blanking it is the same fault as printing half of it, from the other
 *  side. The band is passed in by the caller, which is the only place that knows where the text
 *  for that mode sits.
 *
 *  It lives here rather than beside the profile that produces the rects: this file is the bottom
 *  of the import graph and the profile already reads from it, so the other direction would be a
 *  cycle. The shape is plain geometry either way.
 */
export function frvpCovers(rects, bx0, bx1, y0, y1) {
  if (!rects || !rects.length) return false;
  const cy = (y0 + y1) / 2;
  for (const r of rects) {
    if (cy < r.y0 || cy > r.y1) continue;
    if (bx1 >= r.x0 && bx0 <= r.x1) return true;
  }
  return false;
}

export function drawClusterText(ctx, bar, geom, cfg, marks, basis) {
  /* The cluster page can override the text colour outright. Without it the numbers inherit the
     imbalance colours, which is right until someone wants the figures readable on every cell. */
  const textOverride = cfg.overrideTextColor ? cfg.clusterTextColor : null;
  if (cfg.textMode === 'None') return 0;
  /* Modes whose cells cellGround() can describe get per-cell CONTRAST ink: dark digits on the
     pale washes, light digits on the dark and saturated ends - the reference's black-on-cream.
     Side colour returns only where the cell is unpainted and colour is the only carrier. When no
     basis reaches here (older harnesses), the neutral ink stands. */
  const grounded = basis != null && cfg.clusterMode !== 'Void';
  const { yOf, tick, cellH } = geom;
  const dprT = deviceRatio(geom);
  const x = geom.crisp === false ? geom.x : snapTo(geom.x, dprT);
  const w = geom.crisp === false ? geom.w : Math.max(1 / dprT, snapTo(geom.x + geom.w, dprT) - x);
  /* A glyph rastered at a fractional x is resampled across two columns of pixels, which is the
     softness that survives every other sharpening. The anchor lands on the device grid whenever
     the view is still. */
  const atX = (v) => (geom.crisp === false ? v : snapTo(v, dprT));
  if (cellH < (cfg.minClusterHeightForText ?? 7)) return 0;
  /* The SAME bases the fill pass used. A profile mode's ink depends on whether that side's bar
     reached under its digits, and that is a fraction of a basis - so the two passes have to be
     reading one number. */
  const B = grounded ? clusterBases(bar, cfg, basis) : null;
  const M = cfg.clusterMode;
  const inkBasis = M === 'Bid-Ask Profile' || M === 'Volume Profile' ? (B && B.len)
    : M === 'Delta Profile' ? (B && B.delta)
      : M === 'Delta Ladder Profile' || M === 'Delta-Ladder Profile' ? (B && B.side)
        : (B && B.shade);

  /* ONE ink decision for the whole pass.
   *
   * A number is legible because of what is UNDER it, and the modes differ only in what that is:
   * a heat cell, a length-encoded bar that may or may not have reached this row, or bare chart.
   * So the ground is resolved for the cell that was actually painted, and the mode's own fallback
   * stands only where nothing was. Three copies of this decision is how a mode ends up printing
   * green digits on a green bar. */
  const inkAt = (c, vol, side, dim, bare) => {
    if (textOverride) return textOverride;
    if (!grounded) return bare;
    const g = groundOf(M, c, vol, inkBasis, cfg, side, dim);
    return g ? inkFor(g) : bare;
  };

  const dpr = dprT;
  const px = 1 / dpr;
  const twoSided = cfg.textMode === 'Bid-Ask' || cfg.textMode === 'Imbalance';
  /* P1#3, THE TEXT AXIS IS THE BAR'S BASE. The ladder and profile modes grow every bar from a
     shared edge - the centre split for the two-sided ladders, the slot's left edge for the
     one-sided profiles - so that edge, not the middle of the slot, is the only constant vertical
     axis the column has. Their delta figures seat THERE with a fixed 8px inset; the full-width
     cluster cells keep their centred digits. */
  const ladderBase = M === 'Delta Ladder Profile' || M === 'Delta-Ladder Profile'
    || M === 'Delta Ladder' || M === 'Delta-Ladder Cluster' || M === 'Bid-Ask Profile';
  const profileBase = M === 'Volume Profile' || M === 'Delta Profile';

  /* Tighter formatter for narrow cells: 1.07M -> 1.1M, 35.4k -> 35k. Blank cells lose the
   * footprint entirely, so compact first and skip only as a last resort.
   *
   * Declared HERE, above the font size, because the size is now budgeted from the widest value
   * this bar will actually print - which cannot be known without the formatter that prints it. */
  const compact = (n) => {
    const a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 9.95e6 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (a >= 1e3) return Math.round(n / 1e3) + 'k';
    if (a >= 100 || n === 0) return String(Math.round(n));
    /* One significant figure fewer than short(), which is what "tighter" means here - and NEVER a
       zero standing in for something that traded. A cell whose value cannot be told at this width
       goes blank, because blank reads as "zoom in" and "0" reads as "nothing happened". */
    const dp = a >= 10 ? 0 : a >= 1 ? 1 : a >= 0.1 ? 2 : a >= 0.01 ? 3 : a >= 0.001 ? 4 : 5;
    const s = trim(n.toFixed(dp));
    return parseFloat(s) === 0 ? '' : s;
  };
  // short() output back to a number for re-compacting
  const parseNum = (txt) => {
    const m = /^([+-]?[\d.,]+)([kMB]?)$/.exec(txt);
    if (!m) return 0;
    const v = parseFloat(m[1].replace(/,/g, ''));
    return m[2] === 'B' ? v * 1e9 : m[2] === 'M' ? v * 1e6 : m[2] === 'k' ? v * 1e3 : v;
  };

  /* The font follows the ROW and the COLUMN, not the row alone - Sierra documents exactly this
   * ("Automatic with Minimum/Maximum Limits... varies font based on bar spacing"), and it is why
   * the reference shows tiny legible digits several zoom levels before ours showed anything: as
   * the bars narrow, the digits shrink to fit, down to a floor, and only BELOW the floor do they
   * hide. Height cap: rows must hold their glyphs. Width cap: a half-column carries about four
   * and a half glyphs ('888k'), a full cell about five and a half. */
  /* BUDGET FOR THE STRING THIS BAR WILL ACTUALLY PRINT, not for the longest one it could.
   *
   * "four and a half glyphs, five and a half" is the worst case - '1.07M' - and it was charged to
   * every bar on the pane whatever was in it. A bar whose levels all read '12k' was sized as
   * though each said '1.07M', so the font came out two points smaller than it needed to be and,
   * at the narrow end, the whole bar fell under the floor and printed nothing. That is the "I can
   * see the colours but not the numbers" report: the numbers were never too wide, the ESTIMATE
   * was.
   *
   * So the widest value in this bar is measured, in the compact form every cell can fall back to,
   * and the column is budgeted for that. Nothing is faked - a cell still prints its full figure
   * when it fits and its compact one when it does not - and a bar of small numbers now keeps its
   * digits several zoom steps further out than a bar of large ones, which is correct: it has less
   * to say and needs less room to say it. */
  /* THE SIGN IS GONE, not squeezed: delta dropped its '+' everywhere (P1#4) - colour carries the
   * side on every mode this renderer paints, and the minus keeps its sign - so the font budget
   * below is measured on the figure alone and the old drop-the-sign retry has nothing left to
   * trade. */
  /* BUDGETED FOR THE HONEST STRING, not the abbreviated one.
   *
   * short() is the figure this chart means to print - "5.3k". compact() is the last resort for a
   * cell too narrow to hold it - "5k" - and it is a real loss: a digit of resolution, and a
   * number that is no longer the number. Budgeting the FONT from the compact form sized every
   * digit as large as the abbreviation would allow and then abbreviated everything that did not
   * fit, which is how a ladder came to read "+5k -5k +5k" where the values were 5,340 and 5,090
   * and 4,970. Bigger digits saying less.
   *
   * So the font is chosen so the honest string fits. Compaction goes back to being the exception
   * it was written as - a cell here and there, not the whole pane. */
  const widestOf = (withSign) => {
    let n = 1;
    for (const c of bar.cells) {
      if (twoSided) {
        if (c.bidVol) n = Math.max(n, short(c.bidVol).length);
        if (c.askVol) n = Math.max(n, short(c.askVol).length);
      } else if (cfg.textMode === 'Delta') {
        /* The reference's delta cluster prints the PAIR - dominant volume + the other side - so
           on the filled cluster cells the budget is the combined string, gap glyph included,
           not the lone delta. The ladders and profiles keep the single signed figure. */
        if (cfg.clusterMode === 'Delta Cluster' || cfg.clusterMode === 'Volume Cluster'
          || cfg.clusterMode === 'Boxed Cluster') {
          const big = Math.max(c.bidVol, c.askVol);
          const small = Math.min(c.bidVol, c.askVol);
          if (big) n = Math.max(n, short(big).length + (small ? short(small).length + 1 : 0));
        } else if (c.delta) {
          n = Math.max(n, short(Math.abs(c.delta)).length + (withSign ? 1 : 0));
        }
      } else {
        const v = c.bidVol + c.askVol;
        if (v) n = Math.max(n, short(v).length);
      }
    }
    return n;
  };
  let widest = widestOf(false);
  /* 20c, PHONE: budget from the COMPACT form. The rule above - "the font is chosen so the honest
     string fits" - is the desktop rule; on a phone it priced the numbers out of every bar under
     ~thirty pixels, which is the whole zoom range he actually reads at ("I keep zooming in but
     then I'm only viewing a small part of the price action"). Budgeting one glyph less lets the
     font clear its floor at fifteen-pixel bars; the cells whose honest string no longer fits
     print compact() - the abbreviation this formatter was built for - and a number that says
     "35k" beats no number at all. Desktop keeps the honest-string budget. */
  if (cfg.compactFirst && widest > 2) widest -= 1;
  /* THE MARGIN IS A SHARE OF THE BAR, not six pixels of it.
   *
   * Six pixels is right on a forty-pixel bar and absurd on a fourteen-pixel one, where it is
   * nearly half the column given away before a digit is measured. That fixed number is the last
   * thing standing between "I can see the colours" and "I can see the numbers": at the widths a
   * zoomed-out chart actually runs at, the figures fit and the PADDING did not.
   *
   * Two pixels is the floor - a digit still needs to not touch its neighbour - and the share
   * keeps the generous margin on the wide bars where there is room to be generous. */
  const padFull = Math.min(6, Math.max(2, w * 0.14));
  const padHalf = Math.min(3, Math.max(1, w * 0.07));
  const gutterEst = cfg.noCenterGutter ? 3 : slimBodyW(w, cfg.directionCandleWidth) / 2 + 3;
  const widthBudget = twoSided
    ? (w / 2 - gutterEst - padHalf) / (widest * 0.62)
    : (w - padFull) / (widest * 0.62);
  /* The floor is a SETTING, because how small a digit may get before it stops being a digit
     depends on the screen it is on: five pixels on a retina panel is ten device pixels and
     perfectly sharp, and on a 1x monitor it is five and marginal. */
  const floor = Math.max(4, Math.min(10, cfg.clusterMinFontSize ?? 5));
  /* FLOOR, not round. The width budget is a promise - at this size the widest value in the bar
     fits - and rounding a budget of 5.55 up to 6 breaks it by nine per cent, which is exactly one
     glyph on a four-glyph number. That is how a ladder came to print its short values and blank
     its long ones in the same bar: the font was a size larger than the arithmetic that chose it.
     A pixel of type is a cheap thing to give up for "if one cell prints, all of them do". */
  const sizeFor = (budget) => Math.floor(Math.min(
    cfg.clusterMaxFontSize ?? 11,
    Math.max(floor, Math.floor(cellH * 0.74)),
    budget,
  ));
  let size = sizeFor(widthBudget);
  /* The old sign-retry is gone with the '+' itself (P1#4): the budget above is measured on the
     bare figure, which is now the only string a delta cell can print. */
  if (size < floor) return 0; // below the floor a digit is a smudge, not a number
  ctx.font = `${size}px ${fontStack(cfg.font)}`;
  ctx.textBaseline = 'middle';
  /* FULL STRENGTH. Ninety-five per cent was a hair of softness applied to every digit on the
     pane - not enough to read as transparency, exactly enough to stop a glyph landing on the
     pixels it was hinted for. The ink is already chosen for contrast against its own cell; if a
     number needs to be quieter than that, the answer is a quieter colour, not a veil. */
  ctx.globalAlpha = 1;
  // a number that does not fit its half-cell bleeds into the neighbour bar and turns the whole
  // chart into soup - skip it instead. ~0.62em per glyph for the monospace stack.
  const charW = size * 0.62;
  /* The centre GUTTER: wide enough for the candle body plus a margin, so the two columns sit
     either side of it instead of underneath it. */
  /* In the split-slot layout the candle stands in its own left gutter, so the middle of the
     cluster needs no clearance for it - the pair of columns closes up around a thin split. */
  const gutter = cfg.noCenterGutter ? 3 : slimBodyW(w, cfg.directionCandleWidth) / 2 + 3;
  const fitsHalf = (txt) => txt.length * charW <= w / 2 - gutter - padHalf;
  const fitsFull = (txt) => txt.length * charW <= w - padFull;
  /* A PRINTED NUMBER IS THE REAL NUMBER, or there is no number.
   *
   * There used to be a second pass here that abbreviated anything too wide - 5,340 printed as
   * "5k" - and it is the "it shows plus five, it doesn't show the whole number" report. Worse
   * than the lost digit was what it did to a LADDER: three levels holding 5,340, 5,090 and 4,970
   * all printed "5k", so a column whose whole job is to show how the volume differs between
   * levels showed three identical figures. A number that is not the number reads as a broken
   * feed, which is exactly the "looks glitching, looks AI generated" verdict.
   *
   * It cannot blank a cell either, and that matters as much: the font above is budgeted from the
   * WIDEST value in this bar, so if any cell prints, all of them do. Per-cell blanking is the
   * other half of the same report - "it shows partial numbers, all the rest are blank" - and a
   * strip with holes in it reads as damage rather than as zoom. Either a bar carries its figures
   * or it carries none, and the second is a state a footprint has always had. */
  const fitText = (txt, fits) => (fits(txt) ? txt : null);
  /* Counted, not inferred: every fillText below goes through one of the cases and each bumps
     this, so the caller can ask "did any number draw" instead of re-deriving whether one could. */
  let drawn = 0;

  /* THE CELLS A FIXED-RANGE PROFILE IS SITTING ON DO NOT PRINT THEIR NUMBER.
   *
   * That profile is opaque and drawn in front - on this chart it has to be, because behind an
   * opaque cluster grid it cannot be seen at all - so its bars land across these digits. Half a
   * digit is the state this file already refuses elsewhere: "a half-printed number reads as
   * damage, an absent one reads as zoom". The mask is per ROW at each row's own length, so a
   * short bar at the top of a profile suppresses nothing, and the whole test is skipped on the
   * ordinary chart that has no profile on it. */
  const mask = cfg.frvpMask;
  /* One rejection for the whole bar before any cell is measured: a profile covers a handful of
     columns and this pass runs over every one on screen. */
  let maskHere = null;
  if (mask && mask.length) {
    for (const r of mask) {
      if (r.x1 < x || r.x0 > x + w) continue;
      (maskHere || (maskHere = [])).push(r);
    }
  }

  for (let i = 0; i < bar.cells.length; i++) {
    const c = bar.cells[i];
    const yTop = yOf(c.price + tick);
    const yBot = yOf(c.price);
    const h = Math.max(1, yBot - yTop);
    if (yBot < geom.clipTop || yTop > geom.clipBottom) continue;
    /* THE BAND THE DIGITS WILL OCCUPY, not the cell.
       short() tops out around five glyphs ("1.07M"), and the two-sided modes hug the centre
       gutter with one number on each side of it. Estimating from the glyph width the pass has
       already computed is a pixel or two out at worst, and being a pixel out here costs nothing:
       the answer either way is a number that is fully drawn or fully absent. */
    if (maskHere) {
      const half = Math.min(5 * charW, w - padFull) / 2;
      const covered = twoSided
        ? frvpCovers(maskHere, x + w / 2 - gutter - half * 2, x + w / 2 - gutter, yTop, yBot)
          || frvpCovers(maskHere, x + w / 2 + gutter, x + w / 2 + gutter + half * 2, yTop, yBot)
        : frvpCovers(maskHere, x + w / 2 - half, x + w / 2 + half, yTop, yBot);
      if (covered) continue;
    }
    /* The SAME integer lattice the fill pass uses, so a digit is centred in the cell that was
       actually painted rather than in the fractional one it was computed from. Half a pixel out
       is enough to make a column of numbers look like it is drifting against its own rows. */
    const ry = snapTo(yTop, dpr);
    const rh = Math.max(px, snapTo(yBot, dpr) - ry);
    /* The baseline lands on the device grid too. Half a device pixel is the difference between a
       digit that is drawn and a digit that is resampled, and a column of resampled digits is the
       whole "it looks soft" report. */
    const baseline = snapTo(ry + rh / 2, dpr);
    /* The value-area dim reaches the INK too. Resolving the ink against the undimmed colour was
       giving black digits on cells that had been dimmed most of the way to a dark ground. */
    const inVa = !cfg.showVa || !geom.va || (c.price <= geom.va.high && c.price >= geom.va.low);
    const dim = inVa ? 1 : (cfg.outsideVaOpacity ?? 100) / 100;

    switch (cfg.textMode) {
      case 'Volume': {
        const total = c.bidVol + c.askVol;
        if (!total && cfg.hideZeroCells !== false) break;
        const txt = fitText(short(total), fitsFull);
        if (!txt) break;
        /* Neutral, deliberately: total volume at a price has no side, and colouring it green or
           red would be inventing a direction the number does not carry. On a painted cell the
           neutral is whichever ink survives that cell's ground. */
        ctx.fillStyle = inkAt(c, total, null, dim, PALETTE.ink);
        ctx.textAlign = 'center';
        ctx.fillText(txt, atX(x + w / 2), baseline);
        drawn++;
        break;
      }
      case 'Delta': {
        const total = c.bidVol + c.askVol;
        if (!total && cfg.hideZeroCells !== false) break;
        /* On a FILLED cell the fill already carries the side, and green digits on a green cell
           is the "cannot read the values" report verbatim. There the number takes the contrast
           ink for the cell it sits on - the reference's black-on-cream. Side colour returns on
           the modes that leave the cell unpainted, where it is the only carrier. */
        const filledCell = cfg.clusterMode === 'Delta Cluster'
          || cfg.clusterMode === 'Volume Cluster'
          || cfg.clusterMode === 'Boxed Cluster';
        /* EXO'S DELTA CLUSTER PRINTS THE PAIR - owner, 2026-10-01, row for row against the
           reference: "they show in the center of the tick $221K and then a little bit to the
           right of that, still in the center of the tick, $7.6K. And the tick is red. Which
           means there was more selling. Delta sell. $221K is more than 7.6k. But they're still
           on the same $1 tick. Ours only says $221K. No 7.6K to the right side of that."
           So on the filled cluster cells the DOMINANT side's volume keeps the centre where the
           single figure sat, and the OTHER side's figure seats a gap right of it on the same
           baseline - both unsigned, because the cell's colour already says which side won. An
           equal-volume cell prints the pair too: two equal figures IS that cell's reading. The
           ladders and the profiles keep their one signed delta below - a ladder's job is
           magnitude down a column, and its owner pinned that voice. */
        if (filledCell) {
          const big = Math.max(c.bidVol, c.askVol);
          const small = Math.min(c.bidVol, c.askVol);
          const bigTxt = fitText(short(big), fitsFull);
          if (!bigTxt) break;
          /* P1#4: no more '+' - colour already carries the side, the minus keeps its sign. */
          ctx.fillStyle = inkAt(c, total, null, dim, PALETTE.ink);
          ctx.textAlign = 'center';
          ctx.fillText(bigTxt, atX(x + w / 2), baseline);
          drawn++;
          const smallTxt = small ? fitText(short(small), fitsFull) : '';
          if (smallTxt) {
            const wBig = ctx.measureText(bigTxt).width;
            /* The small figure exists to be read BESIDE the big one; when the pair no longer
               fits the cell, the dominant figure alone is the honest fallback - the cell's
               colour still says which side won. */
            if (smallTxt.length * charW <= w - padFull - wBig / 2 - 6) {
              ctx.textAlign = 'left';
              ctx.fillText(smallTxt, atX(x + w / 2 + wBig / 2 + 6), baseline);
              drawn++;
            }
          }
          break;
        }
        const raw = fitText(short(Math.abs(c.delta)), fitsFull);
        if (!raw) break;
        /* P1#4: no more '+' - colour already carries the side, the minus keeps its sign, and a
           quarter of the column of ink goes back to the figure. */
        const sign = c.delta < 0 ? '-' : '';
        ctx.fillStyle = inkAt(c, total, null, dim,
          c.delta >= 0 ? PALETTE.buyHi : PALETTE.sellHi);
        /* P1#3: seat the figure at the bar's base - split +/- 8px on the ladders, left edge + 8px
           on the profiles - so the eye gets one constant vertical axis and magnitude scans down
           the column. A cell's bar covers its own base whenever it drew at all (the profiles do
           not paint below their reach floor), so the ink choice above already matches the ground
           under the digits in both states. */
        if (ladderBase) {
          const halfX = geom.crisp === false ? w / 2 : snapTo(w / 2, dpr);
          if (c.delta >= 0) {
            ctx.textAlign = 'left';
            ctx.fillText(sign + raw, atX(x + halfX + 8), baseline);
          } else {
            ctx.textAlign = 'right';
            ctx.fillText(sign + raw, atX(x + halfX - 8), baseline);
          }
          drawn++;
          break;
        }
        if (profileBase) {
          ctx.textAlign = 'left';
          ctx.fillText(sign + raw, atX(x + 8), baseline);
          drawn++;
          break;
        }
        ctx.textAlign = 'center';
        ctx.fillText(sign + raw, atX(x + w / 2), baseline);
        drawn++;
        break;
      }
      case 'Bid-Ask':
      case 'Imbalance': {
        const buyImb = marks && marks.buy.has(i);
        const sellImb = marks && marks.sell.has(i);
        if (cfg.textMode === 'Imbalance' && cfg.showImbalanceBoxes && (buyImb || sellImb)) {
          /* OPAQUE, per the manual's "black box". At 0.85 the candle stripe and the wick showed
             through and every crossed box read as a smear rather than as a mark. */
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#000';
          /* On the lattice, like the cells. A box computed from the fractional row sat a fraction
             of a pixel off the cell it marks, which at a four-pixel row is a visible shadow along
             one edge of every mark on the pane. */
          /* One DEVICE pixel of clearance under the box, not one CSS pixel - subtracting a CSS
             pixel from a snapped row height is what put its bottom edge back between pixels. */
          const bh = Math.max(px, rh - (rh >= 4 * px ? px : 0));
          /* The manual's "black box" behind an imbalanced side. It is an opaque plate under a
             NUMBER, so a soft edge on it is a soft edge right beside the digit it exists to make
             readable - both ends on the device grid. */
          if (sellImb) {
            const ia = snapTo(x, dpr);
            ctx.fillRect(ia, ry, Math.max(px, snapTo(x + w / 2 - gutter, dpr) - ia), bh);
          }
          if (buyImb) {
            const ib = snapTo(x + w / 2 + gutter, dpr);
            ctx.fillRect(ib, ry, Math.max(px, snapTo(x + w, dpr) - ib), bh);
          }
          ctx.globalAlpha = 1;
        }
        /* Each side decides for itself. A cell where only one side traded should print that
           side and leave the other blank - the blank IS the reading. Printing "0" beside it fills
           the column with digits that all say the same nothing, which is most of what makes a
           footprint look like noise. */
        const hideZero = cfg.hideZeroCells !== false;
        const bidTxt = (hideZero && !c.bidVol) ? '' : fitText(short(c.bidVol), fitsHalf);
        const askTxt = (hideZero && !c.askVol) ? '' : fitText(short(c.askVol), fitsHalf);
        // A value that does not FIT is different from one that is absent: if either side is too
        // wide, neither is drawn, because half a cell reads as a different number rather than as
        // truncation.
        if (bidTxt === null || askTxt === null) break;
        if (!bidTxt && !askTxt) break;
        /* The two numbers carry their SIDE in their colour on the modes that leave cells
         * unpainted: bid red, ask green - the whole reason a footprint splits the volume is so
         * the side reads at a glance, and there the glyph colour is the only carrier.
         *
         * On PAINTED cells the cell already carries the side, and side-coloured digits over
         * side-coloured fills is unreadable - so each half takes the contrast ink for whatever
         * ground it actually sits on (the delta's half-cell, the pale backing, or bare chart).
         *
         * Imbalanced sides keep the BRIGHT pair everywhere: they sit on the black imbalance box,
         * where the highlight colour is both readable and the mark itself. */
        const vol2 = c.bidVol + c.askVol;
        /* The bright imbalance pair belongs to the IMBALANCE text mode, where it sits on its
           opaque black box. In plain Bid-Ask it leaked bright red onto pale pink cells - the
           least readable pairing on the pane, on exactly the cells that matter. */
        const markImb = cfg.textMode === 'Imbalance' && cfg.showImbalanceBoxes;
        /* On BARE chart the glyph colour is the only carrier of the side, so it takes the
           highlight pair rather than the base one - the pair that moves away from whatever ground
           is set. The base green measured 3.00:1 on a white chart, which is the floor itself. */
        ctx.fillStyle = markImb && sellImb ? PALETTE.imbSell : inkAt(c, vol2, 'bid', dim, PALETTE.sellHi);
        ctx.textAlign = 'right';
        ctx.fillText(bidTxt, atX(x + w / 2 - gutter - 1), baseline);
        if (bidTxt) drawn++;
        ctx.fillStyle = markImb && buyImb ? PALETTE.imbBuy : inkAt(c, vol2, 'ask', dim, PALETTE.buyHi);
        ctx.textAlign = 'left';
        ctx.fillText(askTxt, atX(x + w / 2 + gutter + 1), baseline);
        if (askTxt) drawn++;
        /* The bid|ask DELIMITER, in the split-slot layout: the reference prints its pairs as
           "276 |28k", and Sierra's Numbers Bars offer the same 'x' / '|' separators - the tick
           at the split is what makes two columns read as one row of the same table. */
        if (cfg.noCenterGutter && (bidTxt || askTxt)) {
          const sp = crispStroke(x + w / 2, dpr, 1);
          const sx = sp.pos;
          ctx.strokeStyle = PALETTE.inkFaint;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = sp.width;
          ctx.beginPath();
          ctx.moveTo(sx, ry + 2);
          ctx.lineTo(sx, ry + rh - 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        break;
      }
      default:
        break;
    }
  }
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'alphabetic';
  /* HOW MANY NUMBERS ACTUALLY REACHED THE CANVAS.
   *
   * The status bar used to advise "cell numbers need ~25px bars, these are 14px - zoom in" from
   * its OWN copy of the width arithmetic, which meant the advice and the renderer disagreed the
   * moment either changed - and it was telling the owner to zoom in while the numbers were on the
   * screen in front of him. Advice about whether something drew has to come from the thing that
   * draws it. */
  return drawn;
}

/* ---------------------------------------------------------------- candles */

/* The width of the slim candle body, and therefore the width of the GUTTER the cluster text has
 * to leave for it.
 *
 * This existed twice by accident: drawCandle computed w * 0.18 for its body, and drawClusterText
 * left a fixed 4px either side of centre for the numbers. At a 200px bar that is a 36px body laid
 * straight through digits placed 8px apart - the candle drawn on top of the numbers, which is
 * every "the clusters are glitched" report. One function, called by both, cannot drift.
 */
/* THE MARK OVER A CLUSTER IS A FIXED, NARROW WIDTH - not a share of the bar.
 *
 * "It's weird with the candles and the delta cluster together... theirs looks so much different."
 * It is, and the reference tool's own settings say by how much: `directionCandleWidth` is 3 on
 * twenty-one of the owner's twenty-five tabs, and `directionCandleType` is OHLC. Three pixels,
 * constant, whatever the bar is doing.
 *
 * Ours was eighteen per cent of the slot capped at fourteen, so a sixty-pixel bar wore an eleven
 * pixel slab of solid buy-or-sell colour straight down the middle of its ladder - the loudest
 * object on the pane, sitting on the cells it is supposed to summarise, growing as you zoom in.
 * That is the composition ATAS describes avoiding too: the direction colour sits BESIDE the
 * clusters, not across them.
 *
 * A constant is also what makes a screen of bars read as one instrument: a mark whose size tracks
 * the zoom has no fixed meaning, and the eye reads the change as data.
 *
 * The proportional rule stays available through the setting, for anyone who wants the old look. */
export const slimBodyW = (w, px) => (px > 0 ? Math.min(px, Math.max(1, w - 2)) : Math.max(3, Math.min(14, w * 0.18)));

export function drawCandle(ctx, bar, geom, cfg) {
  let mode = cfg.candleMode;
  if (mode === 'None') return;

  const { x, w, yOf } = geom;
  const up = bar.close >= bar.open;
  const col = up ? PALETTE.candleUp : PALETTE.candleDown;
  const mono = PALETTE.inkDim;
  const bodyAlpha = clamp((cfg.candleBodyOpacity ?? 85) / 100, 0.05, 1);
  const borderW = Math.max(1, cfg.candleBorderWidth ?? 1);
  const yO = yOf(bar.open);
  const yC = yOf(bar.close);
  const yH = yOf(bar.high);
  const yL = yOf(bar.low);
  /* The candle's WIDTH has been snapped since the cell edges were sharpened and its HEIGHT never
     was, so a body was crisp down both sides and soft along the top and bottom - which on a chart
     made of candles is half of every mark on it. Both edges, so the height is a whole number of
     device pixels rather than a rounded one. */
  const bDpr = deviceRatio(geom);
  const bSnap = (v) => (geom.crisp === false ? v : snapTo(v, bDpr));
  const bodyTop = bSnap(Math.min(yO, yC));
  const bodyH = Math.max(1 / bDpr, bSnap(Math.max(yO, yC)) - bodyTop);
  const cx = Math.round(x + w / 2) + 0.5;
  const thin = cfg.directionCandleThick ? borderW + 1 : borderW;

  /* SLIM BODY: a narrow, SOLID column instead of the full cell width.
   *
   * This is how every footprint tool draws the candle once a cluster grid is on. The body cannot
   * span the cell - it would cover the cells, which is the data - but it must not become an
   * OUTLINE either: a hollow rectangle over a grid of numbers is the worst of both, it still
   * fences off the cells it sits on and it stops reading as a candle. A thin solid bar at the
   * centre leaves the columns either side of it clear and is unmistakably a candle.
   *
   * Applied to whichever mode is chosen rather than by swapping the mode, so the user's choice of
   * candle type still decides how it is drawn - only the width changes. */
  const slim = !!cfg.slimBody;
  /* In the split-slot layout the candle owns a LEFT gutter and never touches the cells, so it
     stands at the gutter's centre at full strength - the reference's own arrangement. */
  const inGutter = slim && (cfg.candleGutterW ?? 0) > 0;
  /* A BODY NEEDS A SLOT WIDER THAN THE BODY.
   *
   * The slim body has a three-pixel floor, because below that it is not a shape - and a
   * three-pixel floor inside a three-pixel slot is the whole slot. That is what made a
   * zoomed-out footprint look like plain candles even after the cells started drawing again:
   * the cluster was painted and then covered, bar for bar, by the mark that is supposed to
   * summarise it.
   *
   * Under that width the candle gives the column back and draws its range as a wick, which is
   * the same answer this file already gives on the no-cluster path below three pixels. The
   * user's candle type is not changed - it comes back the moment there is room to draw it. */
  const filledCells = cfg.clusterMode === 'Delta Cluster'
    || cfg.clusterMode === 'Volume Cluster'
    || cfg.clusterMode === 'Boxed Cluster'
    || cfg.clusterMode === 'Delta Ladder' || cfg.clusterMode === 'Delta-Ladder Cluster'
    || cfg.clusterMode === 'Delta Ladder Profile' || cfg.clusterMode === 'Delta-Ladder Profile';
  const starved = slim && !inGutter && w < NARROW_PX;
  if (starved) mode = 'HL';
  const cdpr = deviceRatio(geom);
  const cCrisp = geom.crisp !== false;
  const gcx = inGutter ? x + cfg.candleGutterW / 2 : cx;
  const bwRaw = slim ? (inGutter ? Math.max(3, Math.min(12, cfg.candleGutterW - 8)) : slimBodyW(w, cfg.directionCandleWidth)) : w;
  /* THE BODY IS A RECTANGLE, so both of its vertical edges belong on the device grid - otherwise
     the one solid shape on the pane is the one thing still drawn with a soft edge down each side.
     Quantised only while the view is still, for the same reason the cells are. */
  const bxRaw = slim ? gcx - bwRaw / 2 : x;
  const bx = cCrisp ? snapTo(bxRaw, cdpr) : bxRaw;
  const bw = cCrisp ? Math.max(1 / cdpr, snapTo(bxRaw + bwRaw, cdpr) - bx) : bwRaw;

  const wxRaw = inGutter ? gcx : cx;
  /* THE SAME RULE THE BODY FOLLOWS, for the same reason. Once the slot is too narrow for a body
     the wick is the only candle ink left, and it runs the full height of the bar straight down
     the middle of the cells - at full strength it is the loudest thing on a zoomed-out screen
     and the footprint reads as a candle chart with some shading behind it. Held back, the cells
     lead and the range is still there to be read. */
  const wickAlpha = starved && filledCells ? 0.55 : 1;
  const wick = (color) => {
    /* A one-pixel wick placed at a CSS half-pixel is crisp at 1x and 2x and smeared at every
       ratio between. Width and position both come off the device grid. */
    const st = crispStroke(wxRaw, cdpr, thin);
    ctx.strokeStyle = color;
    ctx.lineWidth = cCrisp ? st.width : thin;
    const wx = cCrisp ? st.pos : wxRaw;
    ctx.globalAlpha = wickAlpha;
    ctx.beginPath();
    ctx.moveTo(wx, yH);
    ctx.lineTo(wx, yL);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const wx = wxRaw;

  /* A slim body over FILLED cells goes translucent. The numbers live in the middle of the cell
     and the body strip runs straight through them; at full strength it erases the centre of
     every figure it crosses, which reads as a rendering bug rather than as a candle. Half
     strength keeps the candle readable as shape while the digits stay legible through it. */
  /* In its own gutter the candle touches no cells, so it draws at full strength - the reference's
     own look. Translucency is only for the centred body that runs through the digits. */
  const slimAlpha = slim && filledCells && !inGutter ? 0.45 : 1;

  switch (mode) {
    case 'Color Candle':
      wick(col);
      ctx.fillStyle = col;
      ctx.globalAlpha = bodyAlpha * slimAlpha;
      ctx.fillRect(bx, bodyTop, bw, bodyH);
      ctx.globalAlpha = 1;
      break;
    case 'Color Box':
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.2;
      /* The box spans the bar's HIGH to its LOW, and those two were the only coordinates in this
         switch still arriving unsnapped. */
      ctx.fillRect(bx, bSnap(yH), bw, Math.max(1 / bDpr, bSnap(yL) - bSnap(yH)));
      ctx.globalAlpha = 1;
      break;
    case 'Bordered Candle': {
      // the candle has to stay legible on top of a dense cluster grid, so the body gets a narrow
      // centred column rather than the full cell width, and the wick is drawn at full contrast
      const cwid = Math.max(3, Math.min(9, w * 0.13));
      wick(col);
      ctx.fillStyle = PALETTE.bg;
      ctx.globalAlpha = 0.28;
      /* Color Box: the one candle type that is nothing but a rectangle, so its edges are the
         whole mark. */
      ctx.fillRect(bSnap(cx - cwid / 2), bodyTop, bSnap(cx + cwid / 2) - bSnap(cx - cwid / 2), bodyH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = col;
      ctx.lineWidth = thin + 0.5;
      const obx = crispStroke(cx - cwid / 2, bDpr, 1);
      const obr = crispStroke(cx + cwid / 2, bDpr, 1);
      ctx.lineWidth = obx.width;
      ctx.strokeRect(obx.pos, bodyTop + obx.width / 2, Math.max(obx.width, obr.pos - obx.pos),
        Math.max(obx.width, bodyH - obx.width));
      break;
    }
    case 'Flat Candle':
      ctx.strokeStyle = col;
      ctx.lineWidth = thin;
      ctx.beginPath();
      ctx.moveTo(x, yC);
      ctx.lineTo(x + w, yC);
      ctx.stroke();
      break;
    case 'Mono Candle':
      wick(mono);
      ctx.strokeStyle = mono;
      ctx.lineWidth = thin;
      ctx.strokeRect(bx + 0.5, bodyTop + 0.5, bw - 1, bodyH - 1);
      break;
    case 'Mono Box':
      ctx.strokeStyle = mono;
      ctx.lineWidth = thin;
      ctx.strokeRect(bx + 0.5, yH + 0.5, bw - 1, yL - yH - 1);
      break;
    case 'OHCL':
      wick(col);
      ctx.strokeStyle = col;
      ctx.lineWidth = thin;
      ctx.beginPath();
      ctx.moveTo(x, yO);
      ctx.lineTo(cx, yO);
      ctx.moveTo(cx, yC);
      ctx.lineTo(x + w, yC);
      ctx.stroke();
      break;
    case 'OC':
      ctx.strokeStyle = col;
      ctx.lineWidth = thin;
      ctx.beginPath();
      ctx.moveTo(x, yO);
      ctx.lineTo(cx, yO);
      ctx.moveTo(cx, yC);
      ctx.lineTo(x + w, yC);
      ctx.stroke();
      break;
    case 'HL':
      wick(col);
      break;
    case 'Embed': {
      // Manual: with a one-sided cluster the candle sits on the LEFT as an OC; with a two-sided
      // cluster it is drawn centred as a full OHLC.
      if (isOneSided(cfg.clusterMode)) {
        ctx.strokeStyle = col;
        ctx.lineWidth = thin;
        const ex = x + Math.min(10, w * 0.18);
        ctx.beginPath();
        ctx.moveTo(x, yO);
        ctx.lineTo(ex, yO);
        ctx.moveTo(ex, yC);
        ctx.lineTo(x + Math.min(20, w * 0.34), yC);
        ctx.stroke();
      } else {
        wick(col);
        ctx.strokeStyle = col;
        ctx.lineWidth = thin;
        ctx.strokeRect(cx - Math.min(9, w * 0.16), bodyTop + 0.5, Math.min(18, w * 0.32), bodyH - 1);
      }
      break;
    }
    case 'Exo Candle':
    default:
      wick(col);
      ctx.fillStyle = col;
      ctx.globalAlpha = up ? 0.28 : 0.34;
      ctx.fillRect(x, bodyTop, w, bodyH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = col;
      ctx.lineWidth = thin;
      ctx.strokeRect(x + 0.5, bodyTop + 0.5, w - 1, bodyH - 1);
      break;
  }
}

/* ------------------------------------------------------------------- POC */

/** VAH / VAL edges for a single bar, drawn as short rules across the bar. */
export function drawVaLines(ctx, geom, cfg) {
  if (!cfg.vaLines || !geom.va) return;
  const { x, w, yOf, tick } = geom;
  ctx.strokeStyle = PALETTE.inkDim;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  for (const p of [geom.va.high + tick, geom.va.low]) {
    const y = Math.round(yOf(p)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/**
 * Naked POCs: a bar POC that price has not traded back through since. Scans forward only, with a
 * lookForward cutoff so this stays linear rather than quadratic over a long window.
 */
export function nakedPocs(bars, lookBack, lookForward) {
  const out = [];
  const start = Math.max(0, bars.length - lookBack);
  for (let i = start; i < bars.length; i++) {
    const p = bars[i].poc;
    let naked = true;
    const end = Math.min(bars.length, i + 1 + lookForward);
    for (let j = i + 1; j < end; j++) {
      if (p >= bars[j].low && p <= bars[j].high) { naked = false; break; }
    }
    if (naked) out.push({ index: i, price: p });
  }
  return out;
}

export function drawNakedPocs(ctx, list, bars, geom, cfg) {
  if (!list?.length) return;
  const { barX, yOf, plotW } = geom;
  ctx.strokeStyle = PALETTE.poc;
  ctx.globalAlpha = clamp((cfg?.nakedPocOpacity ?? 55) / 100, 0.05, 1);
  ctx.lineWidth = Math.max(1, cfg?.nakedPocWidth ?? 1);
  ctx.setLineDash([1, 3]);
  for (const n of list) {
    const y = Math.round(yOf(n.price)) + 0.5;
    if (y < geom.clipTop || y > geom.clipBottom) continue;
    ctx.beginPath();
    ctx.moveTo(barX(n.index), y);
    ctx.lineTo(geom.barsW ?? plotW, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

export function drawPoc(ctx, bar, geom, cfg) {
  if (!cfg.showPoc) return;
  /* A POINT OF CONTROL IS MEASURED, so a bar with nothing to measure has none.
   *
   * Hyperliquid's history arrives as candles - the venue publishes no trades behind the recording
   * start - and a candle bar carries no cells. Its `poc` is the close, because a bar has to say
   * something, and this drew the full-span box across the close of every one of them: a row of
   * long hollow rectangles floating beside the real footprint, which reads as a rendering fault
   * rather than as an absence of data. Nothing to draw is the honest mark. */
  if (!bar.cells || !bar.cells.length) return;
  const { x, w, yOf, tick } = geom;
  const yTop = yOf(bar.poc + tick);
  const h = Math.max(1, yOf(bar.poc) - yTop);
  /* NOT UNDER A FIXED-RANGE PROFILE.
   *
   * This box is a CLOSED SHAPE, and that is what decides it. An opaque bar drawn across a line
   * leaves a line passing behind an object, which is what it looks like and what it is; drawn
   * across a rectangle it leaves two disconnected vertical stubs, which reads as a mark that
   * failed to finish. The same rule the numbers follow, for the same reason - and the box comes
   * back the moment the profile is moved or removed. Lines are left alone deliberately: the value
   * area's rules and the stacked-imbalance rails pass behind the profile and still read. */
  if (cfg.frvpMask && frvpCovers(cfg.frvpMask, x, x + w, yTop, yTop + h)) return;

  /* A HOLLOW BOX NEEDS AN INSIDE.
   *
   * The mark is an outline, and an outline three pixels wide is four edges with nothing between
   * them: it stops reading as a box around a row and becomes a bright gold blob, one per bar,
   * which on a zoomed-out screen is five hundred of them and the loudest thing on the pane. The
   * cluster underneath it is the data; a mark that annotates the data must not out-shout it.
   *
   * So on a narrow column the same mark is drawn as a filled row instead. It says the same thing
   * in the same colour and place - this is the busiest level of this bar - and read across the
   * screen it becomes the trail of the point of control, which is worth having at that zoom.
   * The box returns, unchanged, as soon as there is room for an inside. */
  if (w < NARROW_PX && (cfg.pocBorder || cfg.pocFill)) {
    const ndpr = deviceRatio(geom);
    const nx = snapTo(x, ndpr);
    const nr = Math.max(1 / ndpr, snapTo(x + w, ndpr) - nx);
    const ny = snapTo(yTop, ndpr);
    const nh = Math.max(1 / ndpr, snapTo(yTop + h, ndpr) - ny);
    const rule = 1 / ndpr;
    ctx.fillStyle = PALETTE.poc;
    /* Its two HORIZONTAL edges, and not a wash over the cell.
     *
     * A translucent gold row was the first answer and it was wrong for a reason worth writing
     * down: gold at half strength over a teal cell is olive and over a red one is orange, so the
     * marked row came out a colour that is in neither the delta ramp nor the palette, and it read
     * as a third kind of cell rather than as a mark on one. Ink that annotates must not mix with
     * the ink it annotates. Two hairlines bracket the row, leave its colour alone, and are the
     * same shape the box is - the verticals are all a three-pixel outline was missing anyway. */
    if (nh >= 4 * rule) {
      ctx.fillRect(nx, ny, nr, rule);
      ctx.fillRect(nx, ny + nh - rule, nr, rule);
    } else {
      ctx.fillRect(nx, ny + Math.max(0, (nh - rule) / 2), nr, rule);
    }
    return;
  }

  if (cfg.pocFill) {
    ctx.fillStyle = PALETTE.pocFill;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(x, yTop, w, h);
    ctx.globalAlpha = 1;
  }
  if (cfg.pocBorder) {
    /* On the pixel grid, exactly. A stroke at fractional coordinates antialiases into a soft
       two-pixel smear, and the reference's POC box is the crispest single line on its pane -
       thin and clean is the entire mark. */
    const dpr = deviceRatio(geom);
    const lw = cfg.pocBorderWidth || 1;
    const ww = cfg.pocBorderFullSpan ? w : w * 0.6;
    /* Both edges of the box on the device grid, and the width quantised to whole device pixels -
       the mark on this pane that has to be the crispest line on it. */
    const l = crispStroke(x, dpr, lw);
    const t = crispStroke(yTop, dpr, lw);
    const bx = l.pos;
    const by = t.pos;
    const bw = Math.max(l.width, snapTo(x + ww, dpr) - bx - l.width);
    const bh = Math.max(t.width, snapTo(yTop + h, dpr) - by - t.width);

    /* A SEPARATOR RING, one pixel outside the mark.
     *
     * The POC gold and a hot cluster cell sit within a few percent of each other in luminance -
     * gold on saturated red measures 1.3:1 - so on exactly the cells worth marking, the mark
     * stopped reading as a line and started reading as a smudge along the edge, two similar
     * colours vibrating against each other. Every marker that can land on an arbitrary ground
     * needs something between it and that ground; a single dark pixel is the quietest thing that
     * does the job, and on the dark cells it disappears into them.
     *
     * Drawn OUTSIDE, so the cell keeps its full height and the gold keeps its own pixel. */
    const ring = 1 / dpr;
    ctx.strokeStyle = DARK_INK;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = ring;
    ctx.strokeRect(bx - l.width, by - t.width, bw + 2 * l.width, bh + 2 * t.width);
    ctx.globalAlpha = 1;

    ctx.strokeStyle = PALETTE.poc;
    ctx.lineWidth = l.width;
    ctx.strokeRect(bx, by, bw, bh);
  }
}

/* --------------------------------------------------------- stacked imbalance */

export function drawStacks(ctx, stacks, bar, geom) {
  if (!stacks || !stacks.length) return;
  const { x, w, yOf, tick } = geom;
  ctx.lineWidth = 2;
  for (const s of stacks) {
    const hiIdx = Math.min(s.fromIndex, s.toIndex);
    const loIdx = Math.max(s.fromIndex, s.toIndex);
    const top = yOf(bar.cells[hiIdx].price + tick);
    const bot = yOf(bar.cells[loIdx].price);
    ctx.strokeStyle = s.side === 'buy' ? PALETTE.buyHi : PALETTE.sellHi;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(x - 2, top);
    ctx.lineTo(x - 2, bot);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/* ------------------------------------------------------------ right profile */

export function drawSideProfile(ctx, profile, geom, cfg) {
  if (!profile || !profile.rows.length) return;
  const { plotW, yOf, tick } = geom;
  // the profile lives in a reserved gutter so it can never sit on top of the newest bars
  const sdpr = deviceRatio(geom);
  const sCrisp = geom.crisp !== false;
  const sSnap = (v) => (sCrisp ? snapTo(v, sdpr) : v);
  /* THE GUTTER'S OWN EDGES ON THE GRID. The rows in here were snapped from the day the footprint
     was sharpened and the COLUMNS never were: every bar's length came out of Math.round, which is
     a whole CSS pixel and therefore three quarters of a device one on a scaled display. This
     profile is on screen the entire time the chart is, so it was the largest single soft object
     in the product. */
  const width = sSnap(geom.gutterW ?? (cfg.widthPct / 100) * plotW);
  const x0 = sSnap(cfg.flipSide ? 0 : (geom.gutterX ?? plotW - width));

  /* The gutter's own ground, painted opaque so everything drawn on it can be mixed toward a
     colour that is actually there. */
  const gutterBg = dimmed(PALETTE.panel, 0.5);
  ctx.fillStyle = gutterBg;
  ctx.fillRect(x0, sSnap(geom.clipTop), width, sSnap(geom.clipBottom) - sSnap(geom.clipTop));
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  const edge = crispStroke(x0, deviceRatio(geom), 1);
  ctx.lineWidth = edge.width;
  ctx.beginPath();
  ctx.moveTo(edge.pos, geom.clipTop);
  ctx.lineTo(edge.pos, geom.clipBottom);
  ctx.stroke();

  /* The SAME lattice the cluster grid uses. This gutter sits directly beside it and it had the
     older recipe: a fractional top, a height half a pixel short of its own boundary, translucent
     fills. Every row carried a soft edge and every pair of touching rows blended twice along it,
     so the profile column read as a gradient beside a grid - half of why the two never looked
     like one instrument. */
  const gdpr = deviceRatio(geom);
  const gpx = 1 / gdpr;
  /* FOUR COLOURS, THE FIXED-RANGE PROFILE'S OWN (21z.64, owner: "I'm trying to have a good
     volume profile like the one that you can add on TradingView. Not the fixed range, the other
     one."). The auto profile in this gutter IS the other one - the visible-range answer - and
     what he read on his TradingView is what the fixed-range tool here already draws: up and down
     volume, each in its own shade inside the value area, red and orange. The palette comes from
     the caller (frvp.js sideProfilePalette - this file cannot import frvp.js, the import runs
     the other way), so the two profiles answer with one set of colours; without it, the old
     grey column, which is what the fallback renderer and any caller that has not caught up get. */
  const col = cfg.colours || null;
  /* The value area's span, for the in/out reading both references draw. No span - a range too
     thin to build one - reads as all inside, which dims nothing and hides nothing. */
  const inVa = (r) => !(Number.isFinite(profile.val) && Number.isFinite(profile.vah))
    || ((r.price + tick / 2) <= profile.vah && (r.price + tick / 2) >= profile.val);
  for (const r of profile.rows) {
    const yTop = yOf(r.price + tick);
    const yBot = yOf(r.price);
    if (yBot < geom.clipTop || yTop > geom.clipBottom) continue;
    const ry = snapTo(yTop, gdpr);
    const rowH = Math.max(gpx, snapTo(yBot, gdpr) - ry);
    /* THE GAP BETWEEN TWO ROWS BREATHES WITH THEM, the fixed-range profile's own rule: a
       twentieth of the row, capped at two device pixels, skipped when a row cannot afford one.
       The flat one-pixel rule that was here turned into a comb on fine profiles and vanished
       into nothing on tall ones - the two fates the fixed-range tool already engineered away. */
    const gapH = rowH >= 4 * gpx ? Math.min(2 * gpx, rowH * 0.18) : 0;
    const rh = Math.max(gpx, rowH - gapH);

    if (cfg.mode === 'Bid-Ask Profile') {
      /* The value area at full strength, the rest stepped down - the same in/out emphasis the
         other two modes now carry, so the mode is a reading of the same picture rather than a
         second flat one. */
      const k = inVa(r) ? 0.75 : 0.3;
      const bw = sSnap((r.bidVol / profile.maxTotal) * width);
      const aw = sSnap((r.askVol / profile.maxTotal) * width);
      if (bw >= 1) {
        ctx.fillStyle = dimmed(PALETTE.sell, k, gutterBg);
        ctx.fillRect(cfg.flipSide ? x0 : x0 + width - bw - aw, ry, bw, rh);
      }
      if (aw >= 1) {
        ctx.fillStyle = dimmed(PALETTE.buy, k, gutterBg);
        ctx.fillRect(cfg.flipSide ? x0 + bw : x0 + width - aw, ry, aw, rh);
      }
    } else if (cfg.mode === 'Delta Profile') {
      const bw = sSnap((Math.abs(r.delta) / profile.maxTotal) * width);
      if (bw < 1) continue;
      ctx.fillStyle = dimmed(r.delta >= 0 ? PALETTE.buy : PALETTE.sell, inVa(r) ? 0.85 : 0.38, gutterBg);
      ctx.fillRect(cfg.flipSide ? x0 : x0 + width - bw, ry, bw, rh);
    } else if (col) {
      /* VOLUME PROFILE, the reference's shape: each row reads as two volumes - down against the
         chart, up against the axis, the same order the bid-ask split already uses. Inside the
         value area the saturated pair, outside it the dim pair; the palette carries the whole
         dimming, so there is no alpha here to wash a colour toward something that is in neither
         ramp. Rows with only one side present draw that side alone - a buy-only row is the
         picture of a level only buyers touched. */
      const uw = sSnap((r.askVol / profile.maxTotal) * width);
      const dw = sSnap((r.bidVol / profile.maxTotal) * width);
      const hot = inVa(r);
      if (uw >= 1) {
        ctx.fillStyle = hot ? col.vaUp : col.up;
        ctx.fillRect(cfg.flipSide ? x0 : x0 + width - uw, ry, uw, rh);
      }
      if (dw >= 1) {
        ctx.fillStyle = hot ? col.vaDown : col.down;
        ctx.fillRect(cfg.flipSide ? x0 + uw : Math.max(x0, x0 + width - uw - dw), ry, dw, rh);
      }
    } else {
      const bw = sSnap((r.total / profile.maxTotal) * width);
      if (bw < 1) continue;
      ctx.fillStyle = dimmed(PALETTE.inkDim, 0.6, gutterBg);
      ctx.fillRect(cfg.flipSide ? x0 : x0 + width - bw, ry, bw, rh);
    }
  }

  if (cfg.showValues) {
    ctx.font = `500 ${crispFont(9)}px ${PALETTE.mono}`;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.textAlign = 'left';
    const step = Math.max(1, Math.ceil(12 / Math.max(1, yOf(profile.rows[0].price) - yOf(profile.rows[0].price + tick))));
    profile.rows.forEach((r, i) => {
      if (i % step) return;
      const y = yOf(r.price + tick / 2);
      if (y < geom.clipTop || y > geom.clipBottom) return;
      /* The row totals printed down the gutter are a column of digits, which draw.js already
         says is the case that shows a resampled baseline most. */
      ctx.fillText(short(r.total), sSnap(x0 + 3), sSnap(y + 3));
    });
  }

  if (cfg.showPoc && Number.isFinite(profile.poc)) {
    /* The busiest price in the visible range, drawn one and a half pixels thick: off the grid
       that is two rows of pixels at three quarters each, which is a fatter, softer mark than the
       one and a half it asks for. */
    const pl = crispStroke(yOf(profile.poc + tick / 2), sdpr, 1.5);
    ctx.strokeStyle = PALETTE.pocHi;
    ctx.lineWidth = pl.width;
    ctx.beginPath();
    ctx.moveTo(x0, pl.pos);
    ctx.lineTo(x0 + width, pl.pos);
    ctx.stroke();
  }
  if (cfg.showVaRays && Number.isFinite(profile.vah)) {
    ctx.strokeStyle = PALETTE.inkFaint;
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1;
    for (const p of [profile.vah, profile.val]) {
      const vl = crispStroke(yOf(p + tick / 2), sdpr, 1);
      ctx.lineWidth = vl.width;
      ctx.beginPath();
      ctx.moveTo(x0, vl.pos);
      ctx.lineTo(x0 + width, vl.pos);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
}

/* --------------------------------------------------------- line patterns
 *
 * ONE table, exported, because a dash pattern is drawn in two places that must agree: the stroke on
 * the chart and the little sample the dropdown draws beside each option. They were separate copies
 * of the same eight entries in draw.js and tools.js, with the option NAMES written out a third time
 * in the drawing dialog - so editing a pattern in one file would leave the menu previewing a line
 * the chart no longer draws, and the divergence would look like a rendering bug rather than what it
 * is. Everything that offers a line style now reads from here.
 *
 * The first four keep their exact names because saved settings reference them by string - renaming
 * one silently resets somebody's chart. The rest are the ones the owner asked for: longer dashes,
 * dot-and-dash, and a fine dot that reads as a true dotted line rather than a dashed one at small
 * widths.
 */
export const DASH_PATTERNS = {
  Solid: [],
  Dashed: [8, 5],
  Dotted: [2, 3],
  ShortDash2: [4, 3],
  'Long dash': [16, 7],
  'Dash dot': [10, 4, 2, 4],
  'Fine dot': [1, 4],
  'Wide gap': [6, 10],
};

/** The patterns in menu order, for anything building a line-style dropdown. */
export const DASH_NAMES = Object.keys(DASH_PATTERNS);

/* The colours a drawing can be set to, in one place.
 *
 * The list existed twice - once in the settings window, once in the floating bar over a selected
 * drawing - and two copies of one list can only drift. The anchored VWAP's blue leads it because that
 * tool is drawn in it by default, and a swatch row with no swatch for a drawing's actual colour
 * marks the wrong one as current: that window opened with WHITE selected over a line that was
 * visibly blue. */
/* THE ANCHORED VWAP'S OWN BLUE. Flat and full strength, not the session VWAP's periwinkle: that
 * one is mixed to sit quietly under a chart, which on a line the user places by hand reads as a
 * tint rather than as a colour. It leads the swatch row for the reason below. */
export const AVWAP_BLUE = '#2962ff';

export const SWATCHES = [
  AVWAP_BLUE, '#e6e6e8', PALETTE.inkDim, '#35c46f', '#e85449', '#c99a3c', '#5b8299', '#a97fd0',
  '#5fc4c0',
];

/* -------------------------------------------------------------- overlays */

export function drawVwap(ctx, series, bars, geom, cfg) {
  if (!cfg.show || !series || !series.length) return;
  const { barX, yOf } = geom;
  const priceH = geom.priceH ?? geom.plotH ?? 100000;
  /* One renderer serves the whole VWAP family - the daily line and the second and third lines the
     reference offers - so colour and dash arrive per call rather than being welded to the palette. */
  const colour = cfg.color || PALETTE.vwap;
  /* A NUMBER beats a name. The reference offers both a named pattern and a numeric spacing, and
     when the numeric one is switched on it is the one you meant - it exists precisely for the gap
     the named list does not have. */
  const dash = cfg.customDash && cfg.customDashGap > 0
    ? [cfg.customDashGap, cfg.customDashGap]
    : (DASH_PATTERNS[cfg.dash] ?? []);
  /* ROUND CAPS. "Round lines and dashes" - with a round cap a dot pattern draws as circles rather
     than as tiny rectangles, and a dashed line loses its cut ends. It applies to the line and its
     bands alike, so one choice describes the whole indicator. */
  const cap = cfg.lineCap === 'Round' ? 'round' : 'butt';

  /* One filled region PER ANCHOR BUCKET: a band closed across a daily reset sweeps a triangle
     between yesterday's last deviation and today's first, shading price that was never inside
     either day's band. */
  const band = (keyU, keyL, alpha) => {
    ctx.globalAlpha = alpha * ((cfg.bandOpacity ?? 30) / 30);
    ctx.fillStyle = colour;
    let from = -1;
    const flush = (to) => {
      if (from < 0 || to <= from) return;
      ctx.beginPath();
      for (let i = from; i <= to; i++) {
        const s = series[i];
        if (!s || !Number.isFinite(s[keyU])) continue;
        const x = barX(i);
        if (i === from) ctx.moveTo(x, yOf(s[keyU]));
        else ctx.lineTo(x, yOf(s[keyU]));
      }
      for (let i = to; i >= from; i--) {
        const s = series[i];
        if (!s || !Number.isFinite(s[keyL])) continue;
        ctx.lineTo(barX(i), yOf(s[keyL]));
      }
      ctx.closePath();
      ctx.fill();
    };
    for (let i = 0; i < bars.length; i++) {
      const s = series[i];
      if (!s || !Number.isFinite(s[keyU])) continue;
      if (s.reset && from >= 0) { flush(i - 1); from = i; }
      if (from < 0) from = i;
    }
    flush(bars.length - 1);
    ctx.globalAlpha = 1;
  };

  /* Each band's fill is its own switch. "Fill bands" stays as the master, so turning it off still
     hides all three, but a reader who wants the first band shaded and the outer two as lines only
     could not say so before. */
  if (cfg.fillBands) {
    if (cfg.stDev3 && cfg.stDev3Fill !== false) band('upper3', 'lower3', 0.05);
    if (cfg.stDev2 && cfg.stDev2Fill !== false) band('upper2', 'lower2', 0.06);
    if (cfg.stDev1 && cfg.stDev1Fill !== false) band('upper1', 'lower1', 0.08);
  }

  /* THE BAND EDGES, in their own colours and weight.
   *
   * The bands were fill only, so "StDev colour up/down" and "StDev line width" had nowhere to
   * land. An edge is also the thing you actually trade against - the fill says where the envelope
   * is, the line says exactly where its boundary sits. Up and down carry different colours because
   * the two sides answer different questions. */
  const edge = (key, up) => {
    ctx.strokeStyle = (up ? cfg.stDevUpColor : cfg.stDevDownColor) || colour;
    ctx.lineWidth = Math.max(1, Number(cfg.stDevWidth) || 1);
    const gap = cfg.stDevDashCustom && cfg.stDevDashGap > 0 ? [cfg.stDevDashGap, cfg.stDevDashGap] : null;
    if (gap) ctx.setLineDash(gap);
    ctx.beginPath();
    let on = false;
    for (let i = 0; i < bars.length; i++) {
      const sv = series[i];
      if (!sv || !Number.isFinite(sv[key])) { on = false; continue; }
      const x = barX(i);
      const y = yOf(sv[key]);
      if (!on || sv.reset) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      on = true;
    }
    ctx.stroke();
    if (gap) ctx.setLineDash([]);
  };
  if (cfg.stDevUpColor || cfg.stDevDownColor) {
    ctx.globalAlpha = 0.75;
    if (cfg.stDev3) { edge('upper3', true); edge('lower3', false); }
    if (cfg.stDev2) { edge('upper2', true); edge('lower2', false); }
    if (cfg.stDev1) { edge('upper1', true); edge('lower1', false); }
    ctx.globalAlpha = 1;
  }

  /* NAKED VWAP: the levels price never came back to.
   *
   * This was O(n squared) - for every bar it rescanned every LATER bar looking for a touch, so a
   * two-thousand-bar chart did about two million comparisons EVERY FRAME, and then issued one
   * beginPath/stroke per surviving level. Turning it on ground the chart down, which is the
   * "naked VWAP in settings is glitched" that was reported.
   *
   * One pass instead. Walking forward, a level stays "pending" until some later bar's range
   * contains it; the pending list is kept sorted by price, so each bar removes exactly the slice
   * it touched with a binary search rather than a scan. Total removals across the whole pass is
   * bounded by the number of levels, so the work is linearithmic instead of quadratic - and it is
   * EXACT, not an approximation from a running high/low, which would call a level touched because
   * the range straddled it even if no single bar ever traded there.
   *
   * The survivors are drawn as ONE path. A dotted hairline per level meant hundreds of separate
   * strokes, each with its own dash set-up. */
  if (cfg.showNaked) {
    const pending = [];   // { price, i }, kept sorted by price
    const lowerBound = (price) => {
      let lo = 0;
      let hi = pending.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pending[mid].price < price) lo = mid + 1; else hi = mid;
      }
      return lo;
    };
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      /* Anything this bar traded through is no longer naked. */
      if (pending.length) {
        const from = lowerBound(b.low);
        let to = from;
        while (to < pending.length && pending[to].price <= b.high) to++;
        if (to > from) pending.splice(from, to - from);
      }
      const s0 = series[i];
      if (!s0 || !Number.isFinite(s0.vwap)) continue;
      /* The bar that MAKES a level cannot also be the bar that revisits it. */
      pending.splice(lowerBound(s0.vwap), 0, { price: s0.vwap, i });
    }

    /* ONE LINE PER READABLE LEVEL.
     *
     * This is the glitch that was reported. A VWAP moves slowly, so consecutive bars leave naked
     * levels pennies apart - and every one of them is genuinely untouched, so the honest output is
     * hundreds of hairlines stacked inside a few pixels. On screen that is not a set of levels, it
     * is a grey smear, and it reads as the indicator being broken rather than as information.
     *
     * Levels closer together than a few pixels are collapsed to the OLDEST of them, because an
     * untouched level that has survived longer is the more significant one - and because the
     * survivor should be the line whose left end reaches furthest back, which is what makes the
     * age visible. This is a display decision, not a change to what counts as naked: zoom in and
     * the band separates into the individual levels again. */
    const MIN_GAP_PX = 5;
    const drawn = [];
    const kept = [];
    for (const lv of pending) {
      const y = yOf(lv.price);
      if (!Number.isFinite(y)) continue;
      let clash = false;
      for (const d of drawn) { if (Math.abs(d - y) < MIN_GAP_PX) { clash = true; break; } }
      if (clash) continue;
      drawn.push(y);
      kept.push(lv);
    }

    const rightEdge = geom.barsW ?? geom.plotW;
    ctx.strokeStyle = colour;
    ctx.globalAlpha = 0.35;
    ctx.setLineDash([1, 3]);
    ctx.lineWidth = Math.max(1, Number(cfg.nakedWidth) || 1);
    ctx.beginPath();
    for (const lv of kept) {
      /* Off-screen levels cost a moveTo/lineTo each and paint nothing. The geometry does not carry
         a price range here, so cull on the PIXEL the level lands at, which is the same question
         asked in the coordinate this function actually has. */
      const py = yOf(lv.price);
      if (!Number.isFinite(py) || py < -8 || py > priceH + 8) continue;
      const y = Math.round(py) + 0.5;
      ctx.moveTo(barX(lv.i), y);
      ctx.lineTo(rightEdge, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  ctx.strokeStyle = colour;
  ctx.lineWidth = cfg.lineWidth || 2;
  ctx.lineCap = cap;
  ctx.lineJoin = cap === 'round' ? 'round' : 'miter';
  if (dash.length) ctx.setLineDash(dash);
  /* showLine is undefined for the second and third VWAPs, which have no such switch - absent
     means draw, so only an explicit false hides it. */
  const drawLine = cfg.showLine !== false;
  ctx.beginPath();
  const step = bars.length > 1 ? bars[1].timeStart - bars[0].timeStart : 0;
  let pen = false;
  for (let i = 0; i < bars.length; i++) {
    const s = series[i];
    if (!s || !Number.isFinite(s.vwap)) { pen = false; continue; }
    // never draw across a data gap: a straight run over missing hours reads as real data
    const gap = i > 0 && step > 0 && bars[i].timeStart - bars[i - 1].timeStart > step * 1.5;
    const x = barX(i);
    const y = yOf(s.vwap);
    /* And never across an ANCHOR RESET. A daily VWAP restarts at each day's open; joining
       yesterday's last value to today's first with a stroke turned the whole history into one
       continuous line, which is why it read as "only today's VWAP" - every earlier day's was
       there, hidden inside a polyline pretending to be an all-time average. */
    if (!pen || gap || s.reset) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    pen = true;
  }
  /* The path is built either way and stroked only if the line is wanted - building it costs
     nothing and keeps one code path, where an early return would have skipped the dash and cap
     teardown below and leaked both onto whatever drew next. */
  if (drawLine) ctx.stroke();
  if (dash.length) ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}

export function drawLevels(ctx, levels, geom, cfg) {
  if (!cfg.show || !levels) return;
  const { plotW, yOf } = geom;
  /* THESE ARE THE LINES THE OWNER READS THE CHART AGAINST - yesterday's high, today's open, the
     previous week's POC - so they are on screen every second the chart is, and each one is a
     horizontal rule with a bordered tag welded to it. Both are the shapes that have an exact
     answer at a given device ratio and look blurred without one, and "+0.5" is that answer only
     at a ratio of exactly 1. */
  const ldpr = deviceRatio(geom);
  const lSnap = (v) => (geom.crisp === false ? v : snapTo(v, ldpr));
  ctx.font = `500 ${crispFont(10, ldpr)}px ${PALETTE.mono}`;
  for (const lv of levels) {
    const y = yOf(lv.price);
    if (y < geom.clipTop || y > geom.clipBottom) continue;
    ctx.strokeStyle = lv.label.startsWith('p') ? PALETTE.inkFaint : PALETTE.inkDim;
    ctx.setLineDash(lv.label.includes('POC') ? [] : [4, 4]);
    const ln = crispStroke(y, ldpr, 1);
    ctx.lineWidth = ln.width;
    ctx.beginPath();
    ctx.moveTo(lSnap(cfg.extendLeft ? 0 : plotW * 0.55), ln.pos);
    ctx.lineTo(lSnap(plotW), ln.pos);
    ctx.stroke();
    ctx.setLineDash([]);
    if (cfg.showLabels) {
      const text = cfg.showPrices ? `${lv.label} ${full(lv.price, 1)}` : lv.label;
      const wpx = ctx.measureText(text).width + 8;
      const bx = lSnap(plotW - wpx - 2);
      const by = lSnap(y - 7);
      const bw = lSnap(plotW - 2) - bx;
      const bh = lSnap(y + 7) - by;
      ctx.fillStyle = PALETTE.panel;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = PALETTE.line;
      /* The tag's border inset by half its own stroke on the device grid, not by a hardcoded
         half CSS pixel - that constant is a coincidence that only holds at 1x. */
      const tb = crispStroke(bx, ldpr, 1);
      ctx.lineWidth = tb.width;
      ctx.strokeRect(bx + tb.width / 2, by + tb.width / 2, bw - tb.width, bh - tb.width);
      ctx.fillStyle = PALETTE.inkDim;
      ctx.textAlign = 'left';
      ctx.fillText(text, lSnap(plotW - wpx + 2), lSnap(y + 3));
    }
  }
}

/* ---------------------------------------------------------------------- TPO
 * Time Price Opportunity profile. Each 30-minute period that traded at a price level contributes
 * one letter to that level's row, so the row's width is the time spent there. Drawn from the
 * session's left edge so it reads as a profile rather than an overlay.
 *
 * POC is the widest row; the value area expands out from it. Initial Balance is the first two
 * periods. A single print only counts with rows above and below it, per the manual. */

export function drawTpo(ctx, model, geom, cfg) {
  if (!model || !model.rows.length) return;
  const { yOf, tick } = geom;
  const x0 = geom.tpoX ?? 0;
  const cellW = cfg.letterWidth ?? 7;

  const rowH = Math.max(1, yOf(model.rows[0].price) - yOf(model.rows[0].price + tick));
  const showLetters = cfg.showLetters && rowH >= (cfg.minBarHeightForLetters ?? 6);
  ctx.font = `500 ${crispFont(Math.min(10, Math.max(6, Math.floor(rowH * 0.8))))}px ${PALETTE.mono}`;
  ctx.textAlign = 'left';

  const inVa = (p) => Number.isFinite(model.vah) && p <= model.vah && p >= model.val;

  for (const r of model.rows) {
    const yTop = yOf(r.price + tick);
    const h = Math.max(1, yOf(r.price) - yTop);
    if (yTop + h < geom.clipTop || yTop > geom.clipBottom) continue;

    const single = model.singlePrints.includes(r.price);
    if (single) {
      ctx.fillStyle = PALETTE.vwap;
      ctx.globalAlpha = 0.16;
      ctx.fillRect(x0, yTop, r.count * cellW, h - 0.5);
      ctx.globalAlpha = 1;
    }

    if (showLetters) {
      for (let i = 0; i < r.letters.length; i++) {
        ctx.fillStyle = r.price === model.poc ? PALETTE.poc : inVa(r.price) ? PALETTE.ink : PALETTE.inkFaint;
        ctx.globalAlpha = inVa(r.price) ? 0.95 : 0.6;
        ctx.fillText(r.letters[i], x0 + i * cellW + 1, yTop + h - Math.max(1, (h - 8) / 2));
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = r.price === model.poc ? PALETTE.poc : inVa(r.price) ? PALETTE.inkDim : PALETTE.inkFaint;
      ctx.globalAlpha = inVa(r.price) ? 0.75 : 0.4;
      ctx.fillRect(x0, yTop + 0.5, r.count * cellW, h - 1.5);
      ctx.globalAlpha = 1;
    }
  }

  const widest = model.rows.reduce((m, r) => Math.max(m, r.count), 1) * cellW;

  if (cfg.showInitialBalance && model.ib) {
    ctx.strokeStyle = PALETTE.vwap;
    ctx.globalAlpha = 0.75;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1;
    for (const p of [model.ib.high, model.ib.low]) {
      const y = Math.round(yOf(p)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + widest, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PALETTE.vwap;
    ctx.font = `500 ${crispFont(9)}px ${PALETTE.mono}`;
    ctx.fillText('IB', x0 + widest + 4, yOf(model.ib.high) + 3);
  }

  if (Number.isFinite(model.poc)) {
    const y = Math.round(yOf(model.poc + tick / 2)) + 0.5;
    ctx.strokeStyle = PALETTE.poc;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + widest, y);
    ctx.stroke();
  }
}

/* ------------------------------------------------------------ marker shapes */

/**
 * The outline for a bubble marker, in draw.js so the two places that draw bubbles - liquidations
 * and big trades - cannot drift apart on what a Diamond is.
 *
 * Every shape is sized to the same AREA as the circle of the given radius, which is the part worth
 * being careful about: drawn at face value a square reaches r*1.41 into its corners and covers
 * four r-squared against the circle's three and a bit, so switching shape made every print look
 * bigger. Size is the whole message of a bubble chart; a marker that grows because someone
 * preferred squares is a marker that lies.
 *
 * `dir` orients the triangle: +1 points down, -1 points up. It is how the liquidation markers say
 * which side was forced without relying on colour, on a chart already spending green and red on
 * four other things. Omit it and the triangle points down.
 *
 * Calls beginPath itself, so the caller can fill and stroke the same path.
 */
/* Pane text follows the POINTER, not the screen.
 *
 * The indicator panes drew every label and every axis value at a flat ten pixels, which is tuned
 * for a monitor at arm's length. A phone is held at a third of that distance, and the reflex is to
 * assume the denser screen compensates - it does not: ten CSS pixels is ten CSS pixels, and on a
 * device where every other number is sixteen it reads as deliberately small. "CVD and OI are hard
 * to read" is that, and nothing else.
 *
 * Same rule as the drawing hit tolerance: a device does not grow a mouse halfway through a
 * session, so it is read once. Twelve rather than fourteen because these are dense numeric strips
 * where a taller line pushes the axis labels into each other.
 */
export const PANE_FONT =
  typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 12 : 10;

export function markerPath(ctx, shape, x, y, r, dir = 1) {
  ctx.beginPath();
  if (shape === 'Square') {
    const h = r * 0.8862;              // sqrt(pi)/2: equal area to the circle
    ctx.rect(x - h, y - h, h * 2, h * 2);
  } else if (shape === 'Diamond') {
    const d = r * 1.2533;              // sqrt(pi/2)
    ctx.moveTo(x, y - d);
    ctx.lineTo(x + d, y);
    ctx.lineTo(x, y + d);
    ctx.lineTo(x - d, y);
    ctx.closePath();
  } else if (shape === 'Triangle') {
    const d = r * 1.5552;              // equilateral, equal area: sqrt(4*pi/(3*sqrt(3)))
    const k = dir >= 0 ? 1 : -1;
    ctx.moveTo(x, y + d * k);
    ctx.lineTo(x + d * 0.866, y - d * 0.5 * k);
    ctx.lineTo(x - d * 0.866, y - d * 0.5 * k);
    ctx.closePath();
  } else {
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
}
