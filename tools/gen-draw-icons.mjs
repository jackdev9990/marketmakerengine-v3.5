/* The DRAWING SYSTEM's icon family, on the reference terminal's own 28 grid.
 *
 * WHY A SECOND GRID. The chrome of this app wears Material Symbols Outlined 300 - see
 * gen-icons.mjs, which is the authority on that half and is not touched by this file. The
 * instruments are a different problem: nobody's general icon set contains a pitchfork, a
 * disjoint channel or a fixed-range volume profile, so those glyphs have always been ours. They
 * were drawn on a 24 box and STROKED, and beside the reference terminal's own rail they read
 * heavy and slightly cartoonish - the tell the owner pointed at.
 *
 * So this family is drawn the way that rail draws: measured off the running product rather than
 * remembered.
 *
 *   BOX        viewBox "0 0 28 28", ink from 3 to 25.
 *   WEIGHT     every line is a FILLED 1-unit bar, not a stroke. At 28px on screen that is one
 *              device pixel, which is why their toolbar looks engraved rather than drawn.
 *   HANDLES    an anchor is a 1-unit RING of outer radius 2.5 - never a disc, and never a
 *              different radius in two icons.
 *   CLEARANCE  a line that meets a ring stops 1 unit short of it, so the two never merge.
 *   MINIATURE  the icon is a small picture of what the tool draws.
 *   SILHOUETTE two tools in the same menu differ in OUTLINE, not in detail.
 *
 * The primitives below are the whole vocabulary. Nothing here transcribes anyone else's path
 * data: the geometry is generated from the shapes each instrument actually makes.
 *
 * Run this file. It writes web/lib/draw-icons.js, which is the drawing system's own module:
 * the chrome set in web/lib/icons.js is a SEPARATE family with its own generator, and neither
 * file touches the other.
 */

export const TV_BOX = '0 0 28 28';
export const T = 1;                 /* one unit: the hairline weight of the whole family */
export const RING_R = 2.5;          /* the anchor handle, outer radius */

/* ------------------------------------------------------------------ numbers */
const n = (v) => {
  const r = Math.round(v * 1000) / 1000;
  const s = String(r);
  return s.startsWith('0.') ? s.slice(1) : s.startsWith('-0.') ? '-' + s.slice(2) : s;
};
const P = (x, y) => `${n(x)} ${n(y)}`;

/* ------------------------------------------------------------- straight bars
 * A horizontal bar's stated y is its BOTTOM edge, which is how the reference writes them
 * (`M18 15h8v-1h-8z` is the arm of a crosshair sitting on y=15). */
export const H = (x1, x2, y, t = T) => `M${P(x1, y)}h${n(x2 - x1)}v${n(-t)}h${n(x1 - x2)}z`;
export const V = (x, y1, y2, t = T) => `M${P(x, y1)}v${n(y2 - y1)}h${n(t)}v${n(y1 - y2)}z`;

/* A bar at any angle: down the line, one unit across, back, close. */
export function L(x1, y1, x2, y2, t = T) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const px = (-dy / len) * t, py = (dx / len) * t;
  return `M${P(x1, y1)}l${P(dx, dy)}l${P(px, py)}l${P(-dx, -dy)}z`;
}

/* ------------------------------------------------------------ rings and dots
 * Two arcs with opposite sweeps: the outer runs one way, the inner the other, so the nonzero
 * fill rule leaves the middle open. A ring, not a disc. */
