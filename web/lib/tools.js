/* Drawing tools.
 *
 * Every drawing is anchored in DATA space - a timestamp and a price - never in pixels. That single
 * decision is what separates a drawing layer that works from one that does not: a line pinned to
 * pixels slides off its level the moment you zoom, pan, change timeframe or resize the window,
 * which is exactly when a trader is looking at it. Anchored to (time, price) it stays welded to
 * the bar it was drawn against, forever, across sessions.
 *
 * Drawings are stored per instrument, because a level on BTC means nothing on ETH.
 *
 * History is snapshot-based rather than a command log. Drawings are few and small, so copying the
 * list is cheaper than the bookkeeping a command log needs to stay correct, and a snapshot cannot
 * drift out of sync with the thing it is meant to undo.
 *
 * The module owns its own state and hit-testing and exposes a small surface to the app:
 *   setActive / active      which tool the pointer is currently arming
 *   pointerDown/Move/Up     return true when the gesture belonged to this layer
 *   render                  paint everything, including the in-progress drawing
 *   onKey                   the chart keymap for drawings
 *   loadFor                 swap the drawing set when the instrument changes
 *   menuFor / apply         the right-click menu on a drawing, and its actions
 */

import { PALETTE, AVWAP_BLUE, full, DASH_PATTERNS as NAMED_DASHES } from './draw.js';
import { drawFrvp, optOf as frvpOpt, axisLevelsOf, drawsUnderPrice, occlusionRects, histogramLayout, snapFrvpPoints } from './frvp.js';
import { snapTo, deviceRatio, crispStroke } from './draw.js';
import { maxOf } from './extent.js';
import { drawPosition } from './position-draw.js';
import { splitOpacity, withOpacity } from './color-picker.js';

const LS_PREFIX = 'orderflow.drawings.';
/* Hit tolerance and handle size follow the POINTER, not the screen.
 *
 * Seven pixels is a mouse tolerance: a cursor is one pixel and the hand steering it is precise.
 * A fingertip covers about forty points and the touch you get reported is the centroid of a soft,
 * moving contact patch - so seven pixels means a line you can see and cannot grab, which is
 * exactly what "hard to deploy with a finger" is.
 *
 * Fourteen is not a guess: it is the radius at which a target's diameter reaches the low end of
 * what Apple's own guidance calls reliably tappable, without a drawing becoming so greedy that it
 * steals a tap meant for the chart underneath it.
 *
 * Read once. matchMedia on every hit test would be a media query per pointer move, and a device
 * does not grow a mouse halfway through a session. */
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const HANDLE = COARSE ? 7 : 4;    // half-size of a selection handle, px
/* How close the pointer must be to grab something, px. Touch gets a 22px reach - a 44px target,
 * the smallest a finger is asked to hit anywhere else in the app. At the mouse-grade 14px a thumb
 * that missed a handle by a few pixels PANNED THE CHART instead of moving the dot, which on a
 * phone made resizing a range feel like a coin flip. */
const GRAB = COARSE ? 22 : 7;
const HISTORY_MAX = 60;

/* The rail and the keymap, in the reference's order. `points` is how many clicks the tool needs;
 * 0 means it is a mode rather than a shape. */
/* vline and linreg have no TOOLS entry any more - the owner cut them from the menu ("we don't
   need vertical line... I don't know what linear regression is"). Their paint cases stay below:
   an object someone drew last month must keep rendering even after its tool loses its door. */
export const TOOLS = [
  { id: 'cursor', title: 'Cursor', key: 'Esc', points: 0, icon: 'cursor' },
  { id: 'trend', title: 'Line tool', key: 'L', points: 2, icon: 'trend' },
  { id: 'hray', title: 'Horizontal Ray', key: 'H', points: 1, icon: 'ray' },
  { id: 'hline', title: 'Draw Horizontal Line', key: 'Alt H', points: 1, icon: 'hline' },
  { id: 'rect', title: 'Rectangle tool', key: 'R', points: 2, icon: 'rect' },
  { id: 'fib', title: 'Fibonacci tool', key: 'F', points: 2, icon: 'fib' },
  /* Named the way the reference names it, because the rail's whole brief is that its users
     feel at home in it - and because "VWAP tool (anchored)" was a third spelling of a thing
     the settings window and the indicator list both already called an Anchored VWAP. */
  { id: 'avwap', title: 'Anchored VWAP', key: 'W', points: 1, icon: 'vwap' },
  /* legacy: true = old objects keep their spec (menus, dialogs), but the rail's fallback
     "anything ungrouped gets a row" loop skips it - Long and Short are its doors now. */
  { id: 'position', title: 'Position Long / Short', key: 'O', points: 2, icon: 'position', legacy: true },
  { id: 'frvp', title: 'Fixed Range Volume Profile', key: 'Alt R', points: 2, icon: 'frvp' },
  { id: 'measure', title: 'Measure tool', key: 'M', points: 2, icon: 'measure' },
  { id: 'brush', title: 'Brush tool', key: 'B', points: -1, icon: 'brush' },
  { id: 'highlight', title: 'Highlighter', key: 'Alt B', points: -1, icon: 'highlighter' },
  { id: 'arrow', title: 'Arrow', key: 'A', points: 2, icon: 'arrowTool' },
  { id: 'text', title: 'Text tool', key: 'T', points: 1, icon: 'text' },
  { id: 'circle', title: 'Circle', points: 2, icon: 'circleTool' },
  { id: 'ellipse', title: 'Ellipse', points: 2, icon: 'ellipseTool' },
  { id: 'triangle', title: 'Triangle', points: 3, icon: 'triangleTool' },
  { id: 'amarkUp', title: 'Arrow mark up', points: 1, icon: 'arrowMarkUp' },
  { id: 'amarkDown', title: 'Arrow mark down', points: 1, icon: 'arrowMarkDown' },
  { id: 'prange', title: 'Price range', points: 2, icon: 'prange' },
  { id: 'drange', title: 'Date range', points: 2, icon: 'drange' },
  { id: 'dprange', title: 'Date and price range', points: 2, icon: 'dprange' },
  { id: 'arc', title: 'Arc', points: 3, icon: 'arcTool' },
  { id: 'curve', title: 'Curve', points: 3, icon: 'curveTool' },
  { id: 'dcurve', title: 'Double curve', points: 4, icon: 'dcurveTool' },
  { id: 'rotrect', title: 'Rotated rectangle', points: 3, icon: 'rotrectTool' },
  { id: 'polyline', title: 'Polyline', points: -3, icon: 'polylineTool' },
  /* The reference's taxonomy, filled out for the users who live there. Every entry below is a
     WORKING tool - nothing on this list is a placeholder. */
  { id: 'ray', title: 'Ray', points: 2, icon: 'rayIcon' },
  { id: 'extline', title: 'Extended line', points: 2, icon: 'extLine' },
  { id: 'infoline', title: 'Info line', points: 2, icon: 'infoLine' },
  { id: 'trendangle', title: 'Trend angle', points: 2, icon: 'trendAngle' },
  { id: 'crossline', title: 'Crossline', key: 'Alt C', points: 1, icon: 'crossLine' },
  { id: 'pchannel', title: 'Parallel channel', points: 3, icon: 'pChannel' },
  { id: 'regtrend', title: 'Regression trend', points: 2, icon: 'regTrend' },
  { id: 'flatchan', title: 'Flat top / bottom', points: 3, icon: 'flatChan' },
  { id: 'dchannel', title: 'Disjoint channel', points: 3, icon: 'dChannel' },
  { id: 'pitchfork', title: 'Pitchfork', points: 3, icon: 'pitchforkIcon' },
  { id: 'schiff', title: 'Schiff Pitchfork', points: 3, icon: 'schiffFork' },
  { id: 'mschiff', title: 'Modified Schiff Pitchfork', points: 3, icon: 'mschiffFork' },
  { id: 'insidefork', title: 'Inside Pitchfork', points: 3, icon: 'insideFork' },
  { id: 'plong', title: 'Long position', points: 3, icon: 'longPos' },
  { id: 'pshort', title: 'Short position', points: 3, icon: 'shortPos' },
  { id: 'path', title: 'Path', points: -3, icon: 'pathTool' },
  { id: 'zoomin', title: 'Zoom in', points: 2, icon: 'zoomIn' },
];

/* The full dash vocabulary, shared with the VWAP settings - names are the stored values, so the
   two surfaces can never drift. That was written of a second COPY of the table, which could drift
   and would have done so silently; the eight named patterns now come from draw.js, the module that
   strokes them. The two lowercase names are this module's own legacy: older drawings stored them,
   so they still have to resolve. */
export const DASH_PATTERNS = {
  ...NAMED_DASHES,
  dashed: [6, 5],
  dotted: [1, 3],
};

/* Where the zoom-in tool reports its dragged range; the app maps it onto the viewport. */
let zoomHandler = null;
export function onZoomRange(cb) { zoomHandler = cb; }

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const spec = (id) => TOOLS.find((t) => t.id === id);

const state = {
  symbol: '',
  items: [],
  active: 'cursor',
  magnet: false,
  draft: null,     // { type, points: [...], cursor }
  selected: null,  // id
  drag: null,
  hover: null,
  clipboard: null,
  undo: [],
  redo: [],
};

let seq = 0;
const nextId = () => `d${Date.now().toString(36)}${(++seq).toString(36)}`;

/* ------------------------------------------------------------------ store */

const key = (symbol) => LS_PREFIX + symbol;

export function loadFor(symbol) {
  if (symbol === state.symbol) return;
  state.symbol = symbol;
  state.selected = null;
  state.draft = null;
  state.undo = [];
  state.redo = [];
  state.items = [];
  try {
    const raw = JSON.parse(localStorage.getItem(key(symbol)) || '[]');
    // a stored drawing missing its anchors would throw somewhere deep in render; drop it here
    state.items = Array.isArray(raw)
      ? raw.filter((d) => d && d.type && Array.isArray(d.points) && d.points.length)
      : [];
  } catch {
    state.items = [];
  }
  /* THE LEVELS CAME ON AFTER MOST PROFILES WERE DRAWN. VAH, VAL and Extend Right shipped off,
     and the owner's ask was to see exactly those on every profile: his reference runs the three
     levels out past the range for the standard-deviation read, and behind this chart's opaque
     cluster boxes the value-area edges are not findable by eye at all. So every stored profile
     meets the new shipped picture once: the sentinel goes on and later choices - including
     turning a level back off - are its own from then on. */
  let upgraded = false;
  for (const d of state.items) {
    if (d.type !== 'frvp' || d.frvpLvlUp) continue;
    d.frvpLvlUp = 1;
    d.frvpShowVah = true;
    d.frvpShowVal = true;
    d.frvpExtendRight = true;
    upgraded = true;
  }
  if (upgraded) persist();
}

/* The words a line carries: centred on the line's own middle, above it by default, on it with
   a knockout so the stroke does not strike the text through, or below - the owner's spec for
   his R.VAH-style levels. Screen-space, constant size at every zoom. */
/* The dash vocabulary every line in the family shares. */
function applyDash(ctx, d) {
  if (d.dash === 'dashed') ctx.setLineDash([6, 5]);
  else if (d.dash === 'dotted') ctx.setLineDash([1, 3]);
}

/* THE INSIDE OF A SHAPE IS ITS OWN CHANNEL, not a fraction of the outline's.
 *
 * This used to multiply into whatever alpha the drawing was already being painted at, which reads
 * as two controls and behaves as one: drop a rectangle's LINE to nothing to leave a bare wash -
 * the owner's report, in his words, was that "it doesn't show the middle part" - and the wash went
 * with it, because the line's opacity WAS the whole object's opacity and the fill was a tenth of
 * whatever survived. Two sliders that cannot be moved independently are one slider with two
 * handles, and the one thing a fill control is for is exactly this: colour inside, no border.
 *
 * So the fill takes its alpha ABSOLUTELY - `fillOpacity`, and nothing else. The lock dim is the
 * single thing it still inherits, because a locked drawing is quieter as an OBJECT, not as a
 * stroke.
 *
 * `dflt` is the wash a shape wears when nobody has set one: a tenth for the shapes you draw
 * around a price, less for the channels, whose wash spans the whole width of the chart.
 */
function shapeFill(ctx, d, col, fn, dflt = 0.1) {
  ctx.save();
  ctx.globalAlpha = fillAlpha(d, dflt);
  ctx.fillStyle = d.fill || col;
  fn();
  ctx.restore();
}

/** The alpha a closed shape's inside is painted at. Exported because `render` has to know whether
 *  a drawing still says anything with its outline switched off. */
export function fillAlpha(d, dflt = 0.1) {
  const pct = d.fillOpacity != null ? Math.max(0, Math.min(100, d.fillOpacity)) / 100 : dflt;
  return pct * (d.locked ? 0.65 : 1);
}

/* The shapes whose line can be DASHED. One roster for the same reason as the one above: the
   floating bar and the settings window each kept their own, and the two had drifted - the bar
   offered a rectangle a line style and the window did not, so the same drawing had a control in
   one place and not in the other. */
export const DASHABLE = new Set(['hline', 'hray', 'trend', 'arrow', 'ray', 'extline', 'crossline',
  'infoline', 'trendangle', 'pchannel', 'regtrend', 'flatchan', 'dchannel', 'pitchfork', 'schiff',
  'mschiff', 'insidefork', 'path', 'polyline', 'rect', 'avwap']);

/* The shapes with an INSIDE - the ones that carry a fill colour, a fill opacity and a bucket
   button. One roster, exported, because the floating bar decides whether to offer the control off
   the same list `render` uses to decide whether an outline is allowed to disappear entirely. The
   highlighter is deliberately NOT here: a marker stroke is ink, and ink has no inside. */
export const FILLABLE = new Set(['rect', 'rotrect', 'circle', 'ellipse', 'triangle',
  'pchannel', 'flatchan', 'dchannel', 'regtrend']);

/* A segment pushed to the plot edges: through both points, one way (ray) or both (extended). */
function extendSeg(a, b, W, H, both) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const f = (Math.hypot(W, H) * 2) / len;
  const eb = { x: a.x + dx * (1 + f), y: a.y + dy * (1 + f) };
  const ea = both ? { x: a.x - dx * f, y: a.y - dy * f } : a;
  return [ea, eb];
}

function lineLabel(ctx, d, cx, cy, col, dpr = 0) {
  if (!d.label) return;
  const pos = d.labelPos || 'above';
  const size = d.labelSize || 11;
  ctx.save();
  ctx.font = `${d.labelItalic ? 'italic ' : ''}${d.labelBold === false ? 400 : 600} ${size}px ${PALETTE.ui}`;
  const align = d.labelAlign || 'center';
  ctx.textAlign = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center';
  const x = align === 'left' ? 8 : align === 'right' ? ctx.canvas.clientWidth - 8 : cx;
  ctx.textBaseline = pos === 'below' ? 'top' : pos === 'on' ? 'middle' : 'bottom';
  const y = pos === 'above' ? cy - 5 : pos === 'below' ? cy + 6 : cy;
  if (pos === 'on') {
    const w = ctx.measureText(d.label).width;
    ctx.fillStyle = PALETTE.bg;
    const bx = align === 'left' ? x - 5 : align === 'right' ? x - w - 5 : x - w / 2 - 5;
    ctx.fillRect(bx, cy - size / 2 - 3, w + 10, size + 6);
  }
  ctx.fillStyle = d.labelColor || col;
  /* The baseline on the grid when the caller knows the ratio: a label welded to a level is read,
     and a resampled word beside a crisp line looks like it belongs to a different tool. */
  ctx.fillText(d.label, dpr > 0 ? snapTo(x, dpr) : x, dpr > 0 ? snapTo(y, dpr) : y);
  ctx.restore();
}

function persist() {
  if (!state.symbol) return;
  try {
    localStorage.setItem(state.symbol ? key(state.symbol) : '', JSON.stringify(state.items));
  } catch {
    /* quota or private mode: drawings live for this session only */
  }
}

/** Snapshot BEFORE a mutation, so undo returns to the state the user last saw. */
function mark() {
  state.undo.push(JSON.stringify(state.items));
  if (state.undo.length > HISTORY_MAX) state.undo.shift();
  state.redo.length = 0; // a new action forks the timeline; the old redo branch is gone
}

function undo() {
  if (!state.undo.length) return false;
  state.redo.push(JSON.stringify(state.items));
  state.items = JSON.parse(state.undo.pop());
  state.selected = null;
  persist();
  return true;
}

function redo() {
  if (!state.redo.length) return false;
  state.undo.push(JSON.stringify(state.items));
  state.items = JSON.parse(state.redo.pop());
  state.selected = null;
  persist();
  return true;
}

export const items = () => state.items;
export const active = () => state.active;
export const magnet = () => state.magnet;
/* Weak snaps only near an extreme (the shipped behaviour); strong always lands on one. */
export const magnetMode = () => state.magnetMode || 'weak';
export function setMagnetMode(m) {
  state.magnetMode = m === 'strong' ? 'strong' : 'weak';
  state.magnet = true;
}
/* Keep drawing: the reference's pencil-lock - a committed shape re-arms the same tool
   instead of handing the pointer back. */
export const keepDrawing = () => !!state.keepDrawing;
/* Hidden: invisible AND untouchable - TV's eye. One flag in the engine beats gates at
   every call site. */
export const hidden = () => !!state.hidden;
export function setHidden(on) { state.hidden = !!on; }
/* The global lock: everything stays visible, nothing can be grabbed. New drawings still work -
   the reference locks the PAST, not the hand. */
export const allLocked = () => !!state.lockAll;
export function setAllLocked(on) { state.lockAll = !!on; }
export function setKeepDrawing(on) { state.keepDrawing = !!on; }
export function counts() {
  let locked = 0;
  for (const d of state.items) if (d.locked) locked++;
  return { drawings: state.items.length, locked };
}
export const selectedId = () => state.selected;
/** True while a drawing is being carried. The chrome that floats over a selection asks, because
 *  a panel parked on top of the chart is the last thing anyone wants to see through mid-gesture. */
export const dragging = () => !!state.drag;
export const hoveredId = () => state.hover;
/** Which part of the hovered drawing is under the pointer: an anchor index, or -1 for its body.
 *  Null when nothing is hovered. The chart reads it to pick a cursor that tells the truth. */
export const hoveredHandle = () => (state.hover == null ? null : state.hoverHandle);
export const canUndo = () => state.undo.length > 0;
export const canRedo = () => state.redo.length > 0;

/* THE COLOUR A DRAWING IS ACTUALLY DRAWN IN when it carries none of its own.
 *
 * The paint has always had these fallbacks. The two surfaces that offer to CHANGE a colour did
 * not: both assumed the first swatch, so the floating bar showed a white chip under a visibly
 * blue VWAP and its settings window opened with white marked as current. A control that
 * misreports the value in force is worse than no control - you cannot tell whether clicking
 * changed anything. */
