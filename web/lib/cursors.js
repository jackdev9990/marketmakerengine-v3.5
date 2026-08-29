/* THE POINTER ITSELF, not a painting of one.
 *
 * The cursor set used to be half native and half canvas: whatever you chose, the canvas kept its
 * `cursor: crosshair`, and Dot / Demonstration / Eraser were drawn into the chart on the next
 * animation frame. That is the glitch - the drawn mark trails the real pointer by a frame under a
 * system crosshair that never went away, so Dot read as a crosshair with a smear behind it and the
 * eraser as an icon swimming next to the arrow. Nothing can fix that from inside a canvas: the
 * compositor moves the OS cursor, we move ours, and the two never agree.
 *
 * So the chosen cursor IS the element's cursor. Zero lag by construction, one pointer on screen.
 *
 * The images are PNGs rendered here rather than SVG data URIs, because WebKit refuses SVG cursors
 * and drops the whole declaration when it sees one. Each is rendered at 1x and 2x and offered
 * through image-set() where the engine takes it, so a retina screen gets the sharp one.
 */

const SIZE = 32;          // CSS px; Windows hands the compositor a 32px hardware cursor
const cache = new Map();

/* image-set() in a cursor value is supported in Chrome/Edge (prefixed and not) and Firefox, and
   ignored wholesale by older WebKit - so ask the engine once, in a throwaway element, instead of
   sniffing the UA. */
const IMAGE_SET = (() => {
  try {
    const probe = document.createElement('div');
    const px = 'url(data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==)';
    for (const fn of ['image-set', '-webkit-image-set']) {
      probe.style.cursor = '';
      probe.style.cursor = `${fn}(${px} 1x, ${px} 2x) 0 0, auto`;
      if (probe.style.cursor) return fn;
    }
  } catch { /* no DOM (tests): fall through to the plain url form */ }
  return null;
})();

function render(paint, scale) {
  const c = document.createElement('canvas');
  c.width = SIZE * scale;
  c.height = SIZE * scale;
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  paint(ctx);
  return c.toDataURL('image/png');
}

/* A cursor has to read on a near-black chart AND on the light appearance, so every shape is a
   light body inside a dark outline - the same trick the OS cursors use. */
function outlined(ctx, path, { fill = '#fff', stroke = 'rgba(0,0,0,0.62)', width = 1.6 } = {}) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke(path);
  ctx.fillStyle = fill;
  ctx.fill(path);
}

/* Path2D.roundRect is young enough that a browser one release behind would throw here and take
   the cursor with it; arcTo is as old as canvas. */
function roundedRect(x, y, w, h, r) {
  const p = new Path2D();
  p.moveTo(x + r, y);
  p.arcTo(x + w, y, x + w, y + h, r);
  p.arcTo(x + w, y + h, x, y + h, r);
  p.arcTo(x, y + h, x, y, r);
  p.arcTo(x, y, x + w, y, r);
  p.closePath();
  return p;
}

const PAINT = {
  /* A quiet point at the pointer: what the reference calls Dot. Small enough to sit under a
     price without hiding it, outlined so it survives a white background. */
  dot(ctx) {
    const p = new Path2D();
    p.arc(16, 16, 3.2, 0, Math.PI * 2);
    outlined(ctx, p, { fill: '#fff', stroke: 'rgba(0,0,0,0.7)', width: 1.8 });
  },

  /* Demonstration: the presenter's mark. A soft red disc with a solid centre - big enough to find
     in a screen recording, transparent enough to keep the candles under it readable. */
  demo(ctx) {
    ctx.fillStyle = 'rgba(233,64,64,0.22)';
    ctx.beginPath();
    ctx.arc(16, 16, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(233,64,64,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(16, 16, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(233,64,64,0.95)';
    ctx.beginPath();
    ctx.arc(16, 16, 2.6, 0, Math.PI * 2);
    ctx.fill();
  },

  /* Eraser: the tool tilted the way a hand holds it, its working corner ON the hotspot, so the
     thing you are about to delete is the thing under the corner - not under an icon's centre. */
  eraser(ctx) {
    ctx.save();
    ctx.translate(5, 27);
    ctx.rotate(-Math.PI / 4);
    const body = roundedRect(0, -7.5, 19, 11, 2.4);
    outlined(ctx, body, { fill: '#fff', stroke: 'rgba(0,0,0,0.72)', width: 1.7 });
    /* the band that makes it an eraser rather than a rounded rectangle */
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(7.5, -7.5);
    ctx.lineTo(7.5, 3.5);
    ctx.stroke();
    ctx.restore();
  },
};

/* Where the click actually lands, per image. */
const HOTSPOT = { dot: [16, 16], demo: [16, 16], eraser: [5, 27] };

function imageCursor(kind, fallback) {
  if (cache.has(kind)) return cache.get(kind);
  let value = fallback;
  try {
    const [hx, hy] = HOTSPOT[kind];
    const one = `url(${render(PAINT[kind], 1)})`;
    const two = `url(${render(PAINT[kind], 2)})`;
    value = IMAGE_SET
      ? `${IMAGE_SET}(${one} 1x, ${two} 2x) ${hx} ${hy}, ${fallback}`
      : `${one} ${hx} ${hy}, ${fallback}`;
  } catch { /* no canvas: the keyword fallback is still a working pointer */ }
  cache.set(kind, value);
  return value;
}

/* The CSS cursor for a chosen cursor type. Cross and Arrow are the OS's own - nothing we could
   draw beats a native crosshair for crispness, and Arrow means "leave my pointer alone". */
export function cursorCss(type) {
  switch (type) {
    case 'arrow': return 'default';
    case 'dot': return imageCursor('dot', 'crosshair');
    case 'demo': return imageCursor('demo', 'crosshair');
    case 'eraser': return imageCursor('eraser', 'crosshair');
    default: return 'crosshair';
  }
}