export function RING(cx, cy, r = RING_R, t = T) {
  const ri = r - t;
  return `M${P(cx - r, cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`
    + `M${P(cx - ri, cy)}a${n(ri)} ${n(ri)} 0 1 1 ${n(2 * ri)} 0a${n(ri)} ${n(ri)} 0 1 1 ${n(-2 * ri)} 0z`;
}
export const DOT = (cx, cy, r = 1.5) =>
  `M${P(cx - r, cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;

/* An ellipse outline, same trick with two radii. */
export function ELL(cx, cy, rx, ry, t = T) {
  const ix = rx - t, iy = ry - t;
  return `M${P(cx - rx, cy)}a${n(rx)} ${n(ry)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-2 * rx)} 0z`
    + `M${P(cx - ix, cy)}a${n(ix)} ${n(iy)} 0 1 1 ${n(2 * ix)} 0a${n(ix)} ${n(iy)} 0 1 1 ${n(-2 * ix)} 0z`;
}
export const CIRC = (cx, cy, r, t = T) => RING(cx, cy, r, t);

/* An open arc, one unit thick: out along the sweep, one unit across, back the other way.
 * Angles in DEGREES, screen-style: 0 is east and they grow clockwise, because y points down. */
export function ARC(cx, cy, r, deg1, deg2, t = T, sweep = 1) {
  const a1 = (deg1 * Math.PI) / 180, a2 = (deg2 * Math.PI) / 180;
  const pt = (a, rr) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  const big = Math.abs(a2 - a1) > Math.PI ? 1 : 0;
  const [x1, y1] = pt(a1, r), [x2, y2] = pt(a2, r);
  const ri = r - t;
  const [x3, y3] = pt(a2, ri), [x4, y4] = pt(a1, ri);
  return `M${P(x1, y1)}A${n(r)} ${n(r)} 0 ${big} ${sweep} ${P(x2, y2)}`
    + `L${P(x3, y3)}A${n(ri)} ${n(ri)} 0 ${big} ${sweep ? 0 : 1} ${P(x4, y4)}z`;
}

/* --------------------------------------------------------------- polygons
 * FILL is the solid shape. OUTLINE is the same shape hollowed by mitre-offsetting every vertex
 * inward by one unit - which is how a 1px outline keeps its corners sharp instead of growing the
 * rounded blobs a stroked path leaves at an acute angle. */
export const FILL = (pts) => 'M' + pts.map(([x, y]) => P(x, y)).join('L') + 'z';

const area2 = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a);
};

function offsetBy(pts, t, sign) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    const nrm = (p, q) => {
      const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
      return [(dy / len) * sign * t, (-dx / len) * sign * t];
    };
    const [ax, ay] = nrm(a, b), [cx, cy] = nrm(b, c);
    /* the two offset edges, intersected - the mitre */
    const p1 = [a[0] + ax, a[1] + ay], p2 = [b[0] + ax, b[1] + ay];
    const p3 = [b[0] + cx, b[1] + cy], p4 = [c[0] + cx, c[1] + cy];
    const d1 = [p2[0] - p1[0], p2[1] - p1[1]], d2 = [p4[0] - p3[0], p4[1] - p3[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-9) { out.push(p2); continue; }
    const s = ((p3[0] - p1[0]) * d2[1] - (p3[1] - p1[1]) * d2[0]) / den;
    out.push([p1[0] + d1[0] * s, p1[1] + d1[1] * s]);
  }
  return out;
}

/* Which way is IN depends on the winding of the points as they happen to be written, and getting
   it backwards draws the outline one unit OUTSIDE the shape - which still looks like an outline,
   so it is not caught by eye. Both are computed and the smaller one wins. */
function offsetInward(pts, t) {
  const a = offsetBy(pts, t, 1);
  const b = offsetBy(pts, t, -1);
  return area2(a) < area2(b) ? a : b;
}

export function OUTLINE(pts, t = T) {
  const inner = offsetInward(pts, t).reverse();
  return FILL(pts) + FILL(inner);
}

/* A rectangle outline, written straight rather than through the mitre solver. */
export const RECT = (x, y, w, h, t = T) =>
  `M${P(x, y)}h${n(w)}v${n(h)}h${n(-w)}z` + `M${P(x + t, y + t)}v${n(h - 2 * t)}h${n(w - 2 * t)}v${n(2 * t - h)}z`;

/* A cubic run, one unit thick: out along the curve, one unit across, back along the mirrored
 * curve. The control points carry the same offset as the ends, which is what every icon set does
 * at this size and is exact to within a fifth of a unit here. */
export function CURVE(x1, y1, c1x, c1y, c2x, c2y, x2, y2, t = T) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  const ox = (-dy / len) * t, oy = (dx / len) * t;
  return `M${P(x1, y1)}C${P(c1x, c1y)} ${P(c2x, c2y)} ${P(x2, y2)}`
    + `l${P(ox, oy)}C${P(c2x + ox, c2y + oy)} ${P(c1x + ox, c1y + oy)} ${P(x1 + ox, y1 + oy)}z`;
}

/* An arrow head, filled, pointing along (dx, dy) with its tip at (x, y). */
export function HEAD(x, y, dx, dy, len = 7, half = 3.2) {
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l, uy = dy / l;
  const bx = x - ux * len, by = y - uy * len;
  return FILL([[x, y], [bx - uy * half, by + ux * half], [bx + uy * half, by - ux * half]]);
}

/* ============================================================== THE FAMILY ==
 * Every glyph of the drawing system: the rail's groups, every row of every flyout, and the
 * cursor faces. Names match the `icon` field of the tool specs in web/lib/tools.js.
 */
export const TV_ICONS = {
  /* -- cursor faces -------------------------------------------------------
     A crosshair is gapped at the centre so the pixel under it stays readable - the only reason a
     charting crosshair has a gap at all. */
  cross: [H(3, 11, 15), H(18, 26, 15), V(14, 3, 11), V(14, 18, 26)],
  dotCursor: [DOT(14, 14, 3)],
  cursor: [OUTLINE([[8, 3.4], [20.6, 15.6], [14.3, 16.4], [17.9, 22.7], [15.3, 24.2], [11.7, 17.9], [8, 21.7]])],
  /* The presenter's spotlight: the pointer, and the ring it throws. */
  demoCursor: [OUTLINE([[6, 4], [16.2, 13.9], [11, 14.6], [13.9, 19.8], [11.6, 21.1], [8.7, 15.9], [6, 19.1]]),
    ARC(11, 12, 11, -52, 8), ARC(11, 12, 14.5, -46, 2)],
  /* The eraser, on its stroke: a chisel body at an angle over the line it has cleared. */
  eraserIcon: [OUTLINE([[14.6, 3.6], [24.4, 13.4], [14.8, 23], [4, 23], [4, 14.4]]),
    L(9.2, 8.9, 19.4, 19.1), H(3, 25, 25.5)],

  /* -- single lines -------------------------------------------------------
     Two anchors, one bar between them: the two-click grammar everything below inherits. */
  trend: [L(7.4, 20.6, 20.6, 7.4), RING(22.5, 5.5), RING(5.5, 22.5)],
  /* A ray leaves its anchor and never comes back, so it runs off the box. */
  rayIcon: [RING(5.5, 22.5), L(7.4, 20.6, 25, 3)],
  /* Extended both ways: no anchor to see, edge to edge. */
  extLine: [L(3, 25, 25, 3)],
  /* The line, and the readout it carries - the bracket IS the information. */
  infoLine: [L(5.4, 20.6, 13.6, 12.4), RING(4.5, 21.5), RING(14.5, 11.5),
    H(18, 25, 9), H(18, 23, 13), H(18, 25, 17)],
  /* The angle tool draws the arc it measures. */
  trendAngle: [H(3, 25, 24), L(3.7, 23.3, 20.6, 6.4), ARC(3, 23, 11, -45, 0), RING(22.5, 4.5)],
  /* A level across the whole chart, grabbed at one handle. */
  hline: [H(3, 5.5, 14.5), H(11.5, 25, 14.5), RING(8.5, 14)],
  ray: [RING(5.5, 14), H(9, 25, 14.5)],
  vline: [V(13.5, 3, 11), V(13.5, 17, 25), RING(14, 14)],
  crossLine: [H(3, 11, 14.5), H(17, 25, 14.5), V(13.5, 3, 11), V(13.5, 17, 25), RING(14, 14)],

  /* -- channels -----------------------------------------------------------
     Four instruments that are all "parallel diagonals" if you draw them literally, so each is
     drawn by what actually distinguishes it: a closed band, a fitted band around its own line,
     one flat side, and two segments that do not meet. */
  pChannel: [L(6, 15, 22, 6), L(7.5, 22, 23.5, 13), RING(4.5, 16), RING(23, 4.5), RING(23, 11.5)],
  regTrend: [L(4, 13, 24, 4), L(4, 18, 24, 9), L(4, 23, 24, 14),
    DOT(9, 15.4), DOT(14, 15.6), DOT(19, 12.6)],
  flatChan: [H(7, 21, 7), L(5.5, 22.5, 22.5, 14.5), RING(4.5, 6.5), RING(23.5, 6.5)],
  dChannel: [L(6.5, 12.5, 11.5, 8), L(16.5, 21, 21.5, 16.5), RING(4.5, 14), RING(13.5, 6), RING(14.5, 22.5), RING(23.5, 15)],

  /* THE FOUR FORKS. They were one picture under four names, which is four controls nobody can
     tell apart - the exact failure the SILHOUETTE rule exists for. What actually separates them is
     WHERE THE HANDLE MEETS THE HEAD, so that is what each one draws:
       standard   handle into the middle of the head, from its own anchor
       Schiff     handle from the END of the head
       modified   handle at an angle into the middle
       inside     the head closed at both ends - the fork drawn inside its own bounds
     Drawn at the angle they are actually used at, all four are short parallels crossed by a fifth
     line, which reads as hatching rather than as an object. Laid flat they are legible. */
  pitchforkIcon: [V(13.5, 8, 24), H(5, 23, 17), V(4.5, 10, 17), V(22.5, 10, 17), RING(14, 5.5)],
  schiffFork: [V(4.5, 8, 24), H(4.5, 23, 17), V(13.5, 10, 17), V(22.5, 10, 17), RING(5, 5.5)],
  mschiffFork: [L(4.5, 24, 12.6, 17.9), H(5, 23, 17), V(4.5, 10, 17), V(13.5, 10, 17), V(22.5, 10, 17)],
  insideFork: [V(13.5, 8, 24), H(5, 23, 17), H(5, 23, 10), V(4.5, 10, 17), V(22.5, 10, 17), RING(14, 5.5)],

  /* -- levels and profiles ------------------------------------------------
     Fibonacci: the two anchor levels run full width, the retracements between them are inset, and
     the spacing is deliberately uneven. Four equal rules are an alignment icon. */
  fib: [H(3, 25, 5), H(8, 25, 10), H(3, 25, 15), H(3, 20, 21), RING(5, 9.5), RING(22.5, 20.5)],
  /* Fixed range volume profile: an axis with the volume at each level lying off it. Bars of
     clearly unequal length - a histogram is the one thing a stack of rules cannot be read as. */
  frvp: [V(4, 4, 24), H(6, 14, 8), H(6, 22, 12), H(6, 11, 16), H(6, 18, 20)],
  /* Anchored VWAP: one anchor, and a curve. A volume-weighted average is never a straight line,
     which is also what tells it from the line tool. */
  vwap: [RING(4.5, 22.5), CURVE(6.6, 21.4, 12, 21, 14, 15, 16, 10), CURVE(16, 10, 18, 5.5, 21, 4, 25, 3.6)],

  /* -- positions ----------------------------------------------------------
     Entry low with the target above (long) or entry high with the target below (short), so the
     pair are mirror silhouettes. Taller than wide, which is how the tool is dragged. */
  longPos: [RECT(5, 3, 18, 22), H(5, 23, 17), HEAD(14, 6.5, 0, -1, 4.5, 3), V(13.5, 10, 15.5)],
  shortPos: [RECT(5, 3, 18, 22), H(5, 23, 11), HEAD(14, 21.5, 0, 1, 4.5, 3), V(13.5, 12.5, 18)],

  /* -- brushes and marks --------------------------------------------------
     The brush is the tool; the highlighter is the BAND it lays down, which is the only solid
     block anywhere in the family and the reason the two never read alike. */
  brush: [OUTLINE([[19.6, 4.4], [23.6, 8.4], [13.4, 18.6], [9.4, 14.6]]),
    OUTLINE([[9.4, 14.6], [13.4, 18.6], [10.5, 21.5], [4.5, 23.5], [6.5, 17.5]])],
  highlighter: [OUTLINE([[18, 3.5], [23.5, 9], [13, 19.5], [7.5, 14]]), L(11.4, 8.6, 18.4, 15.6),
    RECT(4, 21.5, 20, 3.5, 1.75)],
  /* A line that ends in a point: the arrow, and the two marks that stamp one. */
  arrowTool: [L(6, 22, 18.2, 9.8), HEAD(23, 5, 1, -1, 8, 3.4), RING(4.5, 23.5)],
  /* OUTLINED, like everything else in this column.
   *
   * These two were the only SOLID glyphs in the family - a filled block of ink beside fifty-four
   * hairlines, two and a half times the weight of the median glyph. On the rail they read as two
   * black stamps in a column of drawn marks, which is the "small solid shapes" failure the header
   * of this file warns about, arrived at from the other direction. The silhouette is the same
   * arrow; only the weight joins the family. */
  arrowMarkUp: [OUTLINE([[14, 3], [22, 13], [17.5, 13], [17.5, 25], [10.5, 25], [10.5, 13], [6, 13]])],
  arrowMarkDown: [OUTLINE([[14, 25], [22, 15], [17.5, 15], [17.5, 3], [10.5, 3], [10.5, 15], [6, 15]])],

  /* -- shapes -------------------------------------------------------------
     Widened until the difference survives 13px: a slightly-squashed circle does not read as an
     ellipse, so the ellipse is properly wide. */
  rect: [RECT(3, 6, 22, 16)],
  rotrectTool: [OUTLINE([[3.2, 16.4], [12.6, 4.6], [24.8, 11.6], [15.4, 23.4]])],
  circleTool: [CIRC(14, 14, 10.5)],
  ellipseTool: [ELL(14, 14, 11.5, 7.5)],
  triangleTool: [OUTLINE([[14, 4.5], [24.5, 23.5], [3.5, 23.5]])],
  polylineTool: [L(5.6, 20.2, 10.4, 11.8), L(11.9, 12.1, 17.1, 17.9), L(18.3, 17.2, 23.2, 7.4),
    RING(4, 22.5), RING(11, 10.5), RING(18, 19.5), RING(24, 5.5)],
  pathTool: [CURVE(3.5, 20.5, 7, 22.5, 8, 7.5, 13, 7.5), CURVE(13, 7.5, 16.6, 7.5, 16.6, 15.6, 18.6, 17.6),
    HEAD(24.5, 21.5, 1, .85, 7.5, 3.4)],
  /* Three tools that all bend, separated by WHAT bends: a symmetric arc struck between two
     points, one asymmetric curve pulled by a single handle, and an S pulled by two. */
  arcTool: [ARC(14, 20.5, 9.5, 180, 360), RING(4.5, 20.5), RING(23.5, 20.5)],
  curveTool: [CURVE(6, 21.5, 13, 21.5, 16, 15, 19, 7), RING(4.5, 22), RING(20.5, 5.5)],
  dcurveTool: [CURVE(6, 21.5, 9, 21.5, 9, 7.5, 14, 7.5), CURVE(14, 7.5, 19, 7.5, 19, 21.5, 22, 21.5),
    RING(4.5, 22), RING(23.5, 22), RING(14, 6)],

  /* -- text ---------------------------------------------------------------
     A T with a base serif, which is the letter as a TYPE tool draws it rather than as a
     sans-serif alphabet contains it. */
  text: [H(7, 21, 7), V(13.5, 6, 23), H(10.5, 17.5, 24)],

  /* -- measurers ----------------------------------------------------------
     What each one reports: a price extent, a date extent, and both at once. */
  measure: [OUTLINE([[3.2, 18.2], [18.2, 3.2], [24.8, 9.8], [9.8, 24.8]]),
    L(7.2, 14.2, 10.7, 17.7), L(11.2, 10.2, 14.7, 13.7), L(15.2, 6.2, 18.7, 9.7)],
  prange: [H(4, 24, 5), H(4, 24, 23), V(13.5, 8, 20), HEAD(14, 7, 0, -1, 4, 2.8), HEAD(14, 21, 0, 1, 4, 2.8)],
  drange: [V(4, 4, 24), V(23, 4, 24), H(8, 20, 14.5), HEAD(6, 14, -1, 0, 4, 2.8), HEAD(22, 14, 1, 0, 4, 2.8)],
  dprange: [RECT(4, 5, 20, 18), H(9, 19, 14.5), V(13.5, 9, 19),
    HEAD(7.5, 14, -1, 0, 3.5, 2.5), HEAD(20.5, 14, 1, 0, 3.5, 2.5),
    HEAD(14, 7.5, 0, -1, 3.5, 2.5), HEAD(14, 20.5, 0, 1, 3.5, 2.5)],

  /* The legacy two-sided position tool: both targets on one box. */
  position: [RECT(5, 3, 18, 22), H(5, 23, 14), HEAD(14, 6, 0, -1, 4, 2.8), HEAD(14, 22, 0, 1, 4, 2.8)],

  /* -- rail furniture -----------------------------------------------------
     The controls that live in the tool column and therefore belong to this family rather than to
     the chrome: zoom-to-region, tool search, the object list, and the snap magnet. */
  zoomIn: [CIRC(12.5, 12.5, 8), L(18.4, 18.4, 24.6, 24.6, 1.6), H(9, 16, 13), V(12, 9, 16)],
  search: [CIRC(12.5, 12.5, 8), L(18.4, 18.4, 24.6, 24.6, 1.6)],
  objects: [RECT(3, 4, 4.5, 4.5), H(11, 25, 8), RECT(3, 11.75, 4.5, 4.5), H(11, 25, 15.75),
    RECT(3, 19.5, 4.5, 4.5), H(11, 20, 23.5)],
  /* The foot of the column: the five switches that act on drawings rather than making one.
     Stay-in-drawing-mode is the pencil with the latch on it - a pencil ALONE is the brush, and
     two tools in one column may not share a silhouette. */
  keepTool: [OUTLINE([[4.4, 17.6], [12.4, 9.6], [15.4, 12.6], [7.4, 20.6], [3.4, 21.6]]),
    OUTLINE([[13.8, 7.2], [16.8, 10.2], [19.1, 7.9], [16.1, 4.9]]),
    RECT(15, 18, 11, 8), ARC(20.5, 18, 3.5, 180, 360)],
  lockTool: [RECT(5, 12, 18, 13), ARC(14, 12, 5.5, 180, 360), DOT(14, 18, 1.8)],
  hideTool: [CURVE(3, 14, 8, 6.5, 20, 6.5, 25, 14), CURVE(25, 14, 20, 21.5, 8, 21.5, 3, 14),
    CIRC(14, 14, 4)],
  trashTool: [H(4, 24, 7), RECT(7, 7, 14, 18), V(11.5, 11, 21), V(15.5, 11, 21), H(11, 17, 4)],

  /* There is no magnet in any general icon set. This is the horseshoe every snap control has
     worn since the first drawing program, at this family's weight. */
  magnet: [ARC(14, 13, 10, 180, 360), ARC(14, 13, 5.5, 180, 360),
    V(4, 13, 21), V(8.5, 13, 21), V(18.5, 13, 21), V(23, 13, 21),
    H(4, 9.5, 22), H(18.5, 24, 22)],
};

/* The rail's own chevron, on the reference's 10x16 strip rather than on the 28 box: a caret this
 * small drawn inside a 28 grid lands between pixels and goes fuzzy. */
export const TV_STRIP = {
  caretRight: { box: '0 0 10 16', parts: ['M.6 1.4l1.4-1.4 8 8-8 8-1.4-1.4 6.4-6.6-6.4-6.6z'] },
};
/* ------------------------------------------------------------------- EMIT
 * One module out: web/lib/draw-icons.js. It carries the table and the two builders the drawing
 * system needs, and it imports nothing - a generated module with a dependency is a generated
 * module that breaks when the dependency moves.
 *
 * The text is built by a function rather than at load, so that IMPORTING this file - which the
 * verifier and the contact sheet both do - writes nothing and costs nothing.
 */
const lit = (parts) => '[\n    ' + parts.map((d) => JSON.stringify(d)).join(',\n    ') + ',\n  ]';

export function moduleText() {
  const body = Object.entries(TV_ICONS).map(([name, parts]) => `  ${name}: ${lit(parts)},`).join('\n');
  const strip = Object.entries(TV_STRIP)
    .map(([name, v]) => `  ${name}: { box: ${JSON.stringify(v.box)}, parts: ${lit(v.parts)} },`).join('\n');
  return `/* The drawing system's icon family. GENERATED by tools/gen-draw-icons.mjs - do not hand-edit.
 *
 * Read that file for why this family exists and what its rules are. In short: the instruments are
 * drawn on the reference terminal's own 28 box as FILLED one-unit hairlines, because that is what
 * makes a charting rail read as engraved rather than as a row of small solid shapes.
 *
 * This is NOT the chrome set. web/lib/icons.js holds that one, it has its own generator and its
 * own source, and the two families never resolve into each other: the rail and the tool flyouts
 * ask here first, everything else asks there.
 */

