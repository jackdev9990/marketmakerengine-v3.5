/* The window shell: menu bar, a resizable grid of chart panels, and the status bar.
 *
 * Each panel is a separate document in an iframe running the whole chart application. That is a
 * deliberate architectural choice, not a shortcut:
 *
 *   - A second chart has to be genuinely independent - its own instrument, timeframe, tick,
 *     indicator set, live connection and settings view. Sharing one JavaScript context between
 *     panels would mean threading a panel id through every piece of state the chart owns.
 *   - The chart addresses its DOM by id. Two charts in one document would fight over the same
 *     ids, so isolation has to happen somewhere; a separate document gives it for free and
 *     correctly, rather than by prefixing several hundred lookups.
 *   - A panel that throws cannot take the other panels down with it.
 *
 * The cost is one module graph per panel, which for the handful of charts anyone actually watches
 * at once is far cheaper than the canvas and bar data they each hold anyway.
 *
 * The shell talks to panels over postMessage: panels report focus, title and health upward, the
 * shell sends menu actions downward to whichever panel is focused.
 */

import { renderStatus, renderStatusBar } from './lib/chrome.js';
import { installTips } from './lib/tip.js';
import { openWorkspaces } from './lib/workspaces.js';
import { openShortcuts } from './lib/shortcuts.js';
import { openFeedback } from './lib/feedback.js';
import { showMenuAt, closeMenus } from './lib/menu.js';
import { SESSIONS } from './lib/settings.js';
import { ZONES } from './lib/timefmt.js';
import { recenterWindows } from './lib/window.js';
import { askText } from './lib/ask.js';
import { lucide } from './lib/icons.js';
import { loadSettings, v as settingV } from './lib/settings.js';
import { applyAppearance, applyChromeTheme } from './lib/appearance.js';
import {
  panes as treePanes, findPane, geometry as treeGeometry, setDivider, fromRows, sanitize,
  splitAt as treeSplitAt, splitRoot as treeSplitRoot, removePane as treeRemovePane,
  movePane as treeMovePane, moveToEdge as treeMoveToEdge,
} from './lib/split-tree.js';

/* The shell is a SEPARATE DOCUMENT from the panels it hosts, so it does not inherit their theme -
 * it has to read the same stored settings and apply them itself. Without this the menu bar and
 * status bar stayed at the stylesheet's dark defaults while the charts inside them went light: a
 * dark frame around a white chart, which is the first thing anyone notices and the last thing
 * anyone would call intentional. */
try {
  const shellSettings = loadSettings();
  applyAppearance(settingV(shellSettings, 'appearance.theme'), shellSettings);
  applyChromeTheme(settingV(shellSettings, 'appearance.chromeTheme'));
} catch { /* the stylesheet defaults still render a usable shell */ }

/* A panel changing the theme has to move the frame with it, or the two disagree until reload.
 *
 * AND EVERY OTHER PANEL, which is what was missing. Each panel is its own document with its own
 * copy of the settings, read once at boot, so a theme picked in the chart pane dressed the chart
 * pane and the frame around it and left the feed beside it black. The owner asked whether the news
 * feed needed a theme setting of its own; it does not - it needed to be told. A theme is the
 * workspace's, the way it is in every terminal that has panels.
 *
 * The sender is skipped because it has already applied it, and the message carries no payload:
 * every document re-reads the same stored settings, which is the pattern the shell was already
 * using and leaves one source of truth rather than a value copied between frames. */
addEventListener('message', (e) => {
  if (e.data?.t !== 'theme') return;
  try {
    const s2 = loadSettings();
    applyAppearance(settingV(s2, 'appearance.theme'), s2);
    applyChromeTheme(settingV(s2, 'appearance.chromeTheme'));
  } catch { /* leave the frame as it is */ }
  const from = e.data.panel;
  for (const [pid, f] of frames) {
    if (pid === from) continue;
    f.contentWindow?.postMessage({ t: 'theme' }, '*');
  }
});

const LS_KEY = 'orderflow.layout.v1';
const LS_BACKUP = 'orderflow.workspace.backup.v1';
const MIN_PANE = 180;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* THE LAYOUT IS A TREE OF SPLITS - the shape lives in web/lib/split-tree.js, which holds the
 * arithmetic with no DOM in it. A node is either a PANE - { size, id, src } - or a SPLIT -
 * { size, axis, kids }, axis 'x' side by side and 'y' stacked. This file is the half that
 * turns that tree into elements and back.
 */
function defaultLayout() {
  return { root: { size: 1, id: 'p1', src: {} } };
}

/** Every pane in the layout, left to right and top to bottom. */
const panes = () => treePanes(layout.root);
const firstPane = () => panes()[0];

function loadLayout() {
  const direct = (() => {
    try {
      const v = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      /* Rebuilt from what is actually on disk rather than trusted: a stored tree with no panes in
         it, or with a size that is not a number, opens a window with nothing in it. */
      if (v && v.root) {
        const root = sanitize(v.root);
        if (root) return { root };
      }
      // the rows-of-columns layouts everybody already has on disk
      if (v && Array.isArray(v.rows) && v.rows.length) {
        const root = sanitize(fromRows(v));
        if (root) return { root };
      }
    } catch {
      /* fall through to the backup */
    }
    return null;
  })();
  if (direct) return direct;
  /* THE DESK GETS ONE UNDO (owner: "when I restarted it didn't save any progress, now it's the
     default template"). The live key losing a fight with a crash, a wipe or a half-write used to
     mean the whole desk - every panel, every tab - came back as the factory page. The backup is
     written beside every save, so a live key that will not read restores the last saved desk
     complete with its tabs, and says so in the console. */
  try {
    const b = JSON.parse(localStorage.getItem(LS_BACKUP) || 'null');
    const v = b && typeof b.layout === 'string' ? JSON.parse(b.layout) : (b && b.layout) || null;
    if (v && v.root) {
      const root = sanitize(v.root);
      if (root) {
        if (b.tabs && typeof b.tabs === 'object') {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith('orderflow.tabs.v2')) localStorage.removeItem(k);
          }
          for (const [k, val] of Object.entries(b.tabs)) localStorage.setItem(k, val);
        }
        console.warn('[shell] orderflow.layout.v1 was missing or unreadable - restored the last saved workspace from its backup');
        return { root };
      }
    }
  } catch { /* a backup that will not read is no worse than no backup */ }
  return defaultLayout();
}

function saveLayout(l) {
  try {
    const s = JSON.stringify(l);
    localStorage.setItem(LS_KEY, s);
    /* The undo copy, written beside every save - see loadLayout. The tabs travel with it: a desk
       is the shape AND the strips, and a backup that lost the strips would restore a shape of
       empty panels. */
    const tabs = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('orderflow.tabs.v2')) tabs[k] = localStorage.getItem(k);
    }
    localStorage.setItem(LS_BACKUP, JSON.stringify({ at: Date.now(), layout: s, tabs }));
  } catch {
    /* private mode: the layout lasts the session */
  }
}

let layout = loadLayout();
let focused = null;
const frames = new Map(); // panel id -> iframe

/* Ids are never handed out twice in a session, not even after the pane that held one is closed:
   a reused id wakes up wearing the old panel's stored tabs. The set also covers panes that a
   command has built but not yet put in the tree - the four-up preset builds up to three at once,
   and reading only the live tree gave every one of them the same name. */
let seq = 0;
const usedIds = new Set(panes().map((p) => p.id));
const newId = () => {
  let id;
  do { id = `p${++seq}`; } while (usedIds.has(id));
  usedIds.add(id);
  return id;
};

