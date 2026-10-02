/* In-app window manager.
 *
 * Dialogs in a desk tool are not modals. They are windows that live INSIDE the application frame:
 * you drag them out of the way, resize them, stack them, and close them from the top right, all
 * while the chart keeps updating behind. Anything that steals the whole screen breaks the thing a
 * trader is actually doing, which is watching price while they change a setting.
 *
 * One manager owns all of them so z-order, focus, clamping and persistence behave consistently.
 */

import { lucide } from './icons.js';
import { pulse } from './haptics.js';

const LS_KEY = 'orderflow.windows.v1';
const EDGE = 6; // grab band for resizing, px
const MIN_W = 260;
const MIN_H = 160;
const TITLE_H = 30;

let zTop = 40;
const open = new Map(); // id -> record

/* Geometry is remembered per window id, so a window reopens where it was left. */
function loadGeo() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveGeo(id, g) {
  const all = loadGeo();
  all[id] = g;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(all));
  } catch {
    /* private mode: windows simply do not persist */
  }
}

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** Keep a window inside the viewport even after the viewport shrinks. */
function clamp(g) {
  const maxW = Math.max(MIN_W, innerWidth - 8);
  const maxH = Math.max(MIN_H, innerHeight - 8);
  g.w = Math.min(Math.max(MIN_W, g.w), maxW);
  g.h = Math.min(Math.max(MIN_H, g.h), maxH);
  // at least part of the title bar must stay reachable, or the window can never be dragged back
  g.x = Math.min(Math.max(-g.w + 80, g.x), innerWidth - 80);
  g.y = Math.min(Math.max(0, g.y), innerHeight - TITLE_H);
  return g;
}

/* THE WINDOW BAND IS BOUNDED.
 *
 * Focus used to be `++zTop` with no ceiling, so a session that opened and clicked between windows
 * a few dozen times walked the top window's z-index past the MENU layer - and from then on every
 * dropdown inside a dialog opened BEHIND it. That is the "I click the timezone and nothing pops
 * up" report: the menu was there, underneath the window that had asked for it.
 *
 * Windows keep their relative order and get renumbered from the base whenever the counter climbs
 * too far, so the band can never reach the layer above it. --z-menu and friends live at 1200 and
 * up; nothing here goes past WIN_Z_MAX. */
const WIN_Z_BASE = 40;
const WIN_Z_MAX = 900;

function renumber() {
  const byDepth = [...open.values()].sort(
    (a, b) => (Number(a.node.style.zIndex) || 0) - (Number(b.node.style.zIndex) || 0),
  );
  zTop = WIN_Z_BASE;
  for (const r of byDepth) r.node.style.zIndex = ++zTop;
}

export function focusWindow(id) {
  const rec = open.get(id);
  if (!rec) return;
  rec.node.style.zIndex = ++zTop;
  if (zTop >= WIN_Z_MAX) renumber();
  for (const r of open.values()) r.node.classList.toggle('focused', r === rec);
}

export function closeWindow(id) {
  const rec = open.get(id);
  if (!rec) return;
  const wasSheet = !!rec.dim;
  if (rec.dim) rec.dim.remove();
  rec.node.remove();
  open.delete(id);
  if (rec.onClose) rec.onClose();
  /* 20a: a sheet closed on a phone asks the chart to drop any gesture state it may still be
   * holding - the interrupted-gesture ghost behind "exited the alerts menu and the chart
   * stopped panning". Cheap when nothing leaked, which is the common case. */
  if (wasSheet) window.dispatchEvent(new CustomEvent('lc:gesture-reset'));
}

export function isOpen(id) {
  return open.has(id);
}

/* Bring every open window back onto the screen, stacked from the top left.
 *
 * Windows remember their geometry, so a window left on a second monitor - or placed before the
 * browser was resized down - can end up somewhere unreachable. The clamp on resize keeps a title
 * bar in view, but "in view" is not the same as "findable". This is the escape hatch, and the
 * reference puts it on File for the same reason. */
export function recenterWindows() {
  let n = 0;
  for (const [id, rec] of open) {
    const r = rec.node.getBoundingClientRect();
    const g = clamp({ x: 24 + n * 26, y: 24 + n * 26, w: r.width, h: r.height });
    rec.node.style.left = g.x + 'px';
    rec.node.style.top = g.y + 'px';
    saveGeo(id, g);
    n++;
  }
  return n;
}