/* THE ANCHORED VWAP IS PLAIN BLUE - draw.js's AVWAP_BLUE, which is also the swatch row's first
 * entry, so the settings window opens with the right one marked. It wore the session indicator's
 * periwinkle before, which is a tint rather than a colour on a line placed by hand. */
export const defaultColorFor = (type) => (type === 'avwap' ? AVWAP_BLUE : PALETTE.inkDim);

export function setActive(id) {
  state.active = id;
  state.draft = null;
  if (id !== 'cursor') state.selected = null;
}

/* The keymap names tools the way the reference does; this module names them after what they
 * draw. Mapping here rather than renaming either side keeps the keymap readable as a keymap and
 * the drawing code readable as drawing code. A name with no tool behind it is ignored rather than
 * arming something unrelated. */
const TOOL_ALIASES = {
  line: 'trend',
  vwap: 'avwap',
  dynprofile: null, // needs a profile over a dragged range: that is the CPL/CPR work, not a tool
};

/** Arm a tool by the keymap's name for it. */
export function selectTool(name) {
  if (name === 'magnet') {
    state.magnet = !state.magnet;
    return true;
  }
  const id = name in TOOL_ALIASES ? TOOL_ALIASES[name] : name;
  if (!id || !spec(id)) return false;
  setActive(id);
  return true;
}

/** Editing commands the keymap issues by name. */
export function command(what) {
  switch (what) {
    case 'undo': return undo();
    case 'redo': return redo();
    case 'copy':
      if (!state.selected) return false;
      state.clipboard = JSON.parse(JSON.stringify(find(state.selected)));
      return true;
    case 'paste': return onKey({ key: 'v', ctrlKey: true });
    case 'delete': {
      if (!state.selected) return false;
      const sel = find(state.selected);
      const asked = !!(sel && sel.locked && askUnlockedDelete);
      return apply(state.selected, 'delete') || asked;
    }
    case 'cancel': return onKey({ key: 'Escape' });
    default: return false;
  }
}

export function select(id) {
  state.selected = id;
}

export function clearAll(opts = {}) {
  mark();
  /* Locked drawings survive by default - a lock is a promise. The trash flyout's toggle is
     the one place allowed to break it, explicitly. */
  state.items = opts.includeLocked ? [] : state.items.filter((d) => d.locked);
  state.selected = null;
  persist();
}

/* --------------------------------------------------------------- geometry
 *
 * `g` is supplied by the caller each frame:
 *   xOfTime / timeOfX, yOf / priceOfY, plotW, priceH
 *   bars (optional) - needed by the tools that read data rather than just draw over it
 */

const px = (g, p) => ({ x: g.xOfTime(p.t), y: g.yOf(p.price) });

/** One anchor, snapped to the candle it landed in. The drafting half of the profile's placement
    physics; the committed half is snapFrvpPoints in frvp.js, which also clamps and holds the
    two-candle minimum. The price rides along untouched - it is never read for extent. */
function snapFrvpAnchor(anchor, g) {
  const src = g && (g.allBars || g.bars);
  if (!src || !src.length) return anchor;
  let lo = 0;
  let hi = src.length - 1;
  const t = anchor.t;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (src[m].timeStart <= t) lo = m;
    else hi = m - 1;
  }
  return { ...anchor, t: src[lo].timeStart };
}

/** Snap a price to the nearest bar extreme when magnet mode is on. */
function snap(anchor, g) {
  if (!state.magnet || !g.bars || !g.bars.length) return anchor;
  let best = null;
  let bestD = Infinity;
  // only the bar under the cursor matters; scanning further would snap to something not pointed at
  const bar = barAt(g.bars, anchor.t);
  if (!bar) return anchor;
  for (const p of [bar.open, bar.high, bar.low, bar.close]) {
    const d = Math.abs(p - anchor.price);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  // weak: only snap when genuinely near, or the magnet fights every deliberate placement.
  // strong: the point IS the extreme - distance stops mattering, the reference's own split.
  if ((state.magnetMode || 'weak') === 'strong') {
    return best != null ? { t: bar.timeStart, price: best } : anchor;
  }
  const tolerance = Math.abs(g.priceOfY(0) - g.priceOfY(12));
  return best != null && bestD <= tolerance ? { t: bar.timeStart, price: best } : anchor;
}

/** Index of the bar containing t, for counting bars between two anchors. */
function barIndexAt(bars, t) {
  let lo = 0;
  let hi = bars.length - 1;
  if (t <= bars[0].timeStart) return 0;
  if (t >= bars[hi].timeStart) return hi;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (bars[m].timeStart <= t) lo = m;
    else hi = m - 1;
  }
  return lo;
}

function barAt(bars, t) {
  if (!bars.length) return null;
  let lo = 0;
  let hi = bars.length - 1;
  if (t <= bars[0].timeStart) return bars[0];
  if (t >= bars[hi].timeStart) return bars[hi];
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (bars[m].timeStart <= t) lo = m;
    else hi = m - 1;
  }
  return bars[lo];
}

function dist2ToSegment(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  let t = len ? ((x - x1) * dx + (y - y1) * dy) / len : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return (x - cx) ** 2 + (y - cy) ** 2;
}

/** Which drawing, and which handle of it, is under the pointer. Handles win over bodies.
 *
 * `includeLocked` returns the locked ones too, flagged - the ONE caller that needs them is the
 * double click, because "this drawing is locked" is an answer and silence is not. A lock still
 * stops every grab, every drag and every menu; it stops meaning anything at all if the only way
 * out of one is to remember it is there and go looking in the object list. */
