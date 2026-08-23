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
import { openColorPicker } from './color-picker.js';
import { attachTip } from './chrome.js';

/* The reference's palette, as a grid: a grey ramp, then seven hue columns in six tints from
   pale to deep. Fixed, so the same cell is the same colour in every window. */
const PALETTE_ROWS = [
  ['#ffffff', '#d9d9d9', '#b3b3b3', '#8c8c8c', '#666666', '#404040', '#262626', '#000000'],
  ['#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#673ab7', '#9c27b0', '#e91e63'],
  ['#fccbcd', '#ffe0b2', '#fff9c4', '#c8e6c9', '#ace5dc', '#b2ebf2', '#bbd9fb', '#d1c4e9', '#e1bee7', '#f8bbd0'],
  ['#faa1a4', '#ffcc80', '#fff59d', '#a5d6a7', '#70ccbd', '#80deea', '#90bff9', '#b39ddb', '#ce93d8', '#f48fb1'],
  ['#f77c80', '#ffb74d', '#fff176', '#81c784', '#42bda8', '#4dd0e1', '#5b9cf6', '#9575cd', '#ba68c8', '#f06292'],
  ['#f7525f', '#ffa726', '#ffee58', '#66bb6a', '#22ab94', '#26c6da', '#3179f5', '#7e57c2', '#ab47bc', '#ec407a'],
  ['#b22833', '#f57c00', '#fbc02d', '#388e3c', '#056656', '#0097a7', '#1848cc', '#512da8', '#7b1fa2', '#c2185b'],
  ['#801922', '#e65100', '#f57f17', '#1b5e20', '#00332b', '#006064', '#0c3299', '#311b92', '#4a148c', '#880e4f'],
];

const FILLABLE = new Set(['rect', 'rotrect', 'circle', 'ellipse', 'triangle', 'pchannel', 'flatchan', 'dchannel', 'regtrend', 'highlight']);
const TEXTABLE = new Set(['hline', 'hray', 'trend', 'arrow', 'ray', 'extline', 'text']);
const DASHABLE = new Set(['hline', 'hray', 'trend', 'arrow', 'ray', 'extline', 'crossline', 'infoline', 'trendangle',
  'pchannel', 'regtrend', 'flatchan', 'dchannel', 'pitchfork', 'schiff', 'mschiff', 'insidefork', 'path', 'polyline', 'rect', 'avwap']);

