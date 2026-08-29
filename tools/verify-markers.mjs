/* Marker shapes.
 *
 * The two places that draw bubbles - liquidations and big trades - each had their own idea of what
 * a Diamond was, and the big-trades one sized every shape from the radius at face value. A square
 * drawn that way reaches r*1.41 into its corners and covers four r-squared against a circle's
 * 3.14, so switching shape made every print look a third bigger. On a chart whose entire message
 * is SIZE that is not a cosmetic difference, and nothing anywhere was checking it.
 *
 *   node tools/verify-markers.mjs
 */

import { markerPath } from '../web/lib/draw.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* Trace a path into points, then measure it. A circle is approximated by its own known area, since
 * arc() does not produce vertices. */
function traceArea(shape, r, dir = 1) {
  const pts = [];
  let circle = null;
  const ctx = {
    beginPath() { pts.length = 0; circle = null; },
    moveTo(x, y) { pts.push([x, y]); },
    lineTo(x, y) { pts.push([x, y]); },
    closePath() {},
    rect(x, y, w, h) { pts.push([x, y], [x + w, y], [x + w, y + h], [x, y + h]); },
    arc(x, y, rr) { circle = Math.PI * rr * rr; },
  };
  markerPath(ctx, shape, 0, 0, r, dir);
  if (circle != null) return { area: circle, pts: [] };
  // shoelace
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return { area: Math.abs(a) / 2, pts };
}

const R = 20;
const circle = traceArea('Circle', R).area;

for (const shape of ['Square', 'Diamond', 'Triangle']) {
  const { area } = traceArea(shape, R);
  const off = Math.abs(area - circle) / circle;
  check(`${shape} covers the same area as the circle`, off < 0.02,
    `${area.toFixed(0)} against ${circle.toFixed(0)}, off by ${(off * 100).toFixed(1)}%`);
}

/* An unknown shape must fall back to a circle rather than draw nothing. A settings value from an
   older build, or a typo in a preset, would otherwise silently erase every marker on the chart. */
check('an unknown shape falls back to a circle',
  Math.abs(traceArea('Hexagon', R).area - circle) < 1);

/* The triangle carries the side. Longs are forced DOWN and shorts UP, so the two must not be the
   same path - the whole point is reading the side without relying on colour. */
const down = traceArea('Triangle', R, 1).pts;
const up = traceArea('Triangle', R, -1).pts;
check('the triangle points down for longs', down[0][1] > 0, JSON.stringify(down[0]));
check('the triangle points up for shorts', up[0][1] < 0, JSON.stringify(up[0]));
check('both orientations are the same size',
  Math.abs(traceArea('Triangle', R, 1).area - traceArea('Triangle', R, -1).area) < 0.01);

/* Every shape must stay inside a sane bound of the radius, or a marker overlaps its neighbours at
   a size the auto-scaler thought it had capped. The bound is 1.6 rather than something tighter
   because equal AREA and equal REACH are different constraints and area is the one that matters:
   a triangle covering as much ink as a circle necessarily reaches further, and shrinking it to fit
   a tidier bound would make triangles read as smaller prints. */
for (const shape of ['Square', 'Diamond', 'Triangle']) {
  const { pts } = traceArea(shape, R);
  const reach = Math.max(...pts.map(([x, y]) => Math.hypot(x, y)));
  check(`${shape} stays within 1.6x the radius`, reach <= R * 1.6 + 0.01,
    `reaches ${reach.toFixed(1)} from a radius of ${R}`);
}

console.log(`\n${failed ? failed + ' FAILING' : 'all marker checks pass'}`);
process.exitCode = failed ? 1 : 0;