export function hitTest(x, y, g, opts = {}) {
  if (state.hidden || state.lockAll) return null;
  for (let i = state.items.length - 1; i >= 0; i--) {
    const d = state.items[i];
    if (d.hidden) continue; // hidden cannot be seen
    if (d.locked && !opts.includeLocked) continue; // locked cannot be grabbed
    if (!drawingVisible(d, g)) continue; // not on THIS kind of chart right now
    const pts = d.points.map((p) => px(g, p));
    if (d.type === 'avwap') applyAvwapAnchor(d, g, pts);
    if (d.type === 'frvp') applyFrvpRail(d, g, pts);

    for (let h = 0; h < pts.length; h++) {
      if (Math.abs(x - pts[h].x) <= GRAB && Math.abs(y - pts[h].y) <= GRAB) {
        return { id: d.id, handle: h };
      }
    }

    if (d.type === 'hline' || d.type === 'hray') {
      const after = d.type === 'hline' ? true : x >= pts[0].x - GRAB;
      if (after && Math.abs(y - pts[0].y) <= GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'avwap') {
      /* The line people see is the CURVE; the anchor row was only where the curve begins.
       * Sampled against the memoized series over exactly the points that were painted, so what
       * is grabbable is what is drawn. */
      const scr = avwapScreen(d, g);
      const step = !g.barKind || g.barKind === 'Time' ? g.tfMs || 0 : 0;
      let px0 = null;
      let py0 = null;
      for (let i = scr ? scr.i0 : 0; scr && i <= scr.i1; i++) {
        const sx = scr.xAt(scr.series[i]);
        const sy = g.yOf(scr.series[i].price);
        // the paint lifts its pen over a data gap, so nothing is grabbable across one either
        const gap = i > scr.i0 && step > 0
          && scr.series[i].t - scr.series[i - 1].t > step * 1.5;
        if (!gap && px0 != null && dist2ToSegment(x, y, px0, py0, sx, sy) <= GRAB * GRAB) {
          return { id: d.id, handle: -1 };
        }
        px0 = sx;
        py0 = sy;
      }
    } else if (d.type === 'vline') {
      if (Math.abs(x - pts[0].x) <= GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'frvp') {
      /* The two vertical boundaries, at ANY height - an anchor is a moment, so the whole line is
         its handle. Edges rather than fill, for the same reason as a rectangle: a band that
         swallows every click over it makes the chart underneath unreachable. */
      const xa = Math.min(pts[0].x, pts[1].x);
      const xb = Math.max(pts[0].x, pts[1].x);
      /* A BOUNDARY RESIZES THE RANGE. THE BODY MOVES IT.
       *
       * Both used to move it, which left the most natural gesture there is - grab the edge of a
       * range and pull - doing the one thing nobody means by it: the whole profile slid sideways
       * and the range it describes never changed. Two of the three affordances did the same
       * thing, and the only way to actually change the range was a small round handle sitting at
       * the middle of the range's price extent, which you have to find.
       *
       * So the edge is the edge. The anchors can be stored in either order - a range dragged
       * right to left puts the later stamp first - so the boundary is mapped back to whichever
       * anchor is actually standing on it, or pulling the left edge would stretch the right. */
      const leftIdx = pts[0].x <= pts[1].x ? 0 : 1;
      if (Math.abs(x - xa) <= GRAB) return { id: d.id, handle: leftIdx };
      if (Math.abs(x - xb) <= GRAB) return { id: d.id, handle: 1 - leftIdx };
      /* ...and the HISTOGRAM ITSELF, which is the part of this drawing anyone would actually aim
         at. Only the band the bars occupy, so the rest of the range stays a window onto the chart
         underneath - the same bargain the rectangle strikes, drawn where the ink is.
         FROM THE PAINTER'S OWN GEOMETRY. This worked the width out from widthPct alone, which was
         a second answer to a question the painter had already answered: it knew nothing about the
         pixel cap, so with the cap on a long range was grabbable a long way past the shape drawn
         in it and clicks on bare chart selected the profile. Bounded vertically too - the bars
         cover the range's price extent and not the whole pane, and a full-height strip that
         swallows every click is exactly what the comment above refuses. */
      const lay = histogramLayout(d, g);
      if (lay && x >= lay.bx0 - GRAB && x <= lay.bx1 + GRAB
        && y >= lay.by0 - GRAB && y <= lay.by1 + GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'rect' || d.type === 'fib' || d.type === 'position') {
      const x1 = Math.min(pts[0].x, pts[1].x);
      const x2 = Math.max(pts[0].x, pts[1].x);
      const y1 = Math.min(pts[0].y, pts[1].y);
      const y2 = Math.max(pts[0].y, pts[1].y);
      // the EDGE, not the fill: a filled shape that swallows every click over it makes the chart
      // underneath unreachable
      const nearX = x >= x1 - GRAB && x <= x2 + GRAB;
      const nearY = y >= y1 - GRAB && y <= y2 + GRAB;
      if ((nearY && (Math.abs(x - x1) <= GRAB || Math.abs(x - x2) <= GRAB))
        || (nearX && (Math.abs(y - y1) <= GRAB || Math.abs(y - y2) <= GRAB))) {
        return { id: d.id, handle: -1 };
      }
    } else if (d.type === 'text') {
      if (Math.abs(x - pts[0].x) <= 40 && Math.abs(y - pts[0].y) <= 9) return { id: d.id, handle: -1 };
    } else if (d.type === 'ray' || d.type === 'extline') {
      const [ea, eb] = extendSeg(pts[0], pts[1], g.plotW || 4000, g.priceH || 3000, d.type === 'extline');
      if (dist2ToSegment(x, y, ea.x, ea.y, eb.x, eb.y) <= GRAB * GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'infoline' || d.type === 'trendangle') {
      if (dist2ToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= GRAB * GRAB) {
        return { id: d.id, handle: -1 };
      }
    } else if (d.type === 'crossline') {
      if (Math.abs(x - pts[0].x) <= GRAB || Math.abs(y - pts[0].y) <= GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'pchannel' || d.type === 'flatchan' || d.type === 'dchannel') {
      const [a, b, c] = pts;
      if (dist2ToSegment(x, y, a.x, a.y, b.x, b.y) <= GRAB * GRAB) return { id: d.id, handle: -1 };
      if (c) {
        let c2a;
        let c2b;
        if (d.type === 'pchannel') {
          const off = c.y - (a.y + ((b.y - a.y) * (c.x - a.x)) / ((b.x - a.x) || 1));
          c2a = { x: a.x, y: a.y + off };
          c2b = { x: b.x, y: b.y + off };
        } else if (d.type === 'flatchan') {
          c2a = { x: Math.min(a.x, b.x), y: c.y };
          c2b = { x: Math.max(a.x, b.x), y: c.y };
        } else {
          c2a = c;
          c2b = { x: c.x + (b.x - a.x), y: c.y + (b.y - a.y) };
        }
        if (dist2ToSegment(x, y, c2a.x, c2a.y, c2b.x, c2b.y) <= GRAB * GRAB) return { id: d.id, handle: -1 };
      }
    } else if (d.type === 'regtrend') {
      if (dist2ToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= GRAB * GRAB) {
        return { id: d.id, handle: -1 };
      }
    } else if (d.type === 'pitchfork' || d.type === 'schiff' || d.type === 'mschiff' || d.type === 'insidefork') {
      const [pa, pb, pc] = pts;
      if (pb && pc) {
        let hx = pa.x;
        let hy = pa.y;
        if (d.type === 'schiff') hy = (pa.y + pb.y) / 2;
        if (d.type === 'mschiff') { hx = (pa.x + pb.x) / 2; hy = (pa.y + pb.y) / 2; }
        const mx = (pb.x + pc.x) / 2;
        const my = (pb.y + pc.y) / 2;
        const dx2 = mx - hx;
        const dy2 = my - hy;
        const scale = d.type === 'insidefork' ? 0.5 : 1;
        const oBx = (pb.x - mx) * scale;
        const oBy = (pb.y - my) * scale;
        const rails = [
          [hx, hy, hx + dx2 * 4, hy + dy2 * 4],
          [mx + oBx, my + oBy, mx + oBx + dx2 * 4, my + oBy + dy2 * 4],
          [mx - oBx, my - oBy, mx - oBx + dx2 * 4, my - oBy + dy2 * 4],
        ];
        for (const [x1, y1, x2, y2] of rails) {
          if (dist2ToSegment(x, y, x1, y1, x2, y2) <= GRAB * GRAB) return { id: d.id, handle: -1 };
        }
      } else if (pb && dist2ToSegment(x, y, pa.x, pa.y, pb.x, pb.y) <= GRAB * GRAB) {
        return { id: d.id, handle: -1 };
      }
    } else if (d.type === 'path') {
      for (let k = 1; k < pts.length; k++) {
        if (dist2ToSegment(x, y, pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y) <= GRAB * GRAB) {
          return { id: d.id, handle: -1 };
        }
      }
    } else if (d.type === 'brush' || d.type === 'highlight') {
      for (let k = 1; k < pts.length; k++) {
        if (dist2ToSegment(x, y, pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y) <= GRAB * GRAB) {
          return { id: d.id, handle: -1 };
        }
      }
    } else if (d.type === 'circle') {
      const r = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const dd = Math.hypot(x - pts[0].x, y - pts[0].y);
      if (Math.abs(dd - r) <= GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'ellipse') {
      const cx = (pts[0].x + pts[1].x) / 2;
      const cy = (pts[0].y + pts[1].y) / 2;
      const rx = Math.max(1, Math.abs(pts[1].x - pts[0].x) / 2);
      const ry = Math.max(1, Math.abs(pts[1].y - pts[0].y) / 2);
      const v = Math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2);
      if (Math.abs(v - 1) * Math.min(rx, ry) <= GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'triangle') {
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k];
        const b = pts[(k + 1) % pts.length];
        if (dist2ToSegment(x, y, a.x, a.y, b.x, b.y) <= GRAB * GRAB) return { id: d.id, handle: -1 };
      }
    } else if (d.type === 'amarkUp' || d.type === 'amarkDown') {
      const dy = d.type === 'amarkUp' ? y - pts[0].y : pts[0].y - y;
      if (Math.abs(x - pts[0].x) <= 10 && dy >= -4 && dy <= 20) return { id: d.id, handle: -1 };
    } else if (d.type === 'prange') {
      const cxm = (pts[0].x + pts[1].x) / 2;
      if (dist2ToSegment(x, y, cxm, pts[0].y, cxm, pts[1].y) <= GRAB * GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'drange') {
      const cym = (pts[0].y + pts[1].y) / 2;
      if (dist2ToSegment(x, y, pts[0].x, cym, pts[1].x, cym) <= GRAB * GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'polyline' || d.type === 'arc' || d.type === 'curve' || d.type === 'dcurve') {
      /* Curves are hit by sampling: two dozen points along the drawn path, segment-tested.
         Cheap, exact enough at GRAB, and one rule for every bent stroke. */
      const path = sampleShape(d, pts);
      for (let k = 1; k < path.length; k++) {
        if (dist2ToSegment(x, y, path[k - 1].x, path[k - 1].y, path[k].x, path[k].y) <= GRAB * GRAB) {
          return { id: d.id, handle: -1 };
        }
      }
    } else if (d.type === 'rotrect') {
      if (pts.length >= 3) {
        const [A, B, C] = pts;
        const ex = B.x - A.x;
        const ey = B.y - A.y;
        const el2 = ex * ex + ey * ey || 1;
        const tp = ((C.x - A.x) * ex + (C.y - A.y) * ey) / el2;
        const wx = C.x - (A.x + tp * ex);
        const wy = C.y - (A.y + tp * ey);
        const corners = [A, B, { x: B.x + wx, y: B.y + wy }, { x: A.x + wx, y: A.y + wy }];
        for (let k = 0; k < 4; k++) {
          const a = corners[k];
          const b = corners[(k + 1) % 4];
          if (dist2ToSegment(x, y, a.x, a.y, b.x, b.y) <= GRAB * GRAB) return { id: d.id, handle: -1 };
        }
      }
    } else if (d.type === 'dprange') {
      const x1 = Math.min(pts[0].x, pts[1].x);
      const x2 = Math.max(pts[0].x, pts[1].x);
      const y1 = Math.min(pts[0].y, pts[1].y);
      const y2 = Math.max(pts[0].y, pts[1].y);
      const nearX = x >= x1 - GRAB && x <= x2 + GRAB;
      const nearY = y >= y1 - GRAB && y <= y2 + GRAB;
      if ((nearY && (Math.abs(x - x1) <= GRAB || Math.abs(x - x2) <= GRAB))
        || (nearX && (Math.abs(y - y1) <= GRAB || Math.abs(y - y2) <= GRAB))) {
        return { id: d.id, handle: -1 };
      }
    } else if (pts.length >= 2) {
      if (dist2ToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= GRAB * GRAB) {
        return { id: d.id, handle: -1 };
      }
    }
  }
  return null;
}

/** Sample a bent stroke into a short polyline for hit-testing. */
function sampleShape(d, pts) {
  if (d.type === 'polyline' || pts.length < 3) return pts;
  const out = [];
  const N = 24;
  if (d.type === 'curve') {
    const [A, C, B] = pts;
    const cx = 2 * C.x - (A.x + B.x) / 2;
    const cy = 2 * C.y - (A.y + B.y) / 2;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const mt = 1 - t;
      out.push({ x: mt * mt * A.x + 2 * mt * t * cx + t * t * B.x, y: mt * mt * A.y + 2 * mt * t * cy + t * t * B.y });
    }
    return out;
  }
  if (d.type === 'dcurve' && pts.length >= 4) {
    for (let k = 0; k < 3; k++) {
      const p0 = pts[Math.max(0, k - 1)];
      const p1 = pts[k];
      const p2 = pts[k + 1];
      const p3 = pts[Math.min(3, k + 2)];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const mt = 1 - t;
        const c1x = p1.x + (p2.x - p0.x) / 6;
        const c1y = p1.y + (p2.y - p0.y) / 6;
        const c2x = p2.x - (p3.x - p1.x) / 6;
        const c2y = p2.y - (p3.y - p1.y) / 6;
        out.push({
          x: mt ** 3 * p1.x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t ** 3 * p2.x,
          y: mt ** 3 * p1.y + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t ** 3 * p2.y,
        });
      }
    }
    return out;
  }
  if (d.type === 'arc') {
    const [A, C, B] = pts;
    const dnm = 2 * (A.x * (C.y - B.y) + C.x * (B.y - A.y) + B.x * (A.y - C.y));
    if (Math.abs(dnm) < 1e-6) return [A, B];
    const a2 = A.x * A.x + A.y * A.y;
    const c2 = C.x * C.x + C.y * C.y;
    const b2 = B.x * B.x + B.y * B.y;
    const ux = (a2 * (C.y - B.y) + c2 * (B.y - A.y) + b2 * (A.y - C.y)) / dnm;
    const uy = (a2 * (B.x - C.x) + c2 * (A.x - B.x) + b2 * (C.x - A.x)) / dnm;
    const rr = Math.hypot(A.x - ux, A.y - uy);
    const aA = Math.atan2(A.y - uy, A.x - ux);
    const aB = Math.atan2(B.y - uy, B.x - ux);
    const aC = Math.atan2(C.y - uy, C.x - ux);
    const fwd = (aB - aA + Math.PI * 2) % (Math.PI * 2);
    const mid = (aC - aA + Math.PI * 2) % (Math.PI * 2);
    const sweep = mid <= fwd ? fwd : fwd - Math.PI * 2;
    for (let i = 0; i <= N; i++) {
      const ang = aA + (sweep * i) / N;
      out.push({ x: ux + rr * Math.cos(ang), y: uy + rr * Math.sin(ang) });
    }
    return out;
  }
  return pts;
}

/* ------------------------------------------------------------- interaction */

const find = (id) => state.items.find((d) => d.id === id);

/* Snap a coordinate to the pixel grid FOR THE STROKE THAT DRAWS IT: odd widths live on the
 * half-pixel, even widths on the integer - a 2px line at .5 lands astride two pixels and blurs,
 * which reads as cheap at exactly the weight the reference defaults to. */
/* SNAPPING TO A CSS PIXEL IS ONLY SNAPPING AT A RATIO OF EXACTLY ONE.
 *
 * This rounded to a whole CSS pixel and added a half for odd stroke widths, which is the classic
 * canvas recipe and is right on a 1x display and wrong on every other. At 1.5x - which is what
 * Windows display scaling actually hands you - a coordinate of x.5 CSS lands on a THREE QUARTER
 * device pixel, so the horizontal levels, the vertical lines and the rectangles were all drawn
 * across two rows of pixels at half strength each. Every one of them is a straight axis-aligned
 * mark, which is precisely the kind that has an exact answer and looks blurred without it.
 *
 * draw.js has had the device-aware version since the footprint's cell edges were sharpened, so
 * this defers to it rather than growing a second one; the CSS-pixel form stays as the fallback
 * for the harnesses that paint without a geometry.
 */
const snapPx = (v, lw, dpr) => (dpr > 0
  ? crispStroke(v, dpr, Math.max(1, lw || 1)).pos
  : Math.round(v) + ((Math.round(lw) % 2) ? 0.5 : 0));

function commit(type, points, g) {
  /* The zoom tool leaves nothing behind: the dragged range goes to the viewport and the
     "drawing" never exists. */
  if (type === 'zoomin') {
    if (zoomHandler && points.length >= 2) zoomHandler(points[0], points[1]);
    return;
  }
  /* Long and Short are ONE object type wearing a side: the geometry rules the colours either
     way, but the side decides where the seeded stop goes when only two anchors were given. */
  let side = null;
  if (type === 'plong') { type = 'position'; side = 'long'; }
  if (type === 'pshort') { type = 'position'; side = 'short'; }
  /* The reference draws new lines at 2px - 1px at chart scale is a hairline, and the owner
     called it exactly that. The brush gets a full pen body. */
  if (type === 'avwap' && points.length) points = [anchorToBar(points[0], g, null)];
  const d = { id: nextId(), type, points, width: type === 'brush' ? 3 : type === 'highlight' ? 12 : 2 };
  if (side) d.side = side;
  if (type === 'text') d.label = 'note';
  if (type === 'position' && points.length === 2) {
    /* Seed the stop at half the reward, then let it be dragged. A sensible starting geometry that
     * the user can correct beats asking for a third click before anything is on screen. The
     * SHORT tool seeds it mirrored - above the entry - which is the whole point of the split. */
    const entry = points[0].price;
    const target = points[1].price;
    const stop = side === 'short' ? entry + (entry - target) / 2 : entry - (target - entry) / 2;
    d.points = [...points, { t: points[1].t, price: stop }];
  }
  if (type === 'hray') d.extendRight = true;
  /* A fixed-range profile is committed in CANDLES (2026-10-03, TradingView's model): both anchors
     snap to the opening stamps of the bars they landed in, clamped into the loaded window and
     held at least two candles apart. Nothing pixel-shaped and no price is stored - the click's
     height is thrown away on purpose, so the profile cannot help but stay on its candles through
     every pan, zoom and resize. */
  if (type === 'frvp') points = snapFrvpPoints(points, g && (g.allBars || g.bars)) || points;
  /* A default template is what "every new one of these comes out like the last good one" means,
     and it is the reason the reference's Template menu has a Set default at all. Applied before
     the drawing is pushed, so the first frame it appears in already wears it - and never over the
     geometry, which the template does not carry. */
  const tpl = defaultTemplateFor(type);
  if (tpl) for (const [k, v] of Object.entries(tpl.values)) if (!TPL_SKIP.has(k)) d[k] = v;
  mark();
  state.items.push(d);
  state.selected = d.id;
  persist();
  return d;
}

/** @returns {boolean} true when this layer consumed the gesture, so the caller does not also pan */
/** Commit a variable-point draft (polyline). Two vertices make a shape; fewer cancel. */
export function finishMulti() {
  const d = state.draft;
  if (!d || !d.multi) return false;
  state.draft = null;
  if (d.points.length >= 2) {
    commit(d.type, d.points);
    if (!state.keepDrawing) state.active = 'cursor';
    return true;
  }
  return false;
}

export function pointerDown(x, y, g, e) {
  if (state.hidden) return false;
  let anchor = snap({ t: g.timeOfX(x), price: g.priceOfY(y) }, g);
  /* A PROFILE'S ANCHOR IS A CANDLE, mid-draft as well as committed: the rubber band snaps bar to
     bar under the cursor (the magnet is not consulted - this tool has no use for prices), so the
     preview IS the picture that arrives when the button comes up. */
  if (state.active === 'frvp') anchor = snapFrvpAnchor(anchor, g);

  if (state.active === 'cursor') {
    const hit = hitTest(x, y, g);
    if (!hit) {
      const had = state.selected;
      state.selected = null;
      return had != null; // consume the click that dismissed a selection, but nothing more
    }
    state.selected = hit.id;
    const d = find(hit.id);
    mark(); // snapshot before the move, so one undo puts it back where it was
    state.drag = {
      id: hit.id,
      handle: hit.handle,
      startPts: d.points.map((p) => ({ ...p })),
      from: anchor,
    };
    return true;
  }

  const sp = spec(state.active);
  if (!sp || !sp.points) return false;

  // freehand: the gesture IS the shape, so it starts here and grows on move
  if (sp.points === -1) {
    state.draft = { type: state.active, points: [anchor], freehand: true };
    return true;
  }

  /* Variable-point: clicks add vertices until the shape is finished - by clicking the last
     vertex again, double-clicking, or Enter. Escape still cancels, as everywhere. */
  if (sp.points === -3) {
    if (!state.draft) {
      state.draft = { type: state.active, points: [anchor], multi: true };
      return true;
    }
    const last = state.draft.points[state.draft.points.length - 1];
    const lx = g.xOfTime(last.t);
    const ly = g.yOf(last.price);
    if (Math.abs(x - lx) <= GRAB && Math.abs(y - ly) <= GRAB) {
      finishMulti();
      return true;
    }
    state.draft.points.push(anchor);
    return true;
  }

  if (!state.draft) state.draft = { type: state.active, points: [] };
  state.draft.points.push(anchor);
  /* Arm the drag gesture: where the button went down, in SCREEN space. If the pointer travels
     before release, the release IS the second point - the reference's press-drag-release - and
     a release in place leaves the classic click-move-click flow untouched. */
  if (sp.points === 2 && state.draft.points.length === 1) {
    state.draft.px0 = { x, y };
  }

  if (state.draft.points.length >= sp.points) {
    commit(state.draft.type, state.draft.points, g);
    state.draft = null;
    // one-shot: the reference returns to the cursor unless shift is held - or unless the
    // pencil-lock says keep drawing
    if ((!e || !e.shiftKey) && !state.keepDrawing) state.active = 'cursor';
  }
  return true;
}

export function pointerMove(x, y, g) {
  if (state.hidden) return false;
  if (state.drag) {
    const d = find(state.drag.id);
    if (!d) {
      state.drag = null;
      return false;
    }
    const to = snap({ t: g.timeOfX(x), price: g.priceOfY(y) }, g);
    const dt = to.t - state.drag.from.t;
    const dp = to.price - state.drag.from.price;
    /* THE PROFILE DRAGS IN CANDLES (2026-10-03, TradingView's physics).
     *
     * A HANDLE moves only its anchor, HORIZONTALLY, snapping candle by candle - the pointer's
     * height does nothing at all, because the anchor is a moment, not a point. The BODY moves
     * both anchors by the same NUMBER OF CANDLES, so the range's width in bars survives the move
     * and the profile is rebuilt for exactly the new window. Counting bars rather than adding a
     * millisecond delta is also the only version that is right on tick and range charts, where
     * the clock means nothing.
     *
     * Both clamp inside the loaded window, and the two-candle minimum is held by snapping the
     * pair after the move - the same function the commit runs, so a drag can never leave the
     * anchors in a state a fresh drawing could not have. */
    if (d.type === 'frvp') {
      const src = g.allBars || g.bars;
      if (src && src.length >= 2) {
        const at = (t) => {
          let lo = 0;
          let hi = src.length - 1;
          while (lo < hi) {
            const m = (lo + hi + 1) >> 1;
            if (src[m].timeStart <= t) lo = m;
            else hi = m - 1;
          }
          return lo;
        };
        if (state.drag.handle >= 0) {
          const other = 1 - state.drag.handle;
          const moved = Math.max(0, Math.min(src.length - 1, at(to.t)));
          const otherIdx = at(state.drag.startPts[other].t);
          /* Hold the two-candle minimum WITHOUT a swap ceremony: the dragged anchor pushes up
             against the other one and stops one bar short of crossing it, which is also what
             the reference's handle does at the crossing. */
          let clamped = moved;
          if (Math.abs(clamped - otherIdx) < 1) {
            clamped = to.t >= src[otherIdx].timeStart ? Math.min(src.length - 1, otherIdx + 1)
              : Math.max(0, otherIdx - 1);
          }
          d.points[state.drag.handle] = { ...state.drag.startPts[state.drag.handle], t: src[clamped].timeStart };
        } else {
          const n = Math.abs(at(state.drag.startPts[1].t) - at(state.drag.startPts[0].t)) || 1;
          const di = at(to.t) - at(state.drag.from.t);
          const i0 = Math.min(at(state.drag.startPts[0].t), at(state.drag.startPts[1].t));
          const next0 = Math.max(0, Math.min(src.length - 1 - n, i0 + di));
          const forward = state.drag.startPts[0].t <= state.drag.startPts[1].t;
          d.points = forward
            ? [{ ...state.drag.startPts[0], t: src[next0].timeStart },
              { ...state.drag.startPts[1], t: src[next0 + n].timeStart }]
            : [{ ...state.drag.startPts[0], t: src[next0 + n].timeStart },
              { ...state.drag.startPts[1], t: src[next0].timeStart }];
        }
        return true;
      }
    }
    if (state.drag.handle >= 0) {
      const p = state.drag.startPts[state.drag.handle];
      d.points[state.drag.handle] = { t: p.t + dt, price: p.price + dp };
    } else {
      // the whole shape travels together, so its proportions survive
      d.points = state.drag.startPts.map((p) => ({ t: p.t + dt, price: p.price + dp }));
    }
    /* An anchored VWAP re-anchors to whichever bar it is dragged over, the way the reference's
       does: the line steps bar to bar under the hand instead of sliding between them, and its
       handle stays welded to the point the line starts at.

       Dragged BY THE HANDLE it takes the bar under the pointer, not the bar the offset arithmetic
       lands on. The stored anchor is a bar's opening stamp and the handle is drawn at that bar's
       CENTRE, so a delta measured from where you grabbed carried half a bar of error: the anchor
       trailed the pointer by half a slot the whole way across the chart, which reads as lag.
       Grabbed anywhere ELSE on the curve it still travels by the delta, because that is a move,
       not a re-anchor. */
    if (d.type === 'avwap') {
      const src = g.allBars || g.bars;
      if (state.drag.handle >= 0 || !src || !src.length) {
        d.points = [anchorToBar(to, g, d.source)];
      } else {
        /* Grabbed on the CURVE rather than on the anchor, the line MOVES rather than re-anchors -
           and it moves by BARS, counted in bar indices. Measured in milliseconds it moved by the
           delta and then snapped down to the bar containing the result, so a drag of a bar and a
           half moved the anchor one bar: the line lagged a whole slot behind the hand the entire
           way across the chart. Counting slots is also the only version of this that is right on
           a tick or range chart, where a millisecond delta means nothing at all. */
        const di = barIndexAt(src, to.t) - barIndexAt(src, state.drag.from.t);
        const at = Math.max(0, Math.min(src.length - 1,
          barIndexAt(src, state.drag.startPts[0].t) + di));
        d.points = [anchorToBar({ t: src[at].timeStart }, g, d.source)];
      }
    }
    return true;
  }

  if (state.draft) {
    let at = snap({ t: g.timeOfX(x), price: g.priceOfY(y) }, g);
    if (state.draft.type === 'frvp') at = snapFrvpAnchor(at, g);
    if (state.draft.freehand) {
      const last = state.draft.points[state.draft.points.length - 1];
      // thin the stroke: a point every frame makes a 4000-point path nobody can hit-test
      if (!last || Math.abs(g.xOfTime(last.t) - x) > 3 || Math.abs(g.yOf(last.price) - y) > 3) {
        state.draft.points.push(at);
      }
    } else {
      state.draft.cursor = at;
      state.draft.pxLast = { x, y };
    }
    return true;
  }

  const hit = hitTest(x, y, g);
  const next = hit ? hit.id : null;
  const changed = next !== state.hover;
  state.hover = next;
  /* WHAT the pointer is over, not just WHICH drawing. A grab on a fixed-range profile's boundary
     now changes the range rather than carrying the shape, and the chart shows one cursor for
     everything it hovers - so without this it promised a move and delivered a resize. */
  state.hoverHandle = hit ? hit.handle : null;
  return changed;
}

export function pointerUp() {
  if (state.hidden) return false;
  if (state.draft && state.draft.freehand) {
    if (state.draft.points.length > 1) commit(state.draft.type, state.draft.points);
    state.draft = null;
    /* THE BRUSH STAYS ARMED. Every other tool draws ONE object and hands the pointer back, which
       is right for a level or a rectangle - you place it and you are done. A brush is not one
       object: annotating a chart is half a dozen strokes, and disarming after each one means
       going back to the rail between every stroke of the same drawing. It is released the way
       every paint tool is released - by picking another tool, or Escape. */
    return true;
  }
  /* Press-drag-release on a two-point tool: the release is the second anchor. Six pixels of
     slop separates a drag from a click, so the click-move-click flow is exactly as it was. */
  if (state.draft && state.draft.px0 && state.draft.pxLast && state.draft.cursor
      && state.draft.points.length === 1
      && Math.hypot(state.draft.pxLast.x - state.draft.px0.x, state.draft.pxLast.y - state.draft.px0.y) > 6) {
    state.draft.points.push(state.draft.cursor);
    commit(state.draft.type, state.draft.points);
    state.draft = null;
    if (!state.keepDrawing) state.active = 'cursor';
    return true;
  }
  if (!state.drag) return false;
  state.drag = null;
  persist();
  return true;
}

/** Kill a live draft - the rubber-band, the parked first anchor, all of it. Returns true when
 * there was something to kill, so the caller knows the right-click was a CANCEL and not a menu
 * request. Escape has always done this in onKey; this is the same cancel, exported for the
 * pointer path: half a measure out, right-click, and it is gone - and, critically, it does not
 * sit armed, so the next left click starts fresh where the hand is instead of committing the
 * dead draft from its old anchor.
 *
 * RE-LANDED 21z.65b: the 21z.66/67 round rewrote this file wholesale from a checkout whose
 * tools.js predated 21z.64, and the whole-file line-ending diff silently dropped this export
 * while app.js kept calling it - the right-click cancel died without a single gate noticing
 * (verify:undef passes; the call is namespaced). If a whole-file tools.js diff appears again,
 * grep for the exports app.js actually uses BEFORE trusting the merge. */
export function cancelDraft() {
  if (!state.draft) return false;
  state.draft = null;
  return true;
}

/* ------------------------------------------------------------------ actions */

/** The right-click menu for a drawing, matching the reference's own. */
export const getDrawing = (id) => find(id);

/** Screen bounding box of a drawing, so the selection toolbar can sit above it. */
export function boundsOf(id, g) {
  const d = find(id);
  if (!d || d.hidden) return null;
  const pts = d.points.map((p) => px(g, p));
  /* The selection toolbar sits above the drawing, so it has to be told where the drawing actually
     IS - and for a profile that is where its handles ride, not where they were dropped. */
  if (d.type === 'frvp') applyFrvpRail(d, g, pts);
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  if (!Number.isFinite(x1)) return null;
  // full-width shapes have no meaningful horizontal centre, so anchor them where they were placed
  if (d.type === 'hline' || d.type === 'hray') return { x1: pts[0].x, y1, x2: pts[0].x, y2 };
  /* A PROFILE IS NOT ITS HANDLES.
   *
   * Every other drawing's outline passes through its points, so a box round the points is a box
   * round the object. A fixed-range profile's points ride a horizontal rail through the MIDDLE of
   * a histogram that is as tall as the range - so the box above was a zero-height line across the
   * object's waist, and the toolbar that sits "above the drawing" landed squarely on top of the
   * profile it was there to edit. Which is exactly what a tool looks like when nobody has looked
   * at it: chrome parked on the data.
   *
   * The painter already computes the body's extent for the cluster text and the hit test, so this
   * asks the same function rather than inventing a third answer. */
  if (d.type === 'frvp') {
    const lay = histogramLayout(d, g);
    if (lay && Number.isFinite(lay.by0) && Number.isFinite(lay.by1)) {
      return { x1, y1: Math.min(y1, lay.by0), x2, y2: Math.max(y2, lay.by1) };
    }
  }
  return { x1, y1, x2, y2 };
}

/** Set one property. Snapshotted so a colour change is undoable like everything else. */
export function setProp(id, k, v) {
  const d = find(id);
  if (!d) return false;
  mark();
  d[k] = v;
  persist();
  return true;
}

/** The dialog's window into an object: read its editable face, write patches through it. */
export function propsOf(id) {
  const d = find(id);
  if (!d) return null;
  return {
    id: d.id,
    type: d.type,
    /* State, not style - read by the callers that have to ask before they act on a locked one. */
    locked: !!d.locked,
    hidden: !!d.hidden,
    color: d.color || null,
    width: d.width || 2,
    dash: d.dash || 'solid',
    priceLabel: d.priceLabel !== false,
    label: d.label || '',
    labelPos: d.labelPos || 'above',
    labelAlign: d.labelAlign || 'center',
    labelSize: d.labelSize || 11,
    labelBold: d.labelBold !== false,
    labelItalic: !!d.labelItalic,
    /* Anchored-VWAP extras; harmless nulls on every other type. */
    source: d.source || 'hlc3',
    caps: d.caps || null,
    fill: d.fill || null,
    fillOpacity: d.fillOpacity == null ? null : d.fillOpacity,
    opacity: d.opacity == null ? null : d.opacity,
    labelColor: d.labelColor || null,
    bands: d.bands ? JSON.parse(JSON.stringify(d.bands)) : null,
    bandMult: d.bandMult ? d.bandMult.slice() : null,
    bandMode: d.bandMode || null,
    bandFill: !!d.bandFill,
    vis: d.vis ? JSON.parse(JSON.stringify(d.vis)) : null,
    points: d.points.map((pt) => ({ ...pt })),
    /* Everything the fixed-range profile stores, passed through untouched. Listing them one by
       one here is how a setting ends up drawn but not editable: the painter reads `frvp*` off the
       drawing, so the dialog has to see the same keys or the control it draws is dead. */
    ...Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith('frvp'))),
  };
}
export function patch(id, changes, opts = {}) {
  const d = find(id);
  if (!d) return false;
  /* silent: a live PREVIEW (colour picker drags). No undo mark - Ctrl+Z must not walk back
     through shades - and no persist churn; the Apply that follows does both. */
  if (!opts.silent) mark();
  for (const [k, val] of Object.entries(changes)) {
    if (val === undefined) continue;
    if (k === 'points' && Array.isArray(val)) {
      d.points = val.map((pt) => ({ ...pt }));
    } else if (val === null || val === '') delete d[k];
    else d[k] = val;
  }
  if (!opts.silent) persist();
  return true;
}
/* THE COLOUR CHANNELS A DRAWING HAS, stated once.
 *
 * A rectangle has a line and a fill; a trend line has a line and, once it carries words, a text
 * colour. Where each of those keeps its OPACITY is a detail of this model and of nothing else: the
 * line's lives in `opacity`, the fill's in `fillOpacity`, and the label's rides in the alpha byte
 * of its own colour because there is no second key competing to hold it. Two surfaces edit these -
 * the floating bar over the selection and the drawing's settings window - and before this they
 * each carried their own idea of which channels existed and where the numbers went. The bar could
 * set a fill; the window could not. The window's swatches wrote a colour with no opacity at all.
 *
 * One list, so the two surfaces cannot disagree, and so a channel added later appears in both.
 * `patch` returns the props delta rather than writing it, because the caller knows whether this is
 * a live drag (silent, no undo mark) or the commit.
 */
export function colourChannels(id) {
  const d = find(id);
  if (!d) return [];
  const at = () => find(id) || d;
  const out = [{
    key: 'line',
    label: 'Line',
    icon: 'pencil',
    title: 'Line colour',
    noneLabel: 'No line',
    get: () => {
      const c = at();
      return { colour: c.color || defaultColorFor(c.type), opacity: c.opacity == null ? 100 : c.opacity };
    },
    patch: ({ colour, opacity }) => ({
      color: colour,
      /* Stored only when it says something. A hundred is the absence of a setting, not a setting
         reading a hundred - and zero has to survive, which is why this is not a falsy test. */
      opacity: opacity >= 100 ? null : Math.round(opacity),
    }),
  }];
  if (FILLABLE.has(d.type)) {
    out.push({
      key: 'fill',
      label: 'Fill',
      icon: 'paintBucket',
      title: 'Fill colour',
      noneLabel: 'No fill',
      get: () => {
        const c = at();
        return {
          colour: c.fill || c.color || defaultColorFor(c.type),
          opacity: c.fillOpacity == null ? DEFAULT_FILL_PCT : c.fillOpacity,
        };
      },
      patch: ({ colour, opacity }) => ({ fill: colour, fillOpacity: Math.round(opacity) }),
    });
  }
  if (TEXT_CHANNEL.has(d.type)) {
    out.push({
      key: 'text',
      label: 'Text',
      icon: 'text',
      title: 'Text colour',
      /* No "none" here. A label with no colour is a label nobody can read, and the way to remove
         one is to clear the words - which the Text tab already does. */
      noneLabel: null,
      get: () => {
        const c = at();
        /* The label's alpha rides in its own colour, so this is the one channel whose two halves
           have to be pulled apart on the way out and folded back in on the way in. */
        const s = splitOpacity(c.labelColor || c.color || defaultColorFor(c.type));
        return { colour: s.hex, opacity: s.opacity };
      },
      patch: ({ colour, opacity }) => ({ labelColor: withOpacity(colour, opacity) }),
    });
  }
  return out;
}

/* EVERY KEY A COLOUR CHANNEL WRITES, in one list.
 *
 * Cancel has to put a drawing back exactly as it was, and "exactly" includes the keys that were
 * never set: a rectangle that has never been given a fill follows its line colour, and one whose
 * fill was set to the same value and then cancelled does not. Writing the current values back is
 * not a restore - it is a restore that quietly promotes four defaults into settings. propsOf hands
 * back null for a key nobody has set and patch reads null as delete, so an absence survives the
 * round trip as an absence. */
export const COLOUR_KEYS = ['color', 'opacity', 'fill', 'fillOpacity', 'labelColor'];

/** What every colour channel of `id` holds right now, absences included. */
export function colourSnapshot(id) {
  const d = find(id);
  if (!d) return null;
  return Object.fromEntries(COLOUR_KEYS.map((k) => [k, d[k] == null ? null : d[k]]));
}

/** Put a `colourSnapshot` back. `opts.silent` for a preview being wound back mid-gesture. */
export function colourRestore(id, snap, opts = {}) {
  if (!snap) return false;
  return patch(id, Object.fromEntries(COLOUR_KEYS.map((k) => [k, snap[k] ?? null])), opts);
}

/* The wash a shape wears before anyone touches it, as a percentage - the same tenth `shapeFill`
   falls back to, said once so the control and the painter cannot drift apart. */
const DEFAULT_FILL_PCT = 10;
const TEXT_CHANNEL = new Set(['hline', 'hray', 'trend', 'arrow', 'ray', 'extline', 'text']);

export const typeOf = (id) => find(id)?.type ?? null;

/** The text a line carries, and the door that sets it. Empty clears. */
export const labelOf = (id) => find(id)?.label ?? '';
export function setLabel(id, text) {
  const d = find(id);
  if (!d) return false;
  mark();
  if (text) d.label = text;
  else delete d.label;
  persist();
  return true;
}

export function menuFor(id) {
  const d = find(id);
  if (!d) return null;
  const twoPoint = d.points.length >= 2;
  return [
    { label: 'Settings…', action: 'settings', icon: 'settings' },
    { sep: true },
    { label: 'Lock', action: 'lock', checked: !!d.locked },
    { label: 'Hide', action: 'hide', checked: !!d.hidden },
    { label: 'Clone', action: 'clone', icon: 'copy' },
    { label: 'Delete', action: 'delete', tone: 'danger', icon: 'remove' },
    { sep: true },
    ...(['hline', 'hray', 'trend', 'arrow'].includes(d.type) ? [
      { label: d.label ? 'Edit text…' : 'Add text…', action: 'textEdit' },
      ...(d.label ? [
        { label: 'Text above', action: 'textAbove', checked: (d.labelPos || 'above') === 'above' },
        { label: 'Text on line', action: 'textOn', checked: d.labelPos === 'on' },
        { label: 'Text below', action: 'textBelow', checked: d.labelPos === 'below' },
      ] : []),
      { sep: true },
    ] : []),
    ...(twoPoint || d.type === 'hray' ? [
      { label: 'Extend Left', action: 'extendLeft', checked: !!d.extendLeft },
      { label: 'Extend Right', action: 'extendRight', checked: !!d.extendRight },
      { label: 'Arrow Left', action: 'arrowLeft', checked: !!d.arrowLeft },
      { label: 'Arrow Right', action: 'arrowRight', checked: !!d.arrowRight },
      { label: 'Gradient', action: 'gradient', checked: !!d.gradient },
      { sep: true },
    ] : []),
    { label: 'Bring to Front', action: 'front' },
    { label: 'Send to Back', action: 'back' },
  ];
}

/* THE ONE QUESTION A LOCK IS ALLOWED TO ASK.
 *
 * Removing a locked drawing used to be silent from wherever it was reachable - the object list's
 * trash, and the Delete key behind a row selected there. A lock is the user saying "do not let me
 * touch this by accident", and honouring that everywhere except the one gesture that destroys the
 * object is honouring it nowhere. The engine cannot open a window, so the shell hands it the
 * asker; with none installed the old behaviour stands, which keeps the harnesses head-on. */
let askUnlockedDelete = null;

/** The shell installs the question: fn(id, proceed) - call proceed() on yes, nothing on no. */
export function setDeleteGuard(fn) { askUnlockedDelete = fn; }

export function apply(id, action, opts = {}) {
  const d = find(id);
  if (!d) return false;
  if (action === 'delete' && d.locked && !opts.force && askUnlockedDelete) {
    askUnlockedDelete(id, () => apply(id, 'delete', { force: true }));
    return false;
  }
  mark();
  switch (action) {
    case 'textAbove': d.labelPos = 'above'; break;
    case 'textOn': d.labelPos = 'on'; break;
    case 'textBelow': d.labelPos = 'below'; break;
    case 'lock': d.locked = !d.locked; break;
    case 'hide': d.hidden = !d.hidden; break;
    case 'extendLeft': d.extendLeft = !d.extendLeft; break;
    case 'extendRight': d.extendRight = !d.extendRight; break;
    case 'arrowLeft': d.arrowLeft = !d.arrowLeft; break;
    case 'arrowRight': d.arrowRight = !d.arrowRight; break;
    case 'gradient': d.gradient = !d.gradient; break;
    case 'delete':
      state.items = state.items.filter((x) => x.id !== id);
      state.selected = null;
      break;
    case 'clone': {
      /* Offset the copy so it is visibly a second object rather than hiding under the first.
       *
       * That was the intent and it only held for shapes with two anchors: a ONE-POINT drawing has
       * no span to take a fraction of, so the offset came out zero and Clone landed the copy
       * exactly on the original - a menu item that appeared to do nothing, on the anchored VWAP,
       * the crossline, text and both arrow marks. One point gets three bars instead, and the two
       * horizontal levels get ten ticks, because time is not where a level lives. */
      const span = d.points.length > 1 ? Math.abs(d.points[1].t - d.points[0].t) : 0;
      const level = d.type === 'hline' || d.type === 'hray';
      const bar = barClockState ? barClockState.tfMs : 0;
      const dt = span ? span * 0.12 : level ? 0 : bar * 3;
      const dp = span || !level ? 0 : (barClockState && barClockState.tick ? barClockState.tick : 0) * 10;
      const copy = {
        ...d,
        id: nextId(),
        points: d.points.map((p) => ({ t: p.t + dt, price: p.price + dp })),
      };
      state.items.push(copy);
      state.selected = copy.id;
      break;
    }
    case 'front':
      state.items = [...state.items.filter((x) => x.id !== id), d];
      break;
    case 'back':
      state.items = [d, ...state.items.filter((x) => x.id !== id)];
      break;
    default:
      state.undo.pop(); // nothing happened, so do not leave an empty step in the history
      return false;
  }
  persist();
  return true;
}

/**
 * The chart keymap for drawings.
 * @returns {boolean} true when the key was consumed.
 */
export function onKey(e) {
  const k = (e.key || '').toLowerCase();

  if (e.ctrlKey || e.metaKey) {
    if (k === 'z') return e.shiftKey ? redo() : undo();
    if (k === 'y') return redo();
    if (k === 'c' && state.selected) {
      state.clipboard = JSON.parse(JSON.stringify(find(state.selected)));
      return true;
    }
    if (k === 'v' && state.clipboard) {
      const span = state.clipboard.points.length > 1
        ? Math.abs(state.clipboard.points[1].t - state.clipboard.points[0].t) : 0;
      const dt = span ? span * 0.12 : 0;
      mark();
      const copy = {
        ...JSON.parse(JSON.stringify(state.clipboard)),
        id: nextId(),
        points: state.clipboard.points.map((p) => ({ t: p.t + dt, price: p.price })),
      };
      state.items.push(copy);
      state.selected = copy.id;
      persist();
      return true;
    }
    return false;
  }

  if (e.key === 'Enter' && state.draft && state.draft.multi) {
    return finishMulti();
  }
  if (e.key === 'Escape') {
    if (state.draft) { state.draft = null; return true; }
    if (state.active !== 'cursor') { state.active = 'cursor'; return true; }
    if (state.selected) { state.selected = null; return true; }
    return false;
  }

  if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected) {
    /* The key is SPENT either way: a locked drawing turns it into a question, and a Backspace
       that falls through to the browser is a page navigation out of the chart. */
    const sel = find(state.selected);
    const asked = !!(sel && sel.locked && askUnlockedDelete);
    return apply(state.selected, 'delete') || asked;
  }

  if (k === 'g' && !e.altKey) {
    state.magnet = !state.magnet;
    return true;
  }

  // Alt chords first, so Alt-H reaches the horizontal LINE and bare H the horizontal RAY
  const want = e.altKey ? `alt ${k}` : k;
  const sp = TOOLS.find((t) => t.key && t.key.toLowerCase() === want);
  if (sp) {
    setActive(sp.id);
    return true;
  }
  return false;
}

/* ---------------------------------------------------------------- render */

/** Anchored VWAP from a start bar to the right edge. Reads bars, so it needs them in `g`.
 *
 * The WHOLE loaded window, never the visible slice. The accumulation starts at the anchor, and
 * with the visible slice it silently restarted at the left edge of the viewport the moment the
 * anchor scrolled off-screen - so zooming or panning moved the line to different prices, which
 * is the one thing an ANCHORED average must never do. Same rule the fixed-range profile already
 * follows, for the same reason. */
const AVWAP_SOURCES = {
  open: (b) => b.open,
  high: (b) => b.high,
  low: (b) => b.low,
  close: (b) => b.close,
  hl2: (b) => (b.high + b.low) / 2,
  hlc3: (b) => (b.high + b.low + b.close) / 3,
  ohlc4: (b) => (b.open + b.high + b.low + b.close) / 4,
  hlcc4: (b) => (b.high + b.low + b.close + b.close) / 4,
};

/* Paint and hit-test both need the series every frame; computing it twice over the whole loaded
   window doubles the one genuinely heavy drawing. Keyed by everything that changes the answer. */
/* Memoized over the CLOSED bars only, with the forming bar folded in fresh on every read.
 *
 * The memo used to be keyed on the bar count and the last bar's timestamp - neither of which
 * changes while a bar is forming. So from the moment a bar opened, the anchored VWAP was served
 * a cached series that had already absorbed that bar at whatever volume it happened to hold when
 * the frame was cached, and the line's tip stopped moving until the bar closed: on a 15-minute
 * chart, a quarter of an hour of a live average that was not live. Nothing threw, and a frozen
 * line looks exactly like a line.
 *
 * Keying on the live bar's volume instead would have been correct and would also have rebuilt the
 * whole series - up to a quarter of a million points - four times a second. So the cache holds the
 * closed prefix plus its running totals, and the tip is one arithmetic step on top of it. */
const avwapMemo = new Map();

function avwapSeries(startT, g, source) {
  const src = g.allBars || g.bars;
  if (!src || !src.length) return [];
  const srcFn = AVWAP_SOURCES[source] || AVWAP_SOURCES.hlc3;
  const cut = src.length - 1; // everything before the bar still being written
  const key = `${startT}|${source || 'hlc3'}|${cut}|${cut ? src[cut - 1].timeStart : 0}`;
  let head = avwapMemo.get(key);
  if (!head) {
    head = { out: [], pv: 0, p2v: 0, vol: 0, live: false };
    /* Walk from the anchor, not from the start of the archive. The loaded window is up to a
       quarter of a million bars and the anchor is usually near its right-hand end, so scanning
       from bar zero to skip everything before it was the whole cost of this function.

       And from the bar CONTAINING the anchor, not the first bar after it. Those are the same bar
       on the timeframe the anchor was placed on - anchors are pinned to bar starts - but not once
       you switch to a coarser one: an anchor dropped at 13:15 started the average at the 14:00
       hourly bar, three quarters of an hour of trade after the anchor everyone can see. */
    const lastT = src[src.length - 1].timeStart;
    const past = g.tfMs > 0 ? startT >= lastT + g.tfMs : startT > lastT;
    let i = past ? src.length : barIndexAt(src, startT);
    for (; i < cut; i++) {
      const b = src[i];
      const typical = srcFn(b);
      head.pv += typical * b.volume;
      head.p2v += typical * typical * b.volume;
      head.vol += b.volume;
      // a bar with no volume must not blank the line; carry the running average instead
      const mean = head.vol > 0 ? head.pv / head.vol : typical;
      const sd = head.vol > 0
        ? Math.sqrt(Math.max(0, head.p2v / head.vol - mean * mean)) : 0;
      head.out.push({ t: b.timeStart, price: mean, sd });
    }
    if (avwapMemo.size > 8) avwapMemo.clear();
    avwapMemo.set(key, head);
  }

  const last = src[cut];
  if (last && !(g.tfMs > 0 ? startT >= last.timeStart + g.tfMs : startT > last.timeStart)) {
    const typical = srcFn(last);
    const pv = head.pv + typical * last.volume;
    const p2v = head.p2v + typical * typical * last.volume;
    const vol = head.vol + last.volume;
    const mean = vol > 0 ? pv / vol : typical;
    const sd = vol > 0 ? Math.sqrt(Math.max(0, p2v / vol - mean * mean)) : 0;
    const tip = { t: last.timeStart, price: mean, sd };
    // rewritten in place rather than appended, or every frame would grow the series by one
    if (head.live) head.out[head.out.length - 1] = tip;
    else { head.out.push(tip); head.live = true; }
  }
  return head.out;
}

/** Index of the last sample at or before `t` - barIndexAt, for a series of {t, price}. */
function sIndexAt(series, t) {
  let lo = 0;
  let hi = series.length - 1;
  if (t <= series[0].t) return 0;
  if (t >= series[hi].t) return hi;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (series[m].t <= t) lo = m;
    else hi = m - 1;
  }
  return lo;
}

