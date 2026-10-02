/* Where a marker tag sits, as a control you can read at a glance.
 *
 * Six positions: either end of the level's line, and above it, astride it or below it. That is a
 * grid, and the reference draws it as one - two columns by three rows of cells the size of a
 * pinhead, with the live one lit in the level's own colour. It is the right control because the
 * SHAPE of the control is the shape of the answer: nobody has to read "Left, below the line" and
 * translate it into a picture, because it already is one.
 *
 * A dropdown would need a hundred and twenty pixels per row to spell that out in words, and there
 * are two of these on every one of nine level rows. This needs seventeen.
 *
 * THE SEVENTH STATE IS INHERITANCE. A level whose value is 'Default' follows the two controls on
 * the Markers page, so someone who wants every label on the left changes one thing rather than
 * fifty-four. The widget still shows WHERE the tag is - the inherited cell is drawn hollow rather
 * than solid, so "following the default" and "set here" are one glance apart and neither is
 * hidden state. Clicking the lit cell hands it back to the default; clicking any other sets it.
 */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** Storage values. Stable strings, because they are written to disk and read by the renderer. */
export const POS_DEFAULT = 'Default';
export const POS_VALUES = [
  POS_DEFAULT,
  'Left above', 'Left on', 'Left below',
  'Center above', 'Center on', 'Center below',
  'Right above', 'Right on', 'Right below',
];

const SIDES = [['Left', 'left'], ['Center', 'center'], ['Right', 'right']];
const ALIGNS = [['above', 'above the line'], ['on', 'on the line'], ['below', 'below the line']];

/** 'Right below' -> { side: 'right', align: 'below' }; anything unknown reads as the default. */
export function readPos(value) {
  if (typeof value !== 'string') return null;
  const m = /^(Left|Center|Right) (above|on|below)$/.exec(value);
  if (!m) return null;
  return { side: m[1].toLowerCase(), align: m[2] };
}

/** The words for a value, for a tooltip and for anyone reading a template file. */
export function posLabel(value) {
  const p = readPos(value);
  if (!p) return 'Following the default';
  const align = ALIGNS.find(([k]) => k === p.align)[1];
  return p.side === 'center' ? `Center, ${align}` : `${p.side === 'left' ? 'Left' : 'Right'} end, ${align}`;
}

/**
 * @param {string} value              one of POS_VALUES
 * @param {(v: string) => void} onChange
 * @param {object} [opts]
 * @param {string} [opts.color]       the level's colour, so the lit cell is that level's colour
 * @param {() => string} [opts.fallback]  the value 'Default' currently resolves to, for the
 *                                    hollow cell and the tooltip. Read at paint time, because the
 *                                    default can change while this control is on screen.
 * @returns {HTMLElement}
 */
export function posField(value, onChange, opts = {}) {
  const host = el('span', 'pf');
  let current = value;

  const paint = () => {
    host.innerHTML = '';
    const inherited = !readPos(current);
    const shown = inherited ? (opts.fallback ? opts.fallback() : 'Right above') : current;
    const at = readPos(shown) || { side: 'right', align: 'above' };

    for (const [, align] of ALIGNS.map((a) => [a[0], a[0]])) {
      const row = el('span', 'pf-row');
      for (const [, side] of SIDES) {
        const on = at.side === side && at.align === align;
        const cell = el('button', `pf-cell${on ? ' on' : ''}${on && inherited ? ' inherit' : ''}`);
        cell.type = 'button';
        const v = `${side === 'left' ? 'Left' : side === 'center' ? 'Center' : 'Right'} ${align}`;
        cell.title = on && inherited
          ? `Following the default: ${posLabel(shown)}`
          : posLabel(v);
        if (on && opts.color) cell.style.setProperty('--pf-c', opts.color);
        cell.addEventListener('click', (e) => {
          e.preventDefault();
          /* Clicking the live cell hands the level back to the default. Any other cell pins it.
             One control, both directions, and no separate "reset" affordance to explain. */
          current = (!inherited && current === v) ? POS_DEFAULT : v;
          paint();
          onChange(current);
        });
        row.appendChild(cell);
      }
      host.appendChild(row);
    }
  };

  paint();
  return host;
}
