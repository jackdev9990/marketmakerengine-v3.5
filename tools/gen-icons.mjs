/* Generate web/lib/icons.js's path table.
 *
 * ONE SET. That is the whole point of this file.
 *
 * The table used to be pulled from three places at once - Iconoir for part of the chrome, Tabler
 * for whatever Iconoir's map had missed, and a block of hand-plotted geometry for the charting
 * tools - and mixing three drawing languages in one toolbar is exactly what reads as machine-made.
 * Iconoir draws a 1.5px stroke on a 24 grid with 0.6 corner radii and solid r=1 control dots;
 * Tabler draws 2px with different terminals; the hand-plotted block obeyed neither. Put them in a
 * row and the seams are visible without knowing why.
 *
 * SOURCE: Iconoir 7 (MIT, iconoir.com), path data verbatim. 1383 icons, which is deep enough that
 * almost every slot in this app can be filled by a real member of the set rather than by something
 * approximated. Everything that CAN come from Iconoir does.
 *
 * AUTHORED is the short remainder: the instruments no general icon set contains - a Fibonacci
 * retracement, a fixed-range volume profile, a pitchfork, a parallel channel, a long position.
 * Every charting terminal draws these itself for the same reason. They are authored to Iconoir's
 * measured contract (see CONTRACT below), not sketched, and tools/verify-icons.mjs enforces it.
 *
 * Add a name to CHROME/AUTHORED and re-run; it rewrites the ICONS block in web/lib/icons.js in
 * place and touches nothing else.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'node_modules/iconoir/icons/regular';

/* ------------------------------------------------------------------ CONTRACT
 * Measured off Iconoir's own files, not invented, and quoted here so an authored glyph has
 * something to be correct against:
 *
 *   grid          24 x 24, viewBox 0 0 24 24
 *   stroke        1.5, round cap, round join         (icons.js scales it per display size)
 *   ink window    2 .. 22; boxes and frames sit at 3 .. 21
 *   box corner    0.6                                 (its rects are drawn 3.6 / 20.4)
 *   control dot   r = 1, FILLED - square-3d-corner-to-corner and arc-3d both mark their
 *                 endpoints this way, and a filled dot is the one anchor mark that survives 16px
 *   anchor ring   r = 2, stroked - dot-arrow-right's origin handle
 *
 * Two rules of our own, which are why the old set could not be read:
 *
 *   SILHOUETTE    two tools in the same menu must differ in OUTLINE, not in detail. The five
 *                 channel and regression glyphs used to be five sets of parallel diagonals.
 *   MINIATURE     a drawing tool's icon is a small picture of what the tool draws.
 */

/* ------------------------------------------------------------------- CHROME
 * Window furniture, menus, the navigation cluster, the new-tab tiles, and every drawing tool
 * Iconoir has an honest member for. ours: 'their-file-name'. */