export const DRAW_BOX = ${JSON.stringify(TV_BOX)};

export const DRAW_ICONS = {
${body}
};

/* Glyphs that are not on the 28 box: the rail's own chevron is drawn on the narrow strip it
   occupies, because a caret that small inside a 28 grid lands between pixels and goes soft. */
export const DRAW_STRIP = {
${strip}
};

/** Does the drawing family have this name? The rail asks before falling back to the chrome set. */
export const hasDrawIcon = (name) => Object.hasOwn(DRAW_ICONS, name) || Object.hasOwn(DRAW_STRIP, name);

/** One glyph as an SVG element, sized in CSS pixels. Filled, never stroked. */
export function drawIcon(name, size = 28) {
  const ns = 'http://www.w3.org/2000/svg';
  const strip = DRAW_STRIP[name];
  const parts = strip ? strip.parts : DRAW_ICONS[name];
  if (!parts) return null;
  const box = strip ? strip.box : DRAW_BOX;
  const [, , bw, bh] = box.split(' ').map(Number);
  const long = Math.max(bw, bh);
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', box);
  svg.setAttribute('width', String(Math.round((size * bw) / long)));
  svg.setAttribute('height', String(Math.round((size * bh) / long)));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of parts) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

/** The same, as markup - for the places that build a row from a template string. */
export function drawIconHTML(name, size = 28) {
  const el = drawIcon(name, size);
  return el ? el.outerHTML : '';
}
`;
}

if (import.meta.main) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync('web/lib/draw-icons.js', moduleText());
  console.log(`wrote web/lib/draw-icons.js - ${Object.keys(TV_ICONS).length} instruments, `
    + `${Object.keys(TV_STRIP).length} strip glyph`);
}
