/* The DOM as a COLUMN on the right of the chart, not as a window floating over it.
 *
 * A window is the right home for something you consult. A book is something you sit in front of
 * for an hour, so it wants to be part of the workspace: docked to the edge, given as much width
 * as it earns, and dragged wider when the sizes stop fitting. That is the owner's ask verbatim -
 * "on the right side, adjustable, I can stretch it left to right".
 *
 * This file is only the FURNITURE: the aside, the drag handle on its left edge, and the width
 * that survives a reload. Everything that is actually a book lives in dom-ladder.js, which the
 * floating window mounts too - one implementation, two places to put it.
 */
import { createLadder } from './dom-ladder.js';

const MIN_W = 200;
const KEY = 'orderflow.domPanelWidth.v1';

let panel = null;      // { el, handle, ladder, api }
/* Held at module scope so it can be taken off again. A window listener added per panel and never
   removed is the quietest kind of leak: nothing looks wrong, the count just climbs every time the
   book is toggled off and on, and each stale copy measures a panel that no longer exists on every
   resize event for the rest of the session. */
let onViewportResize = null;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** The widest this may get: half the viewport, so the chart is never squeezed to a sliver. */
const maxW = () => Math.max(MIN_W, Math.round(innerWidth * 0.5));

function applyWidth(w) {
  const width = clamp(Math.round(w), MIN_W, maxW());
  panel.el.style.width = width + 'px';
  /* WHAT ELSE HAS TO GET OUT OF THE WAY. The chart's viewport buttons are positioned against the
     panel rather than against the chart, so without this they sit on top of the ladder's bottom
     rows. The column states its width once, here, and anything anchored to the right edge reads
     it - see .tabstrip-nav. */
  document.body.style.setProperty('--dock-book', width + 'px');
  return width;
}

/** Open the docked column, or re-point the one already open at a new instrument. */
export function openDomPanel(api) {
  if (panel) {
    panel.api = api;
    panel.ladder.repoint();
    return;
  }
  const stage = document.querySelector('.stage');
  if (!stage) return;

  const el = document.createElement('aside');
  el.className = 'dompanel';
  el.id = 'dompanel';

  /* The handle is a sibling INSIDE the aside rather than a separate flex child: a 5px flex item
     between two panels is a thing the layout has to reserve space for and that every other
     panel's width calculation then has to know about. Absolutely positioned on the left edge, it
     costs the layout nothing and it cannot drift away from the border it is dragging. */
  const handle = document.createElement('div');
  handle.className = 'dompanel-grip';
  handle.title = 'Drag to resize the book column';
  const body = document.createElement('div');
  body.className = 'dompanel-body';
  el.append(handle, body);

  /* Before the tape panel when that exists, so the two right-hand columns keep a fixed order
     however they are toggled - a panel that lands on a different side depending on the order you
     switched things on is the kind of small wrongness that reads as a bug. */
  const tape = document.getElementById('tape');
  if (tape) stage.insertBefore(el, tape);
  else stage.appendChild(el);

  panel = { el, handle, api, ladder: null, width: 0 };

  let stored = NaN;
  try { stored = Number(localStorage.getItem(KEY)); } catch { /* private mode: the default */ }
  panel.width = applyWidth(Number.isFinite(stored) && stored > 0 ? stored : (api.get('domWin.width') || 400));

  /* Drag the left edge. Pointer capture, so the drag survives the pointer crossing the canvas -
     without it the gesture dies the moment the cursor enters the chart, which is exactly where
     it is heading. */
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startW = panel.el.getBoundingClientRect().width;
    document.body.classList.add('resizing-col');
    const move = (ev) => { panel.width = applyWidth(startW + (startX - ev.clientX)); };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing-col');
      try { localStorage.setItem(KEY, String(panel.width)); } catch { /* session only */ }
      panel.api.set('domWin.width', panel.width);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });

  /* A stored width from a wider monitor must not eat half of a narrow one. */
  onViewportResize = () => { if (panel) applyWidth(panel.el.getBoundingClientRect().width); };
  addEventListener('resize', onViewportResize);

  panel.ladder = createLadder(body, {
    symbol: () => panel.api.symbol(),
    venue: () => panel.api.venue(),
    tick: () => panel.api.tick(),
    get: (path) => panel.api.get(path),
    set: (path, value) => panel.api.set(path, value),
    time: (ts) => panel.api.time(ts),
    quote: () => (panel.api.quote ? panel.api.quote() : ''),
    market: () => (panel.api.market ? panel.api.market() : ''),
    openSettings: (g) => panel.api.openSettings && panel.api.openSettings(g),
    colors: panel.api.colors ? () => panel.api.colors() : null,
    setColors: (b2, s2) => panel.api.setColors && panel.api.setColors(b2, s2),
  });
}

/** Close it. Safe to call when nothing is open. */
export function closeDomPanel() {
  if (!panel) return;
  panel.ladder?.destroy();
  panel.el.remove();
  document.body.style.removeProperty('--dock-book');
  if (onViewportResize) {
    removeEventListener('resize', onViewportResize);
    onViewportResize = null;
  }
  panel = null;
}

/** Re-read settings that changed somewhere else (grouping from a dialog, say). */
export function syncDomPanel() {
  panel?.ladder?.sync();
}

/** True when the column is on screen - the chart asks so it can size its own canvas. */
export const domPanelOpen = () => !!panel;
