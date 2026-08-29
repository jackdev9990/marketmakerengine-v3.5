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
import { openColourPop, closeColourPop, colourPopOwner } from './color-control.js';
import { attachTip } from './chrome.js';

const TEXTABLE = new Set(['hline', 'hray', 'trend', 'arrow', 'ray', 'extline', 'text']);

import { askText } from './ask.js';
import { lucide } from './icons.js';

let bar = null;
let pop = null;
let onChange = () => {};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* The underline beneath a colour button, told the truth: the colour, its opacity, and whether the
   channel is switched off at all. */
function paintColourBar(btn, { colour, opacity }) {
  const bar = btn.querySelector('.dw-colbar');
  if (!bar) return;
  const off = !(opacity > 0);
  bar.classList.toggle('dw-coloff', off);
  bar.style.setProperty('--cc-c', colour || '#ffffff');
  bar.style.setProperty('--cc-a', String(Math.max(0, Math.min(100, opacity)) / 100));
}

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
    b.type = 'button';
    b.dataset.k = key;
    attachTip(b, title, '', null, false);
    return b;
  };
  /* A colour button wears its colour as an underline beneath the glyph - the reference's
     pencil / bucket / T. */
  const colourBtn = (key, title, icon, value) => {
    const b = mkBtn(key, title, 'dw-colbtn');
    b.appendChild(lucide(icon, 15));
    b.appendChild(el('i', 'dw-colbar'));
    paintColourBar(b, value);
    return b;
  };

  /* THE COLOUR CHANNELS, off the drawing model's own list rather than three copies of it here.
     Each button wears its channel's colour AT ITS OPACITY - over a checkerboard, so a fill at ten
     per cent looks like a fill at ten per cent and not like a slightly duller colour - and a
     channel that is switched off wears the empty square with a slash through it. The bar used to
     paint a solid bar of the last colour under every glyph, which said "there is a border here"
     on a rectangle that had none. */
  for (const ch of Tools.colourChannels(id)) {
    const b = colourBtn(ch.key, ch.title, ch.icon, ch.get());
    b.addEventListener('click', () => {
      closePop();
      openColourPop(b, {
        get: ch.get,
        set: (v, live) => {
          Tools.patch(id, ch.patch(v), { silent: live });
          paintColourBar(b, ch.get());
          onChange();
        },
        noneLabel: ch.noneLabel,
        snapshot: () => Tools.colourSnapshot(id),
        restore: (s) => {
          Tools.colourRestore(id, s, { silent: true });
          paintColourBar(b, ch.get());
          onChange();
        },
      });
    });
    node.appendChild(b);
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
  if (Tools.DASHABLE.has(d.type)) {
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
    /* ONLY THE SURFACE THIS BAR OWNS, and checked BEFORE the bar is dropped or `contains` has
       nothing left to ask. `closeColourPop` shuts whichever colour surface is open anywhere, and
       this branch runs on every frame in which no drawing is selected - so it was quietly closing
       the settings window's colour surface, a second after it opened, from the other side of the
       application. */
    if (bar && bar.contains(colourPopOwner())) closeColourPop();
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
  const sig = `${id}|${d.color}|${d.opacity}|${d.width}|${d.locked}|${d.hidden}|${d.fill}|${d.fillOpacity}|${d.labelColor}|${d.dash}`;
  /* NOT WHILE A COLOUR SURFACE IS OPEN OFF THIS BAR. Every click in that surface changes a value
     the signature is made of, so rebuilding on it would tear the anchor out from under the pop
     between one swatch and the next. The buttons repaint themselves in place instead, which is
     what they are for. */
  if ((!bar || bar.dataset.sig !== sig) && !(bar && bar.contains(colourPopOwner()))) {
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
    /* AND CLAMPED, because "above, or else below" has a third case: an object as tall as the pane
       has room for the bar at neither end, and the flip then put it off the bottom of the canvas
       - a selected drawing whose toolbar had simply left the screen. Pinned inside the plot, it
       rides the edge nearest the object instead of leaving. */
    top = Math.max(r.top + 4, Math.min(top, r.bottom - bar.offsetHeight - 4));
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
