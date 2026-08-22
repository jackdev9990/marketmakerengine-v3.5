/* The floating toolbar that appears above a selected drawing.
 *
 * Selecting an object should put its common actions within a few pixels of it: not behind a
 * right-click, and not across the screen in a panel. Colour, thickness, lock and delete cover
 * almost everything anyone does to a line, and the rest is one click further behind the ellipsis.
 *
 * It is DOM rather than something painted on the canvas, because these are buttons and popovers -
 * things the platform already does well, with hover, focus and keyboard behaviour that would
 * otherwise have to be rebuilt inside canvas hit-testing.
 */

import * as Tools from './tools.js';
import { openDrawingDialog } from './drawing-dialog.js';
import { askText } from './ask.js';
import { lucide } from './icons.js';

const SWATCHES = [
  '#e6e6e8', '#8e8e95', '#35c46f', '#e85449', '#c99a3c', '#5b8299', '#a97fd0', '#5fc4c0',
];

let bar = null;
let pop = null;
let onChange = () => {};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function closePop() {
  if (pop) {
    pop.remove();
    pop = null;
  }
}

function popover(anchor, fill) {
  const sameButton = pop && pop.dataset.owner === anchor.dataset.k;
  closePop();
  if (sameButton) return; // clicking the same button again closes it, as a menu should
  pop = el('div', 'dw-pop');
  pop.dataset.owner = anchor.dataset.k;
  fill(pop);
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  const p = pop.getBoundingClientRect();
  pop.style.left = Math.max(4, Math.min(r.left, innerWidth - p.width - 4)) + 'px';
  pop.style.top = (r.bottom + 4 + p.height > innerHeight ? r.top - p.height - 4 : r.bottom + 4) + 'px';
}