const CHROME = {
  /* pointer and window */
  cursor: 'cursor-pointer', x: 'xmark', check: 'check', plus: 'plus', minus: 'minus',
  maximize: 'maximize', ellipsis: 'more-horiz', squarePlus: 'plus-square',
  chevronUp: 'nav-arrow-up', chevronDown: 'nav-arrow-down',
  chevronLeft: 'nav-arrow-left', chevronRight: 'nav-arrow-right',

  /* actions */
  settings: 'settings', pencil: 'edit-pencil', trash: 'trash', copy: 'copy',
  search: 'search', star: 'star', bell: 'bell', calendar: 'calendar', clock: 'clock',
  /* send-diagonal is the paper plane; plain `send` is a flat pennant that reads as nothing */
  send: 'send-diagonal', upload: 'upload', download: 'download', camera: 'camera',
  lock: 'lock', eye: 'eye', eyeOff: 'eye-closed',
  /* a single revolving arrow stays legible at 13px where refresh-double's two arcs merge */
  sync: 'refresh', rewind: 'clock-rotate-right', undo: 'undo', redo: 'redo',
  zap: 'flash', magnet: 'magnet', grid: 'view-grid', sun: 'sun-light',
  /* two overlapping planes: the object tree, the overlay list, the cluster stack. It used to be
     align-justify - five equal rules, which is a text-alignment icon and means nothing here. */
  layers: 'combine', sliders: 'filter-list', globe: 'globe',

  /* transport */
  play: 'play', pause: 'pause', skipBack: 'skip-prev', skipForward: 'skip-next',

  /* the chart's navigation cluster */
  mouse: 'pc-mouse', scrollLeft: 'arrow-left', scrollRight: 'arrow-right',
  zoomIn: 'zoom-in', zoomOutIcon: 'zoom-out',
  /* reset the view = put it back the way it started */
  resetView: 'restart',
  /* auto-scale the height = let the top and bottom move apart on their own */
  fitHeight: 'arrow-separate-vertical',
  /* lock to the newest bar. skipForward already owns skip-next, so this is the chevron pair */
  toEnd: 'fast-arrow-right',

  /* new-tab tiles and hub rows */
  candles: 'candlestick-chart', dom: 'table-rows', tpoCol: 'reports',
  /* chart panes: one big region over two small ones. This used to borrow the position tool's
     glyph, so "Panes" and "Position Long / Short" were the same picture in two different menus. */
  panes: 'view-structure-up',

  /* cursor faces */
  eraserIcon: 'erase', demoCursor: 'selective-tool',

  /* drawing tools Iconoir draws better than we would */
  rect: 'square-3d-corner-to-corner',        // dragged corner to corner, both handles shown
  rotrectTool: 'square-3d-three-points',
  circleTool: 'two-points-circle', ellipseTool: 'ellipse-3d',
  triangleTool: 'triangle', arcTool: 'arc-3d',
  curveTool: 'ease-in-control-point', dcurveTool: 'ease-curve-control-points',
  polylineTool: 'curve-array', pathTool: 'path-arrow',
  ray: 'dot-arrow-right',                    // an anchor, then a ray to the right
  trendAngle: 'angle-tool', arrowTool: 'arrow-up-right',
  arrowMarkUp: 'arrow-up', arrowMarkDown: 'arrow-down',
  text: 'text', brush: 'design-nib', paintBucket: 'fill-color',
  measure: 'ruler-arrows',
  prange: 'align-vertical-spacing',          // the extent between two horizontal bounds
  drange: 'align-horizontal-spacing',        // the same reading, turned ninety degrees
  dprange: 'frame-tool',                     // both at once: a region
};

/* ----------------------------------------------------------------- AUTHORED
 * The instruments. Every entry below is a picture of the thing the tool draws, at the contract
 * above, and every entry differs from its menu neighbours in SILHOUETTE.
 *
 * A part is a path `d` string, { c: [cx, cy, r] } for a circle, { r: [x, y, w, h, rx] } for a
 * rectangle, or any of those plus `f: 1` to fill instead of stroke. */
const D = (x, y, r = 1) => `{ c: [${x}, ${y}, ${r}], f: 1 }`;   // control dot
const RING = (x, y, r = 2) => `{ c: [${x}, ${y}, ${r}] }`;      // anchor handle
/* A filled direction marker: up when dir is 1, down when it is -1. Filled, because a stroked
   chevron inside a box is the upload icon. */
const TRI = (x, y, dir) => `{ d: "M${x} ${y - 2.5 * dir}l${2.6} ${3.5 * dir}h${-5.2}z", f: 1 }`;