const panelSrc = (pane) => {
  const q = new URLSearchParams({ panel: pane.id });
  for (const [k, v] of Object.entries(pane.src || {})) if (v != null) q.set(k, v);
  /* A VIEW cell - the liquidation feed, the map, a wallet - is a chart frame told to open on
     that view with the chart chrome stripped. One frame per cell keeps every view its own
     instance, which is what "three liquidation feeds at the same time" needs. */
  if (pane.src && pane.src.view) q.set('bare', '1');
  return `/chart.html?${q}`;
};

/* ------------------------------------------------------------------ render */

const grid = () => document.getElementById('grid');

/* THE CELLS ARE KEPT AND NEVER RE-PARENTED. See the memo on render(). */
const cellEls = new Map();   // pane id -> its .sh-cell, the element that holds the iframe
let divEls = [];             // the dividers, in the order geometry() reports them

/** What this pane IS, in words - the frame's accessible name. */
const paneLabel = (pane) => {
  const v = pane.src && pane.src.view;
  if (!v) return 'Chart panel';
  const w = WIDGETS.find((x) => (x.match ? x.match(v) : x.id === v));
  return `${w ? w.title : 'View'} panel`;
};

/** Build a cell and its frame. Called once per pane, ever - after that the cell is reused. */
function makeCell(pane) {
  const cell = el('div', 'sh-cell');
  cell.dataset.id = pane.id;

  let frame = frames.get(pane.id);
  if (!frame) {
    frame = document.createElement('iframe');
    frame.className = 'sh-frame';
    frame.src = panelSrc(pane);
    /* The frame's accessible name, which is a NAME rather than an internal id: `chart p2` was
       showing to people, because a title is also what the product's own tooltip reads. */
    frame.title = paneLabel(pane);
    frames.set(pane.id, frame);
  }
  cell.appendChild(frame);

  /* No per-cell name/close strip: "you should only be able to close them by the top tab
     thing." A panel closes when its last tab closes (the chart asks the shell), or from the
     panel's File menu. */
  /* A VIEW cell boots bare - no tab strip - so the shell gives it the one control it
     lacks: a quiet close in its corner, shown under the pointer. */
  if (pane.src && pane.src.view) {
    /* The HANDLE it also lacks is not here: it is the view's own header, which starts the same
       drag a tab does from inside the panel (see armPanelHandle in lib/newtab.js). A floating grip
       in this corner sat on top of whatever the view keeps at the right of its header - the
       feed's size filter, in the first cell anyone tries it on. */
    const vx = el('button', 'sh-viewx', '×');
    vx.title = 'Close';
    vx.addEventListener('click', (e) => { e.stopPropagation(); removePane(pane.id); });
    cell.appendChild(vx);
  }
  cell.addEventListener('pointerdown', () => setFocus(pane.id), true);
  return cell;
}

/*
 * ONE HOST, ABSOLUTELY POSITIONED CELLS - SO NOTHING IS EVER RE-PARENTED.
 *
 * Detaching an iframe and putting it back RELOADS it, in every browser, even when it is the same
 * node going back into the same place: the panel's bars, its live tape, its scroll position and
 * its zoom all go with it. The previous engine nested the cells inside row elements and
 * reconciled them, which made the ordinary splits free but could not help any edit that moved a
 * pane between rows - the four-up preset reloaded up to four panels, and a tree has far more such
 * shapes than rows-of-columns ever did.
 *
 * So the cells are all direct children of the grid, placed by percentage inset, and the tree only
 * decides the numbers. A pane's element is created once and stays exactly where it is for the
 * rest of its life; splitting, resizing, rearranging and closing all come down to writing four
 * lengths. Every operation now costs the panes it genuinely creates and nothing else, which is
 * what tools/verify-grid.mjs measures.
 *
 * The gap between panes is the grid's own background showing through: each cell gives up half of
 * --split on every edge it shares with a neighbour, and none on an edge of the window.
 */

const pct = (v) => `${(v * 100).toFixed(4)}%`;
const splitPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--split')) || 4;

const geometry = () => treeGeometry(layout.root);

function paintCells(geo) {
  const g = splitPx() / 2;
  const edge = (v, internal) => (internal ? `calc(${pct(v)} + ${g}px)` : pct(v));
  for (const c of geo.cells) {
    const cell = cellEls.get(c.pane.id);
    if (!cell) continue;
    cell.style.left = edge(c.x, c.x > 0.001);
    cell.style.top = edge(c.y, c.y > 0.001);
    cell.style.right = edge(1 - c.x - c.w, c.x + c.w < 0.999);
    cell.style.bottom = edge(1 - c.y - c.h, c.y + c.h < 0.999);
  }
}

/** Place one divider over its boundary. The visible line is --split wide; the grab area is wider,
    the same trick a native splitter uses. */
function placeDiv(node, d) {
  const half = splitPx() / 2 + 3;
  if (d.axis === 'x') {
    node.style.left = `calc(${pct(d.pos)} - ${half}px)`;
    node.style.width = `${half * 2}px`;
    node.style.top = pct(d.crossStart);
    node.style.height = pct(d.crossSpan);
  } else {
    node.style.top = `calc(${pct(d.pos)} - ${half}px)`;
    node.style.height = `${half * 2}px`;
    node.style.left = pct(d.crossStart);
    node.style.width = pct(d.crossSpan);
  }
  node._g = d;
}

function paintDivs(geo) {
  if (divEls.length !== geo.divs.length) return;
  geo.divs.forEach((d, i) => placeDiv(divEls[i], d));
}

function render() {
  const host = grid();
  const keep = new Set();
  for (const pane of panes()) {
    keep.add(pane.id);
    let cell = cellEls.get(pane.id);
    if (!cell) {
      cell = makeCell(pane);
      cellEls.set(pane.id, cell);
      host.appendChild(cell);        // once, and never moved again
    }
    cell.classList.toggle('focused', pane.id === focused);
  }

  const geo = geometry();
  paintCells(geo);
  /* Dividers are rebuilt on every structural change and that is nearly free - they are empty divs
     whose handler closes over nothing but the element itself, and each one is handed the split it
     sits in fresh on every paint. */
  for (const d of divEls) d.remove();
  divEls = geo.divs.map((d) => {
    const node = divider(d.axis);
    host.appendChild(node);
    placeDiv(node, d);
    return node;
  });

  // drop frames whose panes are gone, or their connections keep running invisibly
  for (const [id, f] of frames) {
    if (!keep.has(id)) {
      f.remove();
      frames.delete(id);
    }
  }
  for (const id of [...cellEls.keys()]) {
    if (!keep.has(id)) {
      cellEls.get(id).remove();
      cellEls.delete(id);
    }
  }
  /* The panel count, pushed to every chart: a chart whose LAST tab closes asks to close its
     panel when it is one of several, and falls back to the fresh page when it is alone. */
  const panels = keep.size;
  for (const f of frames.values()) {
    const send = () => f.contentWindow?.postMessage({ t: 'layout', panels }, '*');
    send();
    /* ONE pending listener per frame, not one per render. `once` clears it when the frame loads,
       but a frame that never loads again kept every closure it was ever handed - and the day it
       did load, it got the same message a dozen times. */
    if (f._layoutOnLoad) f.removeEventListener('load', f._layoutOnLoad);
    f._layoutOnLoad = send;
    f.addEventListener('load', send, { once: true });
  }

  if (!focused || !keep.has(focused)) setFocus([...keep][0] || null);
}