function build(id) {
  const d = Tools.getDrawing(id);
  if (!d) return null;
  const node = el('div', 'dw-bar');

  const set = (k, v) => {
    Tools.setProp(id, k, v);
    closePop();
    onChange();
  };

  const mkBtn = (key, title, cls) => {
    const b = el('button', 'dw-btn' + (cls ? ' ' + cls : ''));
    b.dataset.k = key;
    b.title = title;
    return b;
  };

  /* colour */
  const colour = mkBtn('colour', 'Colour');
  const dot = el('i', 'dw-dot');
  dot.style.background = d.color || '#e6e6e8';
  colour.appendChild(dot);
  colour.addEventListener('click', () => popover(colour, (p) => {
    const grid = el('div', 'dw-grid');
    for (const c of SWATCHES) {
      const sw = el('button', 'dw-swatch' + (d.color === c ? ' on' : ''));
      sw.style.background = c;
      sw.title = c;
      sw.addEventListener('click', () => set('color', c));
      grid.appendChild(sw);
    }
    const custom = el('input', 'swatch');
    custom.type = 'color';
    custom.value = d.color || '#e6e6e8';
    custom.title = 'Custom';
    custom.addEventListener('input', () => {
      Tools.setProp(id, 'color', custom.value);
      onChange();
    });
    grid.appendChild(custom);
    p.appendChild(grid);
  }));
  node.appendChild(colour);

  /* thickness, labelled with its value so the setting is readable without opening it */
  const width = mkBtn('width', 'Thickness', 'dw-wide');
  const rule = el('i', 'dw-rule');
  rule.style.height = (d.width || 1) + 'px';
  width.append(rule, el('span', 'dw-wlabel', `${d.width || 1}px`));
  width.addEventListener('click', () => popover(width, (p) => {
    const list = el('div', 'dw-list');
    for (const w of [1, 2, 3, 4, 6]) {
      const row = el('button', 'dw-wrow' + ((d.width || 1) === w ? ' on' : ''));
      const line = el('i');
      line.style.height = w + 'px';
      row.append(line, el('span', null, `${w}px`));
      row.addEventListener('click', () => set('width', w));
      list.appendChild(row);
    }
    p.appendChild(list);
  }));
  node.appendChild(width);

  node.appendChild(el('span', 'dw-sep'));

  const lock = mkBtn('lock', d.locked ? 'Unlock' : 'Lock', d.locked ? 'on' : '');
  lock.appendChild(lucide(d.locked ? 'lock' : 'unlock', 15));
  lock.addEventListener('click', () => set('locked', !d.locked));
  node.appendChild(lock);

  /* A bin, not a cross. A cross is the glyph for CLOSE - it is on every window in this
   * application - and using it for DESTROY teaches exactly the wrong reflex on the one control
   * whose result cannot be undone by reopening something. */
  const del = mkBtn('del', 'Delete', 'dw-del');
  del.appendChild(lucide('trash', 15));
  del.addEventListener('click', () => {
    Tools.apply(id, 'delete');
    closePop();
    onChange();
  });
  node.appendChild(del);

  const more = mkBtn('more', 'More');
  more.appendChild(lucide('ellipsis', 15));
  more.addEventListener('click', () => popover(more, (p) => {
    const list = el('div', 'dw-list');
    /* Settings... at the top of the menu - the same window the double-click opens. */
    {
      const st = el('button', 'dw-mrow');
      st.append(el('span', 'tick'), el('span', null, 'Settings…'));
      st.addEventListener('click', () => {
        closePop();
        openDrawingDialog(id, onChange);
      });
      list.appendChild(st);
    }
    for (const it of Tools.menuFor(id) || []) {
      if (it.sep || it.action === 'settings' || it.action === 'delete') continue;
      const row = el('button', 'dw-mrow');
      const tick = el('span', 'tick');
      if (it.checked) tick.appendChild(lucide('check', 11));
      row.append(tick, el('span', null, it.label));
      row.addEventListener('click', async () => {
        closePop();
        /* Text needs words, and words need the ask dialog - the one action here that is not a
           toggle. Everything else goes straight through the engine. */
        if (it.action === 'textEdit') {
          const t = await askText('Line text', 'Shown on the line - clear it to remove', Tools.labelOf(id));
          if (t !== null) Tools.setLabel(id, t);
          onChange();
          return;
        }
        Tools.apply(id, it.action);
        onChange();
      });
      list.appendChild(row);
    }
    p.appendChild(list);
  }));
  node.appendChild(more);

  return node;
}

/**
 * Show, move or hide the bar to match the current selection. Called once per frame from draw(),
 * so it tracks the drawing while it is dragged and while the chart is panned underneath it.
 */
export function sync(canvas, geom, change) {
  onChange = change;
  const id = Tools.selectedId();
  const bounds = id && geom ? Tools.boundsOf(id, geom) : null;

  if (!bounds) {
    if (bar) {
      bar.remove();
      bar = null;
    }
    closePop();
    return;
  }

  /* Rebuilding every frame would drop an open popover and steal focus mid-click, so the bar is
   * rebuilt only when the selection or the properties it displays have actually changed. */
  const d = Tools.getDrawing(id);
  const sig = `${id}|${d.color}|${d.width}|${d.locked}|${d.hidden}`;
  if (!bar || bar.dataset.sig !== sig) {
    const fresh = build(id);
    if (!fresh) return;
    fresh.dataset.sig = sig;
    if (bar) bar.remove();
    bar = fresh;
    document.body.appendChild(bar);
  }

  const r = canvas.getBoundingClientRect();
  const w = bar.offsetWidth;
  const cx = r.left + (bounds.x1 + bounds.x2) / 2;
  let top = r.top + bounds.y1 - bar.offsetHeight - 10;
  // flip below when the drawing sits against the top of the pane
  if (top < r.top + 4) top = r.top + bounds.y2 + 10;
  bar.style.left = Math.max(r.left + 4, Math.min(cx - w / 2, r.right - w - 4)) + 'px';
  bar.style.top = top + 'px';
}

document.addEventListener('click', (e) => {
  if (pop && !pop.contains(e.target) && !(bar && bar.contains(e.target))) closePop();
});
