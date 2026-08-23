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

/* A panel changing the theme has to move the frame with it, or the two disagree until reload. */
addEventListener('message', (e) => {
  if (e.data?.t !== 'theme') return;
  try {
    const s2 = loadSettings();
    applyAppearance(settingV(s2, 'appearance.theme'), s2);
    applyChromeTheme(settingV(s2, 'appearance.chromeTheme'));
  } catch { /* leave the frame as it is */ }
});

const LS_KEY = 'orderflow.layout.v1';
const MIN_PANE = 180;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Layout is rows of columns. Two levels is enough for every screen anyone actually builds - a
 * stack, a side-by-side, or a 2x2 - and a general split tree costs a lot of code to express
 * arrangements nobody asks for. */
function defaultLayout() {
  return { rows: [{ size: 1, cols: [{ size: 1, id: 'p1', src: {} }] }] };
}

function loadLayout() {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (v && Array.isArray(v.rows) && v.rows.length) return v;
  } catch {
    /* fall through to the default */
  }
  return defaultLayout();
}

function saveLayout(l) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(l));
  } catch {
    /* private mode: the layout lasts the session */
  }
}

let layout = loadLayout();
let focused = null;
const frames = new Map(); // panel id -> iframe

let seq = 0;
const newId = () => {
  seq++;
  let id = `p${seq}`;
  const taken = new Set();
  for (const r of layout.rows) for (const c of r.cols) taken.add(c.id);
  while (taken.has(id)) id = `p${++seq}`;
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

/* THE CELLS AND ROWS ARE KEPT, not rebuilt. See the memo on render().  */
const cellEls = new Map();   // pane id -> its .sh-cell, the element that holds the iframe
/* ROWS ARE KEYED BY THE ROW OBJECT, not by its position in the list, and the difference is a
   reload. Keyed by index, splitting upwards handed row 0's element to the NEW row - because the
   new one is spliced in at index 0 - and pushed the existing pane into a freshly built row, which
   re-parents its iframe and throws the panel away. A row keeps its element wherever it moves.
   Weak so a row dropped from the layout takes its entry with it. */
const rowEls = new WeakMap();

/** Build a cell and its frame. Called once per pane, ever - after that the cell is reused. */
function makeCell(pane) {
  const cell = el('div', 'sh-cell');
  cell.dataset.id = pane.id;

  let frame = frames.get(pane.id);
  if (!frame) {
    frame = document.createElement('iframe');
    frame.className = 'sh-frame';
    frame.src = panelSrc(pane);
    frame.title = `chart ${pane.id}`;
    frames.set(pane.id, frame);
  }
  cell.appendChild(frame);

  /* No per-cell name/close strip: "you should only be able to close them by the top tab
     thing." A panel closes when its last tab closes (the chart asks the shell), or from the
     panel's File menu. */
  /* A VIEW cell boots bare - no tab strip - so the shell gives it the one control it
     lacks: a quiet close in its corner, shown under the pointer. */
  if (pane.src && pane.src.view) {
    const vx = el('button', 'sh-viewx', '×');
    vx.title = 'Close';
    vx.addEventListener('click', (e) => { e.stopPropagation(); removePane(pane.id); });
    cell.appendChild(vx);
  }
  cell.addEventListener('pointerdown', () => setFocus(pane.id), true);
  return cell;
}

/** Take this render's dividers out, so the reconcile below sees only cells (or only rows). */
function stripDividers(parent) {
  for (const d of [...parent.children]) {
    if (d.classList.contains('sh-div-col') || d.classList.contains('sh-div-row')) d.remove();
  }
}

/**
 * Make `want` the children of `parent`, in order, MOVING AS LITTLE AS POSSIBLE.
 *
 * The whole point is the nodes that are already in the right place: walking the existing
 * children alongside the wanted ones and only calling insertBefore where they disagree means a
 * cell that did not move is never touched, and an iframe that is never touched never reloads.
 * Anything left over at the end is no longer wanted and goes.
 */
function place(parent, want) {
  let node = parent.firstElementChild;
  for (const w of want) {
    if (node === w) { node = node.nextElementSibling; continue; }
    parent.insertBefore(w, node);
  }
  while (node) {
    const next = node.nextElementSibling;
    node.remove();
    node = next;
  }
}

/*
 * RENDER RECONCILES THE GRID; IT DOES NOT REBUILD IT.
 *
 * This began with `host.innerHTML = ''` and then re-appended the frames, under a comment saying
 * the iframes are reused so that a chart is not thrown away every time the layout changes. The
 * comment was the intention and the code was the opposite of it: detaching an iframe and putting
 * it back RELOADS it, in every browser, even when it is the same node going into the same place.
 *
 * So every split reloaded every panel that was already open - its bars, its live tape, its scroll
 * position and its zoom, all of it - and the cost was measured rather than argued: splitting one
 * pane in two loaded two documents where it should load one. It also broke the drag: the shell
 * posts `tab-taken` to the source panel right after building the new cell, and that message
 * arrived at a document which was reloading and had not registered its listener yet, so a tab
 * dragged into a split stayed behind and the view ended up open twice.
 *
 * Reconciling fixes both, because the ordinary cases do not move anything. A left or right split
 * inserts one cell into a row whose other cells keep their positions. A top or bottom split
 * inserts a whole new row, and inserting a new node does not move its siblings. Closing a pane
 * removes one cell. In each of those the surviving frames are never re-parented and never reload.
 *
 * WHAT STILL RELOADS, honestly: the four-up preset rearranges panes ACROSS rows, so the ones that
 * genuinely change row are moved and do reload. That is one command rather than every split, and
 * removing it for good means never re-parenting at all - absolute-positioning the cells inside one
 * host - which is a different layout engine from this one.
 *
 * Dividers are rebuilt every time and that is nearly free: they are empty divs, and their handlers
 * close over a row and column index that changes with the shape. They have to come OUT before the
 * cells are reconciled, though, and that is not a tidiness point - a divider left sitting between
 * two cells is a child that the wanted list does not contain, so the walk below finds the wrong
 * node in its way and moves a cell to get past it. That cost a reload on every split-down and
 * every close until it was measured.
 */
function render() {
  const host = grid();
  const keep = new Set();
  host.style.gridTemplateRows = layout.rows.map((r) => `${r.size}fr`).join(' var(--split) ');

  const wantRows = layout.rows.map((row, ri) => {
    let rowEl = rowEls.get(row);
    if (!rowEl) {
      rowEl = el('div', 'sh-row');
      rowEls.set(row, rowEl);
    }
    rowEl.style.gridTemplateColumns = row.cols.map((c) => `${c.size}fr`).join(' var(--split) ');
    stripDividers(rowEl);

    const wantCells = row.cols.map((pane) => {
      let cell = cellEls.get(pane.id);
      if (!cell) {
        cell = makeCell(pane);
        cellEls.set(pane.id, cell);
      }
      keep.add(pane.id);
      cell.classList.toggle('focused', pane.id === focused);
      return cell;
    });
    place(rowEl, wantCells);
    /* Backwards, so each divider is inserted before a cell whose position is already settled. */
    for (let ci = row.cols.length - 2; ci >= 0; ci--) {
      rowEl.insertBefore(divider('col', ri, ci), wantCells[ci + 1]);
    }
    return rowEl;
  });

  stripDividers(host);
  place(host, wantRows);
  for (let ri = layout.rows.length - 2; ri >= 0; ri--) {
    host.insertBefore(divider('row', ri, -1), wantRows[ri + 1]);
  }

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
    f.addEventListener('load', send, { once: true });
  }

  /* The per-panel name strip only earns its row of pixels once there is more than one panel; a
   * label reading "chart" above a single chart is noise. */

  if (!focused || !keep.has(focused)) setFocus([...keep][0] || null);
}