/** A draggable divider. `axis` is the axis of the split it divides: 'x' is a vertical line. */
function divider(axis) {
  const d = el('div', axis === 'x' ? 'sh-div-col' : 'sh-div-row');
  d.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    d.setPointerCapture(e.pointerId);
    const host = grid();
    const rect = host.getBoundingClientRect();

    /* Pointer events are disabled on the frames for the duration of the drag. Without that the
     * iframe swallows the pointer the moment the cursor crosses it and the divider sticks. */
    host.classList.add('dragging');

    const move = (ev) => {
      const g = d._g;
      if (!g) return;
      const horiz = g.axis === 'x';
      const spanPx = (horiz ? rect.width : rect.height) * g.span;
      const startPx = horiz ? rect.left + rect.width * g.start : rect.top + rect.height * g.start;
      /* MIN_PANE is a floor, not a promise: on a pair too small to give both panes their minimum,
         half each is the best answer available and freezing the divider is the worst. */
      const min = Math.min(0.45, MIN_PANE / spanPx);
      setDivider(g, Math.max(min, Math.min(1 - min, ((horiz ? ev.clientX : ev.clientY) - startPx) / spanPx)));
      applySizes();
    };

    const up = (ev) => {
      d.releasePointerCapture(ev.pointerId);
      d.removeEventListener('pointermove', move);
      d.removeEventListener('pointerup', up);
      host.classList.remove('dragging');
      saveLayout(layout);
    };
    d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up);
  });
  /* Double-click evens the pair out, the way a native splitter does. Dragging a divider back to
     the middle by eye is a fiddle, and "make these two the same size" is the only exact request
     anyone has of a divider. It touches the pair and nothing else, so a nested column can be
     evened without disturbing the pane beside it. */
  d.addEventListener('dblclick', (e) => {
    e.preventDefault();
    if (!d._g) return;
    setDivider(d._g, 0.5);
    applySizes();
    saveLayout(layout);
  });
  return d;
}

/** Resize without re-rendering, so the iframes are never touched mid-drag. */
function applySizes() {
  const geo = geometry();
  paintCells(geo);
  paintDivs(geo);
}

/* The grid is placed in percentages, so a window resize needs no JavaScript at all - but the
   half-gap insets are pixels and the divider hit areas are pixels, so both want a repaint once
   the window has settled. It never touches a frame. */
addEventListener('resize', applySizes);

/* ------------------------------------------------------------------ panes */

function paneById(id) {
  return findPane(layout.root, id);
}

export function setFocus(id) {
  focused = id;
  for (const [pid, f] of frames) {
    f.contentWindow?.postMessage({ t: pid === id ? 'focus' : 'blur' }, '*');
  }
  [...document.querySelectorAll('.sh-cell')].forEach((c) => {
    c.classList.toggle('focused', c.dataset.id === id);
  });
  syncStatusbar();
}

/**
 * Split the focused pane.
 *
 * A CHART inherits its instrument, so the new panel opens somewhere useful - the common reason to
 * split one is to see the same market on another timeframe.
 *
 * A VIEW does not. Splitting the news feed and being handed a second identical news feed is not a
 * thing anybody wants, and it was what "I want the news on the left and the right side blank" ran
 * into: the menu item existed, did exactly what it said, and cloned. The new half opens undecided
 * instead, on the view chooser - blank, and one click from being anything.
 */
function splitPane(dir, opts = {}) {
  const found = paneById(focused);
  if (!found) return;
  const src = found.pane.src || {};
  const side = dir === 'right' ? 'right' : dir === 'left' ? 'left' : 'bottom';
  /* A view splits into a BLANK half - whether it is a view cell (src.view) or an ordinary panel
     whose active tab happens to be a view (viewTab, which only the panel can know). */
  const showingView = !!src.view || !!opts.viewTab;
  splitAt(focused, side, showingView ? { fresh: 1 } : { ...src });
}

/**
 * Split AT a pane, in any of four directions, opening `src`. This is the drop target's half of
 * dragging a tab out of a chart, and the menu's own Split entries come through it too, so the two
 * doors agree.
 *
 * Left and right want an x-split, top and bottom a y-split. If the pane's parent already runs on
 * that axis the newcomer is spliced in beside it; if it does not, the pane is REPLACED by a split
 * holding the two of them. The pane object survives either way - it is moved down a level, not
 * rebuilt - and since its cell never moves in the DOM, its chart does not reload.
 *
 * This is the whole difference from the old engine: "split THIS cell downwards" is a statement the
 * layout can now make, instead of a full-width row across everything.
 */
function splitAt(paneId, dir, src) {
  if (!paneById(paneId)) return;
  const id = newId();
  layout.root = treeSplitAt(layout.root, paneId, dir, { size: 0.5, id, src });
  saveLayout(layout);
  render();
  setFocus(id);
}

/**
 * Split the WHOLE GRID - the drop zones along its outer edge.
 *
 * This is the one that makes "the chart tall down the right side" a single drag rather than a
 * puzzle: dropping on the edge wraps everything already on screen and puts the newcomer beside
 * it, full height. Splitting a CELL can only ever divide that cell, so with a feed across the top
 * there was no gesture at all that produced a full-height column.
 */
function splitRoot(dir, src) {
  const id = newId();
  layout.root = treeSplitRoot(layout.root, dir, { size: 0.5, id, src });
  saveLayout(layout);
  render();
  setFocus(id);
}

/**
 * MOVING a pane that is already open, which is the other half of the drag system: dropping the
 * only tab of a panel, or the grip on a view cell, rearranges the grid instead of opening a
 * second copy of anything. It costs NOTHING - no frame is created, none is destroyed, and since
 * the cells are placed absolutely, the one that moved is not even re-parented - so a feed that
 * has been collecting all afternoon keeps every row it has collected.
 */
function movePaneTo(id, targetId, zone) {
  if (id === targetId) return;
  layout.root = treeMovePane(layout.root, id, targetId, zone);
  saveLayout(layout);
  render();
  setFocus(id);
}

/**
 * The one-pane case of an edge drop: give the chart the side it was dropped on and open a fresh
 * panel beside it.
 *
 * Nothing is moved and nothing reloads - the existing pane keeps its node, its id and its frame,
 * so the chart on it does not blink and a feed that has been collecting all afternoon keeps every
 * row. Only the tree above it changes, from a single pane to a pair.
 */
function splitLonePane(dir) {
  const only = panes()[0];
  if (!only) return;
  const id = newId();
  /* `fresh` so the new half opens on the view chooser rather than on a chart.
   *
   * This function's own comment already promised "a fresh panel opens beside it on the view-choice
   * page" and it did not: a pane with no src loads chart.html with no parameters, and that falls
   * back to BTCUSD on Bybit. So dragging the news feed to the left edge gave you a feed and a
   * bitcoin chart you never asked for. The owner's words for what he wanted on the other side were
   * "just dark, black, nothing" - and the chooser is that, plus a way to decide.
   *
   * Only here. Splitting a pane that already has a neighbour inherits the instrument on purpose,
   * so the new panel opens somewhere useful; that case is not undecided, this one is. */
  const fresh = { size: 0.5, id, src: { fresh: 1 } };
  const axis = dir === 'left' || dir === 'right' ? 'x' : 'y';
  const mine = { ...only, size: 0.5 };
  const kids = dir === 'left' || dir === 'top' ? [mine, fresh] : [fresh, mine];
  layout.root = { size: 1, axis, kids };
  saveLayout(layout);
  render();
  setFocus(only.id);
}

/**
 * A tab dropped on a side of the pane it is already in means SPLIT THAT PANE.
 *
 * The hint promised it and the drop did nothing. Dragging the only tab of a panel onto the left
 * quarter of that same panel drew the half-width hint - the drawn promise of a split - and then
 * ran "move this pane next to itself", which returns on `id === targetId`. Nothing moved, twice a
 * second, which is what "I can't split the screen" looks like from the outside.
 *
 * The outer 28px band DID split, so whether the gesture worked came down to two pixels of aim on
 * an invisible boundary. Inside its own pane the only sane reading of a direction is the one the
 * hint drew: this side is mine, open something beside it.
 *
 * Which side is which: the pane keeps the side it was dropped on, so the newcomer takes the
 * opposite one - the same rule splitLonePane states by building its pair in order.
 */
