/* Icons: Lucide / Feather path data, verbatim.
 *
 * The previous icons were hand-authored 16px paths - a cursor sketched as a triangle, a brush as
 * one wobbly curve. Hand-drawn glyphs are exactly what reads as "generated": no optical
 * correction, inconsistent stroke logic, wrong terminal caps. The rule here is the same as for
 * every other visual asset in this project: use a HUMAN-DESIGNED set or nothing.
 *
 * These are Lucide (lucide.dev, ISC license) and its Feather ancestry, path data copied verbatim.
 *
 * The STROKE contract is Lucide's own: 2px, round caps, round joins.
 *
 * It was 1.5px with butt caps and miter joins for a while, to make the icons read as a Win32
 * application's. That was the same error the typography made - dressing a web product as a desktop
 * binary - and it cost more here than it did there, because a 1.5px butt-capped stroke at 15px
 * lands between pixels and renders as a spindly, slightly broken hairline. Thin is not the same as
 * refined. Lucide's proportions were drawn FOR round caps at 2, and at that weight they read
 * crisp and deliberate, which is the whole reason to use a designed set.
 * Straight-line tools (vline, fib, linreg) are bare geometry - a straight stroke has no design to
 * get wrong - drawn under the same stroke contract so they sit in the set.
 *
 * A part is a path `d` string, or { c: [cx, cy, r] } for a circle, or { r: [x, y, w, h, rx] }.
 */

export const LUCIDE = {
  /* drawing tools */
  cursor:   ['m3 3 7.07 16.97 2.51-7.39 7.39-2.51L3 3', 'm13 13 6 6'],
  cross:    [{ c: [12, 12, 10] }, 'M22 12h-4', 'M6 12H2', 'M12 6V2', 'M12 22v-4'],
  trend:    ['M16 7h6v6', 'm22 7-8.5 8.5-5-5L2 18'],
  ray:      ['M18 8L22 12L18 16', 'M2 12H22'],
  hline:    ['M5 12h14'],
  vline:    ['M12 4v16'],
  rect:     [{ r: [3, 3, 18, 18, 2] }],
  fib:      ['M3 6h18', 'M3 12h18', 'M3 18h18'],
  linreg:   ['m3 20 14-14', 'm7 22 14-14'],
  vwap:     ['M22 12h-4l-3 9L9 3l-3 9H2'],
  position: [{ r: [3, 3, 18, 18, 2] }, 'M3 12h18'],
  /* A profile: bars of different lengths stacked against an axis. Bare geometry under the same
     stroke contract as the Lucide set, because no icon set has this shape. */
  frvp:     ['M4 4v16', 'M4 7h13', 'M4 11h7', 'M4 15h16', 'M4 19h5'],
  measure:  [
    'M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0Z',
    'm14.5 12.5 2-2', 'm11.5 9.5 2-2', 'm8.5 6.5 2-2', 'm17.5 15.5 2-2',
  ],
  brush: [
    'M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08',
    'M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z',
  ],
  text: ['M4 7V4h16v3', 'M9 20h6', 'M12 4v16'],

  /* chrome */
  settings: [
    'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z',
    { c: [12, 12, 3] },
  ],
  pencil: ['M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z'],
  trash: [
    'M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6',
    'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M10 11v6', 'M14 11v6',
  ],
  x:           ['M18 6 6 18', 'm6 6 12 12'],
  lock:        [{ r: [3, 11, 18, 11, 2] }, 'M7 11V7a5 5 0 0 1 10 0v4'],
  unlock:      [{ r: [3, 11, 18, 11, 2] }, 'M7 11V7a5 5 0 0 1 9.9-1'],
  ellipsis:    [{ c: [5, 12, 1] }, { c: [12, 12, 1] }, { c: [19, 12, 1] }],
  layers:      ['m12 2 9 5-9 5-9-5 9-5z', 'm3 12 9 5 9-5', 'm3 17 9 5 9-5'],
  clock:       [{ c: [12, 12, 9] }, 'M12 7v5l3 2'],
  search:      [{ c: [11, 11, 7] }, 'm21 21-4.3-4.3'],
  bell:        ['M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', 'M13.7 21a2 2 0 0 1-3.4 0'],
  rewind:      ['m11 19-9-7 9-7v14z', 'm22 19-9-7 9-7v14z'],
  grid:        [{ r: [3, 3, 7, 7, 1] }, { r: [14, 3, 7, 7, 1] }, { r: [3, 14, 7, 7, 1] }, { r: [14, 14, 7, 7, 1] }],
  sun:         [{ c: [12, 12, 4] }, 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4',
                'M2 12h2', 'M20 12h2', 'M6.3 17.7l-1.4 1.4', 'M19.1 4.9l-1.4 1.4'],
  keyboard:    [{ r: [2, 6, 20, 12, 2] }, 'M6 10h.01', 'M10 10h.01', 'M14 10h.01', 'M18 10h.01', 'M8 14h8'],
  send:        ['M22 2 11 13', 'M22 2l-7 20-4-9-9-4 20-7z'],
  eye:         ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z', { c: [12, 12, 3] }],
  eyeOff:      ['M10.7 5.1A9.9 9.9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.9',
                'M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 4.7-1.2',
                'm2 2 20 20'],
  upload:      ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm17 8-5-5-5 5', 'M12 3v12'],
  minus:       ['M5 12h14'],
  maximize:    [{ r: [3, 3, 18, 18, 2] }],
  chevronUp:   ['m18 15-6-6-6 6'],
  plus:     ['M5 12h14', 'M12 5v14'],
  moveVert: ['M12 2v20', 'm8 6 4-4 4 4', 'm8 18 4 4 4-4'],
  toEnd:    ['M2 12h14', 'm11 7 5 5-5 5', 'M20 5v14'],
  chevronDown: ['m6 9 6 6 6-6'],
  /* Lucide calendar and arrow-up-down, verbatim: the Select Period window's Go To Date and
     time-zone buttons. */
  calendar: [{ r: [3, 4, 18, 18, 2] }, 'M16 2v4', 'M8 2v4', 'M3 10h18'],
  undo:     ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11'],
  sync:     ['m21 16-4 4-4-4', 'M17 20V4', 'm3 8 4-4 4 4', 'M7 4v16'],
  /* Lucide redo-2 and camera, verbatim: the toolbar's redo arrow and the snapshot button. */
  redo:     ['m15 14 5-5-5-5', 'M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13'],
  /* Lucide magnet, for the rail's snap toggle. */
  magnet:   ['m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15',
             'm5 8 4 4', 'm12 15 4 4'],
  camera:   ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z',
             { c: [12, 13, 3] }],
  /* Lucide star, verbatim: the pickers' favourites toggle. */
  star:     ['M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'],
  /* Lucide check and chevron-right, verbatim: menu ticks and submenu arrows. Text '✓' and '›'
     rendered at whatever size and baseline the fallback font chose, which is the single most
     repeated cheap tell in a menu system. */
  check:        ['M20 6 9 17l-5-5'],
  chevronRight: ['m9 6 6 6-6 6'],
  chevronLeft:  ['m15 6-6 6 6 6'],
  /* Lucide play / pause / skip-back / skip-forward, verbatim: the replay transport. Words and
     text triangles ('PLAY', '◀') are what a transport looks like when nobody drew it. */
  play:        ['M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z'],
  pause:       [{ r: [14, 3, 5, 18, 1] }, { r: [5, 3, 5, 18, 1] }],
  skipBack:    ['M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z', 'M3 20V4'],
  skipForward: ['M21 4v16', 'M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z'],
};