/* Where an anchored VWAP lands on screen: its series, the slice of it the viewport can actually
 * show, and the x each sample belongs at.
 *
 * Both decisions live here rather than at the two call sites that need them, because paint and
 * hit-test disagreeing about where a line is means a line you can see and cannot grab.
 *
 * A sample is drawn at the CENTRE of the bar it came from. Bars are drawn centred on their slot,
 * and `xOfTime` answers where an INSTANT falls - which for a bar's opening stamp is its left
 * edge. Plotting the series straight off `timeStart` therefore laid the whole curve half a bar to
 * the left of the candles it was computed from: at fifteen minutes and a wide zoom, thirty pixels
 * of a line sitting beside its own data.
 *
 * The PAINT is clipped to the viewport. The ACCUMULATION is not - that rule is above and it does
 * not move - but stroking a quarter of a million off-screen points costs a frame and puts nothing
 * on it. One sample of margin either side keeps the entry and exit slopes honest.
 */
function avwapScreen(d, g) {
  const series = avwapSeries(d.points[0].t, g, d.source);
  if (!series.length) return null;
  const xAt = (s) => g.xOfTime(s.t) + halfBarPx(g);
  let i0 = 0;
  let i1 = series.length - 1;
  if (g.bars && g.bars.length) {
    i0 = Math.max(0, sIndexAt(series, g.bars[0].timeStart) - 1);
    i1 = Math.min(i1, sIndexAt(series, g.bars[g.bars.length - 1].timeStart) + 1);
  }
  if (i1 < i0) return null;
  return { series, i0, i1, xAt };
}

