/* THE FIXED-RANGE PROFILE: where volume traded between two moments.
 *
 * This is the engine and the painter. The drawing layer owns two anchors and a settings window;
 * everything about what the profile IS lives here, so there is one implementation and the tool,
 * the dialog and any future session profile all read the same maths.
 *
 * WHOSE TOOL THIS IS.  The fixed-range profile lives in the drawing toolbar, so its settings are
 * TradingView's, name for name and tab for tab: Rows Layout / Row Size / Volume / Value Area
 * Volume / Extend Right on Inputs; the profile toggle, Values, Width, Placement, the four volume
 * colours, VAH / VAL / POC / Developing POC / Developing VA and the Histogram Box on Style;
 * anchors in BAR INDEX on Coordinates. What it READS is Exocharts': the info label carries the
 * measure tool's own ten fields - From, To, Range Vol, Range CVD, OI Delta, High, Low, Range,
 * Long Rekts, Short Rekts - because that is the reading the owner knows.
 *
 * WHAT A PROFILE HAS TO GET RIGHT, AND WHAT THE FIRST BUILD GOT WRONG
 *
 *   1. THE ROW HEIGHT IS THE INSTRUMENT'S, NOT THE SCREEN'S.  The first build chose its row count
 *      from pixels - one row per seven pixels of range - so the same range over the same data
 *      drew a different profile at every zoom, and on a tall range it drew two hundred and thirty
 *      buckets over forty-five bars. Forty-five bars cannot fill two hundred and thirty rows
 *      evenly, so what came out was a sawtooth: noise with a value area drawn on it. Rows here
 *      are whole multiples of the chart's tick, aligned to the tick grid, and the only thing
 *      pixels decide is when to COARSEN by another whole tick so a row is never drawn thinner
 *      than it can be read.
 *
 *   2. THE PROFILE IS A SHAPE, SO IT MUST NOT COMPETE WITH PRICE.  Four colours rather than one
 *      dimmed four ways: up and down volume outside the value area, up and down volume inside it.
 *      Two states in two hues read as two states; one hue at two alphas reads as a mistake.
 *
 *   3. POC AND THE VALUE AREA ARE THE READING.  Not decoration on it. And the DEVELOPING pair -
 *      where the POC and the value area stood at each bar as the range built - is the part no
 *      free tool draws and the part that says whether the level was accepted or defended.
 *
 *   4. THE RANGE IS FIXED, SO THE ANSWER MUST NOT MOVE.  The anchors are two TIMESTAMPS. Their
 *      prices are deliberately ignored - the question is "where did volume trade between these
 *      two moments", and letting a sloppy vertical drag crop the profile silently answers a
 *      different one. The bars come from the whole loaded window, not the visible slice, so
 *      scrolling half the range off screen cannot halve the profile.
 *
 * WHAT THE VALUE AREA IS, once, because the two references disagree and both are right: the price
 * range containing N% of the profile's volume, grown from the POC by taking the larger neighbour
 * at each step. Exocharts defaults to 68% because it approximates one standard deviation;
 * TradingView defaults to 70%. Ours is 68, and it is a setting.
 */

import {
  PALETTE, short, full as fullNum, DASH_PATTERNS, snapTo, deviceRatio, crispStroke,
} from './draw.js';
import { aggregateCells, valueAreaOf } from './profile.js';
import { stamp, displayZone } from './timefmt.js';
import { maxOf } from './extent.js';

/* TradingView's own words, so the dropdown reads the way the reference's does. The fourth volume
   mode is ours: the reference cannot split a row by AGGRESSOR because it has no footprint under
   it, and that split is the whole reason this product exists. */
/* THREE, and the first one is the reference's.
 *
 * The two references pick opposite ends of the same trade-off: TradingView keeps the row COUNT
 * constant and lets the height vary, Exocharts keeps the row HEIGHT constant and lets the count
 * vary. This shipped a third that was neither - a count read off the range's LENGTH IN BARS,
 * six times the cube root - and that invention is what made the tool look built rather than
 * ported. Measured on the live chart it drew ELEVEN rows over a forty-four tick range: eighty-
 * seven pixels of flat colour per row, a staircase of opaque slabs where the reference draws a
 * silhouette. A profile whose rows are taller than the candles beside it is not a profile.
 *
 * So Automatic is Exocharts' model, which is the model of every desktop tool that has a
 * footprint under it: ONE ROW PER TICK OF THE CHART'S OWN GRID. The data is already bucketed at
 * that tick - the cells the footprint draws are the cells the profile sums - so a row per tick is
 * the finest honest answer and every coarser one throws information away for nothing. The count
 * follows from the range's price extent, which is what a profile is a statement about; it does
 * not follow from how many bars happen to be in it, which it never was.
 *
 * It coarsens for exactly two reasons and no others: a row thinner than it can be drawn, and a
 * ceiling on how many a frame will spend. Both are below.
 *
 * Its own tick is a control (`frvpTick`), because Exocharts gives the profile one - its
 * `clusterMultiplier` sits on the tool at 10 with `clusterMultiplierSync` OFF, so over there the
 * profile is deliberately FINER than the chart's clusters rather than tied to them. */
export const ROW_LAYOUTS = ['Automatic', 'Number Of Rows', 'Ticks Per Row'];

/* The fifth is the desktop app's literal wording for its bid-ask profile - "divides the volume
   profile into 2 columns where one shows the amount of bids and the other asks" - which is a
   different picture from the stacked split, not the same one described loosely. */
export const VOLUME_MODES = ['Up/Down', 'Total', 'Delta', 'Bid-Ask', 'Bid-Ask Ladder'];
export const PLACEMENTS = ['Left', 'Right'];
export const LINE_STYLES = ['Solid', 'Dashed', 'Dotted'];
/* WHAT the number on a row says. The desktop app calls this Text type and offers exactly these;
   whether a number appears at all is the drawing reference's separate "Values" switch, so the two
   controls are one decision each rather than two halves of the same one. */
export const TEXT_TYPES = ['Volume', 'Delta', 'Bid-Ask', 'Imbalance'];
/* The desktop app's Candle type, for the range's own summary candle. */
export const CANDLE_TYPES = ['None', 'Color Candle', 'Color Box', 'Bordered Candle', 'OHLC', 'OC'];

/* THE FLOOR IS THE THINNEST ROW THAT IS STILL A ROW, and it is TWO device-independent pixels.
   It shipped at five, on the reasoning that the one-pixel rule between rows eats a four-pixel bar
   and leaves a comb. That reasoning is stale: the painter already drops the rule below six pixels
   (`removeMargin` aside), so a fine profile is drawn SOLID and there is no comb to protect
   against - and a solid fine profile is exactly the silhouette every desktop tool draws. Five was
   costing four-fifths of the resolution the data already has, and paying for it in eighty-seven
   pixel slabs. */
const MIN_ROW_PX = 2;
/* A hard ceiling on buckets, so a pathological tick on a long range cannot spend a frame. Five
   hundred two-pixel rows is a thousand pixels, which is taller than any pane this ships in - so
   the ceiling binds on cost, never on the picture. */
const MAX_ROWS = 500;
/* The plot's top band, owned by the chart legend. */
const LEGEND_H = 50;

export const DEFAULTS = {
  /* ---- Inputs ---- */
  /* TICKS PER ROW IS THE SHIPPED LAYOUT, and the number under it is HIS number. Owner,
     2026-10-01, on the default picture: "the candles of the fixed range volume profile feel
     like weird ... it doesn't look like the trading view". His TradingView Inputs are Row Size
     500 ticks, and a profile drawn here should come out the same shape with no settings visit
     at all. TradingView counts the VENUE's ticks (0.1 on Bybit BTCUSD, a $50 row at 500) and
     rowStepFor below now counts the same unit, so his number means the same row height on both
     charts. The Exocharts model - one row per tick of the chart's own grid - is the Automatic
     layout, one click away, and its dialog note says when to prefer it. */
  rowsLayout: 'Ticks Per Row',
  /* ONE FIELD, and it means whatever the layout above says it means - ticks under Ticks Per
     Row, a count under Number Of Rows. 500 is TradingView's ticks default AND the owner's own
     number ("on tradingview i run row size 500 ticks", 21z.36), so it is the shipped number;
     anyone switching to Number Of Rows types their count and the field means that instead.
     Both references ship 24 for a row COUNT, and this shipped 200 there once - the comb that
     came out is the record of why a number nobody chose has no business being a default. */
  rowSize: 500,
  /* UP/DOWN, the reference's own split - owner, 2026-10-01: his TradingView profile reads as a
   * red-and-orange mix ("50-50, red on the top one and the bottom one is orange"), and that mix
   * is THIS mode speaking - each row carries its up volume and its down volume, and the balance
   * flips row by row. Total shipped on the argument that a green/red pair would fight the
   * candles; in amber and brick (see the palette below) it does not, and the mix is the picture
   * he asked to match. Total stays one click away. */
  volume: 'Up/Down',
  vaPct: 70,
  /* THE LEVELS END WHERE THE BOX ENDS - TradingView's own default, and 2026-10-02's ruling:
     the owner put his own reference on the desk and asked for one-to-one, and his Inputs show
     Extend Right unchecked, his VAH / VAL / POC lines stopping exactly at the box's right edge.
     The lines had shipped running out to the plot's edge on his earlier ask ("lines at vah and
     val and poc that like stick out to their right side"); the newer comparison wins, the switch
     stays, and one click puts the levels back out across the chart for the standard-deviation
     read he wanted them for. */
  extendRight: false,

  /* ---- Style ---- */
  showProfile: true,
  showValues: false,
  valuesColor: '#9598a1',
  widthPct: 30,
  placement: 'Left',
  /* THE PALETTE, and a default is not a preference.
   *
   * The first version of this shipped the owner's own desktop palette - a warm amber and
   * terracotta pair - which is correct for his install and wrong as the thing every user meets
   * the first time they drop the tool on a chart. A default has to be nobody's opinion.
   *
   * So: SLATE and STEEL, one hue, three steps. Outside the value area the rows are dark slate -
   * they are context, where the market has been. Inside it they are steel blue, a hue nothing
   * else on the chart uses. The POC row is the third and lightest step, so the profile reads as
   * one ramp from tail to busiest price rather than as a shape with an ornament on it.
   *
   * THESE ARE OPAQUE, and that is the correction that matters most.
   *
   * They shipped translucent - fifteen percent for the tails, eighty for the value area - which
   * is what both references do, and both references draw over CANDLES. This chart draws opaque
   * footprint cells. A translucent bar takes its colour from whatever it crosses, so the same row
   * came out steel over empty chart and a pale washed grey where it crossed a cluster box: the
   * silhouette changed colour along its own length, which does not read as transparency. It reads
   * as a rendering fault, and it is why the tool looked broken rather than quiet.
   *
   * Opaque, the shape is the same shape everywhere it is drawn. The fifteen-percent tails were
   * also invisible against a near-black ground, so the profile appeared to stop at the value area
   * and the tails - which are half of what a profile says - were simply missing. Every one of
   * these is a control, and anyone who wants their own palette is one dialog away from it.
   *
   * THE LEVEL LINES SHIP ON - all three, running right past the range. They shipped off except
   * the POC on the argument that a profile should be a profile and the value area's edges are
   * findable by eye. The owner's reference draws VAH, VAL and POC out to the right so the
   * standard-deviation read survives zooming, and he asked for ours to match - and on THIS
   * chart the old argument was never true anyway: the profile draws under the price, the
   * footprint's cluster boxes are opaque, and a band edge they cross is simply not visible.
   * The line is the only carrier the level has. */
  /* THE PAIR IS THE REFERENCE'S PAIR, PIXEL FOR PIXEL. Owner, 2026-10-02, putting his
   * TradingView on the desk: "i'm trying to make it 1 to 1 to theirs". Sampled off his own
   * screenshot, the value area is a crimson-and-amber pair and the tails are the same two hues
   * dropped to near-dark: up volume RED (drawn on top), down volume ORANGE beneath it, the two
   * overlapping from the row's origin so every row reads as red out to the shorter side and
   * orange on to the longer. The tails stay bright enough to clear the visibility floor the gate
   * enforces on every ground the app ships (a hair above it on the neutral Exo darks, which is
   * exactly where his reference sits too). */
  upColor: '#6b2a30',
  downColor: '#5c4a1a',
  vaUpColor: '#cd333c',
  vaDownColor: '#dc8616',
  /* THE LEVEL LINES: plain blue for the value-area edges, red for the POC - owner's words,
   * "value area low, value area high, plain blue; POC line color, red, by default". The blue is
   * sampled off his own reference (a royal blue, #3163d9 against its ground) and the lines ship
   * SOLID now, because his are: the dashed default predated the picture he actually runs. The
   * lines carry a WIDTH setting (the horizontal line tool's own affordance), and the VAH/VAL/POC
   * names default OFF - "it should just be lines", with the Style switch beside these rows for
   * anyone who wants the words back. */
  showVah: true,
  vahColor: '#3163d9',
  vahStyle: 'Solid',
  vahWidth: 1,
  showVal: true,
  valColor: '#3163d9',
  valStyle: 'Solid',
  valWidth: 1,
  levelNames: false,
  /* The POC ships as the busiest ROW with the line at the exact price. The row needs no paint of
     its own any more - in the reference the busiest row is simply the longest bar, and the line
     is the loudest mark the level makes. */
  showPoc: true,
  pocColor: '#e13c4a',
  pocStyle: 'Solid',
  pocWidth: 1,
  showDevPoc: false,
  devPocColor: '#7ea3c9',
  devPocStyle: 'Solid',
  showDevVa: false,
  devVaColor: '#4a6d99',
  devVaStyle: 'Solid',
  /* THE BOX IS THE TOOL'S SURFACE. His reference draws the range as a panel: a slate fill a step
     lighter and a step bluer than the chart behind it, under the rows, over the whole rectangle
     the two anchors describe. Sampled, the shift is small on purpose - the box says "this is the
     range" without shouting over the footprint. Shipped translucent so the candles keep a pulse
     under it; the row gaps show it through, which is what separates the rows on his picture. */
  histogramBox: '#2e3d554d',

  /* ---- Info label (the reference's "Show Info, Background") ---- */
  /* ON, because the reference ships it on: `tools.defaultLine.profile.showInfo` is true on ten of
     the thirteen charts in the owner's own install. It shipped OFF here on the argument that a
     panel of numbers is the tool talking before it is asked - which is a good argument about a
     panel nobody asked for, and the wrong argument about THIS one. Every figure on it is the
     measure tool's, and a fixed-range profile with no reading beside it is a blue shape: you can
     see where volume piled up and you cannot say what the range did. That silence is most of why
     the object read as a stub.
     It is still one switch, and the switch is still in this drawing's own settings. */
  showInfo: true,
  infoBackground: true,
  /* A shade LIGHTER than the plot, not darker: the label has to lift off the chart to be read at a
     glance, and a panel the colour of the background is a panel nobody can see the edge of. */
  infoColor: '#222634',

  /* ---- The desktop app's rows ---- */
  /* Its frame: "Border color" and "Dash custom, defined" - a checkbox that turns a custom dash on
     and the dash it turns on, which is how that dialog words it. Transparent by default, because
     a box round every profile is scaffolding. */
  borderColor: '#00000000',
  dashCustom: false,
  dashDefined: 'Dashed',
  textType: 'Volume',
  candleType: 'None',
  /* The one-pixel gap that makes a histogram read as rows. The desktop app lets you take it away,
     and on a very fine grid taking it away is right - the gaps start eating the bars. */
  removeMargin: false,
  /* A CEILING IN PIXELS, on top of the percentage. The two are not the same control: the share of
     the box keeps two profiles comparable, the pixel cap stops a wide selection from painting a
     histogram half the plot across. The reference ships the cap; we ship both. */
  /* OFF, 2026-10-02: the owner's reference has no pixel cap - the width is 30% of the box and
     nothing else, and that is the tool he compared against and asked to match one-to-one. The
     cap's own argument (a long range painting a wall of opaque bars) still exists for anyone
     dragging across four hundred bars, so it stays as a switch; it just no longer speaks for
     every profile that never chose it. */
  maxWidthOn: false,
  /* 250, WHICH IS THE REFERENCE'S OWN NUMBER - `appearance.maxWidth` on the profile tool, with
     `limitWidth` true beside it. 180 was picked here by eye and it is the wrong side of the one
     number that was available to copy. */
  maxWidthPx: 250,

  /* WHERE THE HISTOGRAM SITS IN THE STACK.
   *
   * Behind the price is what both references do, and on a bare candle chart it is right: the
   * profile is context, price is the reading. But THIS chart ships with Delta Cluster on. Cluster
   * boxes are opaque and cover the whole bar, so a profile underneath them is not quiet - it is
   * gone, and a new user who drops the tool and sees nothing concludes it is broken.
   *
   * The reason it had to go behind in the first place was a saturated teal-and-red palette that
   * muddied every bar it crossed. The grey-and-blue one does not: over the candles it veils them
   * slightly and they read straight through, which costs almost nothing on a clean chart and
   * costs everything less than being invisible on the shipped one. So the default is IN FRONT,
   * and behind is one switch away for anyone running bare candles. */
  behindPrice: false,

  /* ---- Ours, beyond either reference ---- */
  gradient: false,
  rotateGradient: false,
  tipGradient: false,
  /* OFF: the hollow box described above. Still a control, because Exocharts draws one and
     someone who has learnt that tool will look for it. */
  pocBorder: false,
  pocFullSpan: false,
  rawPoc: false,
  showVa: true,
};

