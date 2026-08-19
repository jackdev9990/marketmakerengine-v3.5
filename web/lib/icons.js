/* Icons: Lucide / Feather path data, verbatim.
 *
 * The previous icons were hand-authored 16px paths - a cursor sketched as a triangle, a brush as
 * one wobbly curve. Hand-drawn glyphs are exactly what reads as "generated": no optical
 * correction, inconsistent stroke logic, wrong terminal caps. The rule here is the same as for
 * every other visual asset in this project: use a HUMAN-DESIGNED set or nothing.
 *
 * These are Lucide (lucide.dev, ISC license) and its Feather ancestry, path data copied verbatim,
 * rendered on their own contract: 24x24 viewBox, stroke-width 2, round caps and joins, no fill.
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
  upload:      ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm17 8-5-5-5 5', 'M12 3v12'],
  minus:       ['M5 12h14'],
  maximize:    [{ r: [3, 3, 18, 18, 2] }],
  chevronUp:   ['m18 15-6-6-6 6'],
  chevronDown: ['m6 9 6 6 6-6'],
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