/* Half a bar, IN PIXELS, measured off the grid rather than off the timeframe.
 *
 * `xOfTime` maps a bar's own opening stamp to its slot, so the distance between two consecutive
 * bars' stamps is one slot however far apart in time they happen to be - which is what makes this
 * right on a tick or range chart, where bars are not a timeframe apart at all. Adding half a
 * timeframe to a TIMESTAMP there would walk the lookup several bars along and lay the curve
 * somewhere else entirely. */
function halfBarPx(g) {
  const bars = g.bars;
  if (bars && bars.length > 1) return (g.xOfTime(bars[1].timeStart) - g.xOfTime(bars[0].timeStart)) / 2;
  if (bars && bars.length === 1 && g.tfMs > 0) {
    return (g.xOfTime(bars[0].timeStart + g.tfMs) - g.xOfTime(bars[0].timeStart)) / 2;
  }
  return 0;
}

/** The anchor's screen point: where the LINE begins, which is not the price the click landed on
 *  for a drawing made before anchors were pinned to bars. Null when there is no series yet. */
function avwapAnchorPx(d, g) {
  const series = avwapSeries(d.points[0].t, g, d.source);
  if (!series.length) return null;
  return { x: g.xOfTime(series[0].t) + halfBarPx(g), y: g.yOf(series[0].price) };
}

/* THE ANCHORED VWAP'S OWN PRICE TAG.
 *
 * The axis is outside the drawing layer's clip, so the chart draws the tag with its own furniture
 * - the same dark chip with a coloured border that every other level on this axis wears. What
 * lives here is only the number.
 *
 * It is settled in the FIRST render pass rather than by the paint, because the axis is drawn
 * between the two: computed from the paint, the tag would be a frame behind the line it labels,
 * which while panning is a chip visibly sliding along the axis after its own level.
 */
let avwapTags = [];

function publishAvwapLevels(g) {
  avwapTags = [];
  if (state.hidden || !g || !g.bars || !g.bars.length) return;
  for (const d of state.items) {
    if (d.type !== 'avwap' || d.hidden || d.priceLabel === false) continue;
    if (!drawingVisible(d, g)) continue;
    const scr = avwapScreen(d, g);
    if (!scr) continue;
    /* `fromX` is where the line's last sample sits, so the chart can run the dashes from there to
       the axis in ONE stroke. This layer is clipped to the bars, and the axis is on the far side
       of the live-edge padding: drawn here the run stopped sixty pixels short of the tag it was
       pointing at, which is the look of something half finished. */
    avwapTags.push({
      price: scr.series[scr.i1].price,
      color: d.color || defaultColorFor('avwap'),
      fromX: scr.xAt(scr.series[scr.i1]),
    });
  }
}

/** Move an anchored VWAP's grab handle onto the start of its own line, in place. Drawings made
 *  before anchors were pinned to bars still carry the raw click, and a handle drawn where the
 *  line is not is a handle that grabs nothing. */
function applyAvwapAnchor(d, g, pts) {
  const a = avwapAnchorPx(d, g);
  if (a) pts[0] = a;
}

/* THE FIXED-RANGE PROFILE'S HANDLES SIT LEVEL WITH EACH OTHER.
 *
 * Its two anchors are TIMESTAMPS - the price they were dropped at is deliberately ignored, because
 * the question is "what traded between these two moments" and letting a sloppy vertical drag crop
 * the answer would answer a different one. Which left the handles floating at whatever height the
 * mouse happened to be at: two dots in open space, at prices that mean nothing, on a drawing whose
 * whole point is that price does not enter into it.
 *
 * The first correction pinned each one to the middle of the candle under it, so a handle dragged
 * sideways ran along the chart like a bead on a wire. That is a pretty behaviour and it produced
 * the single worst thing on this drawing: two dots at unrelated heights with a line drawn between
 * them, which is a DIAGONAL across the middle of the chart. Nobody reading it sees a span. They
 * see a trend line somebody left behind - and on a tool whose whole claim is that price does not
 * enter into it, a sloping line is the one shape it must not draw.
 *
 * So both handles take the SAME height: the middle of the price range the profile is actually
 * built over. They sit level, on the two dashed boundaries, beside the histogram they belong to.
 * The pair reads as one object with two ends, which is what it is, and the line between them is
 * gone because the boundaries were always the outline - the line was drawing it a second time and
 * getting it wrong.
 */
function frvpRailY(d, g) {
  const src = g && (g.allBars || g.bars);
  if (!src || !src.length || !g.yOf || !d.points || d.points.length < 2) return null;
  const t0 = Math.min(d.points[0].t, d.points[1].t);
  const t1 = Math.max(d.points[0].t, d.points[1].t);
  let hi = -Infinity;
  let lo = Infinity;
  for (const b of src) {
    if (b.timeStart < t0 || b.timeStart > t1) continue;
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
  }
  /* A range with nothing loaded behind it still has to put its grips somewhere grabbable - the
     drawing exists, it is simply describing bars this chart has not got. The plot's own middle is
     the honest fallback: it claims no price, which is exactly the situation. */
  if (!Number.isFinite(hi) || !Number.isFinite(lo)) {
    return Number.isFinite(g.priceH) ? g.priceH / 2 : null;
  }
  /* CLAMPED INTO THE PANE. A range taller than the screen - a couple of hundred candles on a
     moving market - puts the range's mid-price, and so the handle, far off the plot where no
     pointer can reach it. The handle then rides the pane's own middle band, which is inside the
     range's extent by construction and always under the hand. */
  const mid = g.yOf((hi + lo) / 2);
  const h = Number.isFinite(g.priceH) ? g.priceH : 800;
  return Math.max(40, Math.min(h - 40, mid));
}

function applyFrvpRail(d, g, pts) {
  /* The anchors' prices are ignored by design - handles that sat where they were dropped would
     hover at meaningless heights, and two dots at unrelated heights with a line between them
     reads as a trend line, the one shape this tool must not draw. Both sit LEVEL, at the middle
     of the range the profile is built over, on the two boundary lines, beside the histogram. */
  const y = frvpRailY(d, g);
  if (y === null || !Number.isFinite(y)) return;
  for (let i = 0; i < pts.length; i++) pts[i] = { ...pts[i], y };
}

/* An anchored VWAP is anchored TO A BAR, so that is what its stored anchor has to be.
 *
 * A click lands somewhere inside a bar, at whatever price the pointer was over - a price that has
 * nothing to do with the average. Stored raw, the line began at the NEXT bar boundary while its
 * grab handle sat in open space at the price of the click, several rows away from the line it had
 * just drawn. Pinning the anchor to the bar under the pointer, and to that bar's own value, puts
 * the handle exactly where the line starts. */
function anchorToBar(pt, g, source) {
  const src = g && (g.allBars || g.bars);
  if (!src || !src.length) return pt;
  const b = src[barIndexAt(src, pt.t)];
  const srcFn = AVWAP_SOURCES[source] || AVWAP_SOURCES.hlc3;
  return { t: b.timeStart, price: srcFn(b) };
}

/* The reference's per-drawing Visibility tab: which bar kinds, and which spans of them, show
   this drawing. Absent config means visible everywhere - old drawings never blink out. */
function drawingVisible(d, g) {
  const v = d.vis;
  if (!v) return true;
  const kind = g.barKind || 'Time';
  const inBand = (o, val) => !o || (o.on !== false && val >= (o.lo ?? 0) && val <= (o.hi ?? Infinity));
  const onOnly = (o) => !o || o.on !== false;
  if (kind === 'Time') {
    if (g.span === 'month') return onOnly(v.mo);
    if (g.span === 'session') return inBand(v.day, 1);
    const ms = g.tfMs || 0;
    if (!ms) return true;
    const m = ms / 60_000;
    if (m < 1) return inBand(v.sec, ms / 1000);
    if (m < 60) return inBand(v.min, m);
    if (m < 1440) return inBand(v.hr, m / 60);
    if (m < 10_080) return inBand(v.day, m / 1440);
    if (m < 44_640) return inBand(v.wk, m / 10_080);
    return inBand(v.mo, m / 44_640);
  }
  if (kind === 'Tick' || kind === 'TickImbalance') return onOnly(v.ticks);
  return onOnly(v.ranges);
}

/** Least-squares fit over the bars between two anchors - ALL loaded bars, for the same reason as
 * the anchored VWAP above: a fit whose range is half off-screen must not quietly fit the half
 * that happens to be visible. */
function regression(aT, bT, g) {
  const src = g.allBars || g.bars;
  if (!src || !src.length) return null;
  const lo = Math.min(aT, bT);
  const hi = Math.max(aT, bT);
  const inRange = src.filter((b) => b.timeStart >= lo && b.timeStart <= hi);
  if (inRange.length < 2) return null;
  let sx = 0;
  let sy = 0;
  let sxy = 0;
  let sxx = 0;
  inRange.forEach((b, i) => {
    const yv = b.close;
    sx += i;
    sy += yv;
    sxy += i * yv;
    sxx += i * i;
  });
  const n = inRange.length;
  const denom = n * sxx - sx * sx;
  if (!denom) return null;
  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  let maxDev = 0;
  inRange.forEach((b, i) => {
    maxDev = Math.max(maxDev, Math.abs(b.close - (intercept + slope * i)));
  });
  return {
    a: { t: inRange[0].timeStart, price: intercept },
    b: { t: inRange[n - 1].timeStart, price: intercept + slope * (n - 1) },
    dev: maxDev,
  };
}

/* A vertical fade from the drawing's colour to nothing.
 *
 * Canvas gradients want absolute coordinates rather than a colour with an alpha, so the colour is
 * expanded to rgba here. Hex is the only form used in this codebase, and anything else is returned
 * unchanged so a stray named colour degrades to a flat fill rather than throwing mid-frame. */