/* THE GROUND THIS IS DRAWN ON IS NOT ALWAYS DARK.
 *
 * Eleven backgrounds ship and four of them are light. A colour chosen only against a near-black is
 * a colour that is wrong for a quarter of the people who open the tool, and the two that were
 * worst are the ones carrying the most meaning: the info panel was a dark slab on a white chart,
 * and the POC - the single most important price on a profile - was pale gold on white, which is
 * very close to nothing at all.
 *
 * These are the defaults for a LIGHT ground, and only for the keys whose dark value genuinely
 * fails there. A colour the user has actually chosen is never touched: the point of an unset value
 * is that it follows the chart, and the point of a set one is that it does not.
 */
const LIGHT_DEFAULTS = {
  /* The same four-step red/orange idea, run the other way: on white the tails have to be LIGHTER
     than the value area, or the quiet rows are the loudest thing on the chart. Opaque here too,
     for the same reason - a light-ground chart has opaque cluster cells on it as well. */
  upColor: '#e0b183',
  downColor: '#dda49e',
  vaUpColor: '#c8862f',
  vaDownColor: '#c0463e',
  pocColor: '#8f2f2f',
};

/* Two of them are not a light/dark pair at all - they are FURNITURE, and the product already
   derives its furniture from whatever ground is loaded. Hard-coding a blue-grey panel put a
   blue-tinted card on the neutral Exo grounds and a dark card on the light ones; borrowing the
   palette's own panel means the label belongs to every ground that ships, including the four
   nobody has thought of yet. Still a per-drawing setting: choosing a colour opts out of this. */
const THEMED = {
  infoColor: () => rgbaHex(PALETTE.panel2 || PALETTE.panel || '#222634', 1),
  valuesColor: () => PALETTE.inkDim || '#9598a1',
};

/** '#rrggbb' plus an alpha, as the 8-digit hex the rest of this module speaks. */
function rgbaHex(hex, a) {
  const h = String(hex).replace('#', '').slice(0, 6);
  return '#' + h + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
}

/** Whether this profile's histogram belongs under the candles. Read by the drawing layer, which
    decides which pass a drawing appears in before it knows anything else about it. */
export const drawsUnderPrice = (d) => optOf(d, 'behindPrice') !== false;

/** True when the chart is drawn on a light ground; perceptual, because green carries the weight. */
function lightGround() {
  const h = String(PALETTE.bg || '#131722').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  if (!Number.isFinite(n)) return false;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 >= 0.5;
}

/* THE RIGHT-GUTTER PROFILE WEARS THE SAME FOUR COLOURS (21z.64).
 *
 * The auto (visible-range) profile in the right gutter is drawn by draw.js, which cannot import
 * this file - this file imports draw.js. But the owner reads both profiles as ONE THING - his
 * words about the fixed-range one are his words about the gutter one: "my tradingview profile
 * has a mix 50-50, red on the top and orange on the bottom" - so the two have to answer with the
 * same palette, and ONE of them has to own it. This one does: it shipped first, he tuned it
 * ("maybe we can do red and orange"), and the gutter reads these values through this helper, so
 * a future re-tune of the fixed-range palette moves the auto profile with it. draw.js falls back
 * to its old greys if the caller sends nothing. */
export function sideProfilePalette() {
  const src = lightGround() ? LIGHT_DEFAULTS : DEFAULTS;
  return { up: src.upColor, down: src.downColor, vaUp: src.vaUpColor, vaDown: src.vaDownColor };
}

/* The first build's names, so a profile drawn before this one does not silently reset. */
const RENAMED = {
  frvpBarType: (v, out) => {
    out.volume = v === 'Volume' ? 'Total' : v === 'Delta' ? 'Delta' : 'Bid-Ask';
  },
  /* A STORED ROW COUNT CARRIES ITS LAYOUT WITH IT.
   *
   * These only wrote the number, which was harmless while the shipped layout was the one that
   * reads a number. It stopped being harmless the moment Automatic became the default: a profile
   * drawn in the first build with ninety rows set on it would come back reading its rows off the
   * range and quietly ignoring the ninety, and a migration that drops the setting it is migrating
   * is not a migration. Someone who typed a number meant the number. */
  frvpRows: (v, out) => { out.rowSize = v; out.rowsLayout = 'Number Of Rows'; },
  frvpTicksPerRow: (v, out) => { out.rowSize = v; out.rowsLayout = 'Ticks Per Row'; },
  frvpShowStats: (v, out) => { out.showInfo = v; },
  frvpVaLine: (v, out) => { out.showVah = v; out.showVal = v; },
  /* The range candle was a switch before it was a TYPE. On means the plain OHLC bar, which is
     what that switch used to draw. */
  frvpShowOhlc: (v, out) => { out.candleType = v ? 'OHLC' : 'None'; },
};

/* The first build wrote the row layout in sentence case. The KEY did not change, only the words,
   so this is a value normalisation rather than a rename - and it has to run before the stored
   value is returned, or a profile drawn an hour ago reads back a layout that is not in the list. */
const LEGACY_VALUES = {
  rowsLayout: { 'Number of rows': 'Number Of Rows', 'Ticks per row': 'Ticks Per Row' },
};

/** Read one setting off a drawing, falling back to the default. Stored keys are `frvp`-prefixed. */
export function optOf(d, k) {
  const v = d['frvp' + k[0].toUpperCase() + k.slice(1)];
  if (v !== undefined && v !== null) return (LEGACY_VALUES[k] && LEGACY_VALUES[k][v]) || v;
  /* An older drawing may carry the same decision under an older name. Reading it here rather than
     rewriting the stored object keeps this a pure function - the migration happens on the next
     save, when the dialog writes the new key. */
  for (const [oldKey, map] of Object.entries(RENAMED)) {
    if (d[oldKey] === undefined || d[oldKey] === null) continue;
    const out = {};
    map(d[oldKey], out);
    if (out[k] !== undefined) {
      if (k === 'rowSize' && oldKey === 'frvpRows' && d.frvpRowsLayout === 'Ticks per row') continue;
      return out[k];
    }
  }
  if (THEMED[k]) return THEMED[k]();
  if (lightGround() && LIGHT_DEFAULTS[k] !== undefined) return LIGHT_DEFAULTS[k];
  return DEFAULTS[k];
}

/* ------------------------------------------------------------------ colour */