const AUTHORED = {
  /* -- cursor faces ------------------------------------------------------ */
  /* The crosshair, gapped at the centre so the pixel under it stays visible - which is the only
     reason a charting crosshair has a gap at all. */
  cross: ['"M12 3v6"', '"M12 15v6"', '"M3 12h6"', '"M15 12h6"'],
  dotCursor: [D(12, 12, 2.5)],

  /* -- single lines ------------------------------------------------------ */
  /* Two points, both handles shown: the two-click grammar every tool below inherits. */
  trend: ['"M6.2 17.8L17.8 6.2"', D(5, 19), D(19, 5)],
  /* A ray leaves one anchor and never comes back, so it wears an arrow head. */
  rayIcon: [RING(4.5, 19.5), '"M6.9 17.1L19 5"', '"M13.5 5H19V10.5"'],
  /* Extended both ways - two heads, and no anchor to see. */
  extLine: ['"M3 21L21 3"', '"M15.5 3H21V8.5"', '"M8.5 21H3V15.5"'],
  /* The line plus the span it reports on. The bracket IS the information. */
  infoLine: ['"M5 16L19 4"', D(5, 16), D(19, 4), '"M5 20h14"', '"M5 18.5v3"', '"M19 18.5v3"'],
  /* A level across the whole chart, grabbed at one handle. */
  hline: ['"M2 12h20"', RING(8, 12)],
  vline: ['"M12 2v20"', RING(12, 8)],
  crossLine: ['"M12 2v20"', '"M2 12h20"', RING(12, 12)],

  /* -- channels and regression -------------------------------------------
     Four tools that used to be four sets of parallel diagonals, indistinguishable at any size.
     Now: a closed parallelogram, a converging wedge, two staggered open segments, and an axis
     with a fit line through a scatter. Four outlines. */
  pChannel: ['"M3 16L13 4L21 8L11 20Z"'],
  flatChan: ['"M3 7h18"', '"M3 19L21 11"'],
  dChannel: ['"M4.2 11.8L10.8 5.2"', '"M13.2 18.8L19.8 12.2"', D(3, 13), D(12, 4), D(12, 20), D(21, 11)],
  regTrend: ['"M4 4v16h16"', '"M7 17L19 7"', D(8.5, 14), D(12.5, 15), D(16.5, 8)],

  /* A fork, stood up: handle, head, three prongs. Drawn at the angle the tool is actually used at
     it is three short parallels crossed by a fourth line, which reads as hatching and not as an
     object - that version was tried twice. Laid flat it makes a capital E. Upright, nothing else
     in the set is shaped like it, and the row it sits in says Pitchfork. */
  pitchforkIcon: ['"M12 4v17"', '"M5 16h14"', '"M5 4v12"', '"M19 4v12"'],

  /* -- levels and profiles ----------------------------------------------- */
  /* Fibonacci: the two anchor levels run the full width, the retracements between them are
     inset, and the vertical spacing is deliberately uneven. Four equal rules were an alignment
     icon, and a diagonal ruled through them was a strikethrough. */
  fib: ['"M3 4h18"', '"M6.5 10h11"', '"M6.5 13.5h11"', '"M3 20h18"'],
  /* Fixed range volume profile: a price axis with the volume at each level lying off it. Four
     clearly unequal bars - a histogram is the one thing a stack of rules cannot be mistaken for. */
  frvp: ['"M4 3v18"', '"M6 7h7"', '"M6 11h12"', '"M6 15h5"', '"M6 19h9"'],
  /* Anchored VWAP: one anchor, and a curve - a volume-weighted average is never a straight line,
     which is also what tells it apart from the line tool. */
  vwap: [RING(4.5, 19.5), '"M7 18C12 17 16 12 20 5"'],

  /* -- positions ---------------------------------------------------------
     The entry sits low with the target above it (long) or high with the target below (short), so
     the two are mirror silhouettes rather than two identical boxes with a letter in the corner.
     The box is TALLER than it is wide, which is both how the tool is dragged and what stops it
     reading as a window control. */
  position: ['"M5 3h14v18H5z"', '"M5 12h14"', TRI(12, 7.5, 1), TRI(12, 16.5, -1)],
  longPos: ['"M5 3h14v18H5z"', '"M5 15h14"', TRI(12, 9.5, 1)],
  shortPos: ['"M5 3h14v18H5z"', '"M5 9h14"', TRI(12, 14.5, -1)],

  /* -- brush and marker ---------------------------------------------------
     design-nib draws the brush. A highlighter has to differ from that AND from the pencil, and a
     third pen-shaped outline would not: the tell is the flat chisel end and the solid band it has
     laid down, which is the only filled bar anywhere in the set. */
  highlighter: ['"M15.5 3.5l3.5 3.5-9 9H6.5v-3.5z"', '"M12 7l3.5 3.5"', '{ r: [3, 18.5, 18, 3, 1.5], f: 1 }'],

  /* -- window furniture Iconoir has no member for ------------------------ */
  /* Iconoir ships a lock and no unlock. This is its lock's own body, its own shackle radius and
     its own numbers - the shackle is simply swung open on one side. */
  unlock: [
    '"M6 12.6C6 12.2686 6.26863 12 6.6 12H17.4C17.7314 12 18 12.2686 18 12.6V19.4C18 19.7314 17.7314 20 17.4 20H6.6C6.26863 20 6 19.7314 6 19.4V12.6Z"',
    '"M8 12V8C8 6.66667 8.8 4 12 4C15.2 4 16 6.66667 16 8"',
  ],
  keyboard: ['{ r: [2, 7, 20, 10, 1] }', D(7.5, 11, 0.9), D(12, 11, 0.9), D(16.5, 11, 0.9), '"M8.5 15h7"'],
  /* dots-grid-3x3 at two columns. Its own r=0.5 dot disappears at the 10px this is drawn at, so
     the dot carries the grip's weight instead. */
  gripVertical: [D(9, 7, 1.2), D(15, 7, 1.2), D(9, 12, 1.2), D(15, 12, 1.2), D(9, 17, 1.2), D(15, 17, 1.2)],
};

/* ---------------------------------------------------------------- EXTRACTION
 * Attribute ORDER is not stable across the set - pause writes x/y/width/height while square writes
 * width/height/x/y - so every element is reduced to a name->value map first and read by name. */
