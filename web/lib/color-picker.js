/* A full colour picker: saturation square, hue slider, opacity slider, hex, presets.
 *
 * The compact swatch-and-hex field covers typing a value you already know, which is the common
 * case. It does not cover CHOOSING one - nudging a red until it stops fighting the candles, or
 * dropping a level's opacity so it sits behind the clusters instead of over them. That needs a
 * real instrument, and the native <input type="color"> is not it: it looks like nothing else in
 * the application and it cannot express alpha at all.
 *
 * Alpha is the reason this exists rather than a palette grid. Half the colours on a chart want to
 * be partly transparent, and until now that was unreachable from the settings entirely.
 *
 * Colours are carried as #rrggbb, or #rrggbbaa when alpha is below one - both of which
 * ctx.fillStyle and CSS accept directly, so nothing downstream needs to know this file exists.
 */

const PRESETS = [
  '#ffffff', '#e6e6e8', '#989ba3', '#6b6e76', '#3a3a41', '#1b1b1e', '#0c0c0e', '#000000',
  '#35c46f', '#21924f', '#0f6b38', '#5fc4c0', '#5b8299', '#7f93ad', '#3d7fd6', '#2b4f9e',
  '#e85449', '#c2382f', '#8f2420', '#d0a05a', '#e0b23c', '#8a7030', '#a97fd0', '#6d4a99',
];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const hex2 = (n) => Math.round(clamp01(n) * 255).toString(16).padStart(2, '0');

/** '#rrggbb' or '#rrggbbaa' -> {h,s,v,a}. Returns null when it is not a colour we carry. */
export function parse(value) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(value || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const a = m[2] ? parseInt(m[2], 16) / 255 : 1;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max, a };
}

export function toHex({ h, s, v, a }) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const seg = Math.floor((h % 360) / 60);
  const rgb = [
    [c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x],
  ][seg] || [0, 0, 0];
  const base = '#' + rgb.map((ch) => hex2(ch + m)).join('');
  // only carry the alpha byte when it means something: a stray 'ff' on every colour is noise
  return a >= 0.999 ? base : base + hex2(a);
}

/* ---------------------------------------------------------- one opacity, not two
 *
 * A colour that carries its own alpha byte, and a slider beside it that also says "opacity", are
 * two spellings of one number - and whichever one the user reaches for, the other silently
 * multiplies it: pick a 40% red from this picker while the slider reads 100 and you get 40; move
 * the slider to 50 and you get 20, with both controls still insisting they are at their own
 * value. So a surface that owns an opacity control splits the picker's answer the moment it
 * arrives - the colour keeps the six hex digits, the control keeps the percentage - and folds it
 * back in when the picker opens, so the picker still shows the truth.
 */

/** '#rrggbbaa' -> { hex: '#rrggbb', opacity: 0..100 }. An opaque colour comes back at 100. */
export function splitOpacity(value) {
  const p = parse(value);
  if (!p) return { hex: String(value || '#ffffff'), opacity: 100 };
  return { hex: toHex({ ...p, a: 1 }), opacity: Math.round(p.a * 100) };
}

/** The inverse: a colour and a percentage as one value, which ctx.fillStyle and CSS both take. */
export function withOpacity(hex, opacity) {
  const p = parse(hex);
  if (!p) return hex;
  const a = Number.isFinite(opacity) ? Math.max(0, Math.min(100, opacity)) / 100 : 1;
  return toHex({ ...p, a });
}

/**
 * Nothing leaves this window until Apply is pressed.
 *
 * A picker that wrote through on every pointer move repainted the chart sixty times a second
 * while a hue slider was moving, and - worse - a half-typed hex was a committed setting. Dragging
 * a slider is not a decision; pressing Apply is. Cancel, Escape and clicking away all discard,
 * which is the same contract every other window in the application already keeps.
 *
 * @param {HTMLElement} anchor  element to position against
 * @param {string} value        current colour
 * @param {(v: string) => void} onApply  called once, on Apply
 * @param {() => void} [onClose] called whenever the window goes away
 * @param {(v: string) => void} [onPreview] called on EVERY colour change while the picker is
 *   open, so the caller can paint the chart live behind the dialog. The caller owns reverting
 *   on a close without Apply - the picker cannot know what the preview touched.
 * @returns {{close: () => void}}
 */
