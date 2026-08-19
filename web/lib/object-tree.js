/* The object tree: every drawing on the chart, in one list.
 *
 * The reference binds this to "/" and it is the answer to a specific frustration - a drawing you
 * cannot find, cannot reach, or cannot remember making. Clicking a shape only works when you can
 * see it and hit it; a list works when it is off-screen, hidden, locked, or stacked under three
 * others.
 *
 * Every row can be toggled visible, locked, or deleted without touching the chart, and selecting a
 * row selects the drawing so the floating toolbar appears on it.
 */

import { openWindow, closeWindow, isOpen } from './window.js';
import * as Tools from './tools.js';

const WIN_ID = 'objects';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const titleOf = (type) => (Tools.TOOLS.find((t) => t.id === type) || {}).title || type;

/** A one-line description of WHERE the drawing is, which is what identifies it in a list. */
function describe(d) {
  const p = d.points[0];
  if (!p) return '';
  const price = (v) => v.toFixed(1);
  const when = (t) => new Date(t).toISOString().slice(5, 16).replace('T', ' ');

  switch (d.type) {
    case 'hline':
    case 'hray':
      return price(p.price);
    case 'vline':
      return when(p.t);
    case 'text':
      return d.label || 'note';
    case 'avwap':
      return `from ${when(p.t)}`;
    default: {
      const q = d.points[d.points.length - 1];
      if (!q || q === p) return price(p.price);
      const dp = q.price - p.price;
      return `${price(p.price)} → ${price(q.price)}  (${dp >= 0 ? '+' : ''}${dp.toFixed(1)})`;
    }
  }
}

export function openObjectTree(onChange) {
  const paint = () => {
    const list = Tools.items();
    const selected = Tools.selectedId();
    const root = el('div', 'ot-root');

    if (!list.length) {
      root.appendChild(el('div', 'muted pad',
        'No drawings on this instrument. Drawings are stored per instrument, so this list changes '
        + 'with the symbol.'));
    }

    /* Newest first. The thing someone is looking for is almost always the thing they just drew,
     * and the chart paints in the opposite order for exactly the same reason. */
    for (const d of [...list].reverse()) {
      const row = el('div', 'ot-row' + (d.id === selected ? ' on' : ''));

      const eye = el('button', 'ot-btn' + (d.hidden ? '' : ' on'), d.hidden ? 'hidden' : 'shown');
      eye.title = d.hidden ? 'Show' : 'Hide';
      eye.addEventListener('click', (e) => {
        e.stopPropagation();
        Tools.setProp(d.id, 'hidden', !d.hidden);
        onChange();
        paint();
      });

      const lock = el('button', 'ot-btn' + (d.locked ? ' on' : ''), d.locked ? 'locked' : 'free');
      lock.title = d.locked ? 'Unlock' : 'Lock';
      lock.addEventListener('click', (e) => {
        e.stopPropagation();
        Tools.setProp(d.id, 'locked', !d.locked);
        onChange();
        paint();
      });

      const swatch = el('i', 'ot-dot');
      swatch.style.background = d.color || '#8e8e95';

      const name = el('span', 'ot-name', titleOf(d.type));
      const where = el('span', 'ot-where', describe(d));

      const del = el('button', 'ot-x', '×');
      del.title = 'Delete';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        Tools.apply(d.id, 'delete');
        onChange();
        paint();
      });

      row.append(swatch, name, where, eye, lock, del);
      row.addEventListener('click', () => {
        // selecting from the list is the point: it reaches drawings a click on the chart cannot
        Tools.select(d.id);
        onChange();
        paint();
      });
      root.appendChild(row);
    }

    const foot = el('div', 'set-foot');
    const clear = el('button', 'btn ghost danger', 'Delete all');
    clear.addEventListener('click', () => {
      if (!list.length) return;
      if (!confirm(`Delete all ${list.length} drawing(s) on this instrument?`)) return;
      Tools.clearAll();
      onChange();
      paint();
    });
    foot.append(clear, el('span', 'spacer'));
    const ok = el('button', 'btn primary', 'OK');
    ok.addEventListener('click', () => closeWindow(WIN_ID));
    foot.appendChild(ok);

    openWindow({ id: WIN_ID, title: `Objects (${list.length})`, body: root, foot, w: 460, h: 420 });
  };

  paint();
}

/** Repaint the tree if it happens to be open, so it never shows a stale list. */
export function refreshObjectTree(onChange) {
  if (isOpen(WIN_ID)) openObjectTree(onChange);
}