/* The colour pop: the palette grid, a custom colour, and the opacity slider - drawn, not native. */
function colourPop(p, current, opacity, onColour, onOpacity, onPreview) {
  const grid = el('div', 'dw-pal');
  for (const row of PALETTE_ROWS) {
    const r = el('div', 'dw-palrow');
    for (const c of row) {
      const sw = el('button', 'dw-palsw' + ((current || '').toLowerCase() === c ? ' on' : ''));
      sw.type = 'button';
      sw.style.background = c;
      sw.addEventListener('click', () => onColour(c));
      r.appendChild(sw);
    }
    grid.appendChild(r);
  }
  p.appendChild(grid);
  p.appendChild(el('div', 'dw-palrule'));
  const customRow = el('div', 'dw-palcustom');
  const cur = el('span', 'dw-palcur');
  cur.style.background = current || '#ffffff';
  const plus = el('button', 'dw-palplus');
  plus.type = 'button';
  plus.appendChild(lucide('plus', 13));
  plus.addEventListener('click', (e) => {
    e.stopPropagation();
    openColorPicker(plus, current || '#ffffff', (v) => onColour(v), () => {}, (v) => onPreview && onPreview(v));
  });
  customRow.append(cur, plus);
  p.appendChild(customRow);
  if (onOpacity) {
    p.appendChild(el('div', 'dw-pallabel', 'Opacity'));
    const wrap = el('div', 'dw-opa');
    const track = el('div', 'dw-opatrack');
    const fill = el('div', 'dw-opafill');
    const thumb = el('div', 'dw-opathumb');
    track.append(fill, thumb);
    const val = el('span', 'dw-opaval', `${Math.round(opacity)}%`);
    const paint = (o) => {
      fill.style.width = `${o}%`;
      thumb.style.left = `${o}%`;
      val.textContent = `${Math.round(o)}%`;
    };
    paint(opacity);
    let dragging = false;
    const at = (x) => {
      const r = track.getBoundingClientRect();
      return Math.max(0, Math.min(100, ((x - r.left) / Math.max(1, r.width)) * 100));
    };
    track.addEventListener('pointerdown', (e) => {
      dragging = true;
      track.setPointerCapture(e.pointerId);
      const o = at(e.clientX);
      paint(o);
      onOpacity(o, true);
    });
    track.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const o = at(e.clientX);
      paint(o);
      onOpacity(o, true);
    });
    const end = (e) => {
      if (!dragging) return;
      dragging = false;
      try { track.releasePointerCapture(e.pointerId); } catch { /* released */ }
      onOpacity(at(e.clientX), false);
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    wrap.append(track, val);
    p.appendChild(wrap);
  }
}
import { askText } from './ask.js';
import { lucide } from './icons.js';
import { SWATCHES } from './draw.js';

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
  /* A colour or opacity change keeps the pop open: the reference lets you keep adjusting. */
  const setKeep = (k, v) => {
    Tools.setProp(id, k, v);
    onChange();
  };
  const preview = (changes) => {
    Tools.patch(id, changes, { silent: true });
    onChange();
  };
  const mkBtn = (key, title, cls) => {
    const b = el('button', 'dw-btn' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.dataset.k = key;
    attachTip(b, title, '', null, false);
    return b;
  };
  /* A colour button wears its colour as an underline beneath the glyph - the reference's
     pencil / bucket / T. */
  const colourBtn = (key, title, icon, colour) => {
    const b = mkBtn(key, title, 'dw-colbtn');
    b.appendChild(lucide(icon, 15));
    const bar = el('i', 'dw-colbar');
    bar.style.background = colour || 'transparent';
    b.appendChild(bar);
    return b;
  };

  // stroke colour + opacity
  const drawnIn = d.color || Tools.defaultColorFor(d.type);
  const pencil = colourBtn('stroke', 'Line colour', 'pencil', drawnIn);
  pencil.addEventListener('click', () => popover(pencil, (p) => colourPop(
    p, drawnIn, d.opacity == null ? 100 : d.opacity,
    (c) => setKeep('color', c),
    (o, live) => { if (live) preview({ opacity: o }); else setKeep('opacity', o >= 100 ? null : Math.round(o)); },
    (c) => preview({ color: c }),
  )));
  node.appendChild(pencil);

  // fill colour + opacity, on the shapes that have an inside
  if (FILLABLE.has(d.type)) {
    const bucket = colourBtn('fill', 'Fill colour', 'paintBucket', d.fill || d.color || '#e6e6e8');
    bucket.addEventListener('click', () => popover(bucket, (p) => colourPop(
      p, d.fill || d.color || '#e6e6e8', d.fillOpacity == null ? 10 : d.fillOpacity,
      (c) => setKeep('fill', c),
      (o, live) => { if (live) preview({ fillOpacity: o }); else setKeep('fillOpacity', Math.round(o)); },
      (c) => preview({ fill: c }),
    )));
    node.appendChild(bucket);
  }

  // text colour, on the drawings that carry words
  if (TEXTABLE.has(d.type)) {
    const tcol = colourBtn('text', 'Text colour', 'text', d.labelColor || d.color || '#e6e6e8');
    tcol.addEventListener('click', () => popover(tcol, (p) => colourPop(
      p, d.labelColor || d.color || '#e6e6e8', null,
      (c) => setKeep('labelColor', c),
      null,
      (c) => preview({ labelColor: c }),
    )));
    node.appendChild(tcol);
  }

  // thickness: a sample and the figure, the rows drawn as strokes
  const width = mkBtn('width', 'Line thickness', 'dw-wide');
  const rule = el('i', 'dw-rule');
  rule.style.height = (d.width || 1) + 'px';
  width.append(rule, el('span', 'dw-wlabel', `${d.width || 1}px`));
  width.addEventListener('click', () => popover(width, (p) => {
    const list = el('div', 'dw-list');
    for (const w of [1, 2, 3, 4]) {
      const row = el('button', 'dw-wrow' + ((d.width || 1) === w ? ' on' : ''));
      row.type = 'button';
      const line = el('i');
      line.style.height = w + 'px';
      row.append(line, el('span', null, `${w}px`));
      row.addEventListener('click', () => set('width', w));
      list.appendChild(row);
    }
    p.appendChild(list);
  }));
  node.appendChild(width);

  // line style: the sample is the row
  if (DASHABLE.has(d.type)) {
    const dash = mkBtn('dash', 'Line style', 'dw-dashbtn');
    const sample = el('i', 'dw-dashsample');
    sample.dataset.dash = d.dash || 'solid';
    dash.appendChild(sample);
    dash.addEventListener('click', () => popover(dash, (p) => {
      const list = el('div', 'dw-list');
      for (const [key, label, pat] of [[null, 'Line', ''], ['Dashed', 'Dashed line', '6 4'], ['Dotted', 'Dotted line', '1 3']]) {
        const cur = d.dash || null;
        const isOn = (cur === key) || (key === 'Dashed' && cur === 'dashed') || (key === 'Dotted' && cur === 'dotted');
        const row = el('button', 'dw-wrow' + (isOn ? ' on' : ''));
        row.type = 'button';
        row.innerHTML = `<svg width="28" height="8" viewBox="0 0 28 8"><line x1="1" y1="4" x2="27" y2="4" stroke="currentColor" stroke-width="1.6"${pat ? ` stroke-dasharray="${pat}"` : ''} stroke-linecap="round"/></svg>`;
        row.appendChild(el('span', null, label));
        row.addEventListener('click', () => set('dash', key));
        list.appendChild(row);
      }
      p.appendChild(list);
    }));
    node.appendChild(dash);
  }

  node.appendChild(el('span', 'dw-sep'));
  const lock = mkBtn('lock', d.locked ? 'Unlock' : 'Lock', d.locked ? 'on' : '');
  lock.appendChild(lucide(d.locked ? 'lock' : 'unlock', 15));
  lock.addEventListener('click', () => set('locked', !d.locked));
  node.appendChild(lock);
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
    {
      const st = el('button', 'dw-mrow');
      st.type = 'button';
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
      row.type = 'button';
      const tick = el('span', 'tick');
      if (it.checked) tick.appendChild(lucide('check', 11));
      row.append(tick, el('span', null, it.label));
      row.addEventListener('click', async () => {
        closePop();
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

export function sync(canvas, geom, change) {
  onChange = change;
  const id = Tools.selectedId();
  /* OUT OF THE WAY WHILE THE DRAWING IS MOVING. The bar parks itself above the selection, so a
     drawing being dragged carries a panel of buttons with it, over the very bars you are trying
     to line the thing up against - and it lands wherever the gesture ended, which is how a
     toolbar comes to sit in the middle of a chart. The reference hides it for the same reason.
     The selection is untouched: lift the pointer and the bar is back where it belongs. */
  const bounds = id && geom && !Tools.dragging() ? Tools.boundsOf(id, geom) : null;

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
  const sig = `${id}|${d.color}|${d.width}|${d.locked}|${d.hidden}|${d.fill}|${d.labelColor}|${d.dash}`;
  if (!bar || bar.dataset.sig !== sig) {
    const fresh = build(id);
    if (!fresh) return;
    fresh.dataset.sig = sig;
    if (bar) bar.remove();
    bar = fresh;
    document.body.appendChild(bar);
  }

  place();
  /* AND AGAIN ON THE NEXT FRAME. The bar is measured with offsetWidth the instant it is built,
     and its width is not final then: the icons are appended as SVG and the thickness button
     carries a label whose text lands with them. Measured too early it comes out narrower than it
     ends up, the right-hand clamp lets it start too far across, and on a 390-point screen the
     last two controls are off the edge - which is where the phone build had them. */
  requestAnimationFrame(place);

  function place() {
    const r = canvas.getBoundingClientRect();
    const w = bar.offsetWidth;
    const cx = r.left + (bounds.x1 + bounds.x2) / 2;
    let top = r.top + bounds.y1 - bar.offsetHeight - 10;
    // flip below when the drawing sits against the top of the pane
    if (top < r.top + 4) top = r.top + bounds.y2 + 10;
    /* Clamped to the WINDOW as well as to the canvas. The bar is `position: fixed`, so the window
       is the frame it actually lives in - and on a phone the canvas can be pushed right by the
       object panel, which makes the canvas's own right edge the wrong ceiling. */
    const right = Math.min(r.right, window.innerWidth) - w - 4;
    bar.style.left = Math.max(4, Math.min(cx - w / 2, right)) + 'px';
    bar.style.top = top + 'px';
  }
}

document.addEventListener('click', (e) => {
  if (pop && !pop.contains(e.target) && !(bar && bar.contains(e.target))) closePop();
});