export function openColorPicker(anchor, value, onApply, onClose, onPreview) {
  const start = parse(value) || { h: 0, s: 0, v: 1, a: 1 };
  let { h, s, v, a } = start;
  const initial = toHex(start);

  const pop = el('div', 'cp');

  /* --- saturation / value square --- */
  const sv = el('canvas', 'cp-sv');
  sv.width = 200;
  sv.height = 140;
  const svDot = el('i', 'cp-dot');
  const svWrap = el('div', 'cp-svwrap');
  svWrap.append(sv, svDot);

  const paintSV = () => {
    const c = sv.getContext('2d');
    // hue wash, then white to the left and black to the bottom - the standard SV field
    c.fillStyle = `hsl(${h} 100% 50%)`;
    c.fillRect(0, 0, sv.width, sv.height);
    const gx = c.createLinearGradient(0, 0, sv.width, 0);
    gx.addColorStop(0, '#fff');
    gx.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gx;
    c.fillRect(0, 0, sv.width, sv.height);
    const gy = c.createLinearGradient(0, 0, 0, sv.height);
    gy.addColorStop(0, 'rgba(0,0,0,0)');
    gy.addColorStop(1, '#000');
    c.fillStyle = gy;
    c.fillRect(0, 0, sv.width, sv.height);
    svDot.style.left = `${s * sv.width}px`;
    svDot.style.top = `${(1 - v) * sv.height}px`;
  };

  /* --- sliders --- */
  const hue = el('input', 'cp-slider cp-hue');
  hue.type = 'range';
  hue.min = 0;
  hue.max = 360;
  hue.step = 1;
  hue.value = String(Math.round(h));

  const alpha = el('input', 'cp-slider cp-alpha');
  alpha.type = 'range';
  alpha.min = 0;
  alpha.max = 100;
  alpha.step = 1;
  alpha.value = String(Math.round(a * 100));

  const alphaWrap = el('div', 'cp-alphawrap');
  alphaWrap.appendChild(alpha);

  /* --- readouts --- */
  const preview = el('span', 'cp-preview');
  const hexIn = el('input', 'cp-hex');
  hexIn.type = 'text';
  hexIn.spellcheck = false;
  hexIn.maxLength = 9;
  const pctOut = el('span', 'cp-pct');

  const emit = () => {
    const out = toHex({ h, s, v, a });
    preview.style.background = out;
    alphaWrap.style.setProperty('--cp-solid', toHex({ h, s, v, a: 1 }));
    pctOut.textContent = `${Math.round(a * 100)}%`;
    if (document.activeElement !== hexIn) hexIn.value = out;
    /* Every interaction funnels through here, so this one call IS the live preview. */
    if (onPreview) onPreview(out);
  };

  const sync = () => {
    hue.value = String(Math.round(h));
    alpha.value = String(Math.round(a * 100));
    paintSV();
    emit();
  };

  /* dragging continues outside the square, which is what stops the cursor "falling off" a colour
     mid-adjustment - the same reason the window manager uses pointer capture */
  const pickSV = (e) => {
    const r = sv.getBoundingClientRect();
    s = clamp01((e.clientX - r.left) / r.width);
    v = 1 - clamp01((e.clientY - r.top) / r.height);
    paintSV();
    emit();
  };
  sv.addEventListener('pointerdown', (e) => {
    sv.setPointerCapture(e.pointerId);
    pickSV(e);
  });
  sv.addEventListener('pointermove', (e) => {
    if (e.buttons) pickSV(e);
  });

  hue.addEventListener('input', () => {
    h = Number(hue.value);
    paintSV();
    emit();
  });
  alpha.addEventListener('input', () => {
    a = Number(alpha.value) / 100;
    emit();
  });

  hexIn.addEventListener('input', () => {
    let t = hexIn.value.trim();
    if (t && t[0] !== '#') t = '#' + t;
    if (/^#[0-9a-f]{3}$/i.test(t)) t = '#' + t.slice(1).split('').map((c) => c + c).join('');
    const p = parse(t);
    if (!p) return; // let them keep typing; nothing is committed until it parses
    ({ h, s, v, a } = p);
    sync();
  });

  /* --- presets --- */
  const grid = el('div', 'cp-grid');
  for (const c of PRESETS) {
    const b = el('button', 'cp-chip');
    b.style.background = c;
    b.title = c;
    b.addEventListener('click', () => {
      const p = parse(c);
      if (!p) return;
      h = p.h;
      s = p.s;
      v = p.v; // the preset sets the colour, NOT the opacity - that is a separate decision
      sync();
    });
    grid.appendChild(b);
  }

  /* --- footer --- */
  const foot = el('div', 'cp-foot');
  const cancel = el('button', 'cp-btn', 'Cancel');
  cancel.addEventListener('click', () => close());   // nothing was written; there is nothing to undo
  const ok = el('button', 'cp-btn cp-apply', 'Apply');
  ok.addEventListener('click', () => {
    onApply(toHex({ h, s, v, a }));
    close();
  });
  foot.append(el('span', 'spacer'), cancel, ok);

  /* Before and after, side by side. Judging a colour against the one it replaces is the whole
     job, and a single preview swatch cannot do it - it shows you where you are with no record of
     where you started. */
  const before = el('span', 'cp-before');
  before.style.background = initial;
  before.title = 'Current';
  preview.title = 'New';

  const row = el('div', 'cp-row');
  row.append(before, preview, hexIn, pctOut);

  pop.append(svWrap, hue, alphaWrap, row, grid, foot);
  pop.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.appendChild(pop);

  const r = anchor.getBoundingClientRect();
  const p = pop.getBoundingClientRect();
  pop.style.left = `${Math.max(6, Math.min(r.left, innerWidth - p.width - 6))}px`;
  pop.style.top = `${r.bottom + 6 + p.height > innerHeight ? Math.max(6, r.top - p.height - 6) : r.bottom + 6}px`;

  sync();

  function close() {
    pop.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    if (onClose) onClose();
  }
  const outside = (e) => {
    if (!pop.contains(e.target) && e.target !== anchor) close();
  };
  const onKey = (e) => {
    /* Stopped, not just handled: unstopped, the same press walks on to the chart and deselects the
       drawing this picker was opened from. Escape dismisses ONE surface. */
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Enter' && document.activeElement !== hexIn) {
      onApply(toHex({ h, s, v, a }));
      close();
    }
  };
  // the listener is added on the NEXT tick, or the click that opened it closes it immediately
  setTimeout(() => {
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
  }, 0);

  return { close };
}
