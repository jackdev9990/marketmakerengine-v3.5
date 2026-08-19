/* A compact colour control: a swatch, a hex field, and a small palette.
 *
 * The native <input type="color"> opens the operating system's picker - a 250px panel with a
 * saturation square, an eyedropper and R/G/B spinners, dropped in the middle of a settings dialog.
 * It is enormous, it looks like nothing else in the application, and it buries the one thing
 * anyone actually wants: typing a hex code they already know.
 *
 * So the hex field IS the control. The swatch opens a small palette of the colours this chart
 * actually uses, and the native picker stays available behind a single button for the rare case
 * where someone is genuinely choosing rather than entering.
 */

/* The palette is the chart's own vocabulary plus a neutral ramp - the colours a footprint is
 * actually configured in, rather than a generic colour wheel. */
const SWATCHES = [
  '#e6e6e8', '#989ba3', '#6b6e76', '#3a3a41', '#1b1b1e', '#0c0c0e',
  '#35c46f', '#21924f', '#e85449', '#c2382f', '#e0b23c', '#8a7030',
  '#5b8299', '#7f93ad', '#a97fd0', '#5fc4c0', '#d0a05a', '#ffffff',
];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v);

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
  swatch.title = 'Palette';

  const hex = el('input', 'cf-hex');
  hex.type = 'text';
  hex.spellcheck = false;
  hex.maxLength = 7;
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

  let pop = null;
  const closePop = () => {
    if (pop) { pop.remove(); pop = null; }
  };

  swatch.addEventListener('click', (e) => {
    e.stopPropagation();
    if (pop) return closePop();
    pop = el('div', 'cf-pop');
    const grid = el('div', 'cf-grid');
    for (const c of SWATCHES) {
      const b = el('button', 'cf-chip' + (c === current ? ' on' : ''));
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => { commit(c); closePop(); });
      grid.appendChild(b);
    }
    pop.appendChild(grid);

    /* The native picker, one click away. Kept because choosing a colour visually is a real need;
     * demoted because entering one you already know is the common one. */
    const native = el('input', 'cf-native');
    native.type = 'color';
    native.value = current;
    native.addEventListener('input', () => commit(native.value));
    const row = el('label', 'cf-more');
    row.append(native, el('span', null, 'More…'));
    pop.appendChild(row);

    document.body.appendChild(pop);
    const r = swatch.getBoundingClientRect();
    const p = pop.getBoundingClientRect();
    pop.style.left = Math.max(4, Math.min(r.left, innerWidth - p.width - 4)) + 'px';
    pop.style.top = (r.bottom + 4 + p.height > innerHeight ? r.top - p.height - 4 : r.bottom + 4) + 'px';
  });

  document.addEventListener('click', (e) => {
    if (pop && !pop.contains(e.target) && e.target !== swatch) closePop();
  });

  wrap.append(swatch, hex);
  return wrap;
}
