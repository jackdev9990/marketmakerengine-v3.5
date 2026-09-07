/* The object tree: every drawing on the chart, in one list, docked beside it.
 *
 * The reference binds this to "/" and it is the answer to a specific frustration - a drawing you
 * cannot find, cannot reach, or cannot remember making. Clicking a shape only works when you can
 * see it and hit it; a list works when it is off-screen, hidden, locked, or stacked under three
 * others.
 *
 * It DOCKS rather than floats. A floating window over the chart hides the very drawings it is
 * listing, and the whole point of the list is to select one and look at it - which meant opening
 * it, finding the row, and then dragging the window out of the way to see what you selected. The
 * panel takes its width from the stage instead, so the chart is narrower and nothing is covered.
 *
 * Every row can be toggled visible, locked, or deleted without touching the chart, and selecting a
 * row selects the drawing so the floating toolbar appears on it.
 */

import * as Tools from './tools.js';import { listState } from './list-states.js';
import { askConfirm } from './ask.js';
import { lucide } from './icons.js';
import { stamp, displayZone } from './timefmt.js';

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
  const when = stamp(displayZone(), p.t);
  if (d.points.length > 1) {
    const q = d.points[d.points.length - 1];
    return `${price(p.price)} to ${price(q.price)}  ${when}`;
  }
  return `${price(p.price)}  ${when}`;
}

let host = null;
let notify = () => {};
let visible = false;

export const isObjectTreeOpen = () => visible;

/** The panel element, created once and left in the DOM hidden. */
function ensureHost() {
  if (host) return host;
  host = document.getElementById('objects');
  return host;
}

function iconBtn(name, title, on) {
  const b = el('button', 'ot-btn' + (on ? ' on' : ''));
  b.title = title;
  b.type = 'button';
  b.appendChild(lucide(name, 13));
  return b;
}

function paint() {
  const root = ensureHost();
  if (!root) return;
  root.innerHTML = '';

  const list = Tools.items();
  const selected = Tools.selectedId();

  const head = el('div', 'ot-head');
  head.append(el('span', 'ot-title', `Objects (${list.length})`));
  const close = iconBtn('x', 'Close');
  close.addEventListener('click', () => setObjectTreeOpen(false));
  head.appendChild(close);
  root.appendChild(head);

  const body = el('div', 'ot-body');
  root.appendChild(body);

  if (!list.length) {
    body.appendChild(listState({
      icon: 'cursor',
      message: 'No drawings on this instrument. Drawings are stored per instrument, so this list changes '
        + 'with the symbol.',
    }));
  }

  /* Newest first. The thing someone is looking for is almost always the thing they just drew,
   * and the chart paints in the opposite order for exactly the same reason. */
  for (const d of [...list].reverse()) {
    const row = el('div', 'ot-row' + (d.id === selected ? ' on' : ''));

    /* THE STRIPE NAMES THE COLOUR THAT IS ON THE CHART. It read `d.color` flat, which is the
       LINE - so a rectangle drawn as a green wash with its border switched off sat in this list
       behind a grey stripe of a border nobody can see. It is the row's only way of saying which
       drawing this is, so it has to say the one that is visible. */
    const swatch = el('i', 'ot-dot');
    const line = { c: d.color || '#8e8e95', on: (d.opacity == null ? 100 : d.opacity) > 2 };
    const fill = Tools.FILLABLE.has(d.type)
      ? { c: d.fill || d.color || '#8e8e95', on: (d.fillOpacity == null ? 10 : d.fillOpacity) > 2 }
      : null;
    swatch.style.background = line.on || !fill || !fill.on ? line.c : fill.c;

    const label = el('span', 'ot-label');
    label.append(el('span', 'ot-name', titleOf(d.type)), el('span', 'ot-where', describe(d)));

    /* Icons rather than the words "shown", "free" and "locked". A row of lowercase state words is
     * the single loudest tell of a panel assembled from whatever was to hand, and it also reads
     * backwards: a button labelled "shown" looks like it will show, when it hides. */
    const eye = iconBtn(d.hidden ? 'eyeOff' : 'eye', d.hidden ? 'Show' : 'Hide', !d.hidden);
    eye.addEventListener('click', (e) => {
      e.stopPropagation();
      Tools.setProp(d.id, 'hidden', !d.hidden);
      notify();
      paint();
    });

    const lock = iconBtn(d.locked ? 'lock' : 'unlock', d.locked ? 'Unlock' : 'Lock', d.locked);
    lock.addEventListener('click', (e) => {
      e.stopPropagation();
      Tools.setProp(d.id, 'locked', !d.locked);
      notify();
      paint();
    });

    const del = iconBtn('trash', 'Delete');
    del.classList.add('ot-del');
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      Tools.apply(d.id, 'delete');
      notify();
      paint();
    });

    row.append(swatch, label, eye, lock, del);
    row.addEventListener('click', () => {
      // selecting from the list is the point: it reaches drawings a click on the chart cannot
      Tools.select(d.id);
      notify();
      paint();
    });
    body.appendChild(row);
  }

  const foot = el('div', 'ot-foot');
  const clear = el('button', 'ot-clear', 'Delete all');
  clear.disabled = !list.length;
  clear.addEventListener('click', () => {
    if (!list.length) return;
    askConfirm('Delete drawings', `Delete all ${list.length} drawing(s) on this instrument?`, 'Delete', true).then((yes) => {
      if (!yes) return;
      Tools.clearAll();
      notify();
      paint();
    });
  });
  foot.appendChild(clear);
  root.appendChild(foot);
}

/** Show or hide the panel. The chart re-measures itself, so the stage has to be told. */
export function setObjectTreeOpen(next, onChange) {
  if (onChange) notify = onChange;
  const root = ensureHost();
  if (!root) return;
  visible = next;
  root.hidden = !visible;
  /* The stylesheet needs to know, because on a phone this panel covers the whole stage and the
     drawing palette - which is also an overlay, in the same corner - has to stand down while it
     does. Two overlays claiming one corner is the shape of "I opened something and something
     else was in the way". */
  document.body.classList.toggle('show-obj', visible);
  if (visible) paint();
  notify();
}

export function openObjectTree(onChange) {
  setObjectTreeOpen(!visible, onChange);
}

/** Repaint the tree if it happens to be open, so it never shows a stale list. */
export function refreshObjectTree(onChange) {
  if (onChange) notify = onChange;
  if (visible) paint();
}
