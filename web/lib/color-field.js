import { openColorPicker } from './color-picker.js';
/* The colour control in a settings row: a square. That is the whole control.
 *
 * It used to be a square and a hex box side by side. Two of those in one row - "Rekt color, Long,
 * Short" - is four controls and thirty characters of lowercase hex for what is one decision per
 * side, and the row read as a form rather than as a pair of colours. The hex value is still
 * typeable; it lives in the picker, one click away, where it sits next to the thing it describes
 * instead of competing with it.
 *
 * The square is also the honest control: it shows the colour at the size the eye can judge, which
 * a six-character string does not.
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
 * @param {(v: string) => void} onChange  called on Apply, and only on Apply
 * @param {(v: string) => void} [onPreview] paints the value live while the picker is open;
 *   never persisted. On a close WITHOUT Apply the field replays the last applied colour
 *   through it, so Cancel and clicking outside genuinely take the chart back.
 * @returns {HTMLElement}
 */
export function colorField(value, onChange, onPreview) {
  const wrap = el('span', 'cf');
  let current = isHex(value) ? value.toLowerCase() : '#ffffff';

  const swatch = el('button', 'cf-swatch');
  swatch.style.setProperty('--c', current);
  swatch.title = current;

  let picker = null;
  swatch.addEventListener('click', (e) => {
    e.stopPropagation();
    if (picker) {
      picker.close();
      picker = null;
      return;
    }
    /* Nothing is SAVED until Apply. The chart previews live while the picker is open - seeing a
     * background colour only after Apply made choosing one a guessing game - and a close without
     * Apply reverts the preview to the colour that was applied last. */
    let applied = false;
    picker = openColorPicker(swatch, current, (v) => {
      applied = true;
      current = v;
      swatch.style.setProperty('--c', v);
      swatch.title = v;
      onChange(v);
    }, () => {
      picker = null;
      if (!applied && onPreview) onPreview(current);
    }, onPreview);
  });

  wrap.append(swatch);
  return wrap;
}