function splitOwnPane(paneId, dir) {
  if (!paneById(paneId)) return;
  const id = newId();
  const away = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[dir];
  if (!away) return;
  layout.root = treeSplitAt(layout.root, paneId, away, { size: 0.5, id, src: { fresh: 1 } });
  saveLayout(layout);
  render();
  setFocus(paneId);
}

function movePaneToEdge(id, dir) {
  layout.root = treeMoveToEdge(layout.root, id, dir);
  saveLayout(layout);
  render();
  setFocus(id);
}

/**
 * The four-chart terminal in one click. Every EXISTING pane keeps its chart and its frame - the
 * pane objects are re-hung in the new tree rather than rebuilt, and cells never move in the DOM -
 * so the preset now costs only the seats it has to create. More than four panes is not a preset's
 * business: the menu entry builds the shape people ask for by name.
 */
function gridPreset() {
  const seed = paneById(focused)?.pane.src || firstPane()?.src || {};
  const four = panes().slice(0, 4);
  while (four.length < 4) four.push({ size: 1, id: newId(), src: { ...seed } });
  for (const p of four) p.size = 0.5;
  layout = { root: { size: 1, axis: 'y', kids: [
    { size: 0.5, axis: 'x', kids: [four[0], four[1]] },
    { size: 0.5, axis: 'x', kids: [four[2], four[3]] },
  ] } };
  saveLayout(layout);
  render();
}

function removePane(id) {
  const found = paneById(id);
  if (!found) return;

  /* CLOSING THE LAST PANE EMPTIES IT RATHER THAN REFUSING.
   *
   * This used to return silently when there was one pane left, on the reasoning that the shell
   * must never be empty - which is true, and was the wrong conclusion. The x is still DRAWN on
   * that pane and still says Close, so the control existed, was titled, and did nothing: "won't
   * let me click close icon in top right corner when I have single news feed tab open". A button
   * that is drawn and inert is worse than one that is absent, because the reader concludes the
   * application is broken rather than that the action is unavailable.
   *
   * So the last pane loses its VIEW instead of losing itself. The panel stays - the shell is never
   * empty, which is what the old rule was protecting - and comes back on the view chooser, which
   * is what "close this" means when there is nothing behind it. It is the same answer app.js
   * already gives for the last TAB in a strip, so the two doors agree.
   *
   * Its stored tabs go with it, or the pane would be handed the chooser and immediately restore
   * the view that was just closed. */
  if (panes().length === 1) {
    found.pane.src = { fresh: 1 };
    try { localStorage.removeItem(`orderflow.tabs.v2.${id}`); } catch { /* private mode */ }
    saveLayout(layout);
    /* AND THE FRAME IS RE-POINTED BY HAND, which render() deliberately will not do: a cell's src
       is read once when the cell is created, and that is the whole reason rearranging the grid
       does not reload anybody's chart. Closing a view is the one case where the reload IS the
       point - without this the layout said `fresh` while the panel went on showing the feed that
       had just been closed. */
    const f = frames.get(id);
    if (f) f.src = panelSrc(found.pane);
    render();
    return;
  }
  // the panel's own tab strip goes with it, or a reused id would wake up wearing old tabs
  if (id !== 'p1') { try { localStorage.removeItem(`orderflow.tabs.v2.${id}`); } catch { /* private mode */ } }
  layout.root = treeRemovePane(layout.root, id);
  saveLayout(layout);
  render();
}

/* ------------------------------------------------ the decision tab's clean bottom */

/* THE NEW-TAB PAGE HIDES THE STATUS BAR (21z.51, owner: on a new tab "as clean as possible").
 *
 * The bar speaks for the focused CHART - connection, the day's numbers, the profile layer
 * toggles - and the page a fresh tab opens on has no chart. What stood under the chooser was
 * the PREVIOUS chart's readouts: the panel posts status only while it has something to say, so
 * the bar went stale rather than empty - "Connected", the TPO toggles, the clock, Send feedback
 * and the build id, all describing a chart that is no longer on screen.
 *
 * The shell reads the one fact it needs straight off the focused frame (same origin): the frame
 * wears `view-page` AND the page carries no `.panel-head` - which is what separates the chooser
 * and its instrument step from a real view like the news feed, whose own header stands on that
 * class and which keeps the bar's clock and connection. Polled rather than messaged, because
 * the page changes through half a dozen step functions and a poll cannot miss a transition. */
let sbGone = null;
function syncStatusbar() {
  let gone = false;
  try {
    const doc = frames.get(focused)?.contentDocument;
    gone = !!(doc && doc.body && doc.body.classList.contains('view-page')
      && !doc.querySelector('.newtab .panel-head'));
  } catch { /* a frame that will not say keeps the bar */ }
  if (gone === sbGone) return;
  sbGone = gone;
  document.querySelector('.statusbar')?.classList.toggle('gone', gone);
}
setInterval(syncStatusbar, 400);

/* ------------------------------------------------------------- messaging */

addEventListener('message', (e) => {
  const m = e.data;
  if (!m || typeof m !== 'object' || !m.t) return;
  const id = m.panel;

  if (m.t === 'focus-request' && id) {
    setFocus(id);
    return;
  }
  /* THE CELL IS NO LONGER A VIEW. A bare view cell that has been handed a tab is a panel with a
     strip, so it stops being one in the layout too - otherwise a reload reopens it bare, with a
     second tab in it that the strip is hidden from. The frame is not touched: `src` is only read
     when a cell is created. */
  if (m.t === 'unbare' && id) {
    const found = paneById(id);
    if (found && found.pane.src && found.pane.src.view) {
      const { view, ...rest } = found.pane.src;
      found.pane.src = rest;
      cellEls.get(id)?.querySelector('.sh-viewx')?.remove();
      saveLayout(layout);
    }
    return;
  }
  /* A chart that just booted asks how many panels there are - the broadcast at render time
     can land before its listener exists. */
  if (m.t === 'layout-request' && id) {
    const panels = panes().length;
    frames.get(id)?.contentWindow?.postMessage({ t: 'layout', panels }, '*');
    return;
  }
  /* A panel asking for a LAYOUT change: split, grid, close. The panel's menu is the only door -
     the shell has no menu bar of its own any more - and the sender becomes focused first, so
     "split right" splits the pane whose menu was opened. */
  if (m.t === 'shell-action' && typeof m.name === 'string') {
    if (id) setFocus(id);
    shellApi.action(m.name, { viewTab: !!m.viewTab });
    return;
  }
  if (m.t === 'title' && id) {
    const f = paneById(id);
    if (f) {
      f.pane.title = m.text;
      /* A VIEW cell keeps its identity: the frame's title report carries the chart's src,
         and taking it would turn the feed back into a chart on the next render or reload. */
      if (!(f.pane.src && f.pane.src.view)) f.pane.src = m.src || f.pane.src;
      saveLayout(layout);
      const cell = document.querySelector(`.sh-cell[data-id="${id}"] .sh-name`);
      if (cell) cell.textContent = m.text;
    }
    return;
  }
  // health readouts belong to whichever panel is focused; the others are not what is being read
  if (m.t === 'stats' && id === focused) {
    renderStatus({ fps: m.fps, bars: m.bars, lat: m.lat }, { venues: () => m.venues || [] });
    return;
  }
  if (m.t === 'status' && id === focused) renderStatusBar(m.fields || {});
});

/* -------------------------------------------------------------- update beacon */

