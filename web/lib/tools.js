/* Drawing tools.
 *
 * Every drawing is anchored in DATA space - a timestamp and a price - never in pixels. That single
 * decision is what separates a drawing layer that works from one that does not: a line pinned to
 * pixels slides off its level the moment you zoom, pan, change timeframe or resize the window,
 * which is exactly when a trader is looking at it. Anchored to (time, price) it stays welded to
 * the bar it was drawn against, forever, across sessions.
 *
 * Drawings are stored per symbol, because a level on BTC means nothing on ETH.
 *
 * The module owns its own state and hit-testing and exposes a small surface to the app:
 *   setActive / active      which tool the pointer is currently arming
 *   pointerDown/Move/Up     return true when the gesture belonged to this layer
 *   render                  paint everything, including the in-progress drawing
 *   onKey                   shortcuts, Delete, Escape
 *   loadFor                 swap the drawing set when the symbol changes
 */

import { PALETTE } from './draw.js';

const LS_PREFIX = 'orderflow.drawings.';
const HANDLE = 4;      // half-size of a selection handle, px
const GRAB = 7;        // how close the pointer must be to grab something, px

/* The rail, in the reference's order. `keys` are the shortcut chords shown in the tooltip.
 * `points` is how many clicks the tool needs before it is complete. */
export const TOOLS = [
  { id: 'cursor', label: 'Cursor', title: 'Cursor', key: 'Esc', points: 0, icon: 'cursor' },
  { id: 'cross', label: 'Cross', title: 'Crosshair', key: 'Alt C', points: 0, icon: 'cross' },
  { id: 'trend', label: 'Trend', title: 'Draw Trend Line', key: 'Alt T', points: 2, icon: 'trend' },
  { id: 'ray', label: 'Ray', title: 'Draw Ray', key: 'Alt R', points: 2, icon: 'ray' },
  { id: 'hline', label: 'HLine', title: 'Draw Horizontal Line', key: 'Alt H', points: 1, icon: 'hline' },
  { id: 'vline', label: 'VLine', title: 'Draw Vertical Line', key: 'Alt V', points: 1, icon: 'vline' },
  { id: 'rect', label: 'Rect', title: 'Draw Rectangle', key: 'Alt B', points: 2, icon: 'rect' },
  { id: 'fib', label: 'Fib', title: 'Fibonacci Retracement', key: 'Alt F', points: 2, icon: 'fib' },
  { id: 'measure', label: 'Meas', title: 'Measure', key: 'Alt M', points: 2, icon: 'measure' },
  { id: 'text', label: 'Text', title: 'Text Note', key: 'Alt X', points: 1, icon: 'text' },
];

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

const state = {
  symbol: '',
  items: [],
  active: 'cursor',
  draft: null,      // { type, points: [...], cursor: {t, price} }
  selected: null,   // id
  drag: null,       // { id, handle, startPts, from }
  hover: null,
};

let seq = 0;
const nextId = () => `d${++seq}_${state.items.length}`;

/* ------------------------------------------------------------------ store */

function key(symbol) {
  return LS_PREFIX + symbol;
}

export function loadFor(symbol) {
  if (symbol === state.symbol) return;
  state.symbol = symbol;
  state.selected = null;
  state.draft = null;
  state.items = [];
  try {
    const raw = JSON.parse(localStorage.getItem(key(symbol)) || '[]');
    // A stored drawing missing its anchors would throw somewhere deep in render; drop it here.
    state.items = Array.isArray(raw)
      ? raw.filter((d) => d && d.type && Array.isArray(d.points) && d.points.length)
      : [];
  } catch {
    state.items = [];
  }
}

function persist() {
  if (!state.symbol) return;
  try {
    localStorage.setItem(key(state.symbol), JSON.stringify(state.items));
  } catch {
    /* quota or private mode: drawings live for this session only */
  }
}

export const items = () => state.items;
export const active = () => state.active;

export function setActive(id) {
  state.active = id;
  state.draft = null;
  if (id !== 'cursor') state.selected = null;
}