export function windowCount() {
  return open.size;
}

export function closeAllWindows() {
  for (const id of [...open.keys()]) closeWindow(id);
}

/**
 * Open (or focus and re-render) a window.
 *
 * @param {object} opts
 * @param {string} opts.id        stable id; reopening the same id reuses its geometry
 * @param {string} opts.title
 * @param {HTMLElement} opts.body content node, replaced wholesale on re-render
 * @param {HTMLElement} [opts.foot]
 * @param {number} [opts.w]
 * @param {number} [opts.h]
 * @param {boolean} [opts.resizable]
 * @param {Function} [opts.onClose]
 */
/* On a phone every window is a SHEET: full-width, anchored to the bottom, rounded at the top,
 * slid up with the platform's own spring. A draggable desktop window on a phone is the loudest
 * possible way to say "this is a desktop app someone shrank" - there is no pointer to drag it
 * with, its title-bar buttons are mouse targets, and it floats over a layout that has no floor.
 * The sheet is what iOS and the reference's own mobile app both do, so it is what hands expect. */
const isSheet = () => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches;

export function openWindow(opts) {
  const { id, title, body, foot, onClose } = opts;
  const resizable = opts.resizable !== false && !isSheet();

  // Reopening an id replaces its contents rather than stacking duplicates.
  const existing = open.get(id);
  if (existing) {
    existing.setTitle(title);
    existing.setBody(body, foot);
    focusWindow(id);
    return existing;
  }

  /* `center` is for DIALOGS: a confirm belongs mid-screen every time it opens, so a saved
     geometry - which is a decision about a workspace, not about a question - must not win. */
  const saved = opts.center ? null : loadGeo()[id];
  const w = (saved && saved.w) || opts.w || 720;
  const h = (saved && saved.h) || opts.h || 520;
  /* WHERE IT OPENS THE FIRST TIME. Centred is right for a dialog and wrong for a panel that
     reads BESIDE the thing it describes: the liquidation summary opened over the middle of the
     chart it is summarising. `side: 'right'` puts it against the right edge, clear of the price
     axis. A saved geometry still wins - where somebody put a window is a decision. */
  const rightX = Math.round(innerWidth - w - 76);
  const g = clamp({
    x: saved ? saved.x : (opts.side === 'right' ? rightX : Math.round((innerWidth - w) / 2)),
    y: saved ? saved.y : (opts.side === 'right' ? 96 : Math.round((innerHeight - h) / 2.4)),
    w,
    h,
  });

  const node = el('div', 'win');
  let dim = null;
  if (isSheet()) {
    /* Geometry belongs to the stylesheet on a phone; only stacking order is set here. A sheet
       also dims what it covers - stacked navigation, not tiled windows - and tapping the dim is
       the same gesture as swiping the sheet away everywhere else on the platform. */
    node.classList.add('sheet');
    dim = el('div', 'sheet-dim');
    dim.style.zIndex = ++zTop;
    dim.addEventListener('click', () => closeWindow(id));
    document.body.appendChild(dim);
    node.style.zIndex = ++zTop;
  } else {
    node.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;z-index:${++zTop}`;
  }

  /* A BARE sheet owns its own header - the search-first picker paints its search pill where
     the title bar would sit, so a win-head would be a second header above it. */
  if (opts.bare) node.classList.add('win-bare');
  /* An extra class for windows that carry their own face (the feedback window's native skin). */
  if (opts.cls) node.classList.add(opts.cls);

  const head = el('div', 'win-head');
  const titleEl = el('span', 'win-title', title);
  const controls = el('span', 'win-controls');

  // top right: collapse, maximise, close - drawn glyphs that CHANGE with their state, because a
  // button that acts but never looks different reads as broken (the "minimize icon bug").
  const bMin = el('button', 'win-btn');
  bMin.appendChild(lucide('minus', 13));
  bMin.title = 'Collapse';
  const bMax = el('button', 'win-btn');
  bMax.appendChild(lucide('maximize', 12));
  bMax.title = 'Maximise';
  const bClose = el('button', 'win-btn win-close');
  bClose.appendChild(lucide('x', 13));
  bClose.title = 'Close';
  bClose.addEventListener('pointerdown', () => pulse());
  controls.append(bMin, bMax, bClose);
  head.append(titleEl, controls);

  const bodyWrap = el('div', 'win-body');
  const footWrap = el('div', 'win-foot');
  node.append(head, bodyWrap, footWrap);
  if (resizable) node.appendChild(el('div', 'win-grip'));

  function place() {
    node.style.left = g.x + 'px';
    node.style.top = g.y + 'px';
    node.style.width = g.w + 'px';
    if (!collapsed) node.style.height = g.h + 'px';
  }

  /* ---- collapse / maximise ---- */
  let collapsed = false;
  let restore = null;

  bMin.addEventListener('click', (e) => {
    e.stopPropagation();
    collapsed = !collapsed;
    node.classList.toggle('collapsed', collapsed);
    node.style.height = collapsed ? TITLE_H + 'px' : g.h + 'px';
    /* The glyph answers the state: minus means collapsible, chevron means hidden body. */
    bMin.replaceChildren(lucide(collapsed ? 'chevronUp' : 'minus', 13));
    bMin.title = collapsed ? 'Restore' : 'Collapse';
  });

  bMax.addEventListener('click', (e) => {
    e.stopPropagation();
    if (restore) {
      Object.assign(g, restore);
      restore = null;
      node.classList.remove('maximised');
    } else {
      restore = { ...g };
      Object.assign(g, { x: 4, y: 4, w: innerWidth - 8, h: innerHeight - 8 });
      node.classList.add('maximised');
    }
    bMax.replaceChildren(lucide(restore ? 'minimize' : 'maximize', 12));
    bMax.title = restore ? 'Restore' : 'Maximise';
    place();
    saveGeo(id, g);
  });

  bClose.addEventListener('click', (e) => {
    e.stopPropagation();
    closeWindow(id);
  });

  /* ---- drag by title bar, resize by edges ----
   * Pointer capture keeps the gesture alive when the cursor outruns the window, which is what makes
   * dragging feel solid rather than slippery. */
  let drag = null;

  const hitEdge = (e) => {
    if (!resizable || collapsed) return '';
    const r = node.getBoundingClientRect();
    let s = '';
    if (e.clientY >= r.bottom - EDGE) s += 's';
    else if (e.clientY <= r.top + EDGE) s += 'n';
    if (e.clientX >= r.right - EDGE) s += 'e';
    else if (e.clientX <= r.left + EDGE) s += 'w';
    return s;
  };

  node.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.px;
      const dy = e.clientY - drag.py;
      const s = drag.g0;

      if (drag.mode === 'move') {
        g.x = s.x + dx;
        g.y = s.y + dy;
      } else {
        if (drag.mode.includes('e')) g.w = s.w + dx;
        if (drag.mode.includes('s')) g.h = s.h + dy;
        if (drag.mode.includes('w')) {
          // west and north drags move the origin too, so the opposite edge stays put
          g.w = s.w - dx;
          g.x = s.x + dx;
          if (g.w < MIN_W) g.x = s.x + (s.w - MIN_W);
        }
        if (drag.mode.includes('n')) {
          g.h = s.h - dy;
          g.y = s.y + dy;
          if (g.h < MIN_H) g.y = s.y + (s.h - MIN_H);
        }
      }
      clamp(g);
      place();
      return;
    }
    const s = hitEdge(e);
    node.style.cursor = s ? `${s}-resize` : '';
  });

  node.addEventListener('pointerdown', (e) => {
    focusWindow(id);
    if (e.button !== 0) return;
    if (e.target.closest('.win-btn')) return;
    if (node.classList.contains('sheet')) return;  // sheets neither drag nor resize

    const edge = hitEdge(e);
    const onTitle = e.target.closest('.win-head');
    const onGrip = e.target.closest('.win-grip');
    if (!edge && !onTitle && !onGrip) return; // clicks inside the body do their own thing

    e.preventDefault();
    drag = { mode: onGrip ? 'se' : edge || 'move', px: e.clientX, py: e.clientY, g0: { ...g } };
    node.setPointerCapture(e.pointerId);
    node.classList.add('dragging');
  });

  const endDrag = (e) => {
    if (!drag) return;
    drag = null;
    node.classList.remove('dragging');
    try {
      node.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    saveGeo(id, g);
  };
  node.addEventListener('pointerup', endDrag);
  node.addEventListener('pointercancel', endDrag);

  /* Double-clicking the title bar maximises, as every window manager does. */
  head.addEventListener('dblclick', () => bMax.click());

  const rec = {
    node,
    onClose,
    setTitle(t) {
      titleEl.textContent = t;
    },
    setBody(b, f) {
      bodyWrap.innerHTML = '';
      if (b) bodyWrap.appendChild(b);
      footWrap.innerHTML = '';
      if (f) footWrap.appendChild(f);
      footWrap.hidden = !f;
    },
    close: () => closeWindow(id),
    dim,
  };
  rec.setBody(body, foot);

  open.set(id, rec);
  document.body.appendChild(node);
  focusWindow(id);

  /* GROW TO THE CONTENT, when the caller asks for it and nobody has placed this window yet.
   *
   * Some bodies have a height that cannot be written down in the call: a reference card's is
   * whatever the column count the width allowed, and the labels that wrapped inside it, came out
   * to. Guessing produces one of the two failures - a window with a scrollbar, or a window with a
   * band of empty panel under the last row - and which one you get depends on the screen.
   *
   * So it is laid out, measured, and given the height it actually needs, up to the room there is.
   * Only on a fresh window: a saved geometry is somebody's decision about where this window goes,
   * and content does not get to overrule that. */
  if (opts.fit && !saved && !isSheet()) {
    /* TWO MEASUREMENTS, because neither one alone can say both things.
       scrollHeight only reports a body that is too SMALL - it reads exactly full when the content
       is short - so it finds the scrollbar and never finds the band of empty panel under the last
       row. The card's own box finds that, and comes out a few pixels under the truth because the
       last group's margin sits outside it. So: the content's box sets the first height, and
       scrollHeight corrects it. Two passes settle it; the third only ever confirms. */
    const kid = bodyWrap.firstElementChild;
    for (let pass = 0; pass < 3; pass++) {
      const over = pass === 0 && kid
        ? Math.round(kid.getBoundingClientRect().height) - bodyWrap.clientHeight
        : bodyWrap.scrollHeight - bodyWrap.clientHeight;
      if (over === 0) break;
      const want = { ...g, h: g.h + over };
      /* Recentred on the axis it moved along, so growing does not push the footer off the bottom
         of a screen the window was centred on. */
      want.y = opts.side === 'right' ? g.y : Math.round((innerHeight - want.h) / 2.4);
      Object.assign(g, clamp(want));
      place();
    }
  }
  return rec;
}

/* IMPORTING THIS MODULE MUST NOT REQUIRE A BROWSER.
 *
 * Half the gates in this repo import a UI module in node to interrogate it - the settings tree,
 * the cluster renderer, the control audit - and they reach modules like this one transitively,
 * through whatever a panel happens to import. A listener registered at module scope throws
 * `addEventListener is not defined` on the way in, and the failure surfaces as a stack trace in a
 * check that has nothing to do with windows: today it took verify:clusters down when a ladder
 * picked up a menu import three files away.
 *
 * So the module-scope wiring asks whether it is in a document first. In a browser nothing
 * changes; outside one the module simply loads without its listeners, which is exactly what a
 * headless caller wants. */
const onWindow = (type, fn) => {
  if (typeof addEventListener === 'function') addEventListener(type, fn);
};

/* A viewport shrink must not strand a window off-screen. */
onWindow('resize', () => {
  for (const [id, rec] of open) {
    const r = rec.node.getBoundingClientRect();
    const g = clamp({ x: r.left, y: r.top, w: r.width, h: r.height });
    rec.node.style.left = g.x + 'px';
    rec.node.style.top = g.y + 'px';
    rec.node.style.width = g.w + 'px';
    saveGeo(id, g);
  }
});

/* Escape closes the focused window only, never the whole stack. */
onWindow('keydown', (e) => {
  if (e.key !== 'Escape' || !open.size) return;
  let top = null;
  for (const [id, rec] of open) {
    if (!top || +rec.node.style.zIndex > +open.get(top).node.style.zIndex) top = id;
  }
  if (top) closeWindow(top);
});