/* A trading tab stays open for days; every deploy today was followed by "I still see the old
 * thing". The server hands out one id per process boot, and a change in it means the build under
 * this tab moved on: show a quiet pill, let the person reload when THEY are ready - never
 * auto-reload someone mid-read. Checked on refocus (the exact moment staleness bites) and on a
 * slow interval; both checks are try/catch because a beacon must never take anything down. */
{
  let bootSeen = null;
  let pill = null;
  const chip = document.getElementById('sbBuild');
  const ago = (iso) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
    if (!Number.isFinite(m)) return '';
    if (m < 60) return `${m} min ago`;
    if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
    return `${Math.round(m / 1440)} days ago`;
  };
  const check = async () => {
    try {
      const r = await fetch('/api/version');
      if (!r.ok) return;
      const { boot, build, builtAt } = await r.json();
      /* The corner stamp, the reference exchanges' own grammar: the short id visible, the
         deploy time on hover. It doubles as the human face of the update beacon. */
      if (chip && build) {
        chip.hidden = false;
        chip.textContent = build;
        chip.title = builtAt ? `Built ${ago(builtAt)}` : 'Development build';
      }
      if (!boot) return;
      if (bootSeen == null) { bootSeen = boot; return; }
      if (boot !== bootSeen && !pill) {
        /* The update CARD, not a capsule: a pill that says "reload" is a cookie banner. Title,
           the one-line reason, and two verbs - reload now, or later, and later is respected:
           the card only ever shows once per build. */
        pill = el('div', 'up-card');
        const title = el('div', 'up-card-title', 'Site updated');
        const bodyEl = el('div', 'up-card-body', 'A new build shipped behind this tab. Reload to move onto it.');
        const actions = el('div', 'up-card-actions');
        const later = el('button', 'ctl', 'Later');
        later.type = 'button';
        later.addEventListener('click', () => pill.remove());
        const reload = el('button', 'btn primary', 'Reload now');
        reload.type = 'button';
        reload.addEventListener('click', () => location.reload());
        actions.appendChild(later);
        actions.appendChild(reload);
        pill.appendChild(title);
        pill.appendChild(bodyEl);
        pill.appendChild(actions);
        document.body.appendChild(pill);
      }
    } catch { /* offline or mid-deploy: try again next round */ }
  };
  check();
  setInterval(check, 5 * 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
}

/* ------------------------------------------------- dragging a tab out of a chart */

/* While a tab is being carried, the frames give up the pointer (the same trick the dividers
 * use) so the drag events fall through to the cells; a translucent zone shows which edge the
 * drop would split. The zones are the pane's four edge bands - the middle is dead ground,
 * because a drop with no direction has no meaning here. */
const TAB_MIME = 'application/x-lc-tab';
let dropHint = null;

function clearDrop() {
  grid().classList.remove('tabdrag');
  if (dropHint) { dropHint.remove(); dropHint = null; }
}

/* A drop target may not read the payload during dragover - only its types - so the panel says up
   front whether what is in the air is a TAB or a whole PANEL. It decides whether the centre of a
   cell is a target at all: a tab can be handed to a panel, a panel cannot. */
let dragWhole = false;
let dragFrom = null;
/* The carried tab's own strip height, reported at dragstart (21z.32): the strip is a drop
   target now, and its band has to be the strip's measured height, not a guess. */
let dragStripH = 28;
addEventListener('message', (e) => {
  if (e.data?.t === 'tab-drag') {
    dragWhole = !!e.data.whole;
    dragFrom = e.data.panel ?? null;
    dragStripH = Math.max(20, Math.min(64, Number(e.data.stripH) || 28));
    grid().classList.add('tabdrag');
  } else if (e.data?.t === 'tab-drag-end') {
    dragWhole = false;
    dragFrom = null;
    clearDrop();
  }
});

/* THE OUTER EDGE OF THE GRID IS ITS OWN DROP TARGET, and it is the zone that answers "I want the
 * chart tall down the right side". Every other zone splits a CELL, and splitting a cell can only
 * ever divide that cell - with a feed running across the top there was no drop anywhere on screen
 * that produced a full-height column. A drop within EDGE pixels of the window's border splits the
 * whole layout instead: the newcomer takes that entire side, and everything already open keeps
 * the rest, in the arrangement it already had. */
const EDGE = 28;

/** The cell under a point, by geometry rather than by hit testing. The pointer during a drag can
    be over a divider or over a frame that took the event, and both sit above the cell. */
function cellAt(x, y) {
  for (const cell of cellEls.values()) {
    const r = cell.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return cell;
  }
  return null;
}

/* THE MIDDLE IS A TARGET NOW. It used to be dead ground - "a drop with no direction has no
   meaning here" - which was true while the only thing a drop could do was split. Handing the tab
   to the panel under it is the other thing, and it is the only way two panels ever become one
   again: without it a split was a one-way door. */
function zoneAt(cell, x, y) {
  const r = cell.getBoundingClientRect();
  const fx = (x - r.left) / r.width;
  const fy = (y - r.top) / r.height;
  /* THE STRIP IS A TARGET (21z.32, owner: dragging a tab "only can make a half window with it
     ... doesnt go back into its place"). The panel's own tab bar - its top band, at the height
     the panel reported - takes a tab back: same panel puts it away, another panel's strip moves
     it there. A whole-panel drag keeps the old top split. */
  if (!dragWhole && y - r.top <= dragStripH) return 'strip';
  if (fx < 0.25) return 'left';
  if (fx > 0.75) return 'right';
  if (fy < 0.3) return 'top';
  if (fy > 0.7) return 'bottom';
  return dragWhole ? null : 'center';
}

/** Which border of the grid the pointer is hugging, if any. */
function edgeAt(x, y) {
  const r = grid().getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
  const near = { left: x - r.left, right: r.right - x, top: y - r.top, bottom: r.bottom - y };
  const side = Object.keys(near).reduce((a, b) => (near[b] < near[a] ? b : a));
  return near[side] <= EDGE ? side : null;
}

/** The part of `r` a drop in `zone` would become - the hint IS the result, at half scale. The
    centre takes the whole pane, because that is what "this tab joins that panel" looks like. */
const halfOf = (r, zone) => ({
  left:   { left: r.left, top: r.top, width: r.width / 2, height: r.height },
  right:  { left: r.left + r.width / 2, top: r.top, width: r.width / 2, height: r.height },
  top:    { left: r.left, top: r.top, width: r.width, height: r.height / 2 },
  bottom: { left: r.left, top: r.top + r.height / 2, width: r.width, height: r.height / 2 },
  center: { left: r.left, top: r.top, width: r.width, height: r.height },
  strip:  { left: r.left, top: r.top, width: r.width, height: dragStripH },
}[zone]);