export function clearAll() {
  state.items = [];
  state.selected = null;
  persist();
}

/* --------------------------------------------------------------- geometry
 *
 * `geom` is supplied by the caller each frame and carries the two mappings that matter:
 *   xOfTime(ms) -> px      time to screen
 *   timeOfX(px) -> ms      screen to time
 *   yOf(price)  -> px
 *   priceOfY(px)-> price
 * plus plotW / priceH for clipping. Keeping the mapping in the caller means the tools layer never
 * has to know about bar widths, viewports or which grid served the data.
 */

const px = (g, p) => ({ x: g.xOfTime(p.t), y: g.yOf(p.price) });

function dist2ToSegment(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  let t = len ? ((x - x1) * dx + (y - y1) * dy) / len : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px0 = x1 + t * dx;
  const py0 = y1 + t * dy;
  return (x - px0) ** 2 + (y - py0) ** 2;
}

/** Which drawing, and which handle of it, is under the pointer. Handles win over bodies. */
export function hitTest(x, y, g) {
  // walk backwards so the most recently drawn wins, matching what is painted on top
  for (let i = state.items.length - 1; i >= 0; i--) {
    const d = state.items[i];
    const pts = d.points.map((p) => px(g, p));

    for (let h = 0; h < pts.length; h++) {
      if (Math.abs(x - pts[h].x) <= GRAB && Math.abs(y - pts[h].y) <= GRAB) {
        return { id: d.id, handle: h };
      }
    }

    if (d.type === 'hline') {
      if (Math.abs(y - pts[0].y) <= GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'vline') {
      if (Math.abs(x - pts[0].x) <= GRAB) return { id: d.id, handle: -1 };
    } else if (d.type === 'rect' || d.type === 'fib') {
      const x1 = Math.min(pts[0].x, pts[1].x);
      const x2 = Math.max(pts[0].x, pts[1].x);
      const y1 = Math.min(pts[0].y, pts[1].y);
      const y2 = Math.max(pts[0].y, pts[1].y);
      // the edge, not the fill: a filled rectangle that swallows every click over it makes the
      // chart underneath unreachable
      const nearX = (x >= x1 - GRAB && x <= x2 + GRAB);
      const nearY = (y >= y1 - GRAB && y <= y2 + GRAB);
      const onV = nearY && (Math.abs(x - x1) <= GRAB || Math.abs(x - x2) <= GRAB);
      const onH = nearX && (Math.abs(y - y1) <= GRAB || Math.abs(y - y2) <= GRAB);
      if (onV || onH) return { id: d.id, handle: -1 };
    } else if (d.type === 'text') {
      if (Math.abs(x - pts[0].x) <= 40 && Math.abs(y - pts[0].y) <= 9) return { id: d.id, handle: -1 };
    } else if (pts.length >= 2) {
      if (dist2ToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= GRAB * GRAB) {
        return { id: d.id, handle: -1 };
      }
    }
  }
  return null;
}

/* ------------------------------------------------------------- interaction */

const find = (id) => state.items.find((d) => d.id === id);

/**
 * @returns {boolean} true when this layer consumed the gesture, so the caller does not also pan
 */
export function pointerDown(x, y, g, e) {
  const anchor = { t: g.timeOfX(x), price: g.priceOfY(y) };

  /* Cursor mode selects, moves and resizes what is already there. */
  if (state.active === 'cursor' || state.active === 'cross') {
    const hit = hitTest(x, y, g);
    if (!hit) {
      const had = state.selected;
      state.selected = null;
      return had != null; // consume the click that dismissed a selection, but nothing more
    }
    state.selected = hit.id;
    const d = find(hit.id);
    state.drag = {
      id: hit.id,
      handle: hit.handle,
      startPts: d.points.map((p) => ({ ...p })),
      from: anchor,
    };
    return true;
  }

  /* A drawing tool is armed: collect points until the shape is complete. */
  const spec = TOOLS.find((t) => t.id === state.active);
  if (!spec || !spec.points) return false;

  if (!state.draft) state.draft = { type: state.active, points: [] };
  state.draft.points.push(anchor);

  if (state.draft.points.length >= spec.points) {
    const d = {
      id: nextId(),
      type: state.draft.type,
      points: state.draft.points,
      color: null,
      width: 1,
    };
    if (d.type === 'text') d.label = 'note';
    state.items.push(d);
    state.draft = null;
    state.selected = d.id;
    persist();
    // one-shot: the reference returns to the cursor after a completed drawing unless shift is held
    if (!e || !e.shiftKey) state.active = 'cursor';
  }
  return true;
}

export function pointerMove(x, y, g) {
  if (state.drag) {
    const d = find(state.drag.id);
    if (!d) {
      state.drag = null;
      return false;
    }
    const dt = g.timeOfX(x) - state.drag.from.t;
    const dp = g.priceOfY(y) - state.drag.from.price;
    if (state.drag.handle >= 0) {
      // resizing: only the grabbed end moves
      const p = state.drag.startPts[state.drag.handle];
      d.points[state.drag.handle] = { t: p.t + dt, price: p.price + dp };
    } else {
      // moving: the whole shape travels together, so its proportions survive
      d.points = state.drag.startPts.map((p) => ({ t: p.t + dt, price: p.price + dp }));
    }
    return true;
  }

  if (state.draft) {
    state.draft.cursor = { t: g.timeOfX(x), price: g.priceOfY(y) };
    return true;
  }

  const hit = hitTest(x, y, g);
  const next = hit ? hit.id : null;
  const changed = next !== state.hover;
  state.hover = next;
  return changed;
}

export function pointerUp() {
  if (!state.drag) return false;
  state.drag = null;
  persist();
  return true;
}

/** @returns {boolean} true when the key was consumed. */
export function onKey(e) {
  if (e.key === 'Escape') {
    if (state.draft) {
      state.draft = null;
      return true;
    }
    if (state.active !== 'cursor') {
      state.active = 'cursor';
      return true;
    }
    if (state.selected) {
      state.selected = null;
      return true;
    }
    return false;
  }

  if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected) {
    state.items = state.items.filter((d) => d.id !== state.selected);
    state.selected = null;
    persist();
    return true;
  }

  if (e.altKey) {
    const spec = TOOLS.find((t) => t.key.toLowerCase() === `alt ${e.key.toLowerCase()}`);
    if (spec) {
      setActive(spec.id);
      return true;
    }
  }
  return false;
}

