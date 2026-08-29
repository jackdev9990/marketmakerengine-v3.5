/* Workspaces: named snapshots of the whole client state.
 *
 * A workspace is every setting plus every tab plus the drawings, under a name. That is the unit
 * people actually want to keep: "my scalping screen" is not one setting, it is forty of them plus
 * the three charts they sit next to.
 *
 * Import and export go through a plain JSON file so a workspace survives a cleared browser, moves
 * between machines, and can be read by a human when something looks wrong. Nothing here talks to a
 * server; the file is the transport.
 */

import { openWindow, closeWindow } from './window.js';
import { askText, askConfirm, notice } from './ask.js';
import { lucide } from './icons.js';

const LS_KEY = 'orderflow.workspaces.v1';
const ACTIVE_KEY = 'orderflow.workspace.active';
const WIN_ID = 'workspaces';

/* The keys a workspace captures. Listed rather than "everything in localStorage" so an unrelated
 * key - a dismissed notice, a cache - never rides along and reappears on someone else's machine.
 * A workspace is the whole desk: the settings, the instruments, the windows, the drawings AND the
 * grid the panels are arranged in. */
const CAPTURED = [
  'orderflow.settings.v5',
  'orderflow.tabs.v2',
  'orderflow.paneOrder.v1',
  'orderflow.windows.v1',
  /* THE GRID ITSELF. A workspace that restores the tabs but not the split it left them in is not
     the workspace someone saved - and the arrangement is the part that takes effort to build, now
     that a layout can be an L or a column of three. Its panels' own tab strips ride along by
     prefix below, or every restored pane would come back empty. */
  'orderflow.layout.v1',
];
const DRAWING_PREFIX = 'orderflow.drawings.';
const PANEL_PREFIX = 'orderflow.tabs.v2.';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function save(list) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
  } catch {
    /* quota: the workspace list is not critical enough to interrupt anyone over */
  }
}

export const activeName = () => localStorage.getItem(ACTIVE_KEY) || '';

/** Snapshot the current client state. */
export function capture(name) {
  const data = {};
  for (const k of CAPTURED) {
    const v = localStorage.getItem(k);
    if (v != null) data[k] = v;
  }
  /* Drawings are keyed per instrument and each panel's tab strip is keyed by panel id, so both
     families are collected by prefix rather than by name. */
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && (k.startsWith(DRAWING_PREFIX) || k.startsWith(PANEL_PREFIX))) data[k] = localStorage.getItem(k);
  }
  return { name, savedAt: new Date().toISOString(), data };
}

/**
 * Restore a workspace, then reload.
 *
 * Reloading rather than re-rendering in place is deliberate: a workspace changes the settings tree,
 * the tab set, the pane order and the window geometry at once, and rebuilding all of that live is
 * a large surface for one of them to be missed. A reload is instant here and cannot half-apply.
 */
export function restore(ws) {
  if (!ws || !ws.data) return;
  for (const k of CAPTURED) localStorage.removeItem(k);
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && (k.startsWith(DRAWING_PREFIX) || k.startsWith(PANEL_PREFIX))) localStorage.removeItem(k);
  }
  for (const [k, v] of Object.entries(ws.data)) localStorage.setItem(k, v);
  localStorage.setItem(ACTIVE_KEY, ws.name);
  location.reload();
}

function download(ws) {
  const blob = new Blob([JSON.stringify(ws, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ws.name.replace(/[^\w.-]+/g, '_') || 'workspace'}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // revoking immediately can race the download in some browsers; a tick is enough
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importFile(onDone) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let ws = null;
      try {
        ws = JSON.parse(String(reader.result));
      } catch {
        notice('Import failed', 'That file is not valid JSON.');
        return;
      }
      // a file claiming to be a workspace but carrying no captured keys would silently wipe state
      if (!ws || typeof ws !== 'object' || !ws.data || !Object.keys(ws.data).length) {
        notice('Import failed', 'That file does not contain a workspace.');
        return;
      }
      const list = load();
      let name = ws.name || file.name.replace(/\.json$/i, '');
      while (list.some((w) => w.name === name)) name += ' (imported)';
      list.push({ ...ws, name });
      save(list);
      onDone();
    };
    reader.readAsText(file);
  });
  input.click();
}