addEventListener('dragover', (e) => {
  if (![...e.dataTransfer.types].includes(TAB_MIME)) return;
  /* THE STRIP WINS FIRST (21z.32). The strip band is the grid's top 28 pixels too, and the edge
     split used to swallow every strip drop - which is the whole bug: a tab dragged anywhere near
     the top always came out a half window. A point over a strip is a strip drop, full stop. */
  let cell = cellAt(e.clientX, e.clientY);
  if (!dragWhole && cell) {
    const r = cell.getBoundingClientRect();
    if (e.clientY - r.top <= dragStripH) {
      e.preventDefault();
      /* 21z.39: A HOVER OVER ITS OWN STRIP IS A REORDER, NOT A DESTINATION. The pointer is
         forwarded to the source panel, which splices its strip live and animates the part -
         the tabs themselves are the feedback, so the translucent band that used to sit here
         is gone. Another panel's strip keeps the band: that drop is still a handoff. */
      if (cell.dataset.id === dragFrom) {
        e.dataTransfer.dropEffect = 'copy';   /* the source keeps the tab; it only moved slot */
        if (dropHint) { dropHint.remove(); dropHint = null; }
        globalThis.__tabHoverPost = (globalThis.__tabHoverPost || 0) + 1;   /* probe hook */
        frames.get(dragFrom)?.contentWindow?.postMessage(
          { t: 'tab-hover', x: e.clientX - r.left }, '*');
        return;
      }
      e.dataTransfer.dropEffect = 'move';
      if (!dropHint) { dropHint = el('div', 'sh-drop'); document.body.appendChild(dropHint); }
      const half = halfOf(r, 'strip');
      Object.assign(dropHint.style, {
        left: half.left + 'px', top: half.top + 'px',
        width: half.width + 'px', height: half.height + 'px',
      });
      dropHint.classList.remove('edge');
      dropHint.dataset.zone = 'strip';
      dropHint.dataset.cell = cell.dataset.id;
      return;
    }
  }
  const edge = edgeAt(e.clientX, e.clientY);
  cell = edge ? null : cellAt(e.clientX, e.clientY);
  let zone = edge ? `edge:${edge}` : (cell && zoneAt(cell, e.clientX, e.clientY));
  /* A tab dropped into the middle of the panel it CAME FROM has nowhere to go, and the drop must
     be refused rather than accepted and ignored: an accepted drop tells the source its tab moved
     house, and the source would close a tab that went nowhere. */
  if (zone === 'center' && cell && cell.dataset.id === dragFrom) zone = null;
  if (!zone) { if (dropHint) { dropHint.remove(); dropHint = null; } return; }
  e.preventDefault(); // this IS a drop target
  /* Dropping a tab on its OWN strip is a put-back, not a move-out (21z.32): 'copy' tells the
     source panel's dragend to keep the tab - it releases only on 'move' - so the tab is still
     here when the panel answers the strip drop. No cross-document ordering to race. */
  e.dataTransfer.dropEffect = zone === 'strip' && cell.dataset.id === dragFrom ? 'copy' : 'move';
  const r = (edge ? grid() : cell).getBoundingClientRect();
  if (!dropHint) { dropHint = el('div', 'sh-drop'); document.body.appendChild(dropHint); }
  const half = halfOf(r, edge || zone);
  Object.assign(dropHint.style, {
    left: half.left + 'px', top: half.top + 'px',
    width: half.width + 'px', height: half.height + 'px',
  });
  /* The edge hint says it is a different kind of drop: it takes the whole side, so it is drawn
     against the window rather than against a pane. */
  dropHint.classList.toggle('edge', !!edge);
  dropHint.dataset.zone = zone;
  dropHint.dataset.cell = edge ? '' : cell.dataset.id;
});

addEventListener('drop', (e) => {
  if (![...e.dataTransfer.types].includes(TAB_MIME)) return;
  e.preventDefault();
  const raw = e.dataTransfer.getData(TAB_MIME);
  const target = dropHint && dropHint.dataset.cell;
  const zone = dropHint && dropHint.dataset.zone;
  clearDrop();
  if (!raw || !zone) return;
  let m;
  try { m = JSON.parse(raw); } catch { return; }
  if (!m || !m.src) return;
  /* THE STRIP (21z.32): the tab went home. Its OWN strip puts it away at the slot under the
     pointer - the panel reorders, nothing else changes. Another panel's strip is the centre
     handoff aimed at the strip: the tab moves there and lands in that strip. */
  if (zone === 'strip') {
    const win = frames.get(target)?.contentWindow;
    if (!win) return;
    if (target === m.panel) {
      const cellEl = cellAt(e.clientX, e.clientY);
      win.postMessage({ t: 'tab-return', index: m.index, x: e.clientX - (cellEl ? cellEl.getBoundingClientRect().left : 0) }, '*');
      setFocus(target);
    } else {
      win.postMessage({ t: 'take-tab', src: m.src }, '*');
      setFocus(target);
      if (m.panel != null) {
        if (m.single) removePane(m.panel);
        else frames.get(m.panel)?.contentWindow?.postMessage({ t: 'tab-taken', index: m.index }, '*');
      }
    }
    return;
  }
  /* WHEN THE DRAG IS THE PANEL, IT MOVES rather than being reopened: the pane node is carried
     across the tree and its frame is left alone. That is a tab which was its panel's only one
     (`single`), the strip's own background (`whole`), or a bare view dragged by its header. It
     used to open a new panel at the destination and close the old one, which reloaded the chart
     every time somebody rearranged the grid. */
  const moving = m.panel != null && (m.single || m.whole) ? m.panel : null;
  /* THE CENTRE: the panel under the pointer takes the tab. The grid does not change shape at all -
     one panel gains a tab and, if that tab was the last one where it came from, the pane it left
     goes. A drop onto the panel it came from is not a move and does nothing. */
  if (zone === 'center') {
    if (!target || target === m.panel) return;
    frames.get(target)?.contentWindow?.postMessage({ t: 'take-tab', src: m.src }, '*');
    setFocus(target);
    if (m.panel != null) {
      if (m.single) removePane(m.panel);
      else frames.get(m.panel)?.contentWindow?.postMessage({ t: 'tab-taken', index: m.index }, '*');
    }
    return;
  }
  if (zone.startsWith('edge:')) {
    /* MOVING THE ONLY PANE TO AN EDGE IS A NO-OP, and it read as the drag being broken.
     *
     * A lone tab in a lone panel counts as `single`, so the drop asked the grid to move that pane
     * to the left - and with nothing to move it PAST, the pane came back full width and the
     * screen looked untouched. "There's no way for me to make it half screen... I should be able
     * to move it to the left side even though I don't have two charts or more."
     *
     * With one pane on screen there is nothing to rearrange, so an edge drop means SPLIT: the
     * chart takes the side it was dropped on and a fresh panel opens beside it on the view-choice
     * page. That is what dragging a tab to the edge does with two panes already, and it is what
     * it should have done with one. */
    if (moving && panes().length > 1) movePaneToEdge(moving, zone.slice(5));
    else if (moving) splitLonePane(zone.slice(5));
    else splitRoot(zone.slice(5), m.src);
  } else if (target) {
    /* Onto its OWN pane, off centre: the drop is a split, not a move to where it already is. */
    if (moving && target === moving && zone !== 'center') splitOwnPane(target, zone);
    else if (moving) movePaneTo(moving, target, zone);
    else splitAt(target, zone, m.src);
  } else return;
  /* The move half, without exception: "it shouldn't clone when I drag it - only when I
     right-click and pick Clone." A tab out of a strip of several hands itself over and the
     source strip drops it. */
  if (m.panel != null && !moving) {
    frames.get(m.panel)?.contentWindow?.postMessage({ t: 'tab-taken', index: m.index }, '*');
  }
});

addEventListener('dragleave', (e) => {
  // leaving the window entirely: the hint has nothing to point at
  if (!e.relatedTarget && dropHint) { dropHint.remove(); dropHint = null; }
});

/* The reverse problem: a context menu open INSIDE a panel does not see a click on the shell's
 * menu bar or status bar, so it hung there until the chart itself was clicked. Any pointer landing
 * on the shell's own surface tells every panel to drop its menus. */
addEventListener('pointerdown', () => {
  for (const f of frames.values()) f.contentWindow?.postMessage({ t: 'dismiss' }, '*');
}, true);
/* And the mirror: a click INTO a panel closes any chip dropdown open in the shell. */
addEventListener('message', (e) => {
  if (e.data?.t === 'focus-request') closeMenus();
});

function sendToFocused(name) {
  const f = frames.get(focused);
  if (f) f.contentWindow?.postMessage({ t: 'action', name }, '*');
}

/* ---------------------------------------------------------------- menus */

/* Panel management belongs to the shell; everything else is forwarded to the focused chart.
   The shell no longer renders a menu bar, so it keeps no MENUS table - the PANEL's File menu
   carries the layout entries and routes them up as shell-action messages. */

