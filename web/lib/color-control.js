/* THE COLOUR CONTROL: one instrument, wherever a colour is chosen on a drawing.
 *
 * ------------------------------------------------------------------ what was wrong with two
 *
 * A colour on a drawing was set in two unrelated places that agreed about nothing. The floating
 * bar carried a palette grid, a "+" that opened the full picker and a drawn opacity slider; the
 * drawing's own settings window carried a short strip of eight swatches, no opacity and no fill at
 * all. Same object, same property, two controls, and only one of them could say the thing the
 * owner actually wanted to say.
 *
 * Worse, both of them spoke about opacity twice. The picker behind the "+" returns #rrggbbaa, the
 * slider beside it returns a percentage, and whichever one you reached for the other silently
 * multiplied - so a 40% red under a slider reading 100 painted at 40, and the same red after a
 * nudge of the slider painted at 20, with both controls insisting they were at their own value.
 *
 * ------------------------------------------------------------------ what this is instead
 *
 * One surface, and the caller decides only WHERE the two halves live:
 *
 *     openColourPop(anchor, {
 *       get: () => ({ colour: '#rrggbb', opacity: 0..100 }),
 *       set: ({ colour, opacity }, live) => …,
 *       noneLabel: 'No line',
 *     })
 *
 * `get`/`set` is the whole seam. A line keeps its opacity in `opacity`, a fill in `fillOpacity`,
 * a label in the alpha byte of its own colour - none of which this file knows or needs to. What
 * it guarantees is that a colour and its opacity are never both allowed to carry the same alpha.
 *
 * `live` is true while a slider is moving: the caller paints, and does not write history. It goes
 * false once on release, which is the commit.
 *
 * NO COLOUR AT ALL is a first-class answer here, not a slider at its floor. "I only want to change
 * the fill colour and remove the line colour around it" is the ordinary way to draw a highlighted
 * zone, and it has to be one click - so the channel that can be switched off says so in words.
 */

import { openColorPicker, splitOpacity, withOpacity } from './color-picker.js';
import { attachTip } from './chrome.js';

/* The reference's palette, as a grid: a neutral ramp, then seven hue rows in six tints from pale
   to deep. Fixed, so the same cell is the same colour in every window that shows it.
   TEN COLUMNS IN EVERY ROW. The greys used to be eight in a ten-wide grid, which left a two-cell
   hole in the top-right corner of the very first thing the eye lands on - a ragged grid is one of
   the loudest tells that nobody laid the thing out, and it cost two colours to fix. */
export const PALETTE_ROWS = [
  ['#ffffff', '#e0e3eb', '#c1c4cd', '#a3a6af', '#868993', '#787b86', '#5d606b', '#434651', '#2a2e39', '#000000'],
  ['#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#673ab7', '#9c27b0', '#e91e63'],
  ['#fccbcd', '#ffe0b2', '#fff9c4', '#c8e6c9', '#ace5dc', '#b2ebf2', '#bbd9fb', '#d1c4e9', '#e1bee7', '#f8bbd0'],
  ['#faa1a4', '#ffcc80', '#fff59d', '#a5d6a7', '#70ccbd', '#80deea', '#90bff9', '#b39ddb', '#ce93d8', '#f48fb1'],
  ['#f77c80', '#ffb74d', '#fff176', '#81c784', '#42bda8', '#4dd0e1', '#5b9cf6', '#9575cd', '#ba68c8', '#f06292'],
  ['#f7525f', '#ffa726', '#ffee58', '#66bb6a', '#22ab94', '#26c6da', '#3179f5', '#7e57c2', '#ab47bc', '#ec407a'],
  ['#b22833', '#f57c00', '#fbc02d', '#388e3c', '#056656', '#0097a7', '#1848cc', '#512da8', '#7b1fa2', '#c2185b'],
  ['#801922', '#e65100', '#f57f17', '#1b5e20', '#00332b', '#006064', '#0c3299', '#311b92', '#4a148c', '#880e4f'],
];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const clampPct = (v) => (v < 0 ? 0 : v > 100 ? 100 : v);
const norm = (c) => String(c || '').trim().toLowerCase();