function attrs(chunk) {
  const a = {};
  for (const m of chunk.matchAll(/([\w-]+)="([^"]*)"/g)) a[m[1]] = m[2];
  return a;
}

/** Pull the drawable children out of one SVG, in the shapes icons.js understands. */
function parts(svg) {
  const out = [];
  for (const m of svg.matchAll(/<(path|circle|rect|line)\s+([^>]*?)\/?>/g)) {
    const a = attrs(m[2]);
    if (a.stroke === 'none' && a.fill !== 'currentColor') continue;
    /* Iconoir marks a path's control points by FILLING a tiny circular path rather than stroking
       it. Dropping that fill - which this script used to do - turned every anchor in the set into
       a hollow ring, and a 1px ring at 16px is a smudge. The flag is carried through. */
    const filled = a.fill === 'currentColor';
    if (m[1] === 'path' && a.d) out.push(filled ? `{ d: ${JSON.stringify(a.d)}, f: 1 }` : JSON.stringify(a.d));
    else if (m[1] === 'circle' && a.r) out.push(`{ c: [${+a.cx}, ${+a.cy}, ${+a.r}]${filled ? ', f: 1' : ''} }`);
    else if (m[1] === 'rect' && a.width) {
      out.push(`{ r: [${+(a.x ?? 0)}, ${+(a.y ?? 0)}, ${+a.width}, ${+a.height}, ${+(a.rx ?? 0)}]${filled ? ', f: 1' : ''} }`);
    } else if (m[1] === 'line') {
      /* A line is a two-point path. Emitting it as one keeps every entry a single shape kind. */
      out.push(JSON.stringify(`M${+a.x1} ${+a.y1}L${+a.x2} ${+a.y2}`));
    }
  }
  return out;
}

const rows = [];
const missing = [];
for (const [ours, theirs] of Object.entries(CHROME)) {
  if (AUTHORED[ours]) { missing.push(`${ours} is in BOTH CHROME and AUTHORED`); continue; }
  const f = join(DIR, `${theirs}.svg`);
  if (!existsSync(f)) { missing.push(`${ours} -> iconoir/${theirs} (no such icon)`); continue; }
  const p = parts(readFileSync(f, 'utf8'));
  if (!p.length) { missing.push(`${ours} -> iconoir/${theirs} (no drawable parts)`); continue; }
  rows.push(`  ${ours}: [${p.join(', ')}],`);
}
rows.push('');
rows.push('  /* AUTHORED - the instruments no general icon set contains. See gen-icons.mjs. */');
for (const [ours, prims] of Object.entries(AUTHORED)) rows.push(`  ${ours}: [${prims.join(', ')}],`);

if (missing.length) {
  console.error('MISSING or unparsed:');
  for (const m of missing) console.error('  ' + m);
  process.exit(1);
}

/* The authored names are exported alongside the table. The contract check in
   tools/verify-icons.mjs is strict about the ink window for THESE and loose for the rest: Iconoir's
   own data cannot violate Iconoir's own contract, and a loose path scan cannot tell a curve's
   control point from a point on the curve. */
const AUTHORED_LIST = `export const AUTHORED_NAMES = [
  ${Object.keys(AUTHORED).map((n) => `'${n}'`).join(', ')},
];`;

const START = 'export const ICONS = {';
const src = readFileSync('web/lib/icons.js', 'utf8');
const a = src.indexOf(START);
const b = src.indexOf('\n};', a);
if (a < 0 || b < 0) throw new Error('ICONS block not found in web/lib/icons.js');

const block = `${START}\n`
  + `  /* GENERATED by tools/gen-icons.mjs - do not hand-edit. Everything above the AUTHORED\n`
  + `     divider is Iconoir's own data, verbatim, at its own 24 grid. Add a name to CHROME or\n`
  + `     AUTHORED in that script and re-run it. */\n`
  + rows.join('\n');

let out = src.slice(0, a) + block + src.slice(b);
const LSTART = out.indexOf('export const AUTHORED_NAMES = [');
const LEND = out.indexOf('];', LSTART);
if (LSTART < 0 || LEND < 0) throw new Error('AUTHORED_NAMES block not found in web/lib/icons.js');
out = out.slice(0, LSTART) + AUTHORED_LIST + out.slice(LEND + 2);
writeFileSync('web/lib/icons.js', out);
console.log(`wrote ${rows.length - 2} icons (${Object.keys(CHROME).length} Iconoir, ${Object.keys(AUTHORED).length} authored)`);