/* -------------------------------------------------------------- the window */

function iconBtn(glyph, title, fn) {
  /* Always an SVG from the set. The string branch existed for one '⧉' - a font glyph at the
     mercy of whichever symbol font loads, which is exactly the furniture that reads as
     generated. */
  const b = el('button', 'ws-icon');
  b.appendChild(glyph);
  b.title = title;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    fn();
  });
  return b;
}

export function openWorkspaces() {
  const paint = () => {
    const list = load();
    const active = activeName();
    const root = el('div', 'ws-root');

    const bar = el('div', 'ws-bar');
    const bImport = el('button', 'btn ghost', 'Import File');
    bImport.addEventListener('click', () => importFile(paint));
    const bExport = el('button', 'btn ghost', 'Export Current');
    bExport.addEventListener('click', () => download(capture(active || 'workspace')));
    const bNew = el('button', 'btn ghost', 'New Workspace');
    bNew.addEventListener('click', () => {
      askText('Save workspace', 'Workspace name', `Workspace ${list.length + 1}`).then((name) => {
        if (!name) return;
        const next = load().filter((w) => w.name !== name);
        next.push(capture(name));
        save(next);
        localStorage.setItem(ACTIVE_KEY, name);
        paint();
      });
    });
    bar.append(bImport, bExport, bNew);
    root.appendChild(bar);

    const rows = el('div', 'ws-list');
    if (!list.length) {
      rows.appendChild(el('div', 'muted pad',
        'No saved workspaces. "New Workspace" captures the current settings, tabs, pane order, '
        + 'window layout and drawings under a name.'));
    }

    for (const ws of list) {
      const row = el('div', 'ws-row' + (ws.name === active ? ' on' : ''));
      const wsTick = el('span', 'ws-tick');
      if (ws.name === active) wsTick.appendChild(lucide('check', 11));
      row.appendChild(wsTick);
      const nameEl = el('span', 'ws-name', ws.name);
      nameEl.title = ws.savedAt ? `saved ${ws.savedAt.slice(0, 16).replace('T', ' ')} UTC` : '';
      row.appendChild(nameEl);

      const acts = el('span', 'ws-acts');
      acts.appendChild(iconBtn(lucide('upload', 13), 'Export to file', () => download(ws)));
      acts.appendChild(iconBtn(lucide('pencil', 13), 'Rename', () => {
        askText('Rename workspace', 'New name', ws.name).then((name) => {
          if (!name || name === ws.name) return;
          const next = load().map((w) => (w.name === ws.name ? { ...w, name } : w));
          save(next);
          if (activeName() === ws.name) localStorage.setItem(ACTIVE_KEY, name);
          paint();
        });
      }));
      acts.appendChild(iconBtn(lucide('copy', 13), 'Duplicate', () => {
        const next = load();
        let name = `${ws.name} copy`;
        while (next.some((w) => w.name === name)) name += ' copy';
        next.push({ ...ws, name });
        save(next);
        paint();
      }));
      acts.appendChild(iconBtn(lucide('trash', 13), 'Delete', () => {
        askConfirm('Delete workspace', `Delete workspace "${ws.name}"? This cannot be undone.`, 'Delete', true)
          .then((yes) => {
            if (!yes) return;
            save(load().filter((w) => w.name !== ws.name));
            if (activeName() === ws.name) localStorage.removeItem(ACTIVE_KEY);
            paint();
          });
      }));
      row.appendChild(acts);

      // the row itself loads the workspace; the icons stop propagation so they do not
      row.addEventListener('click', () => {
        if (ws.name === active) return;
        askConfirm('Load workspace', `Load "${ws.name}"? Unsaved changes to the current layout are lost.`, 'Load')
          .then((yes) => { if (yes) restore(ws); });
      });
      rows.appendChild(row);
    }
    root.appendChild(rows);

    const foot = el('div', 'set-foot');
    foot.appendChild(el('span', 'spacer'));
    const ok = el('button', 'btn primary', 'OK');
    ok.addEventListener('click', () => closeWindow(WIN_ID));
    foot.appendChild(ok);

    openWindow({ id: WIN_ID, title: 'Workspaces', body: root, foot, w: 560, h: 420 });
  };

  paint();
}
