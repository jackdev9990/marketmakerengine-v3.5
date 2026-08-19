import { openColorPicker } from './color-picker.js';
/* The compact colour control in a settings row: a swatch and a hex field.
 *
 * The hex field is the fast path - typing a value you already have is the common case, and the
 * native <input type="color"> buries it under a 250px operating-system panel that looks like
 * nothing else in the application and cannot express alpha at all.
 *
 * The swatch opens the full picker for the other case: choosing a colour rather than entering one,
 * and setting opacity, which has no other route.
 */

/* The palette is the chart's own vocabulary plus a neutral ramp - the colours a footprint is
 * actually configured in, rather than a generic colour wheel. */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// eight digits when the colour carries alpha, six when it does not
const isHex = (v) => /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);

/**
 * @param {string} value   current colour, '#rrggbb'
 * @param {(v: string) => void} onChange
 * @returns {HTMLElement}
 */
export function colorField(value, onChange) {
  const wrap = el('span', 'cf');
  let current = isHex(value) ? value.toLowerCase() : '#ffffff';

  const swatch = el('button', 'cf-swatch');
  swatch.style.background = current;
  swatch.title = 'Colour picker';

  const hex = el('input', 'cf-hex');
  hex.type = 'text';
  hex.spellcheck = false;
  hex.maxLength = 9; // eight digits plus the hash, when a colour carries alpha
  hex.value = current;

  const commit = (v, fromField) => {
    let next = String(v || '').trim();
    if (next && next[0] !== '#') next = '#' + next;
    // a short form is what people actually type, so accept it rather than rejecting the entry
    if (/^#[0-9a-f]{3}$/i.test(next)) {
      next = '#' + next.slice(1).split('').map((c) => c + c).join('');
    }
    if (!isHex(next)) {
      hex.value = current; // put back what was valid rather than leaving a broken value on screen
      return;
    }
    current = next.toLowerCase();
    swatch.style.background = current;
    if (!fromField) hex.value = current;
    onChange(current);
  };

  hex.addEventListener('change', () => commit(hex.value, true));
  hex.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); hex.blur(); }
    if (e.key === 'Escape') { hex.value = current; hex.blur(); }
  });

  /* The swatch opens the FULL picker - wheel, hue, opacity, presets. The hex field beside it
   * stays the fast path for a value you already know; the picker is for choosing one, and for
   * opacity, which cannot be expressed any other way. */
  let picker = null;
  swatch.addEventListener('click', (e) => {
    e.stopPropagation();
    if (picker) {
      picker.close();
      picker = null;
      return;
    }
    picker = openColorPicker(swatch, current, (v) => {
      current = v;
      swatch.style.background = v;
      hex.value = v;
      onChange(v);
    });
  });

  wrap.append(swatch, hex);
  return wrap;
}