/* One surface open at a time, and it is this module's, so a pop cannot be orphaned by the window
   that opened it. */
let live = null;

/** Shut whatever colour surface is open. Safe to call when there is none. */
export function closeColourPop() {
  if (live) live.close();
}

/** True while `anchor` is the button the open surface belongs to - so a second click closes it. */
export function colourPopOwner() {
  return live ? live.anchor : null;
}

/**
 * The colour surface, anchored under a button.
 *
 * @param {HTMLElement} anchor
 * @param {{get: () => {colour: string, opacity: number}, set: (v: {colour: string, opacity: number}, live: boolean) => void, noneLabel?: string|null, snapshot?: () => any, restore?: (s: any) => void, onClose?: () => void}} o
 * @returns {{close: () => void}}
 */
export function openColourPop(anchor, o) {
  const wasOwner = live && live.anchor === anchor;
  closeColourPop();
  if (wasOwner) return { close: () => {} };

  const pop = el('div', 'cc-pop');
  /* Declared before anything can reach for it: every control on this surface writes through this
     one function, and `paint` afterwards reads the value back out of the caller rather than
     trusting what was just sent. */
  let dragging = false;
  const set = (v, isLive = false) => {
    o.set(v, isLive);
    if (!isLive) paint();
  };
  const grid = el('div', 'cc-grid');
  const opaRow = el('div', 'cc-row cc-opa');
  const actRow = el('div', 'cc-row cc-act');

  /* --- the swatch grid ------------------------------------------------------------------ */
  const cells = [];
  for (const row of PALETTE_ROWS) {
    for (const c of row) {
      const sw = el('button', 'cc-sw');
      sw.type = 'button';
      sw.style.background = c;
      sw.dataset.c = c;
      sw.addEventListener('click', () => {
        /* A swatch sets the COLOUR. It does not touch the opacity - which is a separate decision,
           and one people make once and expect to keep while they try four reds against it. The
           one exception is a channel that is currently switched off: picking a colour for a line
           that has none plainly means "put the line back", and leaving it invisible would read as
           a dead palette. */
        const cur = o.get();
        set({ colour: c, opacity: cur.opacity > 0 ? cur.opacity : 100 });
      });
      cells.push(sw);
      grid.appendChild(sw);
    }
  }

  /* --- opacity: a drawn track, and a figure you can type into ---------------------------- */
  /* No separate "filled" portion behind the thumb. The track shows the colour ITSELF fading
     from nothing to solid over a checkerboard, so the control states the result rather than a
     number about it - the same idiom the full picker's alpha slider already uses, which is what
     makes the two read as one instrument. */
  const track = el('div', 'cc-track');
  const thumb = el('div', 'cc-thumb');
  track.appendChild(thumb);
  /* `txt` and `chip` are the control system's own roles - the text field and the small field
     button in controls.css. The cc- class beside each carries only this control's geometry, which
     is the arrangement that sheet asks for: paint there, layout here. */
  const pctIn = el('input', 'txt cc-pct');
  pctIn.type = 'text';
  pctIn.inputMode = 'numeric';
  pctIn.maxLength = 4;
  pctIn.setAttribute('aria-label', 'Opacity');
  /* THE UNIT LIVES IN THE FIELD, not in a sign parked outside it. A per-cent sign floating past
     the right edge of the box reads as a stray character rather than as part of the value, and it
     is the kind of half-millimetre that makes a control look assembled rather than designed. The
     field shows `40%` at rest and the bare figure the moment you are typing into it, which is the
     same contract the price fields in the coordinates tab keep. */
  pctIn.addEventListener('focus', () => {
    pctIn.value = pctIn.value.replace('%', '');
    pctIn.select();
  });
  opaRow.append(el('span', 'cc-label', 'Opacity'), track, pctIn);

  /* --- the two actions ------------------------------------------------------------------- */
  const none = el('button', 'chip cc-none');
  none.type = 'button';
  none.append(el('i', 'cc-slash'), el('span', null, o.noneLabel || 'None'));
  const custom = el('button', 'chip cc-custom');
  custom.type = 'button';
  const customSw = el('i', 'cc-customsw');
  const customHex = el('span', 'cc-hex');
  custom.append(customSw, customHex);
  attachTip(custom, 'Custom colour', '', null, false);
  if (o.noneLabel) actRow.appendChild(none);
  actRow.appendChild(custom);

  pop.append(grid, el('div', 'cc-rule'), opaRow, el('div', 'cc-rule'), actRow);

  /* --- state in, state out ---------------------------------------------------------------- */
  /* The slider, the figure, the swatch and the ring on the grid all say ONE number, so they are
     written from one place: read the truth back out of the caller rather than from whatever this
     surface last sent, or the two drift the first time a value is clamped somewhere else. */
  const paint = () => {
    const { colour, opacity } = o.get();
    const pct = clampPct(Math.round(Number(opacity)));
    const hex = norm(colour);
    for (const sw of cells) sw.classList.toggle('on', sw.dataset.c === hex && pct > 0);
    if (!dragging) {
      thumb.style.left = `${pct}%`;
      if (document.activeElement !== pctIn) pctIn.value = `${pct}%`;
    }
    /* The track wears the colour it is fading, over a checkerboard - so the control states the
       RESULT rather than a number about it. */
    track.style.setProperty('--cc-c', hex || '#ffffff');
    customSw.style.setProperty('--cc-c', hex || '#ffffff');
    customHex.textContent = hex || '#ffffff';
    none.classList.toggle('on', pct === 0);
    pop.classList.toggle('cc-off', pct === 0);
  };

  const at = (x) => {
    const r = track.getBoundingClientRect();
    return Math.round(clampPct(((x - r.left) / Math.max(1, r.width)) * 100));
  };
  const drag = (e, isLive) => {
    const pct = at(e.clientX);
    thumb.style.left = `${pct}%`;
    pctIn.value = document.activeElement === pctIn ? String(pct) : `${pct}%`;
    set({ colour: o.get().colour, opacity: pct }, isLive);
  };
  track.addEventListener('pointerdown', (e) => {
    dragging = true;
    track.setPointerCapture(e.pointerId);
    drag(e, true);
  });
  track.addEventListener('pointermove', (e) => {
    if (dragging) drag(e, true);
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { track.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    drag(e, false);
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  const commitPct = () => {
    const raw = pctIn.value.replace(/[^0-9]/g, '');
    const n = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(n)) { paint(); return; }
    set({ colour: o.get().colour, opacity: clampPct(Math.round(n)) });
  };
  pctIn.addEventListener('change', commitPct);
  pctIn.addEventListener('blur', commitPct);
  pctIn.addEventListener('keydown', (e) => {
    /* Arrows step it. A figure you can only type is a figure nobody nudges. */
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
    const now = Number(pctIn.value.replace(/[^0-9]/g, '')) || 0;
    set({ colour: o.get().colour, opacity: clampPct(now + step) });
  });

  /* OFF AND BACK ON, from one button. Off remembers nothing clever - it goes to zero, and coming
     back goes to full, because a line someone deliberately hid and then asked for again is a line
     they want to see, not one they want at the eleven per cent it happened to be at. */
  none.addEventListener('click', () => {
    const cur = o.get();
    set({ colour: cur.colour, opacity: cur.opacity > 0 ? 0 : 100 });
  });

  /* THE FULL PICKER, for the colour that is not on the grid. It hands back #rrggbbaa; the alpha
     is split off into this surface's own opacity rather than being allowed to ride along inside
     the colour, which is the whole reason the two used to fight. And a picker that is CANCELLED
     puts back exactly what was there when it opened - it previews live onto the chart, and until
     this was written a cancel left the preview behind. */
  custom.addEventListener('click', (e) => {
    e.stopPropagation();
    /* The caller's own snapshot when it has one - it can put back the keys that were never set,
       which `set(before)` cannot: before is a colour and a percentage, and writing those back
       turns four defaults into four settings. */
    const before = o.get();
    const snap = o.snapshot ? o.snapshot() : null;
    let applied = false;
    const put = (v, isLive) => {
      const s = splitOpacity(v);
      /* An opaque answer from the picker leaves the opacity alone: someone reaching past the grid
         for an exact hex has not thereby said anything about transparency. */
      set({ colour: s.hex, opacity: s.opacity < 100 ? s.opacity : before.opacity }, isLive);
    };
    openColorPicker(
      custom,
      withOpacity(splitOpacity(before.colour).hex, before.opacity),
      (v) => { applied = true; put(v, false); },
      () => {
        if (applied) return;
        if (snap && o.restore) { o.restore(snap); paint(); } else set(before, false);
      },
      (v) => put(v, true),
    );
  });

  document.body.appendChild(pop);
  paint();

  /* Under the button, flipped above when there is no room below, and never off the right edge. */
  const r = anchor.getBoundingClientRect();
  const p = pop.getBoundingClientRect();
  pop.style.left = `${Math.max(4, Math.min(r.left, innerWidth - p.width - 4))}px`;
  pop.style.top = `${r.bottom + 4 + p.height > innerHeight ? Math.max(4, r.top - p.height - 4) : r.bottom + 4}px`;

  const close = () => {
    if (live && live.pop === pop) live = null;
    pop.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    if (o.onClose) o.onClose();
  };
  /* The full picker is a separate floating surface, so a click inside it is NOT a click outside
     this one - without that line, reaching for a custom colour shut the control it belongs to. */
  const outside = (e) => {
    if (pop.contains(e.target) || anchor.contains(e.target)) return;
    if (e.target.closest && e.target.closest('.cp')) return;
    close();
  };
  /* ESCAPE DISMISSES THE TOP SURFACE AND STOPS THERE. On the way through to the chart it also
     deselects the drawing, so one press shut the colour control and threw away the selection it
     belonged to - which reads as the object being deleted. Captured, and stopped. */
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  };
  setTimeout(() => {
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
  }, 0);

  live = { pop, anchor, close };
  return { close };
}

/**
 * The control as a ROW CONTROL: a field-role button that shows the colour it holds, its opacity,
 * and opens the surface above. This is what a settings window puts beside a label, so that window
 * and the floating bar are the same instrument in two dresses rather than two controls.
 *
 * @param {{get: () => {colour: string, opacity: number}, set: (v: {colour: string, opacity: number}, live: boolean) => void, noneLabel?: string|null, snapshot?: () => any, restore?: (s: any) => void}} o
 * @returns {HTMLButtonElement}
 */
export function colourChip(o) {
  const b = el('button', 'chip cc-chip');
  b.type = 'button';
  const sw = el('i', 'cc-chipsw');
  const pct = el('span', 'cc-chippct');
  b.append(sw, pct);
  const paint = () => {
    const { colour, opacity } = o.get();
    const n = clampPct(Math.round(Number(opacity)));
    sw.style.setProperty('--cc-c', norm(colour) || '#ffffff');
    sw.style.setProperty('--cc-a', String(n / 100));
    b.classList.toggle('cc-off', n === 0);
    pct.textContent = n === 0 ? (o.noneLabel || 'None') : `${n}%`;
  };
  b.addEventListener('click', () => openColourPop(b, {
    get: o.get,
    set: (v, isLive) => { o.set(v, isLive); paint(); },
    noneLabel: o.noneLabel,
    snapshot: o.snapshot,
    restore: o.restore ? (s) => { o.restore(s); paint(); } : null,
  }));
  paint();
  return b;
}