/* ------------------------------------------------------------ add widget
 * The reference dashboard's door onto the grid: a right-hand drawer of cards, each a title
 * and a small skeleton of what it looks like, "Added" on the ones already in the layout.
 * Choosing one puts it in a new cell beside the focused pane; the layout is saved as it
 * changes, which is the promise the drawer states. */
const WIDGETS = [
  { id: 'chart', section: 'Charts', title: 'Chart', desc: 'Footprint / candles on any instrument',
    src: () => ({ ...(paneById(focused)?.pane.src || {}) }), skel: 'chart' },
  /* MARKET PROFILE, which is a chart and not a view - the same cell as the one above wearing the
     reference's TPO chart type. It inherits the focused pane's instrument for the same reason the
     book does: somebody placing a profile beside a chart wants that chart's profile. */
  { id: 'tpo', section: 'Charts', title: 'Market Profile', desc: 'TPO by session, on the chart',
    src: () => {
      const from = paneById(focused)?.pane.src || {};
      return {
        symbol: from.view ? null : from.symbol,
        venue: from.view ? null : from.venue,
        market: from.view ? null : from.market,
        tf: '30m',
        tpoMode: '1',
      };
    },
    skel: 'chart' },
  /* One name and one skeleton for one instrument. It said "Liquidations Map" while every other
     surface said Liquidation Map, and it drew a bars skeleton for a cell that now opens on a
     document - a title, three cards and a table of levels. A skeleton that does not mirror what
     arrives is a layout shift with extra steps. */
  { id: 'liqmap', section: 'Charts', title: 'Liquidation Map', desc: 'Hyperliquid liquidation levels',
    src: () => ({ view: 'liqmap' }), skel: 'table' },
  { id: 'flows', section: 'Feed', title: 'Liquidation Feed', desc: 'Live liquidations and large closes',
    src: () => ({ view: 'flows' }), skel: 'rows' },
  /* The book is the one widget that is PER INSTRUMENT, so it opens on whatever the focused panel
     is looking at rather than sending a fresh cell to the instrument picker. Somebody placing a
     book beside a chart wants that chart's book; if they wanted another one they can change it in
     the cell, and if the focused panel is itself a view there is nothing to inherit and the cell
     asks. */
  { id: 'book', section: 'Order flow', title: 'Order Book', desc: 'The resting ladder and the tape',
    src: () => {
      const from = paneById(focused)?.pane.src || {};
      return {
        view: 'book',
        symbol: from.view ? null : from.symbol,
        venue: from.view ? null : from.venue,
        market: from.view ? null : from.market,
      };
    },
    skel: 'book' },
  /* THE WIRE. Two cards rather than one, because "news" and "crypto news" are different widgets
     to the person placing them: a crypto desk wants a cell that is only ever crypto, and the
     category rides in the view string so the cell reopens on it after a reload. The other three
     categories are one click away inside the view; three more cards here would be a drawer that
     lists filters instead of widgets. */
  { id: 'news', section: 'Feed', title: 'News', desc: 'Wires, squawk accounts and the markets they move',
    src: () => ({ view: 'news' }), skel: 'news' },
  { id: 'news:crypto', section: 'Feed', title: 'Crypto News', desc: 'The same wire, crypto only',
    src: () => ({ view: 'news:crypto' }), skel: 'news' },
  { id: 'watchlist', section: 'Tools', title: 'Watchlist', desc: 'Prices for the instruments you follow',
    src: () => ({ view: 'watchlist' }), skel: 'watch' },
  { id: 'wallet', section: 'Tools', title: 'Wallet Tracker', desc: 'The whole account: seven tables and the tiles',
    src: () => null, skel: 'table', ask: true, room: '' },
  /* THE LIST, not one account. The wallet widget above asks for an address because it is about
     one; this one is about all of them, so it asks for nothing and shows what is already
     tracked. */
  { id: 'wallets', section: 'Tools', title: 'Tracked Wallets', desc: 'Every account you follow, priced',
    src: () => ({ view: 'wallet:' }), skel: 'table', match: (v) => v === 'wallet:' },
  /* THE ACCOUNT, ONE TABLE PER CELL. The tracker page answers "show me everything about this
     address"; a cell answers something narrower - "did money move", "what is resting" - and that
     is a question someone wants beside a chart rather than two clicks into a page. Every one of
     these is the SAME view opened on one room with the tiles and the segmented bar put away, so
     there is no second positions table to drift from the first. */
  { id: 'positions', section: 'Portfolio', title: 'Positions', desc: 'Open perp positions and their PnL',
    src: () => null, skel: 'table', ask: true, room: 'positions' },
  { id: 'balances', section: 'Portfolio', title: 'Balances', desc: 'Perp margin, spot holdings, vault equity',
    src: () => null, skel: 'table', ask: true, room: 'balances' },
  { id: 'openorders', section: 'Portfolio', title: 'Open Orders', desc: 'Resting limit and trigger orders',
    src: () => null, skel: 'rows', ask: true, room: 'orders' },
  { id: 'twaps', section: 'Portfolio', title: 'TWAP', desc: 'Running and finished TWAP orders',
    src: () => null, skel: 'rows', ask: true, room: 'twaps' },
  { id: 'fills', section: 'Portfolio', title: 'Fills', desc: 'Recent executions and closed PnL',
    src: () => null, skel: 'rows', ask: true, room: 'fills' },
  { id: 'history', section: 'Portfolio', title: 'History', desc: 'Orders that filled, cancelled or triggered',
    src: () => null, skel: 'table', ask: true, room: 'history' },
  { id: 'transfers', section: 'Portfolio', title: 'Transfers', desc: 'Deposits, withdrawals and account moves',
    src: () => null, skel: 'rows', ask: true, room: 'transfers' },
];
let drawer = null;
function closeDrawer() {
  if (drawer) { drawer.remove(); drawer = null; }
}
function widgetCount(id) {
  let n = 0;
  const w = WIDGETS.find((x) => x.id === id);
  for (const c of panes()) {
    const v = (c.src && c.src.view) || '';
    /* A wallet widget is identified by its ROOM, not by the address in the middle of the string -
       every one of them starts with "wallet:", so matching the prefix marked all seven Added the
       moment any one of them was placed. */
    /* A widget that knows its own view string says so: the room test below reads the third
       segment of `wallet:<address>:<room>`, which the address-less board does not have. */
    const hit = id === 'chart' ? !v
      : w && w.match ? w.match(v)
        : w && w.room !== undefined ? (v.startsWith('wallet:') && v !== 'wallet:' && (v.split(':')[2] || '') === w.room)
          : v === id;
    if (hit) n++;
  }
  return n;
}
/* A PREVIEW THAT SAYS WHICH WIDGET IT IS.
 *
 * Four of these were the same stack of grey bars, so the book, the feed, the watchlist and the
 * wallet all previewed identically - a picture that distinguishes nothing is decoration, and a
 * decorative placeholder is exactly the generated-dashboard tell this panel is meant to avoid.
 * The book gets a two-sided ladder because that is what a book looks like from across a room,
 * and the watchlist gets a name-and-number row because that is what a watchlist looks like. */
const SKEL_ROWS = { chart: 6, bars: 6, rows: 5, table: 4, book: 5, watch: 4, news: 3 };