/** Split '#rrggbb' or '#rrggbbaa' into its channels; alpha defaults to 1. */
function rgba(hex, mul = 1) {
  const h = String(hex || '#888888').replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(s.slice(0, 6), 16);
  const a = s.length >= 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a * mul))})`;
}
const isVisible = (hex) => {
  const h = String(hex || '').replace('#', '');
  return !!h && !(h.length >= 8 && parseInt(h.slice(6, 8), 16) === 0);
};

/**
 * The row fill. Flat by default, because that is what the reference draws and because a wall of
 * gradients is the first thing that reads as decoration; the Exocharts gradient triple is still
 * here for anyone who wants their profile to look like their desktop app.
 *
 * `tip` pushes the whole ramp into the last third so the colour concentrates where the bar ends,
 * which is where the eye reads the shape from; `rotate` runs it down the row instead of along it.
 */
function barPaint(ctx, col, x0, x1, y0, y1, o) {
  if (!o.gradient) return rgba(col);
  const g = o.rotateGradient
    ? ctx.createLinearGradient(0, y0, 0, y1)
    : ctx.createLinearGradient(x0, 0, x1, 0);
  /* THE RAMP RUNS THROUGH TONE, NOT THROUGH ALPHA.
   *
   * It used to fade the colour from a fifth of its opacity up to full, which on a bare candle
   * chart looks identical to this and on THIS chart brings back the exact fault the flat rows
   * were just cured of: a translucent bar takes its colour from whatever it crosses, so the dim
   * end of every row came out one shade over empty chart and another over a cluster cell, and the
   * silhouette changed colour along its own length. Mixing toward the ground instead gives the
   * same picture where there is nothing behind, and the same picture where there is. */
  if (o.tipGradient) {
    g.addColorStop(0, rampStop(col, 0.12));
    g.addColorStop(0.6, rampStop(col, 0.3));
    g.addColorStop(1, rgba(col));
  } else {
    g.addColorStop(0, rampStop(col, 0.22));
    g.addColorStop(1, rgba(col));
  }
  return g;
}

/** The colour mixed `f` of the way from the chart's ground toward itself, as HEX, so it can go
 *  anywhere a colour setting goes. This is what "dimmer" has to mean on a chart with opaque cells
 *  underneath: reaching for alpha instead makes the row take its colour from whatever it crosses,
 *  which is the fault the flat rows were cured of and which creeps back wherever a fade is
 *  written as an opacity. Whatever alpha the colour itself carries is preserved. */
function mixHex(hex, f) {
  const h = String(hex || '#888888').replace('#', '');
  const src = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(src.slice(0, 6), 16);
  const bg = parseInt(String(PALETTE.bg || '#131722').replace('#', '').slice(0, 6), 16);
  const ch = (sh) => Math.round((((n >> sh) & 255) * f) + (((bg >> sh) & 255) * (1 - f)));
  const hx = (v) => v.toString(16).padStart(2, '0');
  return '#' + hx(ch(16)) + hx(ch(8)) + hx(ch(0)) + (src.length >= 8 ? src.slice(6, 8) : '');
}

/** One stop on a bar's ramp: the colour mixed `f` of the way from the chart's ground toward
 *  itself, OPAQUE - or rather, carrying whatever alpha the colour itself was given, so a user who
 *  picks a translucent row still gets one and the ramp adds no transparency of its own. */
function rampStop(hex, f) {
  const h = String(hex || '#888888').replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(s.slice(0, 6), 16);
  const a = s.length >= 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1;
  const bg = parseInt(String(PALETTE.bg || '#131722').replace('#', '').slice(0, 6), 16);
  const ch = (sh) => Math.round((((n >> sh) & 255) * f) + (((bg >> sh) & 255) * (1 - f)));
  return `rgba(${ch(16)},${ch(8)},${ch(0)},${a})`;
}

/**
 * What a row's label says, per the desktop app's Text type.
 *
 * Imbalance is the ratio of the heavier side to the lighter one, printed with the side that won -
 * "3.2x" on its own would leave the reader to work out which way, which is the one thing the
 * number exists to say. A row with nothing on one side is unbounded rather than infinite, so it
 * prints the side alone.
 */
function rowText(r, type) {
  if (type === 'Delta') return (r.delta >= 0 ? '+' : '') + short(r.delta);
  if (type === 'Bid-Ask') return `${short(r.bidVol)} x ${short(r.askVol)}`;
  if (type === 'Imbalance') {
    const hi = Math.max(r.bidVol, r.askVol);
    const lo = Math.min(r.bidVol, r.askVol);
    const side = r.askVol >= r.bidVol ? 'A' : 'B';
    if (!lo) return hi ? `${side} ${short(hi)}` : '';
    return `${side} ${(hi / lo).toFixed(1)}x`;
  }
  return short(r.total);
}

/* A rounded rectangle path, because every panel in this product has one and a hard-cornered box
   floating over a chart is the first thing that reads as drawn by a program rather than designed.
   Written out rather than using ctx.roundRect: the bench renders on node-canvas and the chart on
   four browsers, and one of them will be the one that does not have it. */
function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function dashFor(style) {
  return style === 'Dashed' ? DASH_PATTERNS.Dashed || [6, 5]
    : style === 'Dotted' ? DASH_PATTERNS.Dotted || [1, 3]
      : [];
}

/* ------------------------------------------------------------- the row grid */

/**
 * The row grid, in PRICE.
 *
 * THREE LAYOUTS, because the two references disagree and the manual spells the disagreement out:
 * TradingView cuts the range into a fixed NUMBER OF ROWS, Exocharts takes the row height straight
 * from the chart's tick and the manual's own advice for matching the two is "make sure that the
 * rows layout setting is set on 'ticks per row'". Both are here and both are honest, and the
 * shipped one is Ticks Per Row - the owner's TradingView Inputs, which is the chart he reads
 * (2026-10-01); Automatic is Exocharts' model with the tick count fixed at one.
 *
 * Whichever layout is chosen, ONE governor sits after it: a row is never drawn thinner than it
 * can be read. It can only ever make rows COARSER, so it cannot turn a legible profile into the
 * sawtooth it exists to prevent. It is also why the grid is returned as a STEP rather than a row
 * count - the same range over the same data gives the same rows at every zoom until the zoom
 * makes them unreadable, and then it gives a whole multiple of them, never a re-cut into
 * unrelated buckets.
 */
export function rowStepFor(g, d, lo, hi) {
  const span = Math.max(1e-9, hi - lo);
  const tick = Number(d.frvpTick) > 0 ? Number(d.frvpTick) : (g.tickSize > 0 ? g.tickSize : 1);
  const size = Math.max(1, Math.round(optOf(d, 'rowSize')));
  const layout = optOf(d, 'rowsLayout');
  /* THE TICK IS THE QUANTUM IN EVERY LAYOUT: a row that is not a whole number of ticks straddles
     the grid the data itself sits on, which shows up as rows that alternate light and heavy for
     no reason in the market.
     Automatic asks for ONE of them and lets the two governors below decide whether it can have
     it. Nothing here reads the range's length in bars any more - see ROW_LAYOUTS. */
  /* TICKS PER ROW COUNTS THE VENUE'S OWN TICKS - the unit TradingView counts - and only
     falls down the grids when the venue has not answered. Owner, 2026-10-01, reporting it a
     second time: "when I have 500 on trading view ticks per row the chart isn't big squares
     it's like super small candles but here it's like big squares for some reason I wonder if
     it's like reverted". Nothing was reverted: 21z.46 counted the RECORDED grid ($1 on BTCUSD),
     so his 500 drew a $500 row where his TV draws 500 x 0.10 = $50. g.exchangeTick is the
     venue's own quoting step - the same number the price decimals and the cluster grid already
     follow - so his number now means the same row height on both charts. The volume still SUMS
     the recorded $1 cells, so nothing claims a resolution the data does not have; frvpTick
     stays the per-drawing override; g.finestTick covers a venue with no tick table; the
     display tick is the last resort. */
  const raw = Number(d.frvpTick) > 0 ? Number(d.frvpTick)
    : Number(g.exchangeTick) > 0 ? g.exchangeTick
      : Number(g.finestTick) > 0 ? g.finestTick : tick;
  const q = layout === 'Ticks Per Row' ? raw : tick;
  const want = layout === 'Ticks Per Row'
    ? q * size
    : layout === 'Automatic'
      ? tick
      : span / Math.max(4, Math.min(2000, size));
  let step = Math.max(q, Math.round(want / q) * q);

  const pxPerPrice = Math.abs(g.yOf(lo) - g.yOf(hi)) / span;
  if (pxPerPrice > 0) {
    const minStep = MIN_ROW_PX / pxPerPrice;
    if (step < minStep) step = q * Math.ceil(minStep / q);
  }
  if (span / step > MAX_ROWS) step = q * Math.ceil(span / MAX_ROWS / q);
  /* A venue tick of 0.1 lands q * size on float dust (500 * 0.1 = 50.00000000000001), and a row
     edge a hair off the grid is a bucket that comes and goes with the range. One decimal
     clean-up - the same trick the chart's own tick setter uses; eight decimals covers any tick
     a venue quotes. */
  return +step.toFixed(8);
}

/* --------------------------------------------------------------- the maths */

/* THE BOX, IN PRICE.
 *
 * TradingView's profile is bounded by the RECTANGLE its two anchors describe: rows tile the box
 * from its bottom edge to its top, and volume that traded outside the box's price extent does not
 * enter the rows, the POC or the value area - the manual's own row-height formula runs from
 * "Histogram Top - Histogram Bottom". Ours stored the anchors' prices and deliberately ignored
 * them (a sloppy vertical drag cropping the profile was feared more than it was met). The owner's
 * 2026-10-02 ruling is one-to-one with the reference, so profiles drawn from now on carry
 * `frvpBoxV2` and the box governs: the tint fills the rectangle, the rows tile it, the volume
 * outside it is excluded. Drawings from before the flag carry no opinion - they keep today's
 * behaviour (the box is the range's own high and low), so nothing already on a chart silently
 * crops, and redrawing one adopts the reference's physics.
 *
 * Null means "no box on this drawing" - legacy, or anchors without prices - and every caller
 * falls back to the data extent, which keeps one behaviour in one place. */
export function boxExtentOf(d) {
  if (!d || d.frvpBoxV2 !== true || !d.points || d.points.length < 2) return null;
  const a = Number(d.points[0].price);
  const b = Number(d.points[1].price);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return [Math.min(a, b), Math.max(a, b)];
}

/**
 * Build the profile over `bars` on a price grid of `step`.
 *
 * `box` - a [lo, hi] price extent from boxExtentOf - bounds the profile the reference's way:
 * cells outside it do not exist. Null keeps the whole range.
 *
 * `rows` runs HIGH to LOW, like every other profile in this codebase, so index 0 is the top of the
 * range. Each row carries the price of its LOW edge and four splits of the same volume:
 *
 *   up / down    which DIRECTION the bar that traded it closed - TradingView's split, and the only
 *                one a tool without a footprint can compute
 *   bid / ask    which side of the book the AGGRESSOR took - the real one, and ours
 *
 * They answer different questions and both are worth having: up/down says "this level filled while
 * the market was rising", bid/ask says "this level filled because someone lifted the offer".
 */
export function buildProfile(bars, step, vaPct, box = null) {
  const bLo = box ? box[0] : -Infinity;
  const bHi = box ? box[1] : Infinity;
  const inBox = (p) => p >= bLo && p <= bHi;
  const cells = aggregateCells(bars).filter((c) => inBox(c.price));
  if (!cells.length) return null;

  let lo = Infinity;
  let hi = -Infinity;
  for (const c of cells) {
    if (c.price < lo) lo = c.price;
    if (c.price > hi) hi = c.price;
  }
  const base = Math.floor(lo / step) * step;
  const n = Math.max(1, Math.floor((hi - base) / step) + 1);
  const idx = (price) => Math.min(n - 1, Math.max(0, Math.floor((price - base) / step)));

  const buckets = Array.from({ length: n }, (_, i) => ({
    price: base + i * step,
    bidVol: 0, askVol: 0, upVol: 0, downVol: 0, trades: 0, delta: 0, total: 0,
  }));
  for (const c of cells) {
    const b = buckets[idx(c.price)];
    b.bidVol += c.bidVol;
    b.askVol += c.askVol;
    b.trades += c.trades || 0;
  }
  /* Up/down needs the BAR the cell came from, which the merged cell map has thrown away - so it
     is walked separately rather than inferred, because inferring it from the cell's own delta
     would be a different number wearing the same name. Same box rule as the cells: a bar outside
     the box does not exist. */
  for (const bar of bars) {
    const up = (bar.close ?? 0) >= (bar.open ?? 0);
    for (const c of bar.cells) {
      if (!inBox(c.price)) continue;
      const b = buckets[idx(c.price)];
      const v = c.bidVol + c.askVol;
      if (up) b.upVol += v;
      else b.downVol += v;
    }
  }
  for (const b of buckets) {
    b.delta = b.askVol - b.bidVol;
    b.total = b.bidVol + b.askVol;
  }

  const rows = buckets.filter((b) => b.total > 0).reverse(); // high -> low
  if (!rows.length) return null;

  const va = valueAreaOf(rows, Math.max(0.05, Math.min(0.999, vaPct / 100)));
  /* The RAW poc is the busiest single tick, which on a coarse grid is a different price from the
     busiest row - the reference exposes both because they answer different questions: the row is
     where the market spent its time, the tick is where one price did the work. */
  const rawPoc = valueAreaOf(cells, 0.68).poc;

  let totalVolume = 0;
  let totalDelta = 0;
  let totalTrades = 0;
  let maxTotal = 0;
  let maxDelta = 0;
  let maxSide = 0;
  let maxUD = 0;
  for (const r of rows) {
    totalVolume += r.total;
    totalDelta += r.delta;
    totalTrades += r.trades;
    if (r.total > maxTotal) maxTotal = r.total;
    if (Math.abs(r.delta) > maxDelta) maxDelta = Math.abs(r.delta);
    /* ONE scale for both columns of the ladder. Scaling each side to its own maximum would draw
       two pictures that cannot be compared to each other, which is the only thing that view is
       for. */
    if (r.bidVol > maxSide) maxSide = r.bidVol;
    if (r.askVol > maxSide) maxSide = r.askVol;
    /* ...and one for the overlap pair, whose sides are the up/down (or bid/ask split by row) -
       a different quantity from the ladder's columns, with its own maximum. The overlap modes
       draw each side against THIS so no row can outgrow its own histogram. */
    if (r.upVol > maxUD) maxUD = r.upVol;
    if (r.downVol > maxUD) maxUD = r.downVol;
  }

  return {
    rows,
    step,
    lo: rows[rows.length - 1].price,
    hi: rows[0].price + step,
    poc: va.poc,
    vah: va.vah + step,        // the value area's OUTER edges, so a line on it bounds the rows
    val: va.val,
    rawPoc,
    maxTotal: Math.max(1, maxTotal),
    maxDelta: Math.max(1, maxDelta),
    maxSide: Math.max(1, maxSide),
    maxUD: Math.max(1, maxUD),
    totalVolume,
    totalDelta,
    totalTrades,
  };
}

/* THE PROFILE IS BUILT ONCE PER FRAME, NOT ONCE PER PASS.
 *
 * Splitting the paint into an under-pass and an over-pass doubled the work behind it: both passes
 * need the rows, the value area and the POC, and both were rebuilding them from every cell in the
 * range. Measured over a twelve-hundred-bar range - thirty thousand cells, which is an ordinary
 * week - that is 1.9ms of a 16.7ms frame thrown away, per profile, before anything is drawn.
 *
 * The key is everything the answer depends on: the two anchors, the row grid, the value-area
 * percentage, how many bars are in the range, and the last bar's volume - which is what changes
 * when the live bar updates and nothing else does.
 */
const profileCache = new Map();
let builds = 0;
/** How many profiles have actually been built. A frame counter that climbs is a cache that is
    missing, which is the only symptom this has from outside. */
export const profileBuilds = () => builds;
/* `getBars` is a THUNK, not the bars.
 *
 * Every caller had to cut the range out of the loaded window before it could ask - a scan of
 * several thousand bars and a fresh array, per profile, per frame, thrown away unread on the
 * ninety-nine frames in a hundred that hit the cache. The callers now find the range's INDEX
 * bounds, which costs a binary search and allocates nothing, and hand over a function that
 * builds the slice only if the answer is actually going to be computed. */
function profileFor(getBars, step, vaPct, key, box = null) {
  const hit = profileCache.get(key);
  if (hit !== undefined) return hit;
  builds++;
  const vp = buildProfile(getBars(), step, vaPct, box);
  if (profileCache.size > 24) profileCache.clear();
  profileCache.set(key, vp);
  return vp;
}

/** First index whose bar starts at or after `t`, by bisection. `bars` is time-ordered, which is
 *  the whole reason a scan was never the right shape for this. */
function lowerBound(bars, t) {
  let lo = 0;
  let hi = bars.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (bars[m].timeStart < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** The index range of the bars between two stamps, inclusive, or null when there are none. */
function rangeIndices(bars, t0, t1) {
  if (!bars || !bars.length) return null;
  const i0 = lowerBound(bars, t0);
  let i1 = lowerBound(bars, t1 + 1) - 1;
  if (i1 >= bars.length) i1 = bars.length - 1;
  return i0 <= i1 && i0 >= 0 ? [i0, i1] : null;
}

/**
 * Where the POC and the value area STOOD at each bar of the range.
 *
 * This is the reading a static profile cannot give: a POC that walked steadily up says the level
 * was accepted, one that snapped back to the same price every time says it was defended. It is
 * O(bars x rows) and the range can be long, so the answer is cached against the exact question -
 * a new frame with nothing changed re-uses it rather than recomputing a thousand value areas.
 */
const devCache = new Map();
export function developingSeries(bars, step, vaPct, id, box = null) {
  const pct = Math.max(0.05, Math.min(0.999, vaPct / 100));
  const bLo = box ? box[0] : -Infinity;
  const bHi = box ? box[1] : Infinity;
  const vaAt = (acc) => {
    const rows = [...acc.entries()].sort((a, b) => b[0] - a[0])
      .map(([price, total]) => ({ price, total }));
    const va = valueAreaOf(rows, pct);
    return { poc: va.poc, vah: va.vah + step, val: va.val };
  };
  const fold = (acc, bar) => {
    for (const c of bar.cells) {
      if (c.price < bLo || c.price > bHi) continue;
      const p = Math.floor(c.price / step) * step;
      acc.set(p, (acc.get(p) || 0) + c.bidVol + c.askVol);
    }
  };
  if (!bars.length) return [];

  let st = devCache.get(id);
  /* Any change to the grid or the percentage makes every value in the series a different number,
     and a range that has SHRUNK cannot be extended from where it was. Both start again. */
  if (st && (st.step !== step || st.pct !== pct || st.n > bars.length
    || (st.n > 0 && st.t0 !== bars[0].timeStart))) st = null;
  if (!st) {
    if (devCache.size > 24) devCache.clear();
    st = { step, pct, n: 0, acc: new Map(), out: [], t0: bars[0].timeStart };
    devCache.set(id, st);
  }

  /* Fold forward only the bars that have SETTLED since the last ask. On a range that is not
     moving that is none of them, and the whole call is a clone and one value area. */
  for (let i = st.n; i < bars.length - 1; i++) {
    fold(st.acc, bars[i]);
    st.out.push(vaAt(st.acc));
    /* The prefix grew, so whatever was memoised for the forming bar describes a shorter series. */
    st.series = null;
    st.liveKey = null;
  }
  st.n = bars.length - 1;

  /* The LAST bar is the one that is still forming, so its value is computed against a copy and
     the settled accumulator is left alone. This is the whole point of the split: the series was
     rebuilt from bar zero every time the tape moved, which over a range of fifteen hundred bars
     is 67ms - four dropped frames, per profile, per tick, on a switch that is one click away in
     the Style tab. Now the settled prefix is paid for once. */
  /* ...and when the forming bar has not moved either, the answer is the answer: the same array
     comes back, so a caller can compare by identity and a frame where nothing changed at all
     costs a map lookup. The live bar is identified by what actually changes in it. */
  const bar = bars[bars.length - 1];
  const liveKey = `${bar.timeStart}|${bar.timeEnd}|${bar.volume}`;
  if (st.liveKey === liveKey && st.series) return st.series;

  const live = new Map(st.acc);
  fold(live, bar);
  st.liveKey = liveKey;
  st.series = st.out.concat(vaAt(live));
  return st.series;
}

/* ---------------------------------------------------------------- the info */

/**
 * The reference measure tool's own ten fields, in its own two columns and its own order.
 *
 * Returned as rows of [label, value, tone] rather than painted here, because the same numbers
 * belong in a tooltip and in the object tree eventually, and a function that returns a picture can
 * only ever be used to draw one.
 */
export function infoRows(vp, bars, ctx2) {
  const { dec = 1, oiSeries = null, i0 = -1, i1 = -1, rekt = null, rektFrom = null, t0, t1 } = ctx2 || {};
  const zone = displayZone();

  let hi = -Infinity;
  let lo = Infinity;
  for (const b of bars) {
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
  }
  const open = bars.length ? bars[0].open : NaN;
  const close = bars.length ? bars[bars.length - 1].close : NaN;
  const rng = close - open;
  const rngPct = open ? (rng / open) * 100 : 0;

  /* OI DELTA is the change across the range, not the total: open interest is a level, and the
     only honest thing to say about a level over a window is how much of it appeared or left. A
     range with no OI series behind it prints a dash rather than a zero. */
  let dOi = null;
  if (oiSeries && i0 >= 0 && i1 >= i0) {
    let first = null;
    let last = null;
    for (let i = i0; i <= i1 && i < oiSeries.length; i++) {
      const p = oiSeries[i];
      if (!p) continue;
      if (first === null) first = p;
      last = p;
    }
    if (first && last) dOi = (last.close ?? 0) - (first.open ?? first.close ?? 0);
  }

  /* LONG liquidations are forced SELLS and short liquidations are forced BUYS, so the long total
     is printed negative: the sign is the direction of the pressure, not a minus sign someone has
     to remember to invert in their head. */
  let lUsd = 0;
  let lN = 0;
  let sUsd = 0;
  let sN = 0;
  if (rekt && rekt.length) {
    for (const r of rekt) {
      if (r.ts < t0 || r.ts > t1) continue;
      if (r.side === 'long') { lUsd += r.usd; lN++; } else { sUsd += r.usd; sN++; }
    }
  }
  /* DASH MEANS NOT-FETCHED; ZERO MEANS NONE. The recorder keeps liquidations only from the day
     it first ran, so the era start - handed in by the loader - splits the two cases: a range
     that ends inside the recorded era with none of a side prints 0 (the reading a trader asks
     for), one that ends before it keeps the dash (nobody was recording, and a zero would lie). */
  const inEra = !(rektFrom > 0) || t1 >= rektFrom;

  const sgn = (n) => (n >= 0 ? '+' : '');
  /* The fourth slot is a SHORT form, for the narrow charts where the long one does not fit. Only
     the stamps have one, because only the stamps carry anything droppable: the weekday is a
     courtesy, and every other value here is the number itself. */
  const short2 = (ms) => stamp(zone, ms, 'tv').replace(/^[A-Za-z]{3}, /, '');
  return [
    [
      ['From', stamp(zone, t0, 'tv'), null, short2(t0)],
      ['To', stamp(zone, t1, 'tv'), null, short2(t1)],
      ['Vol', short(vp.totalVolume), null],
      ['CVD', `${sgn(vp.totalDelta)}${short(vp.totalDelta)}`, vp.totalDelta >= 0 ? 'buy' : 'sell'],
      ['ΔOI', dOi === null ? '-' : `${sgn(dOi)}${short(dOi)}`,
        dOi === null ? null : dOi >= 0 ? 'buy' : 'sell'],
    ],
    [
      ['H', fullNum(hi, dec), null],
      ['L', fullNum(lo, dec), null],
      ['ΔRng', `${sgn(rng)}${fullNum(rng, dec)}  ${sgn(rngPct)}${rngPct.toFixed(2)}%`,
        rng >= 0 ? 'buy' : 'sell'],
      ['LRekt', lN ? `-${short(lUsd)} (${lN})` : inEra ? '0' : '-', lN ? 'sell' : null],
      ['SRekt', sN ? `${short(sUsd)} (${sN})` : inEra ? '0' : '-', sN ? 'buy' : null],
    ],
  ];
}

/* THE LABEL IS MONOCHROME.
 *
 * Five of its ten values used to be tinted - two greens, two reds and a gold - which in a panel
 * this size is not information, it is decoration, and decoration is most of what "looks AI"
 * means. Every one of those numbers already carries its own sign, and a minus is a stronger
 * signal than a hue because it survives a colourblind reader, a light theme and a screenshot.
 *
 * The tone argument stays in the row data. It is what a future hover card or object tree would
 * want, and removing it would mean re-deriving direction somewhere else later. */
const toneInk = () => PALETTE.ink;

/**
 * The info label: two columns, `label: value`, on its own background.
 *
 * It was once a nine-row bordered card of my own invention, which is a dashboard panel pasted on
 * a chart and read exactly like one. The fix was never to delete the panel - the reference has a
 * panel - it was to carry the reference's fields in the reference's shape. Background and label
 * are separate switches because the reference makes them separate switches: over a quiet stretch
 * of chart the plain text is enough, and over the candles it is not.
 */
function drawInfo(ctx, cols, anchorX, alignRight, yTop, yBot, plotW, priceH, o, dim, dpr, crisp) {
  /* The panel is a rounded rectangle with a hairline edge and two columns of type on it, which is
     three different ways to be half a pixel out at once. `sn` puts all of them on the device grid;
     off the grid the edge is two rows of half-tone and every digit is resampled, and a readout
     that is softer than the chart it sits on is the tell this whole pass has been chasing. */
  const sn = (v) => (crisp === false ? v : snapTo(v, dpr || 1));
  const PAD_X = 9;
  const PAD_Y = 6;
  const LH = 14;
  const GUTTER = 20;   // between the two columns
  const KEYGAP = 14;   // the least air between a label and the number it belongs to

  /* ONE TYPE SIZE, ONE FACE, and the difference between a label and a number carried by ink alone.
     Two sizes in a panel this small is a designed card rather than a readout - a terminal prints
     one size and lets the eye find the numbers because they are brighter and right-aligned. The
     tabular face on both, or the columns reflow every time a digit changes width, which on a live
     chart is constantly and is exactly the shimmer that makes a readout feel unfinished. */
  const KEY_FONT = `11px ${PALETTE.uiNum || PALETTE.ui}`;
  const VAL_FONT = KEY_FONT;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  /* MEASURED IN FULL BEFORE ANYTHING IS PAINTED. Each column gets its own label width and its own
     value width, so the numbers form a right-aligned column of their own rather than starting
     wherever their label happened to end - the single difference between a table and a list of
     strings, and the reason the old one read as generated. */
  const measure = (grid, useShort) => {
    const metrics = grid.map((col) => {
      let kw = 0;
      let vw = 0;
      for (const row of col) {
        ctx.font = KEY_FONT;
        kw = Math.max(kw, ctx.measureText(row[0]).width);
        ctx.font = VAL_FONT;
        vw = Math.max(vw, ctx.measureText(useShort && row[3] ? row[3] : row[1]).width);
      }
      return { kw: Math.ceil(kw), vw: Math.ceil(vw), w: Math.ceil(kw + KEYGAP + vw) };
    });
    return {
      metrics,
      w: metrics.reduce((a, m) => a + m.w, 0) + GUTTER * (grid.length - 1) + PAD_X * 2,
      h: maxOf(grid, (c) => c.length) * LH + PAD_Y * 2,
    };
  };

  /* A BUDGET, and three ways to meet it. A readout that is right on a desktop panel and three
     quarters of the screen on a phone is a readout that was only ever looked at on one screen:
     first the weekday goes, then the two columns become one. Both are still the reference's ten
     fields - what changes is how they are folded, which is the part that has to fit. */
  const BUDGET = Math.max(150, plotW * 0.6);
  let grid = cols;
  let useShort = false;
  let m = measure(grid, useShort);
  if (m.w > BUDGET) {
    useShort = true;
    m = measure(grid, useShort);
  }
  if (m.w > BUDGET && cols.length > 1) {
    grid = [cols.flat()];
    m = measure(grid, useShort);
  }
  const { metrics } = m;
  const w = m.w;
  const h = m.h;

  /* Placed after measuring, never before: hanging a right-aligned label off a guessed width is
     how a label ends up half off the plot on exactly the ranges that need it most. */
  const x = sn(Math.max(2, Math.min(alignRight ? anchorX - w : anchorX, plotW - w - 2)));
  /* ABOVE the profile when there is room, BELOW it when there is not. Clamping it to the top of
     the plot instead - which is what it used to do - parks the readout on top of whatever candles
     happen to be up there, on exactly the profiles whose range reaches the top of the screen. */
  const above = yTop - h - 8;
  const y = sn(above >= LEGEND_H ? above : Math.min(yBot + 8, priceH - h - 4));

  /* THE PANEL IS OPAQUE, AND IT IS OPAQUE ON PURPOSE.
   *
   * It shipped at ninety-five percent, which is the kind of number that looks like taste and is
   * actually a defect: five percent of a saturated cluster cell is a legible fragment of somebody
   * else's number sitting between this label's key and its value. A readout with another tool's
   * digits showing through it is the single most reliable tell that a thing was assembled rather
   * than built. The chart's own panels are opaque; so is this. */
  ctx.globalAlpha = dim;
  if (o.infoBackground && isVisible(o.infoColor)) {
    /* Opaque means its COLOUR is opaque, not that it ignores the drawing's opacity slider. It
       used to force globalAlpha to 1 here, which at the default changes nothing and at any other
       setting is a control that does nothing - the whole point of verify:opacity. The panel is
       still solid against the chart at full strength, and it fades with the object like every
       other part of it. */
    /* The edge inset by half its own width on the DEVICE grid, not by a hardcoded half CSS
       pixel - that constant is only correct at a ratio of exactly one. */
    const eg = crispStroke(x, dpr || 1, 1);
    const inset = eg.width / 2;
    roundRect(ctx, x + inset, y + inset, w - eg.width, h - eg.width, 4);
    ctx.fillStyle = rgba(o.infoColor);
    ctx.fill();
    /* A hairline edge, in the same grey the rest of the product's panels wear. Without it the
       panel has no edge at all against a dark chart and reads as a smudge; with a bright one it
       reads as an alert. */
    ctx.strokeStyle = rgba(PALETTE.line);
    ctx.lineWidth = eg.width;
    ctx.stroke();
  }

  let cx = x + PAD_X;
  grid.forEach((col, ci) => {
    const cm = metrics[ci];
    col.forEach(([k, v, tone, vShort], ri) => {
      const yy = sn(y + PAD_Y + 11 + ri * LH);
      ctx.font = KEY_FONT;
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.textAlign = 'left';
      ctx.fillText(k, sn(cx), yy);
      ctx.font = VAL_FONT;
      ctx.fillStyle = toneInk(tone);
      ctx.textAlign = 'right';
      ctx.fillText(useShort && vShort ? vShort : v, sn(cx + cm.w), yy);
    });
    cx += cm.w + GUTTER;
  });
  ctx.textAlign = 'left';
  return { x, y, w, h };
}

/* ------------------------------------------------------- what the axis says */

/* WHAT THE PROFILE LAST DREW, so the axis can label it without building the profile twice.
 *
 * A level line with no price on the axis is decoration: every charting tool worth the name puts
 * the number where the eye already goes to read numbers, and its absence was the loudest thing
 * still missing from this one. The axis is OUTSIDE the drawing layer's clip, so the tags cannot
 * be painted from here - the chart draws them, in its own tag style, from what this leaves behind.
 *
 * Keyed by drawing id and written on every paint, so a profile that has scrolled off, been
 * deleted or been hidden simply stops contributing.
 */
const lastLevels = new Map();

/** The price tags this drawing wants on the axis, newest paint. */
export function axisLevelsOf(d) {
  return lastLevels.get(d.id) || null;
}

/* ---------------------------------------------------------- what it covers */

/* WHAT THE PROFILE HIDES, so the chart can stop half-printing it.
 *
 * The histogram is opaque and it is drawn IN FRONT, which is the only stacking that works on a
 * footprint chart - behind the cluster cells it is simply invisible, and the reference's answer
 * does not survive contact with an opaque grid. The cost is that a bar lands across the numbers
 * printed in the cells underneath, and half a number is the worst of the three possible states.
 * This file's neighbour says so in its own words about the candle statistics: "a half-printed
 * number reads as damage, an absent one reads as zoom."
 *
 * So the cluster text asks first. This returns the rectangles the histogram will actually fill -
 * per ROW, at each row's own length, not the bounding box, because a short row at the top of the
 * profile hides nothing and a column of numbers suppressed on its account would be the same fault
 * from the other side.
 *
 * It is pure geometry over the same cached profile the painter uses, so asking costs a map lookup
 * rather than a second build, and it can be called BEFORE the drawings are painted - which is the
 * whole point, since the cells are drawn first.
 */
/* THE HISTOGRAM'S GEOMETRY, ONCE.
 *
 * Three callers need to agree on where the bars are: the painter, the cluster text that must not
 * be printed under them, and the hit test that decides whether a click landed on the drawing.
 * They did not - the hit test worked the width out from `widthPct` alone and knew nothing about
 * the pixel cap, so the moment that cap shipped ON a long range had a grabbable band far wider
 * than the shape drawn in it, and clicks on empty chart selected the profile. A second copy of a
 * geometry is a second answer, and this is the one place it is computed.
 *
 * Null whenever there is nothing to hit: no bars in the range, or the range scrolled off.
 */
export function histogramLayout(d, g) {
  if (!d || d.type !== 'frvp' || !d.points || d.points.length < 2) return null;
  if (!g || !g.yOf || !g.xOfTime) return null;

  const t0 = Math.min(d.points[0].t, d.points[1].t);
  const t1 = Math.max(d.points[0].t, d.points[1].t);
  const all = g.allBars || g.bars || [];
  const span = rangeIndices(all, t0, t1);
  if (!span) return null;
  const [i0, i1] = span;

  const box = boxExtentOf(d);
  let plo = Infinity;
  let phi = -Infinity;
  if (box) {
    [plo, phi] = box;
  } else {
    for (let i = i0; i <= i1; i++) {
      const b = all[i];
      if (b.low < plo) plo = b.low;
      if (b.high > phi) phi = b.high;
    }
  }
  if (!Number.isFinite(plo) || !Number.isFinite(phi)) return null;

  const x0 = Math.min(g.xOfTime(t0), g.xOfTime(t1));
  const x1 = Math.max(g.xOfTime(t0), g.xOfTime(t1));
  const vx0 = Math.max(0, x0);
  const vx1 = Math.min(g.plotW, x1);
  if (vx1 - vx0 < 2) return null;

  const n = i1 - i0 + 1;
  const step = rowStepFor(g, d, plo, phi, n);
  const last = all[i1];
  const key = `${t0}|${t1}|${step}|${optOf(d, 'vaPct')}|${n}|${last.volume}|${last.timeEnd}|${box ? box[0] + '/' + box[1] : ''}`;
  const vp = profileFor(() => all.slice(i0, i1 + 1), step, optOf(d, 'vaPct'), key, box);
  if (!vp) return null;

  const boxW = Math.max(2, x1 - x0);
  let maxW = Math.max(14, Math.min(vx1 - vx0,
    boxW * (Math.max(5, Math.min(100, optOf(d, 'widthPct'))) / 100)));
  if (optOf(d, 'maxWidthOn')) maxW = Math.max(14, Math.min(maxW, optOf(d, 'maxWidthPx')));
  const right = optOf(d, 'placement') === 'Right';
  const baseX = right ? vx1 : vx0;
  const dir = right ? -1 : 1;
  return {
    vp, step, maxW, baseX, dir,
    /* The band the bars live in, as a plain rectangle: the widest a row can reach, over the price
       extent the profile actually covers. */
    bx0: Math.min(baseX, baseX + dir * maxW),
    bx1: Math.max(baseX, baseX + dir * maxW),
    by0: Math.min(g.yOf(vp.hi), g.yOf(vp.lo)),
    by1: Math.max(g.yOf(vp.hi), g.yOf(vp.lo)),
    /* The BOX the anchors describe: the full span of the range, over the profile's price extent -
       the tint rectangle, which is wider than the histogram and older drawings share it. */
    fx0: vx0,
    fx1: vx1,
    fy0: Math.min(g.yOf(phi), g.yOf(plo)),
    fy1: Math.max(g.yOf(phi), g.yOf(plo)),
  };
}

export function occlusionRects(d, g) {
  if (!d || d.type !== 'frvp' || d.hidden) return null;
  /* A profile that draws BEHIND price hides nothing: the cells are painted over it. */
  if (optOf(d, 'behindPrice') !== false) return null;
  if (!optOf(d, 'showProfile')) return null;

  const lay = histogramLayout(d, g);
  if (!lay) return null;
  const { vp, step, maxW, baseX, dir } = lay;
  const volume = optOf(d, 'volume');

  const out = [];
  for (const r of vp.rows) {
    /* The overlap modes draw each side from the row's origin - the row's reach is the LONGER
       side against the shared side scale - and the ladder fills from both ends, so what it covers
       is the whole width wherever either column reaches. Taking the total's share of it would
       leave the far column's numbers reported as clear when they are not. */
    const w = volume === 'Bid-Ask Ladder'
      ? Math.max((r.bidVol / vp.maxSide), (r.askVol / vp.maxSide)) * maxW
      : volume === 'Delta'
        ? (Math.abs(r.delta) / vp.maxDelta) * maxW
        : volume === 'Total'
          ? (r.total / vp.maxTotal) * maxW
          : Math.max(r.upVol, r.downVol) / vp.maxUD * maxW;
    if (w < 1) continue;
    const yT = g.yOf(r.price + step);
    const yB = g.yOf(r.price);
    out.push({
      x0: Math.min(baseX, baseX + dir * w),
      x1: Math.max(baseX, baseX + dir * w),
      y0: Math.min(yT, yB),
      y1: Math.max(yT, yB),
    });
  }
  return out.length ? out : null;
}

/* ------------------------------------------------------------------ paint */

/** Every setting the painter consults, read once. */
function optionsOf(d) {
  const o = {};
  for (const k of Object.keys(DEFAULTS)) o[k] = optOf(d, k);
  return o;
}

/**
 * Paint one fixed-range profile.
 *
 * `pts` are the anchors already in screen space; `d` is the drawing; `g` is the chart geometry.
 */
export function drawFrvp(ctx, d, pts, g, { hovered, selected, layer, alpha } = {}) {
  const o = optionsOf(d);
  /* THE DEVICE LATTICE.
   *
   * Every rectangle below used to be filled at whatever fraction of a pixel its arithmetic landed
   * on, and a rectangle at a fractional coordinate is resampled across two columns of pixels. On
   * a chart whose footprint cells are painstakingly snapped, the profile was the one object drawn
   * a notch softer than everything around it - which is not a shape anyone can name, it is just
   * the feeling that the tool is cheaper than the thing beside it.
   *
   * `sn` snaps a coordinate to a whole device pixel and `hair` is one device pixel wide, so a
   * hairline is a hairline rather than one-and-a-half pixels of grey. Both go through the chart's
   * own `crisp` flag, which is false while the viewport is moving: a drag keeps its sub-pixel
   * positions and stays smooth, and everything lands on the grid the moment the hand stops. That
   * is the bars' own bargain, and the profile now takes the same side of it. */
  const dpr = deviceRatio(g);
  const crisp = g.crisp !== false;
  const sn = (v) => (crisp ? snapTo(v, dpr) : v);
  const hair = 1 / dpr;

  /* The weight everything here is drawn at. It used to be the locked fade and nothing else, so a
     profile the user had set to 40% opacity came out at full strength - the slider moved, the
     value reached the context, and this line overwrote it before the first row was filled. The
     caller passes what the drawing is actually worth; the fallback is the old behaviour, for the
     harness that calls this function directly. */
  const dim = alpha != null ? alpha : (d.locked ? 0.65 : 1);
  /* THE PROFILE IS TWO OBJECTS IN ONE.
   *
   * The histogram is CONTEXT - where the market has already been - and belongs behind the candles,
   * which is where both references put it and the single thing that most separated this from
   * them. The levels, the developing pair, the summary candle and the info label are READINGS
   * about the range, and a POC line hidden behind a candle is a POC line nobody can use.
   *
   * `layer` is undefined for callers that have not been split - the gate, and anything drawing a
   * preview - and those get the whole object in one pass. */
  /* A profile set to draw OVER price has no under-pass at all: everything it paints belongs to
     the over-pass, and letting the under-pass through would paint the histogram twice. */
  const behind = optOf(d, 'behindPrice') !== false;
  const under = behind ? layer !== 'over' : layer === undefined || layer === 'over';
  const over = layer !== 'under';

  const t0 = Math.min(d.points[0].t, d.points[1].t);
  const t1 = Math.max(d.points[0].t, d.points[1].t);
  const all = g.allBars || g.bars || [];
  /* The bar INDEX span, not just the bars: the open-interest series runs parallel to the loaded
     bars, so the info label can only reach it by index. */
  const span = rangeIndices(all, t0, t1);
  const i0 = span ? span[0] : -1;
  const i1 = span ? span[1] : -1;
  /* The painter genuinely needs the slice - the info label walks it and the developing series
     walks it - so it is cut here rather than deferred. The bisection is what replaced a scan of
     the whole loaded window. */
  const bars = span ? all.slice(i0, i1 + 1) : [];

  const x0 = Math.min(pts[0].x, pts[1].x);
  const x1 = Math.max(pts[0].x, pts[1].x);
  const boxW = Math.max(2, x1 - x0);

  /* NOTHING LOADED BEHIND IT. The drawing exists and describes bars this chart has not got, so
     the only honest thing it can draw is the span itself - full height, because there is no price
     extent to bracket. */
  if (!bars.length) {
    if (over && x1 >= 0 && x0 <= g.plotW) {
      ctx.globalAlpha = dim * 0.05;
      ctx.fillStyle = d.color || PALETTE.inkDim;
      ctx.fillRect(x0, 0, boxW, g.priceH);
      ctx.globalAlpha = dim * 0.7;
      ctx.strokeStyle = d.color || PALETTE.inkDim;
      const ea0 = crispStroke(x0, dpr, 1);
      const eb0 = crispStroke(x1, dpr, 1);
      ctx.lineWidth = ea0.width;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(ea0.pos, 0);
      ctx.lineTo(ea0.pos, g.priceH);
      ctx.moveTo(eb0.pos, 0);
      ctx.lineTo(eb0.pos, g.priceH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = dim;
    }
    lastLevels.delete(d.id);
    return;
  }

  let plo = Infinity;
  let phi = -Infinity;
  for (const b of bars) {
    if (b.low < plo) plo = b.low;
    if (b.high > phi) phi = b.high;
  }
  if (!Number.isFinite(plo) || !Number.isFinite(phi)) { lastLevels.delete(d.id); return; }

  /* THE BOX GOVERNS, for a V2 drawing: the tint, the at-rest boundaries and the row grid all
     bracket the rectangle the anchors describe, not the market's high and low. A legacy drawing
     (no flag) keeps the data extent it has always used. */
  const box = boxExtentOf(d);
  const boundLo = box ? box[0] : plo;
  const boundHi = box ? box[1] : phi;

  /* THE RANGE BOUNDARIES ARE ALWAYS THERE, AND THEY ARE AS TALL AS THE THING THEY BRACKET.
   *
   * They used to appear only while the drawing was hovered or selected, on the reasoning that
   * permanent scaffolding is what makes a tool look cheap. That was wrong for THIS drawing and
   * the owner reported it twice: a profile is a statement about a SPAN, and with the boundaries
   * hidden there is nothing saying where that span begins and ends. Reload the page and nothing
   * is selected, so a placed profile came back as a histogram floating with no visible reason for
   * its shape - "it doesn't show the dots and the vertical lines" until you click it.
   *
   * But drawn FULL HEIGHT they were the loudest thing the drawing put on the chart. Seen on its
   * own, the object was a hundred-and-fifty-pixel histogram inside two thousand-pixel dashed
   * rules: the scaffolding outweighed the data by an order of magnitude, and a tool whose
   * furniture is bigger than its content is exactly what "cheap" looks like from across the room.
   *
   * So at rest they bracket the range's own price extent and nothing more - which is the whole
   * statement, because the profile has never been about any price outside it. The moment the
   * drawing is being worked on they run the full height, where knowing the span against the rest
   * of the chart is the thing you actually want. Quiet object, loud tool, in that order.
   * The WASH that used to fill the span top-to-bottom while it was worked on is gone - owner,
   * 2026-10-01: "a weird gray field going to the top of my chart and the bottom; it should only
   * be like the rectangle." The lines carry the affordance; nothing paints over the chart. */
  if (over && x1 >= 0 && x0 <= g.plotW) {
    const active = hovered || selected;
    /* A margin, so the legacy rules read as a bracket around the shape rather than as a box drawn
       exactly on it. A V2 drawing needs none: its tint rectangle IS the box, and the rules sit on
       its edges the way the reference's guides do. */
    const boxLines = box !== null;
    const yA = active ? 0
      : Math.max(0, Math.min(g.yOf(boundHi), g.yOf(boundLo)) - (boxLines ? 0 : 10));
    const yB = active ? g.priceH
      : Math.min(g.priceH, Math.max(g.yOf(boundHi), g.yOf(boundLo)) + (boxLines ? 0 : 10));
    ctx.globalAlpha = dim * (active ? 0.7 : 0.26);
    ctx.strokeStyle = d.color || PALETTE.inkDim;
    /* On the device grid, both of them: a one-pixel dashed rule at a half-pixel offset is a
       two-pixel smudge, and these two lines are the only thing saying where the range IS. */
    const ea = crispStroke(x0, dpr, 1);
    const eb = crispStroke(x1, dpr, 1);
    ctx.lineWidth = ea.width;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(ea.pos, yA);
    ctx.lineTo(ea.pos, yB);
    ctx.moveTo(eb.pos, yA);
    ctx.lineTo(eb.pos, yB);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = dim;
  }


  const step = rowStepFor(g, d, boundLo, boundHi, bars.length);
  const last = bars[bars.length - 1];
  const key = `${t0}|${t1}|${step}|${o.vaPct}|${bars.length}|${last.volume}|${last.timeEnd}|${box ? box[0] + '/' + box[1] : ''}`;
  const vp = profileFor(() => bars, step, o.vaPct, key, box);
  if (!vp) { lastLevels.delete(d.id); return; }
  const poc = o.rawPoc && Number.isFinite(vp.rawPoc) ? vp.rawPoc : vp.poc;

  /* WHAT THE AXIS WILL SAY, recorded before either pass gates itself.
   *
   * The levels are a fact about the profile, not about a pass. Setting them in the OVER pass meant
   * the chart read the map at the point in its frame where the UNDER pass had just cleared it - so
   * every tag was one frame stale and, on the first frame, absent, which is why none appeared at
   * all. Recorded here they are current for whatever reads them later in the same frame. The
   * colour is the line's, so a tag and the level it labels are visibly one object. */
  const tags = [];
  if (o.showVah) tags.push({ price: vp.vah, color: o.vahColor });
  if (o.showPoc) tags.push({ price: poc, color: o.pocColor });
  if (o.showVal) tags.push({ price: vp.val, color: o.valColor });
  lastLevels.set(d.id, tags);

  /* The PROFILE lives inside the visible part of its range: anchored at the raw boundary it was
     painted at negative x the moment that boundary scrolled off, so a fixed-range profile vanished
     exactly when you zoomed into its range. The dashed boundaries still mark the true range. */
  const vx0 = Math.max(0, x0);
  const vx1 = Math.min(g.plotW, x1);
  /* Scrolled off the plot: the profile has levels, but a tag on the axis for a shape nobody can
     see is a price with no visible reason for being there. */
  if (vx1 - vx0 < 2) { lastLevels.delete(d.id); return; }
  /* Width is a share of the FULL selection, so two profiles stay comparable, clamped to what is
     on screen so one cannot swamp the plot when most of its range is scrolled away. */
  let maxW = Math.max(14, Math.min(vx1 - vx0, boxW * (Math.max(5, Math.min(100, o.widthPct)) / 100)));
  /* ...and then the desktop app's ceiling, applied AFTER the share, because that is the order the
     two controls mean: take this much of the box, but never more than this many pixels. */
  if (o.maxWidthOn) maxW = Math.max(14, Math.min(maxW, o.maxWidthPx));
  const right = o.placement === 'Right';
  const baseX = right ? vx1 : vx0;
  const dir = right ? -1 : 1;

  /* THE HOVER READOUT IS GONE - owner, 2026-10-01: the hairline that lit the row under the
     cursor and the number that followed it ("4.63 million") read as a hover effect the profile
     should not have, and he asked for both by name. A row's number has its own switch (Values);
     the cursor does not need a third voice. */
  /* Extend Right runs the levels to the plot edge; without it they stop at the range, which is
     what makes a fixed-range profile a statement about a window rather than about the future. */
  const lineEnd = o.extendRight ? g.plotW : vx1;

  /* ---- the box, behind everything the profile draws ---- */
  /* THE TINT IS THE RANGE ITSELF, not the histogram: the full span between the anchors, over the
     box's price extent - the rectangle the reference draws and the thing that makes the tool read
     as one object with a surface rather than as bars floating on the chart. The row gaps let it
     through between the bars, which is the reference's own row separation. */
  if (under && o.showProfile && isVisible(o.histogramBox)) {
    ctx.globalAlpha = dim;
    ctx.fillStyle = rgba(o.histogramBox);
    const yA = sn(g.yOf(boundHi));
    const yB = sn(g.yOf(boundLo));
    ctx.fillRect(vx0, yA, Math.max(1, vx1 - vx0), Math.max(1, yB - yA));
  }

  /* ---- rows ---- */
  /* THE SURFACE THE GAPS SHOW. With the box on, a gap is a window onto the box - so the gap is
     painted in the box's own composite over the chart ground, opaque, exactly the colour the tint
     reads where nothing sits under it. Painting the raw translucent tint instead would let a
     cluster cell's hue leak through the one place the eye reads as "between the bars", which is
     the striping fault in miniature. With the box off (or transparent) the surface is the chart's
     own ground, which is what the old one-pixel rule showed. */
  let gapCol = PALETTE.bg;
  if (isVisible(o.histogramBox)) {
    const hs = String(o.histogramBox).replace('#', '');
    const hn = parseInt(hs.slice(0, 6), 16);
    const ha = hs.length >= 8 ? parseInt(hs.slice(6, 8), 16) / 255 : 1;
    const bg = parseInt(String(PALETTE.bg || '#131722').replace('#', '').slice(0, 6), 16);
    const ch = (sh) => Math.round((((hn >> sh) & 255) * ha) + (((bg >> sh) & 255) * (1 - ha)));
    gapCol = '#' + [16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, '0')).join('');
  }
  let pocRow = null;
  if (o.showProfile) {
    ctx.font = `10px ${PALETTE.uiNum || PALETTE.ui}`;
    ctx.textBaseline = 'middle';
    for (let ri = 0; ri < vp.rows.length; ri++) {
      const r = vp.rows[ri];
      /* A V2 row is CUT TO THE BOX, like the reference's: the grid starts on the box's floor, so
         the bottom row can straddle it by up to a step, and the top row can stand a fraction
         above the ceiling when the box's height is not a whole number of rows. Clamped, the
         silhouette ends where the tint ends - the box and the bars are one rectangle. */
      let yT = sn(g.yOf(box ? Math.min(r.price + step, boundHi) : r.price + step));
      let yB = sn(g.yOf(box ? Math.max(r.price, boundLo) : r.price));
      if (yB - yT < hair) continue;
      if (yB < -2 || yT > g.priceH + 2) continue;
      /* A one-pixel gap is what makes a histogram read as ROWS rather than as a smeared area. It
         is skipped when the row cannot afford one - and, per the desktop app's "Remove cluster
         margin", when the reader would rather have the solid silhouette. */
      /* The gap is a whole pixel and a row is not, so the SAME gap is a hairline on a tall row and
         a quarter of a short one. Below six pixels it stops being a rule between rows and starts
         being a comb cut into the silhouette, so it is dropped and fine profiles come out solid -
         which is what a fine profile is for. */
      const h = Math.max(hair, yB - yT);
      /* THE GAP BETWEEN TWO ROWS IS THE BOX SHOWING THROUGH, and it breathes with the rows: a
         twentieth of the row's height, capped at two device pixels. One flat device pixel was the
         old rule, and on the tall rows of a zoomed-in range it vanished into nothing - the rows
         fused into slabs, which is half of what "cheap" was. The reference's gaps are
         proportional (about a fifth of the pitch, capped small), and so are these. */
      const gapH = !o.removeMargin && h >= 4 ? Math.min(hair * 2, h * 0.18) : 0;
      const rh = Math.max(hair, h - gapH);
      const inVa = !o.showVa || (r.price + step / 2 <= vp.vah && r.price + step / 2 >= vp.val);
      const isPoc = poc >= r.price && poc < r.price + step;
      if (isPoc) pocRow = { yT, rh, price: r.price };

      /* FOUR COLOURS, the reference's: up and down volume, each with its own shade inside the
         value area. Which quantity is split into which pair is the Volume setting's whole job. */
      const upCol = inVa ? o.vaUpColor : o.upColor;
      const downCol = inVa ? o.vaDownColor : o.downColor;
      /* The POC row's geometry is wanted by the OVER pass for its border, so the loop runs in both
         and only the painting is gated - recomputing it elsewhere would be a second definition of
         which row the POC is. */
      if (!under) continue;
      ctx.globalAlpha = dim;

      /* THE RULE BETWEEN TWO ROWS IS PART OF THE PROFILE, NOT A WINDOW THROUGH IT.
       *
       * The gap is painted in the box's own surface colour (gapCol above), which on a bare chart
       * reads as the ground and on THIS chart can never take a cluster cell's hue. Painted in the
       * chart's own ground, the gap reads the same everywhere the profile is put.
       * Only the gap, only as wide as the bar, and only when the profile is in FRONT: behind
       * price the candles showing through it are correct, because the profile is behind them. */
      /* THE RULE SPANS THE WIDER OF THE TWO ROWS IT SEPARATES.
       *
       * Painted at its own row's width it left the step uncovered: where a short row sits above a
       * long one, the gap runs on past the short bar's end and what showed through that stretch
       * was the cluster cell behind - a thin coloured line hanging off the profile's own edge,
       * which is the striping in a subtler form. The gap belongs to BOTH rows, so it is drawn to
       * whichever reaches further and the silhouette steps cleanly.
       *
       * Only against the row DIRECTLY below in price. `vp.rows` drops empty buckets, so the next
       * entry is not always the next price - and where it is not, the space between them is
       * genuinely outside the profile and has to stay a window onto the chart. */
      const nextRow = vp.rows[ri + 1];
      const adjacent = nextRow && Math.abs((r.price - step) - nextRow.price) < step * 0.01;
      /* The reach a row paints to, in the mode's own unit - the overlap modes reach to the LONGER
         side, and the rule between two rows has to span the same ink those rows actually lay
         down, or the gap stops short of the bars it separates. */
      const runFor = (rr, which) => (
        which === 'bid' ? (rr.bidVol / vp.maxSide) * (maxW / 2)
          : which === 'ask' ? (rr.askVol / vp.maxSide) * (maxW / 2)
            : o.volume === 'Delta' ? (Math.abs(rr.delta) / vp.maxDelta) * maxW
              : o.volume === 'Total' ? (rr.total / vp.maxTotal) * maxW
                : (Math.max(rr.upVol, rr.downVol) / vp.maxUD) * maxW
      );
      const rule = (px, which) => {
        if (gapH <= 0 || behind) return;
        const own = runFor(r, which);
        const pw = adjacent ? Math.max(own, runFor(nextRow, which)) : own;
        if (pw < 1) return;
        const a = ctx.globalAlpha;
        ctx.globalAlpha = dim;
        ctx.fillStyle = gapCol;
        bar(px, (which === 'ask' ? -dir : dir) * pw, yT + rh, gapH);
        ctx.globalAlpha = a;
      };
      /* ONE PLACE THAT FILLS A BAR, so no mode can forget the grid. Both x edges are snapped and
         the width is what lies between them, which is the only way to get a whole number of
         device pixels out of two fractional endpoints - rounding the width on its own leaves the
         far edge wherever it was. */
      const bar = (bx, bw, by, bh) => {
        const xa = sn(bx);
        const xb = sn(bx + bw);
        const w0 = xb - xa;
        ctx.fillRect(w0 < 0 ? xb : xa, by, Math.max(hair, Math.abs(w0)), bh);
      };

      if (o.volume === 'Total') {
        const w = (r.total / vp.maxTotal) * maxW;
        ctx.fillStyle = barPaint(ctx, upCol, baseX, baseX + dir * w, yT, yT + rh, o);
        bar(baseX, dir * w, yT, rh);
        rule(baseX, 'main');
      } else if (o.volume === 'Delta') {
        /* DELTA KEEPS ITS HUE OUTSIDE THE VALUE AREA, where every other mode goes neutral.
           The sign IS the reading here - a row is buying or it is selling - and a tail painted
           the same grey either way would be a delta profile that stops saying delta exactly
           where the interesting tails are. The value area is carried in TONE. It used a third of
           the row's opacity, which is the last fade in this file that still took its colour from
           whatever the row happened to cross; mixed toward the ground it is the same picture on
           bare chart and the same picture over a cluster cell. */
        const w = (Math.abs(r.delta) / vp.maxDelta) * maxW;
        const signed = r.delta >= 0 ? o.vaUpColor : o.vaDownColor;
        const dCol = inVa ? signed : mixHex(signed, 0.34);
        ctx.fillStyle = barPaint(ctx, dCol, baseX, baseX + dir * w, yT, yT + rh, o);
        bar(baseX, dir * w, yT, rh);
        rule(baseX, 'main');
      } else if (o.volume === 'Bid-Ask Ladder') {
        /* TWO COLUMNS, the desktop app's own words for its bid-ask profile: bids measured from
           the origin, asks measured back from the far edge, each against the same scale. The
           stacked split says which side won the level; the ladder says how big each side was,
           and on a level that both sides hit hard those are different readings. */
        const half = maxW / 2;
        const wB = (r.bidVol / vp.maxSide) * half;
        const wA = (r.askVol / vp.maxSide) * half;
        const far = baseX + dir * maxW;
        ctx.fillStyle = barPaint(ctx, downCol, baseX, baseX + dir * wB, yT, yT + rh, o);
        bar(baseX, dir * wB, yT, rh);
        ctx.fillStyle = barPaint(ctx, upCol, far, far - dir * wA, yT, yT + rh, o);
        bar(far, -dir * wA, yT, rh);
        /* Two runs, so two rules: the space between the columns is a genuine window onto the
           chart, and painting across it would turn the ladder into a solid block. */
        rule(baseX, 'bid');
        rule(far, 'ask');
      } else {
        /* Up/Down and Bid-Ask are the same picture over different numbers, and the picture is
           THE REFERENCE'S OVERLAP: both sides measured from the row's ORIGIN against one shared
           side scale, the down side laid first and the up side over it. A row therefore reads as
           the up colour out to the shorter side with the down colour carrying on past it wherever
           down won - which is exactly the mix the owner's TradingView draws, red from the origin
           and orange forming the tip, row by row. (The old draw stacked the two sides end to end
           against the row's TOTAL; same data, different silhouette, and not the one he compared
           against.) Each side ramps over its own length when a gradient is on - one gradient
           stretched across both puts its bright end inside whichever side sits at the tip. */
        const a = o.volume === 'Bid-Ask' ? r.askVol : r.upVol;
        const b = o.volume === 'Bid-Ask' ? r.bidVol : r.downVol;
        const wA = (a / vp.maxUD) * maxW;
        const wB = (b / vp.maxUD) * maxW;
        ctx.fillStyle = barPaint(ctx, downCol, baseX, baseX + dir * wB, yT, yT + rh, o);
        bar(baseX, dir * wB, yT, rh);
        ctx.fillStyle = barPaint(ctx, upCol, baseX, baseX + dir * wA, yT, yT + rh, o);
        bar(baseX, dir * wA, yT, rh);
        /* One run: both sides start at the same origin, so one rule spans the longer of them. */
        rule(baseX, 'main');
      }

      /* The number on the row sits in ONE COLUMN past the widest bar, not at each bar's own tip.
         Following the tips scatters the numbers across the histogram - a short row puts its label
         inside the profile, a long one puts it outside, and the set of them reads as confetti over
         the shape rather than as a table beside it. A column can be scanned; that is what a column
         is for. WHETHER there is a number is the drawing reference's "Values" switch, WHAT it says
         is the desktop app's "Text type", and it appears only when the row is tall enough to hold
         a line of type - two labels sharing eight pixels is one smear rather than two readings. */
      if (o.showValues && rh >= 9) {
        const vTxt = rowText(r, o.textType);
        if (vTxt) {
          const vx = baseX + dir * (maxW + 5);
          /* A KNOCKOUT UNDER EACH NUMBER, the same one the hover readout wears.
             The column stands past the widest bar, which on any ordinary range is out over the
             candles - and a dim grey figure printed straight onto a saturated candle body is a
             figure nobody can read. It was the one place this tool put text somewhere it had not
             checked what was underneath. Sized to the glyphs rather than to a guess, and a
             knockout rather than a panel: a bordered box per row would be a table drawn on the
             chart, which is the thing the whole pass has been removing. */
          const vw = ctx.measureText(vTxt).width;
          /* THE BASELINE LANDS ON THE DEVICE GRID, and so does the knockout under it. draw.js
             already says why, about the footprint's own digits: half a device pixel is the
             difference between a digit that is drawn and a digit that is resampled, and a COLUMN
             of resampled digits is the whole "it looks soft" report. This is a column. */
          const vy = sn(yT + rh / 2);
          /* OPAQUE. Eighty-two per cent let eighteen per cent of a saturated candle through, and
             eighteen per cent of a bright red is enough to tint a grey digit pink - which is the
             readability fault this is here to remove, arriving by a quieter route. It still
             carries the drawing's own opacity, so a profile faded to forty per cent fades whole. */
          ctx.globalAlpha = dim;
          ctx.fillStyle = PALETTE.bg;
          ctx.fillRect(sn(right ? vx - vw - 3 : vx - 3), sn(vy - 7), Math.ceil(vw + 6), sn(14));
          ctx.globalAlpha = dim;
          ctx.fillStyle = rgba(o.valuesColor);
          ctx.textAlign = right ? 'right' : 'left';
          ctx.fillText(vTxt, sn(vx), vy);
        }
      }

      /* THE POC ROW NEEDS NO PAINT OF ITS OWN. The old version washed the busiest row toward the
         line's red, which made sense while the rows stacked to their total; in the reference's
         picture the busiest row is simply the LONGEST bar - it wins the silhouette on its own -
         and the line at the exact price is the loudest mark the level makes. What is kept is the
         row's geometry, for the POC-border mode below. */
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.globalAlpha = dim;

  if (!over) return;

  /* ---- the levels ---- */
  const level = (price, col, style, width = 1, name = '') => {
    if (!Number.isFinite(price)) return;
    /* The POC is the single most important price on the profile and it was drawn as a one-pixel
       line at a half-pixel offset - which on a scaled display is two rows of half-strength grey
       rather than one row of the colour. On the grid it is one line, in the colour it names. */
    const ln = crispStroke(g.yOf(price), dpr, width);
    ctx.strokeStyle = rgba(col);
    ctx.lineWidth = ln.width;
    ctx.setLineDash(dashFor(style));
    ctx.beginPath();
    ctx.moveTo(vx0, ln.pos);
    ctx.lineTo(lineEnd, ln.pos);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    /* THE NAME RIDES THE LINE'S RIGHT END, in the line's own colour - the reference labels its
       levels VAH / VAL / POC on the chart, and when the line runs out to the plot edge the name
       sits in the empty future space where nothing can collide with it. Saved and restored, so
       the label's text state cannot leak into the developing pair drawn after it. */
    /* The names shipped ON with the lines (21z.36); the owner wants bare lines by default, so
       the words answer to a Style switch ("Level names") instead. */
    if (name && o.levelNames) {
      ctx.save();
      ctx.font = `9px ${PALETTE.uiNum || PALETTE.ui}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = rgba(col);
      ctx.fillText(name, lineEnd - 4, ln.pos - 2);
      ctx.restore();
    }
  };
  if (o.showVah) level(vp.vah, o.vahColor, o.vahStyle, o.vahWidth, 'VAH');
  if (o.showVal) level(vp.val, o.valColor, o.valStyle, o.valWidth, 'VAL');
  if (o.showPoc) {
    if (o.pocBorder && pocRow) {
      /* Exocharts' POC BORDER: the row outlined rather than a line through it, optionally run
         across the whole range. Two marks for the same price would be one too many, so this
         replaces the line rather than joining it.
         A CLOSED BOX, which is what the footprint's own POC border draws two panes down: two
         horizontal rules with open ends read as a gap in the profile rather than as one row
         picked out, and the reader has already learnt the boxed version on the clusters. Full
         span is the exception - a box round the whole range would be a frame, so that mode keeps
         the ends open. Snapped to whole pixels off a half-pixel line, or a 1px stroke lands
         across two rows of pixels and shows up as a 2px smear at one end of the box. */
      const px1 = o.pocFullSpan ? lineEnd : baseX + dir * maxW;
      const yA = Math.round(pocRow.yT) + 0.5;
      const yB = Math.round(pocRow.yT + pocRow.rh) - 0.5;
      ctx.strokeStyle = rgba(o.pocColor);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (o.pocFullSpan) {
        ctx.moveTo(baseX, yA);
        ctx.lineTo(px1, yA);
        ctx.moveTo(baseX, yB);
        ctx.lineTo(px1, yB);
      } else {
        const xA = Math.round(baseX) + 0.5 * dir;
        const xB = Math.round(px1) - 0.5 * dir;
        ctx.moveTo(xA, yA);
        ctx.lineTo(xB, yA);
        ctx.lineTo(xB, yB);
        ctx.lineTo(xA, yB);
        ctx.closePath();
      }
      ctx.stroke();
    } else {
      level(poc, o.pocColor, o.pocStyle, o.pocWidth, 'POC');
    }
  }

  /* ---- the developing pair ---- */
  if ((o.showDevPoc || o.showDevVa) && bars.length > 1) {
    /* A STABLE id: the range and the grid, and deliberately NOT the live bar's volume. The old
       key carried it, so every tape update was a cache miss and a full rebuild - which is the
       cost the incremental series above exists to remove, and it would have removed nothing if
       the caller kept asking a different question every tick. */
    const dev = developingSeries(bars, step, o.vaPct,
      `dev|${d.id}|${t0}|${t1}|${step}|${o.vaPct}|${box ? box[0] + '/' + box[1] : ''}`, box);
    const xAt = (i) => vx0 + ((i + 0.5) / bars.length) * (vx1 - vx0);
    const walk = (pick, col, style) => {
      ctx.strokeStyle = rgba(col);
      ctx.lineWidth = 1;
      ctx.setLineDash(dashFor(style));
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < dev.length; i++) {
        const p = pick(dev[i]);
        if (!Number.isFinite(p)) continue;
        const y = Math.round(g.yOf(p)) + 0.5;
        const xa = xAt(i - 0.5);
        const xb = xAt(i + 0.5);
        if (!started) { ctx.moveTo(xa, y); started = true; } else ctx.lineTo(xa, y);
        ctx.lineTo(xb, y);   // stepped, because the value holds for the whole bar
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };
    /* A STEP FUNCTION READS SOLID. Dashed, the steps and the dashes interfere and what is left
       looks like a scribble across the chart rather than a level that moved - the corners, which
       are the whole information, are exactly where the dashes fall out. The style stays a setting;
       the DEFAULT is solid and thin, in a dimmed cast of the level each one develops toward, so
       the pair reads as the history of the line it ends on. */
    if (o.showDevPoc) walk((v) => v.poc, o.devPocColor, o.devPocStyle);
    if (o.showDevVa) {
      walk((v) => v.vah, o.devVaColor, o.devVaStyle);
      walk((v) => v.val, o.devVaColor, o.devVaStyle);
    }
  }

  /* ---- the profile's frame ---- */
  if (isVisible(o.borderColor)) {
    const yA = Math.round(g.yOf(vp.hi)) + 0.5;
    const yB = Math.round(g.yOf(vp.lo)) - 0.5;
    ctx.strokeStyle = rgba(o.borderColor);
    ctx.lineWidth = 1;
    /* "Dash custom, defined": the switch decides whether the frame uses a dash at all, the pick
       decides which. Off is a solid frame, which is what the box would draw with no dash set. */
    ctx.setLineDash(o.dashCustom ? dashFor(o.dashDefined) : []);
    ctx.strokeRect(Math.round(Math.min(baseX, baseX + dir * maxW)) + 0.5, yA,
      Math.round(maxW), Math.max(1, yB - yA));
    ctx.setLineDash([]);
  }

  /* ---- the range's own candle ---- */
  if (o.candleType !== 'None') {
    const open = bars[0].open;
    const close = bars[bars.length - 1].close;
    const up = close >= open;
    const col = up ? PALETTE.candleUp : PALETTE.candleDown;
    /* Tucked against the histogram rather than standing out in the candle field. At arm's length
       it reads as one more price bar - a very tall one in the middle of the chart - which is the
       opposite of what a summary of the range is for. Narrower than a chart candle too, for the
       same reason. */
    /* THE RANGE'S OWN CANDLE, on the grid like everything else. The centre was a half-CSS-pixel
       offset and the body a flat five CSS pixels, both of which are only whole device pixels at a
       ratio of exactly one - so the last mark this drawing makes was also the last one drawn
       soft. The body keeps its five-pixel intent and takes the nearest whole device width. */
    const stem = crispStroke(baseX + dir * (maxW + 6), dpr, 1);
    const cx = stem.pos;
    const yo = g.yOf(open);
    const yc = g.yOf(close);
    const bodyY = sn(Math.min(yo, yc));
    const bodyH = Math.max(hair, sn(Math.max(yo, yc)) - bodyY);
    const bodyW = Math.max(hair, sn(5));
    const bodyX = sn(cx - bodyW / 2);
    const t = o.candleType;
    ctx.globalAlpha = dim * 0.85;
    ctx.strokeStyle = col;
    ctx.fillStyle = rgba(col + 'd9');
    ctx.lineWidth = stem.width;

    /* The wick belongs to the types that claim to show the range's HIGH and LOW; Color Box and OC
       say in their own names that they do not, so drawing one there would be a fourth type
       wearing a third type's label. */
    if (t === 'Color Candle' || t === 'Bordered Candle' || t === 'OHLC') {
      ctx.beginPath();
      ctx.moveTo(cx, Math.round(g.yOf(phi)) + 0.5);
      ctx.lineTo(cx, Math.round(g.yOf(plo)) + 0.5);
      ctx.stroke();
    }
    if (t === 'OHLC' || t === 'OC') {
      /* The bar form: open ticks left, close ticks right, no body at all. */
      ctx.beginPath();
      ctx.moveTo(cx - 4, Math.round(yo) + 0.5);
      ctx.lineTo(cx, Math.round(yo) + 0.5);
      ctx.moveTo(cx, Math.round(yc) + 0.5);
      ctx.lineTo(cx + 4, Math.round(yc) + 0.5);
      if (t === 'OC') {
        ctx.moveTo(cx, Math.round(yo) + 0.5);
        ctx.lineTo(cx, Math.round(yc) + 0.5);
      }
      ctx.stroke();
    } else {
      ctx.fillRect(bodyX, bodyY, bodyW, bodyH);
      if (t === 'Bordered Candle') {
        ctx.strokeStyle = PALETTE.ink;
        const bs = crispStroke(bodyX, dpr, 1);
        ctx.lineWidth = bs.width;
        ctx.strokeRect(bs.pos, sn(bodyY) + bs.width / 2, bodyW, Math.max(bs.width, bodyH - bs.width));
      }
    }
    ctx.globalAlpha = dim;
  }

  /* Diagnostic: cheap, read-only, and the only way to answer "why is this profile shaped like
     that" from the field without a debugger. The grid it chose is the answer nine times in ten. */
  if (typeof window !== 'undefined') {
    window.__frvpDiag = {
      tick: g.tickSize, step, rows: vp.rows.length, bars: bars.length, i0, i1,
      /* The box this paint was governed by (null = legacy, bounded by the data). */
      box, boundLo, boundHi,
      /* Whether this paint landed on the device grid. The whole sharpening story hangs off it and
         it was never observable from outside, so nobody could tell whether it was reaching the
         screen at all. */
      crispFrame: crisp, dpr,
      lo: vp.lo, hi: vp.hi, poc, vah: vp.vah, val: vp.val, volume: o.volume,
      /* Whether the working chrome painted this frame, and why. "The handles do not show until I
         click it again" is answerable from here without guessing at a screenshot. */
      chrome: !!(hovered || selected), selected: !!selected, hovered: !!hovered,
      /* Where the histogram actually IS, not just how wide: a right-placed profile lives at the
         far end of its range, and anything cropping to the drawing needs the origin as well. */
      maxW, baseX, dir, x0: Math.min(baseX, baseX + dir * maxW),
      /* The visible span: a probe finds the two boundaries here without re-deriving the rail. */
      vx0, vx1,
      /* ...and its vertical extent, so anything measuring the shape can bound itself to the shape
         instead of to the pane and end up measuring the candles behind it. */
      y0: Math.min(g.yOf(vp.hi), g.yOf(vp.lo)), y1: Math.max(g.yOf(vp.hi), g.yOf(vp.lo)),
    };
  }

  /* THE READING GOES ON TOP, ONCE. It used to be painted in both passes - once under the bars,
     where the cluster numbers land straight on it, and again over them - which is a frame's work
     for a picture that is thrown away, and it left the panel's own transparency compounding
     against whatever the under-pass had already put there. It is a reading about the range, so
     it belongs to the over-pass and to nothing else. */
  if (over && o.showInfo) {
    const cols = infoRows(vp, bars, {
      dec: Number.isFinite(g.priceDecimals) ? g.priceDecimals : 1,
      oiSeries: g.oiSeries, i0, i1, rekt: g.rekt, rektFrom: g.rektFrom, t0, t1,
    });
    /* Seated on the side the profile is drawn from, so the reading and the shape it describes are
       the same object rather than two things that happen to share a range. */
    const box = drawInfo(ctx, cols, right ? vx1 - 2 : vx0 + 2, right,
      g.yOf(vp.hi), g.yOf(vp.lo), g.plotW, g.priceH, o, dim, dpr, crisp);
    if (typeof window !== 'undefined' && window.__frvpDiag) {
      window.__frvpDiag.label = box;
      /* The ten fields as they PRINT, dashes included - the only way a probe can answer "is the
         OI row a number or a dash" without reading pixels off the canvas. */
      window.__frvpDiag.labelRows = cols.flat().map((r2) => `${r2[0]}=${r2[1]}`);
    }
    ctx.globalAlpha = dim;
  }

  /* THE RANGE STATS CHIP IS GONE. It repeated CVD and the OI change the info label already
     carried - twice the same number on one drawing - and landed on top of that label's first
     rows besides. The label is the single reading; the chip was the second copy of it. */
}
