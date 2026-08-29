import { splitOpacity, withOpacity } from './color-picker.js';
import { openColourPop } from './color-control.js';
/* The colour control in a settings row: a square. That is the whole control.
 *
 * It used to be a square and a hex box side by side. Two of those in one row - "Rekt color, Long,
 * Short" - is four controls and thirty characters of lowercase hex for what is one decision per
 * side, and the row read as a form rather than as a pair of colours. The hex value is still
 * typeable; it lives one click away, next to the thing it describes instead of competing with it.
 *
 * The square is also the honest control: it shows the colour at the size the eye can judge, which
 * a six-character string does not.
 *
 * WHAT OPENS BEHIND IT is the same surface a drawing's colour opens - the palette grid, the
 * opacity row and the full picker behind one button. It used to go straight to the picker: an
 * HSV square and a hue slider, with no palette at all, so choosing one of the twenty colours this
 * product actually uses meant steering to it by hand every time. Two different things happening
 * when you click a colour in two parts of one application is the fault this control was rebuilt
 * to remove, and a settings row is not a good enough reason to keep a second answer.
 *
 * ALPHA LIVES IN THE COLOUR here, because a settings colour is one string and there is no second
 * key competing to hold its opacity - so the two halves are split apart on the way into the
 * surface and folded back together on the way out.
 */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// eight digits when the colour carries alpha, six when it does not
const isHex = (v) => /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);

/**
 * @param {string} value   current colour, '#rrggbb' or '#rrggbbaa'
 * @param {(v: string) => void} onChange  called when a value is COMMITTED, never mid-drag
 * @param {(v: string) => void} [onPreview] paints the value live while the surface is open;
 *   never persisted. On a close WITHOUT a commit the field replays the last committed colour
 *   through it, so cancelling genuinely takes the chart back.
 * @returns {HTMLElement}
 */
export function colorField(value, onChange, onPreview) {
  const wrap = el('span', 'cf');
  let current = isHex(value) ? value.toLowerCase() : '#ffffff';

  const swatch = el('button', 'cf-swatch');
  const paint = () => {
    swatch.style.setProperty('--c', current);
    swatch.title = current;
  };
  paint();

  swatch.addEventListener('click', (e) => {
    e.stopPropagation();
    openColourPop(swatch, {
      get: () => {
        const s = splitOpacity(current);
        return { colour: s.hex, opacity: s.opacity };
      },
      set: ({ colour, opacity }, live) => {
        const v = withOpacity(colour, opacity);
        /* A drag paints and does not persist; the release commits. Same contract the drawing
           layer keeps, so an appearance being tried out never lands in the settings store. */
        if (live) { if (onPreview) onPreview(v); return; }
        current = v;
        paint();
        onChange(v);
      },
      /* The surface takes this before opening the full picker, and puts it back on a cancel. */
      snapshot: () => current,
      restore: (s) => {
        current = s;
        paint();
        if (onPreview) onPreview(s);
      },
    });
  });

  wrap.append(swatch);
  return wrap;
}