/* ---------------------------------------------------------------- render */

function stroke(ctx, d, selected) {
  ctx.strokeStyle = d.color || (selected ? PALETTE.ink : PALETTE.inkDim);
  ctx.lineWidth = (d.width || 1) + (selected ? 0.5 : 0);
  ctx.setLineDash([]);
}

function drawHandles(ctx, pts) {
  ctx.fillStyle = PALETTE.ink;
  for (const p of pts) {
    ctx.fillRect(p.x - HANDLE, p.y - HANDLE, HANDLE * 2, HANDLE * 2);
  }
}

/** Price difference expressed the way a trader reads it: absolute, percent, and bars spanned. */
function measureText(a, b, g) {
  const dp = b.price - a.price;
  const pct = a.price ? (dp / a.price) * 100 : 0;
  const mins = Math.abs(b.t - a.t) / 60000;
  const span = mins >= 1440 ? `${(mins / 1440).toFixed(1)}d`
    : mins >= 60 ? `${(mins / 60).toFixed(1)}h`
      : `${Math.round(mins)}m`;
  void g;
  return `${dp >= 0 ? '+' : ''}${dp.toFixed(1)}  ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%  ${span}`;
}

function paintOne(ctx, d, g, selected) {
  const pts = d.points.map((p) => px(g, p));
  const W = g.plotW;
  const H = g.priceH;
  stroke(ctx, d, selected);

  switch (d.type) {
    case 'hline': {
      const y = Math.round(pts[0].y) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      // the level itself is the point of the tool, so it is always labelled
      const label = d.points[0].price.toFixed(1);
      ctx.font = `10px ${PALETTE.mono}`;
      const tw = ctx.measureText(label).width + 8;
      ctx.fillStyle = PALETTE.panel2;
      ctx.fillRect(W - tw - 2, y - 8, tw, 15);
      ctx.fillStyle = d.color || PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.fillText(label, W - tw / 2 - 2, y + 3);
      ctx.textAlign = 'left';
      break;
    }
    case 'vline': {
      const x = Math.round(pts[0].x) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
      break;
    }
    case 'trend':
    case 'measure': {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();
      if (d.type === 'measure') {
        const txt = measureText(d.points[0], d.points[1], g);
        ctx.font = `10px ${PALETTE.mono}`;
        const tw = ctx.measureText(txt).width + 10;
        const mx = (pts[0].x + pts[1].x) / 2;
        const my = (pts[0].y + pts[1].y) / 2;
        ctx.fillStyle = PALETTE.panel2;
        ctx.fillRect(mx - tw / 2, my - 18, tw, 15);
        ctx.fillStyle = d.points[1].price >= d.points[0].price ? PALETTE.buyHi : PALETTE.sellHi;
        ctx.textAlign = 'center';
        ctx.fillText(txt, mx, my - 7);
        ctx.textAlign = 'left';
      }
      break;
    }
    case 'ray': {
      // extended to the right edge, which is the whole difference from a trend line
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const k = dx === 0 ? 1e6 : (W - pts[0].x) / dx;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[0].x + dx * Math.max(1, k), pts[0].y + dy * Math.max(1, k));
      ctx.stroke();
      break;
    }
    case 'rect': {
      const x = Math.min(pts[0].x, pts[1].x);
      const y = Math.min(pts[0].y, pts[1].y);
      const w = Math.abs(pts[1].x - pts[0].x);
      const h = Math.abs(pts[1].y - pts[0].y);
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = d.color || PALETTE.inkDim;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      break;
    }
    case 'fib': {
      const lo = d.points[0].price;
      const hi = d.points[1].price;
      const x1 = Math.min(pts[0].x, pts[1].x);
      const x2 = Math.max(pts[0].x, pts[1].x);
      ctx.font = `10px ${PALETTE.mono}`;
      for (const lv of FIB_LEVELS) {
        const price = lo + (hi - lo) * lv;
        const y = Math.round(g.yOf(price)) + 0.5;
        ctx.globalAlpha = lv === 0 || lv === 1 ? 0.85 : 0.45;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = PALETTE.inkDim;
        ctx.fillText(`${(lv * 100).toFixed(1)}%  ${price.toFixed(1)}`, x1 + 4, y - 3);
      }
      break;
    }
    case 'text': {
      ctx.font = `11px ${PALETTE.mono}`;
      ctx.fillStyle = d.color || PALETTE.ink;
      ctx.fillText(d.label || 'note', pts[0].x + 4, pts[0].y);
      break;
    }
    default:
      break;
  }

  if (selected) drawHandles(ctx, pts);
}

/** Paint every drawing plus whatever is mid-gesture. Clipped to the price pane by the caller. */
export function render(ctx, g) {
  if (!state.items.length && !state.draft) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, g.plotW, g.priceH);
  ctx.clip();

  for (const d of state.items) {
    paintOne(ctx, d, g, d.id === state.selected);
  }

  /* The in-progress drawing follows the cursor so the shape is visible before it is committed.
   * Drawn dashed, so a half-finished line is never mistaken for a real one. */
  if (state.draft && state.draft.points.length && state.draft.cursor) {
    const ghost = {
      type: state.draft.type,
      points: [...state.draft.points, state.draft.cursor].slice(0, 2),
      width: 1,
    };
    ctx.globalAlpha = 0.7;
    ctx.setLineDash([4, 3]);
    paintOne(ctx, ghost, g, false);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}