/** A draggable divider. `kind` is 'row' (horizontal) or 'col' (vertical within a row). */
function divider(kind, ri, ci) {
  const d = el('div', kind === 'row' ? 'sh-div-row' : 'sh-div-col');
  d.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    d.setPointerCapture(e.pointerId);
    const host = grid();
    const rect = host.getBoundingClientRect();

    /* Pointer events are disabled on the frames for the duration of the drag. Without that the
     * iframe swallows the pointer the moment the cursor crosses it and the divider sticks. */
    host.classList.add('dragging');

    const move = (ev) => {
      if (kind === 'row') {
        const a = layout.rows[ri];
        const b = layout.rows[ri + 1];
        const total = a.size + b.size;
        const span = rect.height;
        const rowTop = rect.top + rowOffset(ri) * span;
        const frac = Math.max(MIN_PANE / span, Math.min(1 - MIN_PANE / span,
          (ev.clientY - rowTop) / (span * (total / totalSize()))));
        a.size = total * frac;
        b.size = total * (1 - frac);
      } else {
        const row = layout.rows[ri];
        const a = row.cols[ci];
        const b = row.cols[ci + 1];
        const total = a.size + b.size;
        const cells = [...d.parentElement.querySelectorAll('.sh-cell')];
        const left = cells[ci].getBoundingClientRect().left;
        const width = cells[ci].offsetWidth + cells[ci + 1].offsetWidth;
        const frac = Math.max(MIN_PANE / width, Math.min(1 - MIN_PANE / width,
          (ev.clientX - left) / width));
        a.size = total * frac;
        b.size = total * (1 - frac);
      }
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
  return d;
}

const totalSize = () => layout.rows.reduce((a, r) => a + r.size, 0);
const rowOffset = (ri) => layout.rows.slice(0, ri).reduce((a, r) => a + r.size, 0) / totalSize();

/** Resize without re-rendering, so the iframes are never touched mid-drag. */
function applySizes() {
  const host = grid();
  host.style.gridTemplateRows = layout.rows.map((r) => `${r.size}fr`).join(' var(--split) ');
  [...host.querySelectorAll('.sh-row')].forEach((rowEl, ri) => {
    rowEl.style.gridTemplateColumns = layout.rows[ri].cols.map((c) => `${c.size}fr`).join(' var(--split) ');
  });
}

/* ------------------------------------------------------------------ panes */

function paneById(id) {
  for (const r of layout.rows) for (const c of r.cols) if (c.id === id) return { row: r, pane: c };
  return null;
}

export function setFocus(id) {
  focused = id;
  for (const [pid, f] of frames) {
    f.contentWindow?.postMessage({ t: pid === id ? 'focus' : 'blur' }, '*');
  }
  [...document.querySelectorAll('.sh-cell')].forEach((c) => {
    c.classList.toggle('focused', c.dataset.id === id);
  });
}

/** Split the focused pane, inheriting its instrument so the new panel opens somewhere useful. */
function splitPane(dir) {
  const found = paneById(focused);
  if (!found) return;
  const { row, pane } = found;
  const id = newId();
  const src = { ...pane.src };

  if (dir === 'right') {
    pane.size /= 2;
    row.cols.splice(row.cols.indexOf(pane) + 1, 0, { size: pane.size, id, src });
  } else {
    const ri = layout.rows.indexOf(row);
    row.size /= 2;
    layout.rows.splice(ri + 1, 0, { size: row.size, cols: [{ size: 1, id, src }] });
  }
  saveLayout(layout);
  render();
  setFocus(id);
}

/**
 * Split at a specific pane, in any of four directions, opening `src`. This is the drop target's
 * half of dragging a tab out of a chart: left/right insert a column beside the pane; top/bottom
 * insert a full-width row, because the layout is rows-of-columns and a per-cell vertical split
 * is not a shape it can say. That is also how the menu's own Split down behaves, so the two
 * doors agree.
 */
function splitAt(paneId, dir, src) {
  const found = paneById(paneId);
  if (!found) return;
  const { row, pane } = found;
  const id = newId();

  if (dir === 'left' || dir === 'right') {
    pane.size /= 2;
    const at = row.cols.indexOf(pane) + (dir === 'right' ? 1 : 0);
    row.cols.splice(at, 0, { size: pane.size, id, src });
  } else {
    const ri = layout.rows.indexOf(row) + (dir === 'bottom' ? 1 : 0);
    row.size /= 2;
    layout.rows.splice(ri, 0, { size: row.size, cols: [{ size: 1, id, src }] });
  }
  saveLayout(layout);
  render();
  setFocus(id);
}

/**
 * The four-chart terminal in one click. Every EXISTING pane keeps its chart and its frame -
 * their iframes are reused by id, so nothing reloads - and the empty seats open on the focused
 * pane's instrument, the same inheritance a split does. More than four panes is not a preset's
 * business: the menu entry builds the shape people ask for by name.
 */
function gridPreset() {
  const seed = paneById(focused)?.pane.src || layout.rows[0].cols[0].src || {};
  const have = [];
  for (const r of layout.rows) for (const c of r.cols) have.push(c);
  while (have.length < 4) have.push({ id: newId(), src: { ...seed } });
  const four = have.slice(0, 4).map((p) => ({ ...p, size: 1 }));
  layout = { rows: [
    { size: 1, cols: [four[0], four[1]] },
    { size: 1, cols: [four[2], four[3]] },
  ] };
  saveLayout(layout);
  render();
}

function removePane(id) {
  const found = paneById(id);
  if (!found) return;
  const { row } = found;
  if (layout.rows.length === 1 && row.cols.length === 1) return; // never leave an empty shell
  // the panel's own tab strip goes with it, or a reused id would wake up wearing old tabs
  if (id !== 'p1') { try { localStorage.removeItem(`orderflow.tabs.v2.${id}`); } catch { /* private mode */ } }
  row.cols = row.cols.filter((c) => c.id !== id);
  if (!row.cols.length) layout.rows = layout.rows.filter((r) => r !== row);
  // sizes must re-normalise or the survivors keep the gaps the removed pane left
  const t = totalSize();
  layout.rows.forEach((r) => {
    r.size /= t;
    const ct = r.cols.reduce((a, c) => a + c.size, 0);
    r.cols.forEach((c) => { c.size /= ct; });
  });
  saveLayout(layout);
  render();
}

/* ------------------------------------------------------------- messaging */

addEventListener('message', (e) => {
  const m = e.data;
  if (!m || typeof m !== 'object' || !m.t) return;
  const id = m.panel;

  if (m.t === 'focus-request' && id) {
    setFocus(id);
    return;
  }
  /* A chart that just booted asks how many panels there are - the broadcast at render time
     can land before its listener exists. */
  if (m.t === 'layout-request' && id) {
    let panels = 0;
    for (const r of layout.rows) panels += r.cols.length;
    frames.get(id)?.contentWindow?.postMessage({ t: 'layout', panels }, '*');
    return;
  }
  /* A panel asking for a LAYOUT change: split, grid, close. The panel's menu is the only door -
     the shell has no menu bar of its own any more - and the sender becomes focused first, so
     "split right" splits the pane whose menu was opened. */
  if (m.t === 'shell-action' && typeof m.name === 'string') {
    if (id) setFocus(id);
    shellApi.action(m.name);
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
        chip.title = builtAt
          ? `UI deployed ${new Date(builtAt).toUTCString().replace(':00 GMT', ' UTC')} (${ago(builtAt)})`
          : 'Development build';
      }
      if (!boot) return;
      if (bootSeen == null) { bootSeen = boot; return; }
      if (boot !== bootSeen && !pill) {
        pill = el('button', 'up-pill', 'Updated - reload');
        pill.title = 'The site was updated behind this tab. Reload to get the new build.';
        pill.addEventListener('click', () => location.reload());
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

addEventListener('message', (e) => {
  if (e.data?.t === 'tab-drag') grid().classList.add('tabdrag');
  else if (e.data?.t === 'tab-drag-end') clearDrop();
});

function zoneAt(cell, x, y) {
  const r = cell.getBoundingClientRect();
  const fx = (x - r.left) / r.width;
  const fy = (y - r.top) / r.height;
  if (fx < 0.25) return 'left';
  if (fx > 0.75) return 'right';
  if (fy < 0.3) return 'top';
  if (fy > 0.7) return 'bottom';
  return null;
}

addEventListener('dragover', (e) => {
  if (![...e.dataTransfer.types].includes(TAB_MIME)) return;
  const cell = e.target.closest && e.target.closest('.sh-cell');
  if (!cell) { if (dropHint) { dropHint.remove(); dropHint = null; } return; }
  const zone = zoneAt(cell, e.clientX, e.clientY);
  if (!zone) { if (dropHint) { dropHint.remove(); dropHint = null; } return; }
  e.preventDefault(); // this IS a drop target
  e.dataTransfer.dropEffect = 'move';
  const r = cell.getBoundingClientRect();
  if (!dropHint) { dropHint = el('div', 'sh-drop'); document.body.appendChild(dropHint); }
  const half = {
    left:   { left: r.left, top: r.top, width: r.width / 2, height: r.height },
    right:  { left: r.left + r.width / 2, top: r.top, width: r.width / 2, height: r.height },
    top:    { left: r.left, top: r.top, width: r.width, height: r.height / 2 },
    bottom: { left: r.left, top: r.top + r.height / 2, width: r.width, height: r.height / 2 },
  }[zone];
  Object.assign(dropHint.style, {
    left: half.left + 'px', top: half.top + 'px',
    width: half.width + 'px', height: half.height + 'px',
  });
  dropHint.dataset.zone = zone;
  dropHint.dataset.cell = cell.dataset.id;
});

addEventListener('drop', (e) => {
  if (![...e.dataTransfer.types].includes(TAB_MIME)) return;
  e.preventDefault();
  const raw = e.dataTransfer.getData(TAB_MIME);
  const target = dropHint && dropHint.dataset.cell;
  const zone = dropHint && dropHint.dataset.zone;
  clearDrop();
  if (!raw || !target || !zone) return;
  let m;
  try { m = JSON.parse(raw); } catch { return; }
  if (!m || !m.src) return;
  splitAt(target, zone, m.src);
  /* The move half, without exception: "it shouldn't clone when I drag it - only when I
     right-click and pick Clone." A tab that was its panel's only one takes the panel with it;
     any other hands itself over and the source strip drops it. */
  if (m.panel != null) {
    if (m.single) removePane(m.panel);
    else frames.get(m.panel)?.contentWindow?.postMessage({ t: 'tab-taken', index: m.index }, '*');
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
  for (const r of layout.rows) for (const c of r.cols) {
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
          splitAt(focused || layout.rows[0].cols[0].id, 'right', src);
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
  action(name) {
    if (name === 'splitRight') splitPane('right');
    else if (name === 'splitDown') splitPane('down');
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
document.getElementById('sbFeedback')?.addEventListener('click', () => openFeedback(feedbackContext));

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
wireChip('sbZone', zoneMenu);
wireChip('sbTz', zoneMenu);
wireChip('sbTick', () => sendToFocused('period'));
wireChip('sbVolume', () => sendToFocused('settings:dbars'));
wireChip('sbTrades', () => sendToFocused('settings:fpbs'));

render();
setFocus(layout.rows[0].cols[0].id);

/* Ctrl-P re-centres windows from the shell as well as from a panel, since the shell is where the
 * pointer usually is when a window has gone missing. */
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    recenterWindows();
  }
});

installTips(document);