function skeleton(kind) {
  const k = el('div', `aw-skel aw-skel-${kind}`);
  const n = SKEL_ROWS[kind] ?? 5;
  for (let i = 0; i < n; i++) {
    const row = el('i');
    /* The two-part kinds build a row out of parts rather than being one bar, so the shape can
       carry a left side and a right side. */
    if (kind === 'book' || kind === 'watch' || kind === 'news') {
      row.appendChild(el('u'));
      row.appendChild(el('s'));
    }
    k.appendChild(row);
  }
  return k;
}
function openAddWidget() {
  if (drawer) { closeDrawer(); return; }
  drawer = el('aside', 'aw');
  const head = el('div', 'aw-head');
  head.appendChild(el('h2', 'aw-title', 'Add Widget'));
  const x = el('button', 'aw-x', '×');
  x.addEventListener('click', closeDrawer);
  head.appendChild(x);
  drawer.appendChild(head);
  drawer.appendChild(el('p', 'aw-sub', 'Pick a widget to place it beside the focused panel. Changes are saved automatically.'));
  const cats = el('div', 'aw-cats');
  /* The field wears the magnifier rather than sitting beside one. A search input whose only
     signal is the word "Search" in placeholder grey is the shape every generated dashboard
     uses; the glyph inside the box is what the reference does and what every tool people
     already know does. */
  const searchWrap = el('div', 'aw-searchwrap');
  searchWrap.appendChild(lucide('search', 12));
  const search = el('input', 'aw-search');
  search.type = 'text';
  search.placeholder = 'Search';
  search.setAttribute('aria-label', 'Search widgets');
  searchWrap.appendChild(search);
  let cat = 'ALL';
  let q = '';
  const body = el('div', 'aw-body');
  const paint = () => {
    cats.innerHTML = '';
    for (const c of ['ALL', 'CHARTS', 'ORDER FLOW', 'FEED', 'PORTFOLIO', 'TOOLS']) {
      const b = el('button', 'aw-cat' + (cat === c ? ' on' : ''), c);
      b.addEventListener('click', () => { cat = c; paint(); });
      cats.appendChild(b);
    }
    body.innerHTML = '';
    const sections = [...new Set(WIDGETS.map((w) => w.section))];
    for (const sec of sections) {
      const items = WIDGETS.filter((w) => w.section === sec
        && (cat === 'ALL' || w.section.toUpperCase() === cat)
        && (!q || w.title.toLowerCase().includes(q) || w.desc.toLowerCase().includes(q)));
      if (!items.length) continue;
      body.appendChild(el('div', 'aw-section', sec));
      const grid = el('div', 'aw-grid');
      for (const w of items) {
        const card = el('button', 'aw-card');
        const n = widgetCount(w.id);
        const top = el('div', 'aw-cardhead');
        top.appendChild(el('span', 'aw-cardtitle', w.title));
        if (n) top.appendChild(el('span', 'aw-added', 'Added'));
        card.append(top, skeleton(w.skel), el('span', 'aw-desc', w.desc));
        card.addEventListener('click', async () => {
          let src = w.src();
          if (w.ask) {
            const addr = await askText('Track a wallet', 'Address (0x…)', '');
            if (!addr || !/^0x[0-9a-fA-F]{6,}$/.test(addr.trim())) return;
            src = { view: `wallet:${addr.trim()}${w.room ? `:${w.room}` : ''}` };
          }
          if (!src) return;
          splitAt(focused || firstPane().id, 'right', src);
          paint();
        });
        grid.appendChild(card);
      }
      body.appendChild(grid);
    }
  };
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); paint(); });
  /* THE SEARCH GETS ITS OWN ROW, because the categories cannot give up any.
   *
   * The reference puts both on one line and has eight hundred pixels to do it in. This is a
   * three-hundred-and-something drawer, and sharing the line meant the category strip was
   * clipped mid-word - "ALL CHARTS OF" - which is worse than either arrangement. A row that
   * cannot fit is not a layout decision, it is a bug wearing one. */
  const tools = el('div', 'aw-tools');
  tools.append(cats);
  const searchRow = el('div', 'aw-searchrow');
  searchRow.appendChild(searchWrap);
  drawer.append(tools, searchRow, body);
  paint();
  document.body.appendChild(drawer);
}

const shellApi = {
  get: () => false,
  toggle: () => {},
  venues: () => [],
  openSettings: (g) => sendToFocused(`settings:${g}`),
  /* `opts` carries what only the PANEL can know about itself - today, whether the tab it is
     showing is a view. See the note in splitPane. */
  action(name, opts = {}) {
    if (name === 'splitRight') splitPane('right', opts);
    else if (name === 'splitLeft') splitPane('left', opts);
    else if (name === 'splitDown') splitPane('down', opts);
    else if (name === 'grid2x2') gridPreset();
    else if (name === 'closePanel') removePane(focused);
    else if (name === 'addWidget') openAddWidget();
    else if (name === 'workspaces') openWorkspaces();
    else if (name === 'shortcuts') openShortcuts();
    else if (name === 'feedback') openFeedback(feedbackContext);
    else if (name === 'recenterWindows') {
      if (!recenterWindows()) alert('No windows are open.');
    } else sendToFocused(name);
  },
};

/* The ticket carries what the focused panel is showing, which is nearly always what the report
 * is about. */
const feedbackContext = () => {
  const f = paneById(focused);
  return f?.pane?.title ? { panel: f.pane.title } : {};
};
const sbFeedback = document.getElementById('sbFeedback');
sbFeedback?.prepend(lucide('chat', 13));
sbFeedback?.addEventListener('click', () => openFeedback(feedbackContext));

/* ------------------------------------------------------- status bar controls
 *
 * The readouts act, as the reference's do. Session and Chart Timezone open dropdowns ABOVE the
 * bar; the tick/bar chip opens Select Period; the day's numbers open the settings of the thing
 * they measure. A pick is sent to the FOCUSED panel, which owns the settings tree - the shell
 * only reads the current value to place the check mark. */
const chipMenu = (btn, entries, onPick) => {
  const r = btn.getBoundingClientRect();
  // showMenuAt clamps to the viewport, so anchoring at the chip's top lands the menu above the bar
  showMenuAt({ x: r.left, y: r.top - 8 }, entries, onPick);
};
const currentSetting = (path) => {
  try { return settingV(loadSettings(), path); } catch { return null; }
};
const sendSet = (path, value) => {
  const f = frames.get(focused);
  if (f) f.contentWindow?.postMessage({ t: 'set', path, value }, '*');
};
const wireChip = (id, fn) => document.getElementById(id)?.addEventListener('click', (e) => {
  e.stopPropagation();
  fn(e.currentTarget);
});
wireChip('sbSession', (btn) => {
  const cur = currentSetting('data.session');
  chipMenu(btn, Object.keys(SESSIONS).map((name) => ({ label: name, action: name, checked: name === cur })),
    (name) => sendSet('data.session', name));
});
const zoneMenu = (btn) => {
  const cur = currentSetting('data.chartTimezone');
  chipMenu(btn, ZONES.map((z) => ({ label: z, action: z, checked: z === cur })),
    (z) => sendSet('data.chartTimezone', z));
};
wireChip('sbTz', zoneMenu);
wireChip('sbTick', () => sendToFocused('period'));
/* The layer toggles. The shell reads the CURRENT value out of the same stored tree the chip was
   drawn from and sends the opposite, which is the pattern every other chip here uses - the panel
   owns the settings and the shell only ever asks it to change one. */
const wireLayer = (id, path) => wireChip(id, () => sendSet(path, !currentSetting(path)));
wireLayer('sbSingle', 'tpoSingle.show');
wireLayer('sbIb', 'tpoIb.show');
wireLayer('sbVp', 'tpoVp.show');
wireChip('sbVolume', () => sendToFocused('settings:dbars'));
wireChip('sbTrades', () => sendToFocused('settings:fpbs'));

render();
setFocus(firstPane().id);

/* Ctrl-P re-centres windows from the shell as well as from a panel, since the shell is where the
 * pointer usually is when a window has gone missing. */
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    recenterWindows();
  }
});

installTips(document);
