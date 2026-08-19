/* Properties for one drawing: colour, thickness, style, and the state toggles.
 *
 * Small and per-object rather than a global "drawing defaults" page, because the question being
 * asked is always about the line in front of you. It writes through the tools module so every
 * change lands in the same undo history as moving or deleting the thing.
 */

import { openWindow, closeWindow } from './window.js';
import * as Tools from './tools.js';

const WIN_ID = 'drawing';

/* Deliberately few. A palette of forty swatches is a colour picker; a trader wants "make this one
 * stand out" and the native picker is there for anything else. */
const SWATCHES = [
  '#e6e6e8', '#8e8e95', '#35c46f', '#e85449', '#c99a3c', '#5b8299', '#a97fd0', '#5fc4c0',
];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

export function openDrawingDialog(id, onChange) {
  const paint = () => {
    const d = Tools.getDrawing(id);
    if (!d) return closeWindow(WIN_ID);

    const set = (k, v) => {
      Tools.setProp(id, k, v);
      onChange();
      paint();
    };

    const body = el('div', 'set-page');

    const colourRow = el('div', 'fld');
    colourRow.appendChild(el('label', 'fld-label', 'Colour'));
    const swatches = el('div', 'dw-swatches');
    for (const c of SWATCHES) {
      const b = el('button', 'dw-swatch' + (d.color === c ? ' on' : ''));
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => set('color', c));
      swatches.appendChild(b);
    }
    const custom = el('input', 'swatch');
    custom.type = 'color';
    custom.value = d.color || '#e6e6e8';
    custom.title = 'Custom colour';
    custom.addEventListener('input', () => set('color', custom.value));
    swatches.appendChild(custom);
    colourRow.appendChild(swatches);
    body.appendChild(colourRow);

    const widthRow = el('div', 'fld');
    widthRow.appendChild(el('label', 'fld-label', 'Thickness'));
    const widths = el('div', 'dw-swatches');
    for (const w of [1, 2, 3, 4]) {
      const b = el('button', 'dw-width' + ((d.width || 1) === w ? ' on' : ''));
      const bar = el('i');
      bar.style.height = w + 'px';
      b.appendChild(bar);
      b.title = `${w}px`;
      b.addEventListener('click', () => set('width', w));
      widths.appendChild(b);
    }
    widthRow.appendChild(widths);
    body.appendChild(widthRow);

    const toggle = (label, k) => {
      const row = el('div', 'fld');
      row.appendChild(el('label', 'fld-label', label));
      const cb = el('input', 'fld-input');
      cb.type = 'checkbox';
      cb.checked = !!d[k];
      cb.addEventListener('change', () => set(k, cb.checked));
      row.appendChild(cb);
      body.appendChild(row);
    };
    toggle('Lock', 'locked');
    toggle('Hide', 'hidden');
    if (d.points.length >= 2 || d.type === 'hray') {
      toggle('Extend left', 'extendLeft');
      toggle('Extend right', 'extendRight');
      toggle('Arrow left', 'arrowLeft');
      toggle('Arrow right', 'arrowRight');
      toggle('Gradient', 'gradient');
    }
    if (d.type === 'text') {
      const row = el('div', 'fld');
      row.appendChild(el('label', 'fld-label', 'Text'));
      const input = el('input', 'fld-input txt');
      input.type = 'text';
      input.value = d.label || '';
      input.addEventListener('change', () => set('label', input.value));
      row.appendChild(input);
      body.appendChild(row);
    }

    const foot = el('div', 'set-foot');
    const del = el('button', 'btn ghost danger', 'Delete');
    del.addEventListener('click', () => {
      Tools.apply(id, 'delete');
      onChange();
      closeWindow(WIN_ID);
    });
    foot.appendChild(del);
    foot.appendChild(el('span', 'spacer'));
    const ok = el('button', 'btn primary', 'OK');
    ok.addEventListener('click', () => closeWindow(WIN_ID));
    foot.appendChild(ok);

    const title = (Tools.TOOLS.find((t) => t.id === d.type) || {}).title || d.type;
    openWindow({ id: WIN_ID, title, body, foot, w: 380, h: 360 });
  };

  paint();
}