/**
 * Build one icon. Rendered on Lucide's own contract - that contract is most of why the originals
 * look drawn by a person: stroke 2 at 24px scales optically at any size, round joins everywhere.
 */
export function lucide(name, size = 15) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const part of LUCIDE[name] ?? LUCIDE.cursor) {
    let n;
    if (typeof part === 'string') {
      n = document.createElementNS(ns, 'path');
      n.setAttribute('d', part);
    } else if (part.c) {
      n = document.createElementNS(ns, 'circle');
      n.setAttribute('cx', String(part.c[0]));
      n.setAttribute('cy', String(part.c[1]));
      n.setAttribute('r', String(part.c[2]));
    } else {
      n = document.createElementNS(ns, 'rect');
      n.setAttribute('x', String(part.r[0]));
      n.setAttribute('y', String(part.r[1]));
      n.setAttribute('width', String(part.r[2]));
      n.setAttribute('height', String(part.r[3]));
      n.setAttribute('rx', String(part.r[4] ?? 0));
    }
    svg.appendChild(n);
  }
  return svg;
}

/** The same icon as an HTML string, for the surfaces that compose with innerHTML. */
export function lucideHTML(name, size = 15) {
  return lucide(name, size).outerHTML;
}

/* The SAME icons on canvas.
 *
 * The chart's chrome - the pane gears, the navigation strip - is painted, not DOM, so it cannot
 * use the SVG above. It used hand-authored 16px paths instead, which is precisely the split that
 * lets two icon sets drift apart: one set designed, one sketched, in the same window.
 *
 * Path2D parses SVG path data, so the identical strings render on canvas. The set is authored on
 * a 24x24 grid with stroke-width 2, so the transform scales to the requested size and the stroke
 * width scales with it - otherwise a 14px icon keeps a 2px stroke and reads as a crayon drawing.
 */
/* Path2D objects are cached: the navigation strip repaints every frame, and re-parsing the same
 * path strings sixty times a second is pure waste. Path2D is also a BROWSER global - node-canvas
 * exports it rather than defining it - so a headless render degrades to the circles and rects
 * instead of throwing. */
const pathCache = new Map();
const hasPath2D = typeof Path2D !== 'undefined';

function cachedPath(d) {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

export function drawLucide(ctx, name, cx, cy, size, color) {
  const parts = LUCIDE[name] ?? LUCIDE.cursor;
  const k = size / 24;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(k, k);
  /* The SAME stroke contract as the SVG build above: 2 at 24px, round caps, round joins. It ran
     at 1.5 with butt caps for a while, which after the scale transform landed under a pixel and
     rendered the canvas icons as spindly hairlines next to their DOM twins. One set, one weight. */
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const part of parts) {
    if (typeof part === 'string') {
      if (hasPath2D) ctx.stroke(cachedPath(part));
    } else if (part.c) {
      ctx.beginPath();
      ctx.arc(part.c[0], part.c[1], part.c[2], 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const [x, y, w, h, r] = part.r;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r ?? 0);
      else ctx.rect(x, y, w, h);
      ctx.stroke();
    }
  }
  ctx.restore();
}
