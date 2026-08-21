/* Properties for one drawing: colour, thickness, style, and the state toggles.
 *
 * Small and per-object rather than a global "drawing defaults" page, because the question being
 * asked is always about the line in front of you. It writes through the tools module so every
 * change lands in the same undo history as moving or deleting the thing.
 */

import { openWindow, closeWindow } from './window.js';
import { makePick } from './menu.js';
import * as Tools from './tools.js';

const WIN_ID = 'drawing';

/* A grid, not a strip.
 *
 * This was eight swatches on the argument that a trader only wants "make this one stand out". That
 * is true of the FIRST drawing and wrong by the fifth: once a chart carries several, colour is how
 * they are told apart, and eight forces reuse. The reference tool lays out a neutral ramp across
 * the top and hue columns under it, which is the layout every design tool uses because it is
 * scannable in two directions - pick the hue by column, the strength by row.
 *
 * Ten by five, ours, and the native picker still sits at the end for anything not here. */
const NEUTRALS = ['#ffffff', '#d5d7dd', '#a8abb4', '#7d8189', '#5a5d65', '#3c3f45', '#26282d', '#000000'];
const HUES = [
  ['#f8b4b0', '#ef7b74', '#e85449', '#c2382f', '#8d241d'],
  ['#f9d3a8', '#f2b268', '#e0902f', '#b26f20', '#7d4d14'],
  ['#f6ecab', '#ecdb66', '#d9c23a', '#ab9827', '#786a19'],
  ['#b6e8c4', '#71d094', '#35c46f', '#219253', '#166436'],
  ['#a9e6e2', '#5fc4c0', '#2ba39e', '#1d7b77', '#135450'],
  ['#b3d2ee', '#79aede', '#4189cc', '#2e6699', '#1e4568'],
  ['#c6c2f0', '#9a92e2', '#7166d4', '#5348a6', '#382f73'],
  ['#e5bde8', '#cf8fd6', '#b563bf', '#8c4b94', '#613365'],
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

    /* The colour GRID: a neutral ramp across the top, hue columns under it. Scannable in two
       directions - hue by column, strength by row - which is why every design tool lays a palette
       out this way and why a single strip stops working once a chart carries several drawings. */
    const colourRow = el('div', 'fld dw-block');
    colourRow.appendChild(el('label', 'fld-label', 'Colour'));
    const grid = el('div', 'dw-palette');

    const swatch = (c) => {
      const b = el('button', 'dw-pswatch' + (d.color === c ? ' on' : ''));
      b.type = 'button';
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => set('color', c));
      return b;
    };

    /* Flat children of an explicit eight-column CSS grid, rather than nested flex rows.
       The nesting was three containers deep inside a settings field whose own columns are set in
       two different stylesheets, and the rows kept being re-flowed by whichever rule won. A grid
       with a stated column count cannot be reinterpreted by its parent. */
    for (const c of NEUTRALS) grid.appendChild(swatch(c));
    for (let strength = 0; strength < 5; strength++) {
      for (const hue of HUES) grid.appendChild(swatch(hue[strength]));
    }

    const custom = el('input', 'swatch');
    custom.type = 'color';
    custom.value = d.color || '#e6e6e8';
    custom.title = 'Custom colour';
    custom.addEventListener('input', () => set('color', custom.value));

    colourRow.appendChild(grid);
    const customRow = el('div', 'dw-custom');
    customRow.append(custom, el('span', 'dw-customlabel', 'Custom colour'));
    colourRow.appendChild(customRow);
    body.appendChild(colourRow);

    /* Opacity, which the palette cannot express. A level someone wants present but not shouting
       is the commonest request a drawing gets after its colour. */
    const opRow = el('div', 'fld');
    opRow.appendChild(el('label', 'fld-label', 'Opacity'));
    const opWrap = el('div', 'dw-opacity');
    const op = el('input');
    op.type = 'range';
    op.min = '10';
    op.max = '100';
    op.step = '5';
    op.value = String(d.opacity ?? 100);
    const opVal = el('span', 'dw-opval', `${d.opacity ?? 100}%`);
    op.addEventListener('input', () => { opVal.textContent = `${op.value}%`; });
    op.addEventListener('change', () => set('opacity', Number(op.value)));
    opWrap.append(op, opVal);
    opRow.appendChild(opWrap);
    body.appendChild(opRow);

    /* Line style, drawn as the line it produces. A dropdown reading "Dashed" makes you imagine
       the result; three previews let you point at it. */
    const dashRow = el('div', 'fld');
    dashRow.appendChild(el('label', 'fld-label', 'Line'));
    const dashes = el('div', 'dw-swatches');
    for (const [id2, label] of [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]) {
      const b = el('button', 'dw-dash' + ((d.dash || 'solid') === id2 ? ' on' : ''));
      b.type = 'button';
      b.title = label;
      b.appendChild(el('i', `dw-dash-${id2}`));
      b.addEventListener('click', () => set('dash', id2));
      dashes.appendChild(b);
    }
    dashRow.appendChild(dashes);
    body.appendChild(dashRow);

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
    if (d.type === 'frvp') {
      /* The profile's own options. They belong to the DRAWING rather than to a settings group,
       * because two fixed-range profiles on one chart are routinely asking different questions -
       * one splitting buying from selling across a squeeze, another totalling an entire range. A
       * shared setting would make the second one change the first. */
      const row = (label) => {
        const r = el('div', 'fld');
        r.appendChild(el('label', 'fld-label', label));
        body.appendChild(r);
        return r;
      };
      const mode = makePick(['Total', 'Up/Down', 'Delta'], d.frvpMode || 'Total',
        (v) => set('frvpMode', v));
      mode.classList.add('fld-input');
      mode.title = 'Total is one bar per level. Up/Down splits buying from selling, which is what '
        + 'separates a fight from a queue at a level. Delta is the difference alone.';
      row('Volume type').appendChild(mode);

      const numRow = (label, key, def, min, max, step, title) => {
        const inp = el('input', 'fld-input');
        inp.type = 'number';
        inp.min = String(min);
        inp.max = String(max);
        inp.step = String(step);
        inp.value = String(d[key] ?? def);
        if (title) inp.title = title;
        inp.addEventListener('change', () => {
          const v = Number(inp.value);
          if (Number.isFinite(v)) set(key, Math.max(min, Math.min(max, v)));
        });
        row(label).appendChild(inp);
      };
      numRow('Rows', 'frvpRows', 24, 6, 200, 1,
        'The profile re-buckets to this many rows. The reference defaults to about two dozen: '
        + 'raw tick rows on a wide range are hundreds of hairlines nobody can read.');
      numRow('Width %', 'frvpWidthPct', 45, 5, 100, 1,
        'A share of the SELECTION, not of the screen: a fixed pixel width swamps a narrow range '
        + 'and vanishes inside a wide one.');
      numRow('Value area %', 'frvpVaPct', 68, 1, 100, 1);

      const onOff = (label, k, def) => {
        const r = el('div', 'fld');
        r.appendChild(el('label', 'fld-label', label));
        const cb = el('input', 'fld-input');
        cb.type = 'checkbox';
        cb.checked = d[k] ?? def;
        cb.addEventListener('change', () => set(k, cb.checked));
        r.appendChild(cb);
        body.appendChild(r);
      };
      onOff('Show POC', 'frvpPoc', true);
      onOff('Show value area', 'frvpVa', true);
      onOff('Show totals', 'frvpValues', true);
      onOff('Profile on the right', 'frvpFlip', false);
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
    /* Wider and taller than it was. The colour grid is eight swatches across and the panel was
       sized for the eight-swatch STRIP it replaced, so the grid was clipped at the edge. */
    openWindow({ id: WIN_ID, title, body, foot, w: 440, h: 560 });
  };

  paint();
}