function fadeFill(ctx, color, x1, y1, y2) {
  const m = /^#([0-9a-f]{6})$/i.exec(color || '');
  if (!m) return color;
  const n = parseInt(m[1], 16);
  const rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  const g = ctx.createLinearGradient(x1, y1, x1, y2);
  g.addColorStop(0, `rgba(${rgb},0.30)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  return g;
}

/* One label style for every tool.
 *
 * The labels were each drawn their own way - a bare fillRect here, unbacked text there, padding
 * invented per case. Inconsistent labelling is a large part of what reads as assembled rather than
 * designed, and unbacked text over a footprint is simply unreadable. `align` is 'l', 'r' or 'c'
 * relative to x. */
/* Black or white, whichever reads on this ground. Hardcoding the text colour is how the hline's
   price pill printed near-black on a near-black default line colour - an unreadable label on the
   single most-used drawing. Computed, it is correct on every theme and every user-picked colour. */
function contrastOn(bg) {
  const h = String(bg || '').replace('#', '');
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(h)) return '#fff';
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum > 145 ? '#111113' : '#ffffff';
}

function pill(ctx, x, y, text, bg, fg, align = 'l', font = null, dpr = 0) {
  if (!fg) fg = contrastOn(bg);
  ctx.font = font || `10px ${PALETTE.mono}`;
  const w = ctx.measureText(text).width + 12;
  const h = 16;
  /* The tag a level hangs on the axis is the one part of a drawing that is READ rather than
     looked at, so it is the part that can least afford a resampled baseline. Box and text both
     on the device grid. */
  const sn = (v) => (dpr > 0 ? snapTo(v, dpr) : v);
  const left = sn(align === 'r' ? x - w : align === 'c' ? x - w / 2 : x);
  const top = sn(y - h / 2);
  ctx.fillStyle = bg;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(left, top, sn(w), sn(h));
  else ctx.rect(left, top, sn(w), sn(h));
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, sn(left + w / 2), sn(y));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return w;
}

/* A PRICE PRINTED BY A DRAWING IS THE SAME PRICE THE AXIS PRINTS.
 *
 * Every label in this layer said `toFixed(1)`, so a level tag read 78382.3 while the axis two
 * inches to its right read 78,382.3 and the marker layer beside it read 78,382 - three spellings
 * of one number on one screen. That is the whole of what "almost consistent" means: nothing is
 * wrong, and the screen reads as unfinished.
 *
 * One decimal count, the chart's own, and the grouped formatter every other layer already uses.
 * A DISTANCE takes the same treatment - a $1,234 move is a thousand two hundred, not 1234.0.
 */
const priceText = (v, g) => full(v, Number.isFinite(g && g.priceDecimals) ? g.priceDecimals : 1);
const moveText = (v, g) => (v >= 0 ? '+' : '-') + priceText(Math.abs(v), g);

function arrowHead(ctx, fromX, fromY, toX, toY) {
  const a = Math.atan2(toY - fromY, toX - fromX);
  const s = 7;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - s * Math.cos(a - 0.4), toY - s * Math.sin(a - 0.4));
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - s * Math.cos(a + 0.4), toY - s * Math.sin(a + 0.4));
  ctx.stroke();
}

/** Extend a segment to the pane edges when the drawing asks for it. */
function extended(pts, d, W) {
  let [p0, p1] = pts;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  if (d.extendRight && dx !== 0) {
    const k = (W - p1.x) / dx;
    if (k > 0) p1 = { x: W, y: p1.y + dy * k };
  }
  if (d.extendLeft && dx !== 0) {
    const k = (0 - p0.x) / dx;
    if (k < 0) p0 = { x: 0, y: p0.y + dy * k };
  }
  return [p0, p1];
}

function paintOne(ctx, d, g, selected, hovered, layer) {
  /* THE RATIO THIS DRAWING IS BEING PAINTED AT, and whether it is allowed to snap to it. Both
     come from the chart, which turns snapping OFF while the viewport is moving - a quantised pan
     advances in visible steps, and a drawing that hardened mid-gesture would step with it. Zero
     when a harness paints without a geometry, which puts every helper back on its old behaviour. */
  const DPR = g && g.crisp !== false ? deviceRatio(g) : 0;
  if (d.hidden) return;
  if (!drawingVisible(d, g)) return;
  const pts = d.points.map((p) => px(g, p));
  if (d.type === 'avwap') applyAvwapAnchor(d, g, pts);
  if (d.type === 'frvp') applyFrvpRail(d, g, pts);
  const W = g.plotW;
  const H = g.priceH;
  const col = d.color || (selected ? PALETTE.ink : defaultColorFor(d.type));
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  /* Hover thickens the stroke a hair and shows the handles faintly: the drawing answers the
     pointer BEFORE it is clicked, which is most of the difference between feeling grabbable and
     feeling painted on. */
  ctx.lineWidth = (d.width || 1) + (selected ? 0.5 : hovered ? 0.4 : 0);
  /* THE DRAWING'S OWN OPACITY, which render() has already put on the context, multiplied rather
     than overwritten. Assigning here wiped it on the first line of every paint, so the opacity
     slider in the floating bar moved a number that reached the canvas and was immediately thrown
     away. Cases below that reset the alpha to a literal still lose it; those are noted where they
     are, and the anchored VWAP - which is the one this pass rebuilt - carries it all the way. */
  const inAlpha = ctx.globalAlpha;
  /* Every alpha a paint sets is a FRACTION of the drawing's own, never an absolute. Written as
     a literal it silently un-fades a drawing someone deliberately faded, which is how eleven of
     the twenty-eight types came to ignore their own opacity slider. */
  const A = (v = 1) => inAlpha * (d.locked ? 0.65 : 1) * v;
  /* A(), not A(inAlpha). A() is ALREADY the drawing's own alpha, so passing it back in multiplied
     it by itself: a slider set to 50 painted at 25, 30 painted at 9, and by the time the number
     read 20 the drawing was at four per cent and looked switched off. The control was not
     ignored - it was applied twice, which is the harder version of the same bug to see. */
  ctx.globalAlpha = A();

  switch (d.type) {
    case 'hline':
    case 'hray': {
      const y = snapPx(pts[0].y, ctx.lineWidth, DPR);
      const x0 = d.type === 'hray' && !d.extendLeft ? pts[0].x : 0;
      applyDash(ctx, d);
      /* THE ENDS OF A LEVEL ARE EDGES, AND EDGES ARE FLAT. render() caps every drawing round,
         which is right for diagonals and for joins - but a horizontal level is read against the
         frame it runs to, and the round cap curls the ink at each end. Owner, 2026-10-01: "the
         edges seem rounded which is weird". Flat for this stroke, back to the pass's round after,
         so no other drawing feels it. */
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
      /* THE PRICE CHIP IS OPT-IN. It shipped on the argument that a level without its number is
         decoration - but the box sat ON the line's right end, a filled rounded square of digits
         floating just short of the edge, and it read as exactly the furniture the owner kept
         calling cheap, three complaints in one breath: "there's a price label on the right side
         of it, like a square and then text numbers which is weird ... it should be only a plain
         horizontal line ... it doesn't extend all the way to the right side which it should."
         The chip covered the line's tip, so the line looked like it stopped short. The reading
         lives in the dialog (Price label -> Show) for anyone who wants it; the default is the
         line, edge to edge, and nothing else. */
      if (d.priceLabel === true) pill(ctx, W - 2, y, priceText(d.points[0].price, g), col, null, 'r', null, DPR);
      lineLabel(ctx, d, (x0 + W) / 2, y, col, DPR);
      break;
    }
    case 'vline': {
      const x = snapPx(pts[0].x, ctx.lineWidth, DPR);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
      break;
    }
    case 'trend': {
      const [a, b] = extended(pts, d, W);

      /* Gradient on a line shades the area beneath it, fading away from the line - how a trend
       * line is usually marked up to show the side that matters. Drawn before the stroke so the
       * line stays crisp on top of its own shading. */
      if (d.gradient) {
        const down = b.y >= a.y;
        const edge = down ? 0 : H;
        ctx.save();
        ctx.fillStyle = fadeFill(ctx, d.color || PALETTE.inkDim, a.x, (a.y + b.y) / 2, edge);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(b.x, edge);
        ctx.lineTo(a.x, edge);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (d.arrowRight) arrowHead(ctx, a.x, a.y, b.x, b.y);
      if (d.arrowLeft) arrowHead(ctx, b.x, b.y, a.x, a.y);
      break;
    }
    case 'measure': {
      /* The measure every chart-literate eye knows: a translucent region between the anchors -
       * blue when price rose, red when it fell - with a solid stats card in the same colour.
       * No outline on the region: the wash IS the boundary, and a dashed rectangle around it
       * read as a selection marquee rather than as a measurement. */
      const up = d.points[1].price >= d.points[0].price;
      /* THE DIALOG'S COLOUR IS THE DRAWING'S COLOUR. The wash and the arrows used to hardcode
         blue-up / red-down, so every colour and opacity the settings window offered was a lie -
         the user changed them and the tool stayed blue. The chosen colour wins; the up/down
         defaults stand only for a drawing that never had one set. */
      const col = d.color || (up ? '#2962ff' : PALETTE.sell);
      const op = (d.opacity == null ? 100 : d.opacity) / 100;
      const x1 = Math.min(pts[0].x, pts[1].x);
      const x2 = Math.max(pts[0].x, pts[1].x);
      const y1 = Math.min(pts[0].y, pts[1].y);
      const y2 = Math.max(pts[0].y, pts[1].y);

      ctx.save();
      ctx.globalAlpha = A(0.1 * op);
      ctx.fillStyle = col;
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);

      /* BOTH extent arrows, as the reference draws them: price through the vertical middle,
         time through the horizontal - a measurement has two axes and the card quotes both. */
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const rightward = d.points[1].t >= d.points[0].t;
      ctx.globalAlpha = A(0.9 * op);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(mx, up ? y2 - 3 : y1 + 3);
      ctx.lineTo(mx, up ? y1 + 3 : y2 - 3);
      ctx.stroke();
      arrowHead(ctx, mx, up ? y2 : y1, mx, up ? y1 + 3 : y2 - 3);
      ctx.beginPath();
      ctx.moveTo(rightward ? x1 + 3 : x2 - 3, my);
      ctx.lineTo(rightward ? x2 - 3 : x1 + 3, my);
      ctx.stroke();
      arrowHead(ctx, rightward ? x1 : x2, my, rightward ? x2 - 3 : x1 + 3, my);

      // the stats card
      const dp = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price ? (dp / d.points[0].price) * 100 : 0;
      const ms = Math.abs(d.points[1].t - d.points[0].t);
      /* Compound, the way a person says it: "1d 4h", "4h 25m", "25m" - "19.3h" is a number
         nobody uses at a desk. */
      const mins = Math.round(ms / 60000);
      const span = mins >= 1440
        ? `${Math.floor(mins / 1440)}d ${Math.round((mins % 1440) / 60)}h`
        : mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
      /* Counted over the loaded window: with the visible slice, an anchor past the edge clamped
         to the edge and the count shrank as you panned - a measurement that depends on where you
         are looking is not a measurement. */
      /* SIGNED, as the reference counts them: measuring leftward reads "-77 bars". */
      const mSrc = g.allBars || g.bars;
      const nBars = mSrc && mSrc.length
        ? barIndexAt(mSrc, d.points[1].t) - barIndexAt(mSrc, d.points[0].t)
        : null;

      const lines = [
        `${moveText(dp, g)}  (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
        `${nBars != null ? nBars + ' bars, ' : ''}${span}`,
      ];
      ctx.font = `600 11px ${PALETTE.ui}`;
      const wCard = maxOf(lines, (t) => ctx.measureText(t).width) + 20;
      const hCard = 36;
      const cardX = Math.max(2, Math.min(mx - wCard / 2, W - wCard - 2));
      /* Above a rise, below a fall - and clamped into the pane, so measuring to the top edge
         does not park the card off screen. */
      let cardY = up ? y1 - hCard - 8 : y2 + 8;
      cardY = Math.max(2, Math.min(cardY, H - hCard - 2));

      ctx.globalAlpha = A(1);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, wCard, hCard, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(lines[0], cardX + wCard / 2, cardY + 15);
      ctx.font = `11px ${PALETTE.ui}`;
      ctx.globalAlpha = A(0.85);
      ctx.fillText(lines[1], cardX + wCard / 2, cardY + 28);
      ctx.textAlign = 'left';
      ctx.restore();
      break;
    }
    case 'rect': {
      const x = Math.min(pts[0].x, pts[1].x);
      const y = Math.min(pts[0].y, pts[1].y);
      const w = Math.abs(pts[1].x - pts[0].x);
      const h = Math.abs(pts[1].y - pts[0].y);
      if (d.gradient) {
        /* Through shapeFill like the flat wash beside it: a gradient rectangle is still the
           rectangle's INSIDE, and it answers to the bucket rather than to the pencil. */
        shapeFill(ctx, d, col, () => {
          ctx.fillStyle = fadeFill(ctx, d.fill || d.color || PALETTE.inkDim, x, y, y + h);
          ctx.fillRect(x, y, w, h);
        }, 1);
      } else {
        shapeFill(ctx, d, col, () => ctx.fillRect(x, y, w, h));
      }
      /* Both corners on the grid, so the WIDTH is a whole number of device pixels: rounding the
         size on its own leaves the far edge wherever it landed, which is half the problem. */
      const rx = snapPx(x, ctx.lineWidth, DPR);
      const ry2 = snapPx(y, ctx.lineWidth, DPR);
      ctx.strokeRect(rx, ry2, snapPx(x + w, ctx.lineWidth, DPR) - rx, snapPx(y + h, ctx.lineWidth, DPR) - ry2);
      break;
    }
    case 'frvp': {
      /* Fixed Range Volume Profile.
       *
       * The whole instrument lives in frvp.js - the row grid, the value area, the bar types, the
       * statistics. This case is only the drawing's half of the contract: two anchors and the
       * screen points they resolve to. It is a DRAWING rather than an indicator because the range
       * is the point - a profile of the visible window already exists on the right edge and it
       * moves when you scroll; this one is nailed to two timestamps and stays there.
       */
      drawFrvp(ctx, d, pts, g, { hovered, selected, layer, alpha: A() });
      /* NO LINE BETWEEN THE HANDLES.
       *
       * There was one, on the reasoning that two dots are two marks and a line between them is one
       * object. The reasoning is sound and the drawing was still wrong, because the two handles
       * were at different heights: what it actually put on the chart was a grey DIAGONAL from one
       * side of the range to the other, which reads as a stray trend line and not as a span. The
       * span is already drawn - twice over - by the two dashed boundaries the painter puts at the
       * range's edges, and those are vertical, permanent and correct. The handles now sit level
       * with each other on those boundaries, so the pair reads as one object without a third mark
       * being invented to say so. */
      break;
    }
    case 'position': {
      /* A real long/short tool: THREE anchors - entry, target, stop - so the ratio is measured
       * rather than assumed. It previously derived the stop as half the target distance and then
       * printed "R:R 2.0" unconditionally, which is not a simplification but a number that cannot
       * be wrong because it was never computed. The third handle is draggable like the others.
       *
       * Everything the instrument says - the size the account can take, what each outcome does to
       * the balance, whether the margin carries it - is position.js, and everything it draws is
       * position-draw.js. The owner's read of the old one was "very cheap, it doesn't show a lot
       * of info", against a screenshot of theirs; both files were measured off that tool. */
      drawPosition(ctx, d, g, { alpha: A, dpr: DPR, pts, selected, hovered });
      break;
    }
    case 'fib': {
      /* Shaded bands between levels and the price on a pill at the right edge. Bare lines with
       * cramped text beside them is unreadable over a footprint, and the band is what makes a
       * retracement legible as a ZONE rather than a set of unrelated lines. */
      const lo = d.points[0].price;
      const hi = d.points[1].price;
      const x1 = Math.min(pts[0].x, pts[1].x);
      const x2 = d.extendRight ? W : Math.max(pts[0].x, pts[1].x);
      const base = d.color || PALETTE.inkDim;

      for (let i = 0; i < FIB_LEVELS.length - 1; i++) {
        const yA = g.yOf(lo + (hi - lo) * FIB_LEVELS[i]);
        const yB = g.yOf(lo + (hi - lo) * FIB_LEVELS[i + 1]);
        ctx.globalAlpha = A((i % 2 ? 0.10 : 0.05));
        ctx.fillStyle = base;
        /* Both edges on the grid, so two neighbouring bands share one boundary instead of
           overlapping by a fraction and drawing a brighter seam between every pair. */
        const bA = DPR > 0 ? snapTo(Math.min(yA, yB), DPR) : Math.min(yA, yB);
        const bB = DPR > 0 ? snapTo(Math.max(yA, yB), DPR) : Math.max(yA, yB);
        ctx.fillRect(x1, bA, x2 - x1, Math.max(DPR > 0 ? 1 / DPR : 1, bB - bA));
      }
      ctx.globalAlpha = A();

      for (const lv of FIB_LEVELS) {
        const price = lo + (hi - lo) * lv;
        const edge = lv === 0 || lv === 1;
        /* A retracement is a stack of a dozen horizontal rules, which is the single worst thing
           to draw off the grid: half of them come out one pixel of colour and half two of half
           of it, so the set reads as though the levels had different weights. */
        const fl = DPR > 0 ? crispStroke(g.yOf(price), DPR, edge ? 1.4 : 1)
          : { pos: Math.round(g.yOf(price)) + 0.5, width: edge ? 1.4 : 1 };
        const y = fl.pos;
        ctx.strokeStyle = base;
        ctx.globalAlpha = A(edge ? 0.95 : 0.5);
        ctx.lineWidth = fl.width;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
        ctx.globalAlpha = A(1);
        pill(ctx, x1 + 4, y, `${(lv * 100).toFixed(1)}  ${priceText(price, g)}`,
          PALETTE.panel2, edge ? PALETTE.ink : PALETTE.inkDim, 'l', null, DPR);
      }
      break;
    }
    case 'avwap': {
      /* THE ANCHORED VWAP.
       *
       * Three things separate an instrument from a polyline with a number floating beside it, and
       * all three are what someone actually reads off this line: the ANCHOR is marked, so the
       * line's premise is on the chart rather than in the drawer's memory; the VALUE is read at
       * the axis, in the same chip grammar as every other level here; and the stroke stays
       * legible where it has to be legible, which is on top of a footprint rather than over empty
       * background.
       */
      const scr = avwapScreen(d, g);
      if (!scr) break;
      const { series, i0, i1, xAt } = scr;
      const n = i1 - i0 + 1;
      const lineCol = d.color || defaultColorFor('avwap');
      const lw = (d.width || 2) + (selected ? 0.5 : hovered ? 0.4 : 0);
      const dim = inAlpha * (d.locked ? 0.65 : 1);

      /* The line and its six bands walk the same points. Resolving x once per point rather than
         once per point per band is one pass over the visible slice instead of seven. */
      const xs = new Array(n);
      const ys = new Array(n);
      for (let i = 0; i < n; i++) {
        const s = series[i0 + i];
        xs[i] = xAt(s);
        ys[i] = g.yOf(s.price);
      }
      /* HOW FAR OUT a band sits. Standard deviations is what a VWAP band means to most people and
         stays the default; a percentage band is the same instrument read the way the rest of the
         desk quotes a distance, and the reference offers both. */
      const pct = d.bandMode === 'Percentage';
      const offsetAt = (s, k) => (pct ? (s.price * k) / 100 : k * s.sd);
      /* CONTIGUOUS RUNS of bars, because a line must not be stroked across a hole in the data.
         A straight run over missing hours draws trade that never happened, at a slope nobody
         printed, and it is indistinguishable from a quiet market. The primary VWAP has refused to
         do it for as long as it has been drawn; this one was still doing it. */
      const runs = [];
      {
        /* Only a TIME chart can have a hole in it. On a tick or range chart a long quiet stretch
           between two bars is the market being quiet, not data missing, and lifting the pen over
           it would invent a gap rather than report one. */
        const step = !g.barKind || g.barKind === 'Time' ? g.tfMs || 0 : 0;
        let from = 0;
        for (let i = 1; i < n; i++) {
          if (step > 0 && series[i0 + i].t - series[i0 + i - 1].t > step * 1.5) {
            runs.push([from, i - 1]);
            from = i;
          }
        }
        runs.push([from, n - 1]);
      }
      const trace = (k) => {
        ctx.beginPath();
        for (const [a, b] of runs) {
          for (let i = a; i <= b; i++) {
            const s = series[i0 + i];
            const y = k ? g.yOf(s.price + offsetAt(s, k)) : ys[i];
            if (i === a) ctx.moveTo(xs[i], y);
            else ctx.lineTo(xs[i], y);
          }
        }
      };

      /* Sigma, unless the drawing says otherwise - and only if it says it properly. A stored list
         of the wrong shape would put `undefined` into a band offset, which reads as zero and draws
         a second copy of the line rather than a band. */
      const mult = Array.isArray(d.bandMult) && d.bandMult.length === 3
        && d.bandMult.every((v) => Number.isFinite(v) && v > 0) ? d.bandMult : [1, 2, 3];
      /* Background first, under everything: the area between band #1's two edges. */
      const m1 = mult[0];
      /* Background #1 does not wait for a band to be switched on. It used to require a `bands`
         object, which only appears once one of the six band rows is touched - so ticking just the
         Background box in the settings window was a control that did nothing at all. */
      if (d.bandFill && n > 1) {
        ctx.beginPath();
        // one closed shape per run, for the same reason the strokes break: no wash over a hole
        for (const [a, b] of runs) {
          for (let i = a; i <= b; i++) {
            const s = series[i0 + i];
            const y = g.yOf(s.price + offsetAt(s, m1));
            if (i === a) ctx.moveTo(xs[i], y);
            else ctx.lineTo(xs[i], y);
          }
          for (let i = b; i >= a; i--) {
            const s = series[i0 + i];
            ctx.lineTo(xs[i], g.yOf(s.price + offsetAt(s, -m1)));
          }
          ctx.closePath();
        }
        ctx.fillStyle = (d.bands && d.bands.u1 && d.bands.u1.color) || lineCol;
        ctx.globalAlpha = 0.07 * dim;
        ctx.fill();
        ctx.globalAlpha = dim;
      }

      /* The bands: widest first, so the inner pair lands on top of the outer one, and each
         one fainter than the band inside it. They wear the LINE's colour rather than a green, a
         gold and a teal invented for them - one instrument should read as one instrument, and
         which band is which is answered by how far it sits from the line, not by hue. */
      if (d.bands && n > 1) {
        ctx.lineWidth = 1;
        for (let k = 3; k >= 1; k--) {
          for (const side of ['l', 'u']) {
            const b = d.bands[side + k];
            if (!b || !b.on) continue;
            ctx.strokeStyle = b.color || lineCol;
            ctx.globalAlpha = (k === 1 ? 0.85 : k === 2 ? 0.6 : 0.45) * dim;
            trace(side === 'u' ? mult[k - 1] : -mult[k - 1]);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = dim;
      }

      if (n > 1) {
        ctx.lineCap = d.caps === 'flat' ? 'butt' : 'round';
        /* ONE STROKE, NOTHING UNDER IT. There was a casing here - the ground colour at 0.55, two
           and a half pixels wider, drawn beneath the line so it would survive being read across a
           footprint cell. It survived, and it made the line look moulded: a pale edge either side
           of a coloured core is how a raised object is drawn, and the owner reads it as exactly
           that. A drawing on this chart is a mark on a surface, not an object above one. The line
           is one flat stroke in one colour; where it crosses a busy cell, the answer is the width
           control and a colour that is not the cell's. */
        ctx.strokeStyle = lineCol;
        ctx.globalAlpha = dim;
        ctx.lineWidth = lw;
        trace(0);
        ctx.stroke();
        ctx.lineCap = 'round';
      }

      /* THE ANCHOR ITSELF. An anchored VWAP whose anchor is not drawn is a line that starts in
         the middle of the chart for a reason the chart never gives - and with two or three of
         them up, which line began where is the entire question. A flat dot in the line's own
         colour - it had a ring of ground around it, which is the same moulded look the casing
         under the stroke gave, on the one part of the drawing that is closest to the eye. */
      const anchorOn = i0 === 0 && xs[0] >= -8 && xs[0] <= W + 8;
      if (anchorOn) {
        ctx.globalAlpha = dim;
        ctx.beginPath();
        ctx.arc(xs[0], ys[0], 3, 0, Math.PI * 2);
        ctx.fillStyle = lineCol;
        ctx.fill();
      }

      /* The value is read at the AXIS, in the chip every other level on this chart wears, and the
         dashed run out to it is drawn by the chart too - see publishAvwapLevels. Both live over
         there because the axis is outside this layer's clip, and a run that stops at the clip is
         a run that stops sixty pixels short of the thing it points at.

         What that replaced was bare text dropped beside the last point in the middle of the plot:
         unbacked, printed over whatever cluster happened to be underneath it, and reading
         "aVWAP 77150.0" against an axis that says 77,150 - two spellings of one number, in the
         one place on a chart that has to be exact. */

      /* NO CAPTION. There was one - the anchor's date on a chip beside the dot, on hover and on
         select - and it was wrong twice over. The chart already answers "when" in the two places
         a chart answers it: the time axis, and the crosshair's own chip on that axis. A third
         copy of the same fact, floating next to the object and moving with it, is furniture.
         And it moved WITH the anchor while the anchor was being dragged, which is exactly when
         the eye wants the axis, not a label chasing the hand. The owner's words: "we already
         have dates coordinates on the chart itself." */
      ctx.globalAlpha = dim;
      break;
    }
    case 'linreg': {
      const r = regression(d.points[0].t, d.points[1].t, g);
      if (!r) break;
      const ax = g.xOfTime(r.a.t);
      const ay = g.yOf(r.a.price);
      const bx = g.xOfTime(r.b.t);
      const by = g.yOf(r.b.price);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      // the channel is the fit plus the widest deviation, which is what makes it readable
      const dev = Math.abs(g.yOf(0) - g.yOf(r.dev));
      ctx.globalAlpha = A(0.5);
      ctx.setLineDash([4, 3]);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(ax, ay + dev * s);
        ctx.lineTo(bx, by + dev * s);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = A();
      break;
    }
    case 'arrow': {
      /* A trend line that says which way it means. The head is drawn in screen space from the
         segment's own angle, so it stays the same size at every zoom. */
      const [a, b] = pts;
      applyDash(ctx, d);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      lineLabel(ctx, d, (a.x + b.x) / 2, (a.y + b.y) / 2, col, DPR);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const HEAD = 9 + (d.width || 2) * 2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - HEAD * Math.cos(ang - 0.45), b.y - HEAD * Math.sin(ang - 0.45));
      ctx.lineTo(b.x - HEAD * Math.cos(ang + 0.45), b.y - HEAD * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      break;
    }
    case 'highlight':
    case 'brush': {
      /* The reference draws a brush as a CURVE: segments join through midpoints with
         quadratics, so the thinned capture reads as one stroke of a pen rather than a chain of
         rulers. Two points stay a line - a curve needs a middle. */
      ctx.beginPath();
      if (pts.length < 3) {
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      } else {
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
        }
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      }
      if (d.type === 'highlight') {
        /* the marker pen: wide, translucent, round-ended - ink you can read through */
        ctx.save();
        ctx.globalAlpha *= 0.35;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.stroke();
      }
      break;
    }
    case 'circle': {
      const r = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
      shapeFill(ctx, d, col, () => ctx.fill());
      ctx.stroke();
      break;
    }
    case 'ellipse': {
      const cx = (pts[0].x + pts[1].x) / 2;
      const cy = (pts[0].y + pts[1].y) / 2;
      const rx = Math.max(1, Math.abs(pts[1].x - pts[0].x) / 2);
      const ry = Math.max(1, Math.abs(pts[1].y - pts[0].y) / 2);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      shapeFill(ctx, d, col, () => ctx.fill());
      ctx.stroke();
      break;
    }
    case 'triangle': {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
      if (pts.length >= 3) ctx.closePath();
      if (pts.length >= 3) shapeFill(ctx, d, col, () => ctx.fill());
      ctx.stroke();
      break;
    }
    case 'amarkUp':
    case 'amarkDown': {
      /* The stamp: a solid pointer at the price, bullish below in the buy colour, bearish
         above in the sell colour - the reference's own bar-marking pair. Screen-sized. */
      const up = d.type === 'amarkUp';
      const c = d.color || (up ? PALETTE.buy : PALETTE.sell);
      const x0 = pts[0].x;
      const y0 = pts[0].y;
      const s2 = 7;
      ctx.fillStyle = c;
      ctx.beginPath();
      if (up) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 - s2, y0 + s2 * 1.5);
        ctx.lineTo(x0 - s2 / 2, y0 + s2 * 1.5);
        ctx.lineTo(x0 - s2 / 2, y0 + s2 * 2.6);
        ctx.lineTo(x0 + s2 / 2, y0 + s2 * 2.6);
        ctx.lineTo(x0 + s2 / 2, y0 + s2 * 1.5);
        ctx.lineTo(x0 + s2, y0 + s2 * 1.5);
      } else {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 - s2, y0 - s2 * 1.5);
        ctx.lineTo(x0 - s2 / 2, y0 - s2 * 1.5);
        ctx.lineTo(x0 - s2 / 2, y0 - s2 * 2.6);
        ctx.lineTo(x0 + s2 / 2, y0 - s2 * 2.6);
        ctx.lineTo(x0 + s2 / 2, y0 - s2 * 1.5);
        ctx.lineTo(x0 + s2, y0 - s2 * 1.5);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'prange': {
      /* The measurer that STAYS: a band between the anchors, the move spelled out in the
         middle. The measure tool answers and vanishes; this one is for marking the answer. */
      const xa = Math.min(pts[0].x, pts[1].x);
      const xb = Math.max(pts[0].x, pts[1].x);
      const ya = pts[0].y;
      const yb = pts[1].y;
      ctx.save();
      ctx.globalAlpha *= 0.08;
      ctx.fillStyle = col;
      ctx.fillRect(xa, Math.min(ya, yb), Math.max(2, xb - xa), Math.abs(yb - ya) || 1);
      ctx.restore();
      const cxm = (xa + xb) / 2;
      ctx.beginPath();
      ctx.moveTo(cxm, ya);
      ctx.lineTo(cxm, yb);
      ctx.stroke();
      const dirDown = yb > ya;
      const ah = 5;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(cxm, yb);
      ctx.lineTo(cxm - ah, yb + (dirDown ? -ah * 1.6 : ah * 1.6));
      ctx.lineTo(cxm + ah, yb + (dirDown ? -ah * 1.6 : ah * 1.6));
      ctx.closePath();
      ctx.fill();
      const dp = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price ? (dp / d.points[0].price) * 100 : 0;
      const label = `${moveText(dp, g)}  (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
      pill(ctx, cxm, (ya + yb) / 2, label, col, null, 'c', null, DPR);
      break;
    }
    case 'drange': {
      /* The horizontal sibling: a band between two moments, the span spelled out - bars and
         wall time - at the middle. */
      const xa = Math.min(pts[0].x, pts[1].x);
      const xb = Math.max(pts[0].x, pts[1].x);
      const cym = (pts[0].y + pts[1].y) / 2;
      ctx.save();
      ctx.globalAlpha *= 0.08;
      ctx.fillStyle = col;
      ctx.fillRect(xa, 0, Math.max(2, xb - xa), g.priceH);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(xa, cym);
      ctx.lineTo(xb, cym);
      ctx.stroke();
      const ah = 5;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(xb, cym);
      ctx.lineTo(xb - ah * 1.6, cym - ah);
      ctx.lineTo(xb - ah * 1.6, cym + ah);
      ctx.closePath();
      ctx.fill();
      const src = g.allBars || g.bars || [];
      const nBars = src.length ? Math.abs(barIndexAt(src, d.points[1].t) - barIndexAt(src, d.points[0].t)) : 0;
      const ms = Math.abs(d.points[1].t - d.points[0].t);
      const hrs = Math.floor(ms / 3_600_000);
      const mins = Math.round((ms % 3_600_000) / 60_000);
      pill(ctx, (xa + xb) / 2, cym - 14, `${nBars} bars  ·  ${hrs ? hrs + 'h ' : ''}${mins}m`, col, null, 'c', null, DPR);
      break;
    }
    case 'dprange': {
      /* Both at once: the box, with the move and the time in one pill - the reference's
         combined measurer. */
      const xa = Math.min(pts[0].x, pts[1].x);
      const xb = Math.max(pts[0].x, pts[1].x);
      const ya = Math.min(pts[0].y, pts[1].y);
      const yb = Math.max(pts[0].y, pts[1].y);
      ctx.save();
      ctx.globalAlpha *= 0.08;
      ctx.fillStyle = col;
      ctx.fillRect(xa, ya, Math.max(2, xb - xa), Math.max(2, yb - ya));
      ctx.restore();
      ctx.strokeRect(xa + 0.5, ya + 0.5, Math.max(2, xb - xa) - 1, Math.max(2, yb - ya) - 1);
      const dp = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price ? (dp / d.points[0].price) * 100 : 0;
      const src = g.allBars || g.bars || [];
      const nBars = src.length ? Math.abs(barIndexAt(src, d.points[1].t) - barIndexAt(src, d.points[0].t)) : 0;
      pill(ctx, (xa + xb) / 2, ya - 12,
        `${moveText(dp, g)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)  ·  ${nBars} bars`, col, null, 'c', null, DPR);
      break;
    }
    case 'arc': {
      /* A circular arc through three points: circumcentre, then the sweep that contains the
         middle click. Two points preview as a line; the third bends it. */
      if (pts.length < 3) {
        ctx.beginPath();
        pts.forEach((pp, i) => (i ? ctx.lineTo(pp.x, pp.y) : ctx.moveTo(pp.x, pp.y)));
        ctx.stroke();
        break;
      }
      const [A, C, B] = pts; // start, through, end - click order start/end/bulge feels wrong; start/through/end reads as drawn
      const dnm = 2 * (A.x * (C.y - B.y) + C.x * (B.y - A.y) + B.x * (A.y - C.y));
      if (Math.abs(dnm) < 1e-6) {
        ctx.beginPath();
        ctx.moveTo(A.x, A.y);
        ctx.lineTo(B.x, B.y);
        ctx.stroke();
        break;
      }
      const a2 = A.x * A.x + A.y * A.y;
      const c2 = C.x * C.x + C.y * C.y;
      const b2 = B.x * B.x + B.y * B.y;
      const ux = (a2 * (C.y - B.y) + c2 * (B.y - A.y) + b2 * (A.y - C.y)) / dnm;
      const uy = (a2 * (B.x - C.x) + c2 * (A.x - B.x) + b2 * (C.x - A.x)) / dnm;
      const rr = Math.hypot(A.x - ux, A.y - uy);
      const aA = Math.atan2(A.y - uy, A.x - ux);
      const aC = Math.atan2(C.y - uy, C.x - ux);
      const aB = Math.atan2(B.y - uy, B.x - ux);
      const ccw = ((aC - aA + Math.PI * 2) % (Math.PI * 2)) > ((aB - aA + Math.PI * 2) % (Math.PI * 2));
      ctx.beginPath();
      ctx.arc(ux, uy, rr, aA, aB, ccw);
      ctx.stroke();
      break;
    }
    case 'curve': {
      /* Quadratic through the middle click: control = 2C - (A+B)/2, so the stroke passes
         where the hand pointed rather than somewhere near it. */
      if (pts.length < 3) {
        ctx.beginPath();
        pts.forEach((pp, i) => (i ? ctx.lineTo(pp.x, pp.y) : ctx.moveTo(pp.x, pp.y)));
        ctx.stroke();
        break;
      }
      const [A, C, B] = pts;
      ctx.beginPath();
      ctx.moveTo(A.x, A.y);
      ctx.quadraticCurveTo(2 * C.x - (A.x + B.x) / 2, 2 * C.y - (A.y + B.y) / 2, B.x, B.y);
      ctx.stroke();
      break;
    }
    case 'dcurve': {
      /* Catmull-Rom through all four clicks, as two cubic segments - the S the reference
         draws. Fewer points preview as the polyline so far. */
      if (pts.length < 4) {
        ctx.beginPath();
        pts.forEach((pp, i) => (i ? ctx.lineTo(pp.x, pp.y) : ctx.moveTo(pp.x, pp.y)));
        ctx.stroke();
        break;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 0; k < 3; k++) {
        const p0 = pts[Math.max(0, k - 1)];
        const p1 = pts[k];
        const p2 = pts[k + 1];
        const p3 = pts[Math.min(3, k + 2)];
        ctx.bezierCurveTo(
          p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6,
          p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6,
          p2.x, p2.y,
        );
      }
      ctx.stroke();
      break;
    }
    case 'rotrect': {
      /* Two clicks lay the edge, the third gives it width - the whole reason it beats the
         axis-aligned rectangle on a trend. */
      if (pts.length < 2) break;
      if (pts.length < 3) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
        break;
      }
      const [A, B, C] = pts;
      const ex = B.x - A.x;
      const ey = B.y - A.y;
      const el2 = ex * ex + ey * ey || 1;
      const tproj = ((C.x - A.x) * ex + (C.y - A.y) * ey) / el2;
      const fx = A.x + tproj * ex;
      const fy = A.y + tproj * ey;
      const wx = C.x - fx;
      const wy = C.y - fy;
      ctx.beginPath();
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(B.x, B.y);
      ctx.lineTo(B.x + wx, B.y + wy);
      ctx.lineTo(A.x + wx, A.y + wy);
      ctx.closePath();
      /* Its own fill colour and opacity, like every other closed shape. This was a hard tenth of
         the LINE colour, so the bucket button on a rotated rectangle moved two values that
         reached the canvas and were thrown away - a control that does nothing. */
      shapeFill(ctx, d, col, () => ctx.fill());
      ctx.stroke();
      break;
    }
    case 'polyline': {
      ctx.beginPath();
      pts.forEach((pp, i) => (i ? ctx.lineTo(pp.x, pp.y) : ctx.moveTo(pp.x, pp.y)));
      ctx.stroke();
      break;
    }
    case 'text': {
      ctx.font = `11px ${PALETTE.mono}`;
      ctx.fillStyle = col;
      ctx.fillText(d.label || 'note', pts[0].x + 4, pts[0].y);
      break;
    }
    case 'zoomin': {
      // only ever a DRAFT: the marquee for the range being chosen; commit zooms and leaves nothing
      if (pts.length > 1) {
        const x1 = Math.min(pts[0].x, pts[1].x);
        const y1 = Math.min(pts[0].y, pts[1].y);
        const w2 = Math.abs(pts[1].x - pts[0].x);
        const h2 = Math.abs(pts[1].y - pts[0].y);
        ctx.globalAlpha = A(0.08);
        ctx.fillStyle = col;
        ctx.fillRect(x1, y1, w2, h2);
        ctx.globalAlpha = A(0.9);
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(x1 + 0.5, y1 + 0.5, w2, h2);
        ctx.setLineDash([]);
        ctx.globalAlpha = A(1);
      }
      break;
    }
    case 'path': {
      // a polyline that says which way it went: the arrowhead rides the LAST segment
      ctx.beginPath();
      pts.forEach((pp, i) => (i ? ctx.lineTo(pp.x, pp.y) : ctx.moveTo(pp.x, pp.y)));
      ctx.stroke();
      if (pts.length > 1) {
        const a = pts[pts.length - 2];
        const b = pts[pts.length - 1];
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const HEAD = 9 + (d.width || 2) * 2;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - HEAD * Math.cos(ang - 0.45), b.y - HEAD * Math.sin(ang - 0.45));
        ctx.lineTo(b.x - HEAD * Math.cos(ang + 0.45), b.y - HEAD * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
      }
      break;
    }
    case 'ray':
    case 'extline': {
      /* Ray runs from A through B to the edge; Extended runs out BOTH ways. The segment the
         hand drew stays exact - only the overshoot is synthetic. */
      const [a, b] = pts;
      const [ea, eb] = extendSeg(a, b, W, H, d.type === 'extline');
      applyDash(ctx, d);
      ctx.beginPath();
      ctx.moveTo(ea.x, ea.y);
      ctx.lineTo(eb.x, eb.y);
      ctx.stroke();
      ctx.setLineDash([]);
      lineLabel(ctx, d, (a.x + b.x) / 2, (a.y + b.y) / 2, col, DPR);
      break;
    }
    case 'infoline': {
      /* The line that answers the questions a measure needs a second tool for: distance,
         percent, bars and angle, in one label that follows the midpoint. */
      const [a, b] = pts;
      applyDash(ctx, d);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const dp = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price ? (dp / d.points[0].price) * 100 : 0;
      const nb = g.tfMs ? Math.round(Math.abs(d.points[1].t - d.points[0].t) / g.tfMs) : null;
      const ang = Math.round(Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI);
      const parts = [`${moveText(dp, g)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`];
      if (nb != null) parts.push(`${nb} bars`);
      parts.push(`${ang}°`);
      pill(ctx, (a.x + b.x) / 2, (a.y + b.y) / 2 - 10, parts.join('  '), PALETTE.panel2, PALETTE.ink, 'l', null, DPR);
      break;
    }
    case 'trendangle': {
      /* The angle against the horizontal, with the horizontal shown - the number without its
         reference line reads as noise. */
      const [a, b] = pts;
      applyDash(ctx, d);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([2, 4]);
      ctx.globalAlpha = A(0.5);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + Math.sign(b.x - a.x || 1) * Math.min(70, Math.abs(b.x - a.x) || 70), a.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = A(1);
      const ang = Math.round(Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI);
      pill(ctx, a.x + 12, a.y - 12, `${ang}°`, PALETTE.panel2, PALETTE.ink, 'l', null, DPR);
      break;
    }
    case 'crossline': {
      // the full cross through one point: vertical to the time axis, horizontal to the wall
      const px0 = Math.round(pts[0].x) + 0.5;
      const py0 = Math.round(pts[0].y) + 0.5;
      applyDash(ctx, d);
      ctx.beginPath();
      ctx.moveTo(px0, 0);
      ctx.lineTo(px0, H);
      ctx.moveTo(0, py0);
      ctx.lineTo(W, py0);
      ctx.stroke();
      ctx.setLineDash([]);
      if (d.priceLabel !== false) pill(ctx, W - 2, py0, priceText(d.points[0].price, g), col, null, 'r', null, DPR);
      break;
    }
    case 'pchannel':
    case 'flatchan':
    case 'dchannel': {
      /* Three channels, one recipe: a base line and a second line, with the space between
         them washed. Parallel copies the base through the third anchor; Flat lays a level
         through it; Disjoint gives the second line the base's slope from the third anchor
         onwards, and every handle stays draggable afterwards. */
      const [a, b, c] = pts;
      if (!c) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        break;
      }
      let c2a;
      let c2b;
      if (d.type === 'pchannel') {
        const off = c.y - (a.y + ((b.y - a.y) * (c.x - a.x)) / ((b.x - a.x) || 1));
        c2a = { x: a.x, y: a.y + off };
        c2b = { x: b.x, y: b.y + off };
      } else if (d.type === 'flatchan') {
        c2a = { x: Math.min(a.x, b.x), y: c.y };
        c2b = { x: Math.max(a.x, b.x), y: c.y };
      } else {
        c2a = c;
        c2b = { x: c.x + (b.x - a.x), y: c.y + (b.y - a.y) };
      }
      /* The wash between the rails is the channel's fill, so it comes from the bucket - same as
         a rectangle's. The default stays the quiet 0.08 it has always been, because this one
         spans the whole width of the chart and a tenth reads as a tint over everything. */
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c2b.x, c2b.y);
      ctx.lineTo(c2a.x, c2a.y);
      ctx.closePath();
      shapeFill(ctx, d, col, () => ctx.fill(), 0.08);
      applyDash(ctx, d);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.moveTo(c2a.x, c2a.y);
      ctx.lineTo(c2b.x, c2b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }
    case 'regtrend': {
      /* The regression trend the owner's users know: least squares over the dragged range,
         with the two-sigma rails. Computed from ALL loaded bars in the range - the fit must
         not change because the chart scrolled. */
      const r = regression(d.points[0].t, d.points[1].t, g);
      if (!r) break;
      const src = (g.allBars || g.bars || []);
      const lo2 = Math.min(d.points[0].t, d.points[1].t);
      const hi2 = Math.max(d.points[0].t, d.points[1].t);
      const inR = src.filter((bb) => bb.timeStart >= lo2 && bb.timeStart <= hi2);
      let sd = 0;
      if (inR.length > 2) {
        const n = inR.length;
        const slope = (r.b.price - r.a.price) / Math.max(1, n - 1);
        let sum2 = 0;
        inR.forEach((bb, i) => {
          const fit = r.a.price + slope * i;
          sum2 += (bb.close - fit) * (bb.close - fit);
        });
        sd = Math.sqrt(sum2 / n);
      }
      const ax = g.xOfTime(r.a.t);
      const bx = g.xOfTime(r.b.t);
      const line = (p1, p2, alpha) => {
        ctx.globalAlpha = A(alpha);
        ctx.beginPath();
        ctx.moveTo(ax, g.yOf(p1));
        ctx.lineTo(bx, g.yOf(p2));
        ctx.stroke();
      };
      ctx.beginPath();
      ctx.moveTo(ax, g.yOf(r.a.price + 2 * sd));
      ctx.lineTo(bx, g.yOf(r.b.price + 2 * sd));
      ctx.lineTo(bx, g.yOf(r.b.price - 2 * sd));
      ctx.lineTo(ax, g.yOf(r.a.price - 2 * sd));
      ctx.closePath();
      shapeFill(ctx, d, col, () => ctx.fill(), 0.07);
      applyDash(ctx, d);
      line(r.a.price, r.b.price, 0.95);
      line(r.a.price + 2 * sd, r.b.price + 2 * sd, 0.55);
      line(r.a.price - 2 * sd, r.b.price - 2 * sd, 0.55);
      ctx.setLineDash([]);
      ctx.globalAlpha = A(1);
      break;
    }
    case 'pitchfork':
    case 'schiff':
    case 'mschiff':
    case 'insidefork': {
      /* Median-line work, all four schools from one construction: the handle point (shifted
         per school), the median through the midpoint of B-C, and the two prongs running
         parallel through B and C (at half offset for the Inside fork). */
      const [pa, pb, pc] = pts;
      if (!pb || !pc) {
        if (pb) {
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        }
        break;
      }
      let hx = pa.x;
      let hy = pa.y;
      if (d.type === 'schiff') hy = (pa.y + pb.y) / 2;
      if (d.type === 'mschiff') { hx = (pa.x + pb.x) / 2; hy = (pa.y + pb.y) / 2; }
      const mx = (pb.x + pc.x) / 2;
      const my = (pb.y + pc.y) / 2;
      const dx = mx - hx;
      const dy = my - hy;
      const far = 4; // extend the fork well past the median point
      const scale = d.type === 'insidefork' ? 0.5 : 1;
      const offBx = (pb.x - mx) * scale;
      const offBy = (pb.y - my) * scale;
      applyDash(ctx, d);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + dx * far, hy + dy * far);
      ctx.moveTo(mx + offBx, my + offBy);
      ctx.lineTo(mx + offBx + dx * far, my + offBy + dy * far);
      ctx.moveTo(mx - offBx, my - offBy);
      ctx.lineTo(mx - offBx + dx * far, my - offBy + dy * far);
      ctx.stroke();
      ctx.setLineDash([]);
      // the handle's own geometry, quiet, so the construction is legible while dragging
      ctx.globalAlpha = A(0.35);
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(pb.x, pb.y);
      ctx.lineTo(pc.x, pc.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = A(1);
      break;
    }
    default:
      break;
  }

  /* FULL WEIGHT, whatever the drawing's opacity says. A handle is chrome - the grip, not the ink -
     and it has to stay findable on an object that has deliberately been faded away, including one
     whose outline has been taken to nothing so only its wash shows. Faded with the drawing, a
     rectangle with no border and no line opacity had nothing to grab and no sign it was even
     selected. */
  ctx.globalAlpha = 1;
  /* A brush stroke offers its ENDS. A handle on each of forty captured points renders the
     stroke as a chain of beads and buries the ink under its own grips - and there is nothing
     to grab mid-stroke anyway: freehand points move together, not one by one. */
  const grips = (d.type === 'brush' || d.type === 'highlight') && pts.length > 2 ? [pts[0], pts[pts.length - 1]] : pts;
  /* THE PROFILE'S HANDLES ARE SQUARES, and they appear only while the drawing is selected or
   * hovered - the reference's own affordance, one at each end of the range on the two boundary
   * lines. At rest the tint rectangle alone says where the range is (the owner's order,
   * 2026-10-03: handles and lines visible on select/hover, hidden otherwise, "like
   * TradingView"); a square is the reference's shape and reads as a stop on a rail, which is
   * what it is - an anchor that slides candle by candle. Device-aligned, because a resampled
   * square is the blurriest shape there is. */
  if (d.type === 'frvp') {
    if ((hovered || selected) && !d.locked && layer !== 'under') {
      const dpr2 = DPR > 0 ? DPR : 1;
      const off = Math.max(2, snapTo(3, dpr2));
      for (const p of grips) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        const px2 = snapTo(p.x, dpr2) - off;
        const py2 = snapTo(p.y, dpr2) - off;
        ctx.globalAlpha = selected ? 1 : 0.55;
        ctx.fillStyle = PALETTE.bg;
        ctx.fillRect(px2, py2, off * 2, off * 2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = selected ? (d.color || PALETTE.ink) : (d.color || PALETTE.inkDim);
        ctx.strokeRect(px2 + 0.5, py2 + 0.5, off * 2 - 1, off * 2 - 1);
      }
      ctx.globalAlpha = 1;
    }
    return;
  }
  // a locked drawing shows no handles, because there is nothing to grab
  if (hovered && !selected && !d.locked) {
    ctx.globalAlpha = 0.55;
    for (const p of grips) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, HANDLE + 0.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = d.color || PALETTE.inkDim;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (selected && !d.locked) {
    /* Round handles with a white core and a coloured ring, not filled squares. A square block is
     * the single most recognisable hand-rolled-canvas tell, and a ring reads as a grab point at
     * any size while a square just reads as a mark on the chart. */
    for (const p of grips) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, HANDLE + 0.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = d.color || PALETTE.inkDim;
      ctx.stroke();
    }
  }
}

/** Paint every drawing plus whatever is mid-gesture. */
/* DRAWING TEMPLATES: one drawing's settings, named, reusable.
 *
 * Both references put a Template menu in the footer of every drawing dialog, and for the same
 * reason: a profile is configured once and then wanted again, on another range and another
 * symbol, exactly as it was. The workspace store next door captures the whole screen and the
 * settings-tree store captures a chart; neither can hold a drawing, because a drawing is a plain
 * object with its own keys rather than a group of settings fields.
 *
 * Scoped BY TYPE. A template saved off a fixed-range profile has no meaning on a trend line, and
 * offering it there would be a menu of things that cannot work.
 *
 * Geometry is never captured. A template that moved the drawing would be a drawing, not a style.
 */
const TPL_KEY = 'orderflow.drawtpl.v1';
const TPL_SKIP = new Set(['id', 'type', 'points', 'locked', 'hidden', 'label', 'vis']);

function tplLoad() {
  try {
    const v = JSON.parse(localStorage.getItem(TPL_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function tplSave(list) {
  try { localStorage.setItem(TPL_KEY, JSON.stringify(list)); } catch { /* private mode */ }
}

/** Every template saved for this drawing type, newest last. */
export const templatesFor = (type) => tplLoad().filter((t) => t.type === type);

/** The one marked default for this type, if any - applied to each new drawing of it. */
export const defaultTemplateFor = (type) => tplLoad().find((t) => t.type === type && t.isDefault) || null;

/** Capture `id`'s style under `name`, replacing any template of the same name and type. */
export function saveDrawingTemplate(name, id) {
  const d = find(id);
  if (!d || !name) return false;
  const values = {};
  for (const [k, v] of Object.entries(d)) if (!TPL_SKIP.has(k)) values[k] = v;
  const next = tplLoad().filter((t) => !(t.name === name && t.type === d.type));
  next.push({ name, type: d.type, savedAt: new Date().toISOString(), values });
  tplSave(next);
  return true;
}

/**
 * Put a template's style onto `id`.
 *
 * Keys the template does NOT carry are DELETED rather than left standing, or applying a template
 * would be a merge with whatever the drawing happened to have - which means the same template
 * gives two different pictures depending on what it landed on.
 */
export function applyDrawingTemplate(name, id) {
  const d = find(id);
  const tpl = tplLoad().find((t) => t.name === name && t.type === (d && d.type));
  if (!d || !tpl) return false;
  mark();
  for (const k of Object.keys(d)) if (!TPL_SKIP.has(k)) delete d[k];
  Object.assign(d, tpl.values);
  persist();
  return true;
}

export function removeDrawingTemplate(name, type) {
  tplSave(tplLoad().filter((t) => !(t.name === name && t.type === type)));
}

/** Exactly one default per type; setting one clears the rest. */
export function setDefaultTemplate(name, type) {
  const next = tplLoad();
  for (const t of next) if (t.type === type) t.isDefault = t.name === name;
  tplSave(next);
}

/* THE BAR CLOCK.
 *
 * The reference numbers a drawing's anchors in BARS counted back from the last one - "#1 (bar):
 * -135" - and it is the right unit for anything anchored to the tape rather than to a wall clock:
 * "a hundred and thirty five bars ago" survives a timeframe change in a way a timestamp does not.
 * The dialog has no geometry of its own, so the last frame's is kept here for it. Read-only, and
 * null until something has actually drawn.
 */
let barClockState = null;
export const barClock = () => barClockState;

/** Bar index for an instant: 0 is the last loaded bar, negative counts back. */
export function barIndexOfTime(t) {
  const c = barClockState;
  if (!c) return 0;
  return Math.round((t - c.lastT) / c.tfMs);
}

/** The instant at a bar index, extrapolated past the data the same way the axis extrapolates. */
export function timeOfBarIndex(i) {
  const c = barClockState;
  if (!c) return Date.now();
  return c.lastT + i * c.tfMs;
}

/**
 * The price tags the drawing layer wants on the axis, from the frame it just painted.
 *
 * The axis is outside this layer's clip, so it cannot draw them itself; the chart does, with its
 * own tag furniture, which is the point - a tag that matched the axis would be one someone built
 * to match, and a tag that IS the axis's is one nobody has to maintain twice.
 *
 * @returns {{price:number,color:string}[]}
 */
export function axisLevels() {
  if (state.hidden) return [];
  const out = [...avwapTags];
  for (const d of state.items) {
    if (d.hidden) continue;
    const tags = axisLevelsOf(d);
    if (tags) for (const t of tags) out.push(t);
  }
  return out;
}

/* WHICH DRAWINGS BELONG UNDER THE PRICE.
 *
 * A volume profile is CONTEXT: it says where the market has already been, and price is the thing
 * you are actually reading. Painted over the candles it wins every contrast fight it has no
 * business being in - a wall of translucent rows with the bars showing through them muddied, which
 * is most of what made this tool look cheap next to the references, because both references draw
 * their profile behind the bars.
 *
 * So the profile renders in TWO passes. The histogram, its box and its frame go down before the
 * candles; the levels, the developing lines, the summary candle and the info label go on top,
 * because those are readings ABOUT the range rather than the shape of it, and a POC line hidden
 * behind a candle is a POC line nobody can use.
 *
 * Every other drawing is a mark the user made deliberately and stays where they put it: on top.
 */
const UNDER_PRICE = new Set(['frvp']);

/* WHAT THE PROFILES ON THIS CHART COVER, asked BEFORE anything is painted.
 *
 * The cluster numbers are drawn in the bar pass, which runs before the drawings' over-pass, so a
 * profile in front of them cannot tell them it is coming - and what it lands on is half a digit,
 * which is the one state worse than either showing the number or not. This is pure geometry over
 * the profile cache, so it can be asked at the top of a frame and answered without a paint.
 *
 * Empty when nothing is placed, when drawings are hidden, and when every profile is behind price:
 * the caller can then skip the test per cell entirely, which is the common case.
 */
export function occlusion(g) {
  if (state.hidden || !state.items.length) return null;
  let out = null;
  for (const d of state.items) {
    if (d.type !== 'frvp' || d.hidden) continue;
    if (!drawingVisible(d, g)) continue; // not on THIS kind of chart right now
    const rects = occlusionRects(d, g);
    if (!rects) continue;
    if (!out) out = [];
    /* One at a time rather than a spread: the row cap is three hundred and a chart can carry
       several profiles, and push(...arr) puts every element on the call stack. */
    for (let i = 0; i < rects.length; i++) out.push(rects[i]);
  }
  return out;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} g
 * @param {'under'|'over'} [layer]  omit to paint everything in one pass, which is what a test
 *   harness wants and what a caller that has not been split yet still gets.
 */
export function render(ctx, g, layer) {
  /* Kept every frame rather than pushed from app.js: the geometry is already here, and a second
     wiring point is a second thing that can be forgotten. */
  const src = g.allBars || g.bars;
  if (src && src.length && g.tfMs > 0) {
    barClockState = {
      lastT: src[src.length - 1].timeStart, tfMs: g.tfMs, count: src.length, tick: g.tickSize,
    };
  }
  /* ONE-TIME MIGRATION TO CANDLE ANCHORS. A profile drawn before 2026-10-03 carries its anchors
   * at whatever raw time the click landed on, and a profile saved by the corner-box era carries
   * prices that mean nothing now. The first frame that has bars snaps both anchors onto candle
   * openings (clamped, two candles apart) and persists - a drawing can never sit BETWEEN candles,
   * and once snapped it never moves again. Runs before any painting, so the first frame a loaded
   * profile is seen in is already the new physics. */
  if (src && src.length >= 2 && state.items.some((d) => d.type === 'frvp')) {
    let migrated = false;
    for (const d of state.items) {
      if (d.type !== 'frvp' || !d.points || d.points.length < 2) continue;
      const snapped = snapFrvpPoints(d.points, src);
      if (snapped !== d.points) {
        d.points = snapped;
        migrated = true;
      }
    }
    if (migrated) persist();
  }
  if (state.hidden) return;
  /* Before the axis is drawn, which is between this layer's two passes. */
  if (layer !== 'over') publishAvwapLevels(g);
  if (!state.items.length && !state.draft) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, g.plotW, g.priceH);
  ctx.clip();
  /* Round caps and joins, once, for every drawing. A butt-capped diagonal ends in a hard chisel
     and two of them meeting make a notch - the kind of edge that reads as home-made from across
     the room. The same contract the icon set draws on. */
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const d of state.items) {
    /* A drawing that has no business in this pass is skipped whole; one that spans both is handed
       the pass it is in and decides for itself which of its parts belong there. The profile can
       also be told to stay ON TOP - on a footprint chart the clusters are opaque and behind them
       is invisible - and then it has nothing for the under-pass either. */
    const spans = UNDER_PRICE.has(d.type) && drawsUnderPrice(d);
    if (layer === 'under' && !spans) continue;
    /* Per-drawing opacity and dash, applied around paintOne rather than inside it: every shape
       type draws differently and none of them should each have to remember these two. Reset after
       each so one drawing's style can never leak into the next. */
    /* THE LINE'S opacity now, not the whole object's - the fill sets its own, absolutely, in
       shapeFill. And the floor under it only applies when the line is ALL there is: a shape with
       a wash is allowed to lose its outline completely, which is the owner's "remove the line
       colour around it", because the wash still says where the object is. A bare line is not: at
       zero it would be a ghost - present to the hit test, invisible to the eye, recoverable only
       through the object tree. */
    const stated = Number.isFinite(d.opacity) ? Math.max(0, Math.min(100, d.opacity)) / 100 : 1;
    const alpha = Math.max(FILLABLE.has(d.type) && fillAlpha(d) > 0.02 ? 0 : 0.05, stated);
    if (alpha !== 1) ctx.globalAlpha = alpha;
    if (d.dash && DASH_PATTERNS[d.dash]) ctx.setLineDash(DASH_PATTERNS[d.dash]);
    paintOne(ctx, d, g, d.id === state.selected, d.id === state.hover, layer);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  /* The in-progress drawing follows the cursor, dashed, so a half-finished line is never mistaken
   * for a committed one. */
  if (layer !== 'under' && state.draft && state.draft.points.length) {
    const pts = state.draft.freehand
      ? state.draft.points
      : state.draft.cursor ? [...state.draft.points, state.draft.cursor].slice(0, 2) : null;
    if (pts && pts.length) {
      /* THE DASHED FADE IS FOR LINES, AND A PROFILE IS NOT A LINE.
       *
       * Seven tenths of an opaque histogram is a translucent one, and a translucent histogram
       * takes its colour from whatever cluster cell it crosses - the row comes out steel over
       * bare chart and washed lilac where it lands on a teal box, with the cell's own number
       * legible through it. That is the exact fault this painter went opaque to fix, and the
       * draft was reintroducing it on the one frame every user sees FIRST: the range still being
       * dragged out. The dashes are just as wrong - nothing here is stroked - so a profile in
       * progress is drawn the way it will be drawn when the button comes up. The two anchors and
       * the boundaries already say it is unfinished. */
      const raw = state.draft.type === 'frvp';
      if (!raw) {
        ctx.globalAlpha = 0.7;
        ctx.setLineDash([4, 3]);
      }
      paintOne(ctx, {
        type: state.draft.type, points: pts,
        width: state.draft.type === 'brush' ? 3 : state.draft.type === 'highlight' ? 12 : 2,
      }, g, false);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }

  ctx.restore();
}
