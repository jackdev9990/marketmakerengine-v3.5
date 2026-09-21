/* Generate web/lib/icons.js's path table.
 *
 * ONE SET. That is the whole point of this file.
 *
 * SOURCE: Phosphor Icons, REGULAR weight (MIT). 1,512 icons per weight, and the map below misses
 * nothing: every generic slot in this app is filled by a real member of the set rather than by
 * something approximated.
 *
 * This is the fifth set this project has worn, and the reasons the first four came off are worth
 * keeping, because they are the same mistakes any replacement can repeat:
 *
 *   Lucide     Feather ancestry - too soft, too friendly for a terminal.
 *   Tabler     2px terminals that read heavy beside everything else in the window.
 *   Iconoir    a pictogram set: a horseshoe magnet, a globe with continents drawn on it, an eye
 *              that is a squashed lens. Fine on a marketing page, wrong in a trading window.
 *   Material   the set was right and the WEIGHT was not. Outlined 300 is drawn for a 24px UI; at
 *              the 13 to 16px this app actually calls it at, filled outlines close up and a row
 *              of them reads as a strip of small solid shapes. It also reads unmistakably as
 *              Google's, which is a house style, in a window that is meant to read as an
 *              instrument.
 *
 * Phosphor Light was the set's first weight here - a hairline, bar 12/256 - and it read too thin
 * on the owner's screen at 125% scaling: "icons too thin, make them bold". REGULAR is the next
 * weight up: bar 16/256, 1.5 on a 24 grid, still an outline rather than a solid at 13-16px.
 * That is the weight the reference charting terminals draw their chrome at, and - the reason it
 * matters here more than taste does - it is the weight our OWN instruments are stroked at. For
 * four sets the two halves of this file have weighed different amounts. They no longer do.
 *
 * AUTHORED is the short remainder: the instruments no general icon set contains - a Fibonacci
 * retracement, a fixed-range volume profile, a pitchfork, a parallel channel, a long position.
 * Every charting terminal draws these itself for the same reason.
 *
 * Add a name to CHROME/AUTHORED and re-run; it rewrites the generated blocks in web/lib/icons.js
 * in place and touches nothing else.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'node_modules/@phosphor-icons/core/assets/regular';
/* Phosphor files carry their weight in the name: `bell-light.svg`. The REGULAR directory drops
 * the suffix: `bell.svg`. */
const FILE = (name) => `${name}.svg`;

/* ------------------------------------------------------------------ CONTRACT
 * Measured off Phosphor's own files, not invented:
 *
 *   grid        viewBox "0 0 256 256". Nothing in this project may assume a 24 box; see FRAME.
 *   drawing     FILLED outlines, not strokes. There is no stroke-width to match.
 *   weight      the bar of `minus` runs 120..136 of 256 = 16 units = 1.5 on a 24 grid. That
 *               number is what INSTRUMENT_STROKE has to equal: our own glyphs are stroked, and a
 *               stroke that does not match the set's outline is the thing the eye picks out of a
 *               menu before it reads a single glyph.
 *   ink         40..216 of 256 for a simple glyph = 3.75..20.25 on a 24 grid.
 *
 * Two rules of our own, which are why an earlier set could not be read:
 *
 *   SILHOUETTE  two tools in the same menu must differ in OUTLINE, not in detail.
 *   MINIATURE   a drawing tool's icon is a small picture of what the tool draws.
 */
const INSTRUMENT_STROKE = 1.5;

/* ------------------------------------------------------------------- CHROME
 * ours: 'their-file-name'. Every generic slot in the app. */
const CHROME = {
  /* pointer and window */
  cursor: 'cursor', x: 'x', check: 'check', plus: 'plus', minus: 'minus',
  maximize: 'arrows-out-simple', ellipsis: 'dots-three', squarePlus: 'plus-square',
  chevronUp: 'caret-up', chevronDown: 'caret-down',
  chevronLeft: 'caret-left', chevronRight: 'caret-right',

  /* actions */
  settings: 'gear-six', pencil: 'pencil-simple', trash: 'trash-simple', copy: 'copy',
  search: 'magnifying-glass', star: 'star', bell: 'bell', calendar: 'calendar-blank',
  clock: 'clock', send: 'paper-plane-tilt',
  /* The watchlist's per-row alarm badge at 9px: the set's alarm clock, not the plain bell the
     toolbar already wears - the two mean different things an inch apart. */
  alarmClock: 'alarm',
  /* The status bar's Send feedback button, which was the ONE hand-written icon left in this
     product: a Feather-family speech bubble drawn inline in index.html at a 2px stroke, sitting
     in a row of hairline outlines. `chat-centered-text` because the button asks for words. */
  chat: 'chat-centered-text',
  /* Up and down through a FLOOR, not a tray: the tray version of these two is a box with an
     arrow in it, and at 13px a box with a small arrow in it is the same picture twice. */
  upload: 'arrow-line-up', download: 'arrow-line-down',
  camera: 'camera',
  /* `lock-simple` over `lock`: the plain one wears a keyhole, and a keyhole at 13px is a smudge
     in the middle of the body that reads as dirt on the screen. */
  lock: 'lock-simple', unlock: 'lock-simple-open',
  eye: 'eye', eyeOff: 'eye-slash',
  sync: 'arrows-clockwise', rewind: 'clock-counter-clockwise',
  undo: 'arrow-u-up-left', redo: 'arrow-u-up-right',
  zap: 'lightning', grid: 'squares-four', sun: 'sun', layers: 'stack-simple',
  /* The trade column's door. A wallet, because what the button asks for is the wallet - the
     order ticket behind it is what happens after. */
  wallet: 'wallet',
  /* The accounts panel along the bottom: the reference files accounts into named groups, and its
     strip carries a folder, a plus and a vertical overflow. */
  folder: 'folder',
  ellipsisV: 'dots-three-vertical',
  /* The order ticket's amount well: swap the unit between dollars and the coin. */
  swap: 'arrows-left-right',
  sliders: 'faders-horizontal', globe: 'globe-simple',
  /* The news feed's own door. A folded broadsheet - a silhouette no other icon in this set
     shares, which is the rule a menu glyph has to pass. */
  newspaper: 'newspaper',
  /* INDICATORS. The thumb bar wore `trend` for this and `pencil` for drawing, and a trend line
     beside a pencil is two drawing tools: the one control that adds a study read as the one that
     draws a line. A rising line in a frame is the study, and it is the only framed chart in the
     chrome now that the candles are drawn here. */
  studies: 'chart-line-up',
  /* SNAP. Phosphor has a magnet, which is why this one is no longer authored: the horseshoe every
     snap control has worn since the first drawing program, at the set's own weight rather than at
     our approximation of it. */
  magnet: 'magnet',

  /* transport */
  play: 'play', pause: 'pause', skipBack: 'skip-back', skipForward: 'skip-forward',

  /* the chart's navigation cluster */
  mouse: 'mouse-simple', scrollLeft: 'arrow-left', scrollRight: 'arrow-right',
  zoomIn: 'magnifying-glass-plus', zoomOutIcon: 'magnifying-glass-minus',
  resetView: 'arrow-counter-clockwise',    // put the view back the way it started
  fitHeight: 'arrows-out-line-vertical',   // auto-scale: let the top and bottom move apart
  toEnd: 'caret-line-right',               // lock to the newest bar

  /* new-tab tiles and hub rows. The chart's own tile is AUTHORED - no general icon set draws a
     candlestick, and a bar chart standing in for one on the tile that opens a candle chart is
     the single most visible approximation this file could ship. */
  dom: 'rows', tpoCol: 'chart-bar-horizontal', panes: 'cards',

  /* cursor faces */
  eraserIcon: 'eraser', demoCursor: 'radio-button',

  /* drawing tools the set draws better than we would */
  rect: 'square', rotrectTool: 'diamond', circleTool: 'circle',
  triangleTool: 'triangle',
  polylineTool: 'polygon',            // points joined by straight segments - the tool, drawn
  pathTool: 'scribble',               // a freehand run, distinct from the polyline's corners
  trendAngle: 'angle',                // the angle tool, drawn as the angle it measures
  arrowTool: 'arrow-up-right', arrowMarkUp: 'arrow-up', arrowMarkDown: 'arrow-down',
  text: 'text-t', brush: 'paint-brush', paintBucket: 'paint-bucket',
  measure: 'ruler',
  prange: 'arrows-vertical',          // the extent between two prices
  drange: 'arrows-horizontal',        // the same reading, turned ninety degrees
  dprange: 'selection',               // both at once: a region
  keyboard: 'keyboard', gripVertical: 'dots-six-vertical',
};

/* ------------------------------------------------------------------- FILLED
 * The SAME set's fill weight, for the few glyphs that carry a chosen state. A favourite star
 * that is ON is solid - and painting `fill: currentColor` onto an outline weight never made it
 * solid, because Phosphor's outline weights ARE filled paths: the path traces the outline, so
 * refilling it repaints the outline. The solid star is the set's own, not our re-drawing. */
const FILL_DIR = 'node_modules/@phosphor-icons/core/assets/fill';
const FILL_FILE = (name) => `${name}-fill.svg`;
const FILLED = {
  starFill: 'star',
};

/* ----------------------------------------------------------------- AUTHORED
 * The instruments, on OUR 24 grid, stroked at INSTRUMENT_STROKE so they carry the same weight as
 * the set's own outlines. Every entry is a picture of the thing the tool draws, and every entry
 * differs from its menu neighbours in silhouette.
 *
 * A part is a path `d` string, { c: [cx, cy, r] } for a circle, { r: [x, y, w, h, rx] } for a
 * rectangle, or any of those plus `f: 1` to fill instead of stroke. */
const D = (x, y, r = 1) => `{ c: [${x}, ${y}, ${r}], f: 1 }`;   // control dot
const RING = (x, y, r = 2) => `{ c: [${x}, ${y}, ${r}] }`;      // anchor handle
/* A filled direction marker: up when dir is 1, down when it is -1. Filled, because a stroked
   chevron inside a box is the upload icon. */
const TRI = (x, y, dir) => `{ d: "M${x} ${y - 2.5 * dir}l${2.6} ${3.5 * dir}h${-5.2}z", f: 1 }`;

const AUTHORED = {
  /* -- the chart itself ---------------------------------------------------
     A CANDLESTICK, which no general icon set draws - Phosphor has six charts and not one of them
     is the one this product is. Two candles rather than one, because a single body with two wicks
     is a capital I at 13px, and one up and one down so the tile says what kind of chart it opens
     rather than just that it is a chart. */
  candles: ['"M8.5 3.5v3.5"', '"M8.5 17v3.5"', '{ r: [6, 7, 5, 10, 0.8] }',
    '"M15.5 5v2.5"', '"M15.5 15.5v3.5"', '{ r: [13, 7.5, 5, 8, 0.8] }'],

  /* -- cursor faces ------------------------------------------------------ */
  /* The set's `record` is a ring, like its circle, which would make the dot cursor and the circle
     tool the same picture. A dot cursor is a dot. */
  dotCursor: [D(12, 12, 2.5)],
  /* The crosshair, gapped at the centre so the pixel under it stays visible - which is the only
     reason a charting crosshair has a gap at all. */
  cross: ['"M12 3v6"', '"M12 15v6"', '"M3 12h6"', '"M15 12h6"'],

  /* -- single lines ------------------------------------------------------ */
  /* Two points, both handles shown: the two-click grammar every tool below inherits. */
  trend: ['"M6.2 17.8L17.8 6.2"', D(5, 19), D(19, 5)],
  /* LINEAR REGRESSION: the fit and its channel rails. No anchor dots - the dots are how trend
     says "grab my ends", and a fit is not grabbed, it is recalculated. The two short rails above
     and below the fit are what make it read as a regression channel rather than one more line. */
  linreg: ['"M5 8.5l8.5-2.5"', '"M4 18L20 6"', '"M10.5 18.5L19 16"'],
  /* A ray leaves one anchor and never comes back, so it wears an arrow head. */
  rayIcon: [RING(4.5, 19.5), '"M6.9 17.1L19 5"', '"M13.5 5H19V10.5"'],
  /* Extended both ways - two heads, and no anchor to see. */
  extLine: ['"M3 21L21 3"', '"M15.5 3H21V8.5"', '"M8.5 21H3V15.5"'],
  /* The line plus the span it reports on. The bracket IS the information. */
  infoLine: ['"M5 16L19 4"', D(5, 16), D(19, 4), '"M5 20h14"', '"M5 18.5v3"', '"M19 18.5v3"'],
  /* A level across the whole chart, grabbed at one handle. */
  hline: ['"M2 12h20"', RING(8, 12)],
  /* THE HORIZONTAL RAY, which sits directly beside hline in the Trend lines menu and used to be a
     plain right arrow borrowed from the chrome - two rules across a 24 box, told apart by where a
     dot sat. It is a level that starts at a price and never comes back, so it is drawn as one:
     anchor on the left, head on the right, and nothing at all to the left of the anchor. */
  ray: [D(3.5, 12), '"M6 12h14"', '"M16.5 8.5L20 12l-3.5 3.5"'],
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
     object - that version was tried twice. Laid flat it makes a capital E. */
  pitchforkIcon: ['"M12 4v17"', '"M5 16h14"', '"M5 4v12"', '"M19 4v12"'],

  /* -- levels and profiles ----------------------------------------------- */
  /* Fibonacci: the two anchor levels run the full width, the retracements between them are inset,
     and the vertical spacing is deliberately uneven. Four equal rules were an alignment icon, and
     a diagonal ruled through them was a strikethrough. */
  fib: ['"M3 4h18"', '"M6.5 10h11"', '"M6.5 13.5h11"', '"M3 20h18"'],
  /* Fixed range volume profile: a price axis with the volume at each level lying off it. Four
     clearly unequal bars - a histogram is the one thing a stack of rules cannot be mistaken for. */
  frvp: ['"M4 3v18"', '"M6 7h7"', '"M6 11h12"', '"M6 15h5"', '"M6 19h9"'],
  /* Anchored VWAP: one anchor, and a curve - a volume-weighted average is never a straight line,
     which is also what tells it apart from the line tool. */
  vwap: [RING(4.5, 19.5), '"M7 18C12 17 16 12 20 5"'],

  /* -- positions ---------------------------------------------------------
     The entry sits low with the target above it (long) or high with the target below (short), so
     the two are mirror silhouettes. The box is TALLER than it is wide, which is both how the tool
     is dragged and what stops it reading as a window control. */
  position: ['"M5 3h14v18H5z"', '"M5 12h14"', TRI(12, 7.5, 1), TRI(12, 16.5, -1)],
  longPos: ['"M5 3h14v18H5z"', '"M5 15h14"', TRI(12, 9.5, 1)],
  shortPos: ['"M5 3h14v18H5z"', '"M5 9h14"', TRI(12, 14.5, -1)],

  /* -- shapes the set has no member for ---------------------------------
     The set ships `circle` and no oval, so Circle and Ellipse would be the same picture in the
     same menu. Widened until the difference survives 13px - a slightly-squashed circle does not. */
  ellipseTool: ['"M12 6.5c5 0 9 2.5 9 5.5s-4 5.5-9 5.5-9-2.5-9-5.5 4-5.5 9-5.5z"'],
  /* Three tools that all bend, so they are separated by WHAT bends: a symmetric arc struck between
     two points, a single asymmetric curve pulled by one handle, and an S pulled by two. */
  arcTool: ['"M3 18a9 9 0 0 1 18 0"', D(3, 18), D(21, 18)],
  curveTool: ['"M3 19C10 19 14 15 18 5"', D(3, 19), D(18, 5), D(18, 19)],
  dcurveTool: ['"M3 19C7 19 7 5 12 5s5 14 9 14"', D(3, 19), D(21, 19), D(12, 5)],

  /* -- brush and marker ---------------------------------------------------
     The set's `paint-brush` draws the brush. A highlighter has to differ from that AND from the
     pencil, and a third pen-shaped outline would not: the tell is the flat chisel end and the
     solid band it has laid down, which is the only filled bar anywhere in the set. */
  highlighter: ['"M15.5 3.5l3.5 3.5-9 9H6.5v-3.5z"', '"M12 7l3.5 3.5"', '{ r: [3, 18.5, 18, 3, 1.5], f: 1 }'],

};

/* ---------------------------------------------------------------- EXTRACTION
 * The set's outlines are FILLED paths. They are taken verbatim, fill flag and all - nothing here
 * re-plots a coordinate, because hand-transcribed geometry is what made an earlier set read as
 * machine-drawn, and that mistake was once committed inside the fix for it. */
function extract(svg) {
  const vb = (svg.match(/viewBox="([^"]+)"/) || [])[1];
  const parts = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)]
    .map((m) => `{ d: ${JSON.stringify(m[1])}, f: 1 }`);
  return { vb, parts };
}

const rows = [];
const frames = [];
const missing = [];
for (const [ours, theirs] of Object.entries(CHROME)) {
  if (AUTHORED[ours]) { missing.push(`${ours} is in BOTH CHROME and AUTHORED`); continue; }
  const f = join(DIR, FILE(theirs));
  if (!existsSync(f)) { missing.push(`${ours} -> phosphor/${theirs} (no such icon)`); continue; }
  const { vb, parts } = extract(readFileSync(f, 'utf8'));
  if (!vb) { missing.push(`${ours} -> phosphor/${theirs} (no viewBox)`); continue; }
  if (!parts.length) { missing.push(`${ours} -> phosphor/${theirs} (no drawable parts)`); continue; }
  rows.push(`  ${ours}: [${parts.join(', ')}],`);
  frames.push(`  ${ours}: ${JSON.stringify(vb)},`);
}
for (const [ours, theirs] of Object.entries(FILLED)) {
  if (CHROME[ours] || AUTHORED[ours]) { missing.push(`${ours} is in FILLED and another table`); continue; }
  const f = join(FILL_DIR, FILL_FILE(theirs));
  if (!existsSync(f)) { missing.push(`${ours} -> phosphor-fill/${theirs} (no such icon)`); continue; }
  const { vb, parts } = extract(readFileSync(f, 'utf8'));
  if (!vb) { missing.push(`${ours} -> phosphor-fill/${theirs} (no viewBox)`); continue; }
  if (!parts.length) { missing.push(`${ours} -> phosphor-fill/${theirs} (no drawable parts)`); continue; }
  rows.push(`  ${ours}: [${parts.join(', ')}],`);
  frames.push(`  ${ours}: ${JSON.stringify(vb)},`);
}
rows.push('');
rows.push('  /* AUTHORED - the instruments no general icon set contains, on our own 24 grid.');
rows.push('     See tools/gen-icons.mjs. */');
for (const [ours, prims] of Object.entries(AUTHORED)) rows.push(`  ${ours}: [${prims.join(', ')}],`);

if (missing.length) {
  console.error('MISSING or unparsed:');
  for (const m of missing) console.error('  ' + m);
  process.exit(1);
}

function replaceBlock(src, startMarker, body) {
  const a = src.indexOf(startMarker);
  if (a < 0) throw new Error(`${startMarker} not found in web/lib/icons.js`);
  const b = src.indexOf('\n};', a);
  if (b < 0) throw new Error(`end of ${startMarker} not found`);
  return src.slice(0, a) + startMarker + '\n' + body + src.slice(b);
}

let src = readFileSync('web/lib/icons.js', 'utf8');
src = replaceBlock(src, 'export const ICONS = {',
  `  /* GENERATED by tools/gen-icons.mjs - do not hand-edit. Everything above the AUTHORED\n`
  + `     divider is Phosphor's own data, verbatim, on its own grid. Add a name to CHROME or\n`
  + `     AUTHORED in that script and re-run it. */\n`
  + rows.join('\n'));
src = replaceBlock(src, 'export const FRAME = {',
  `  /* GENERATED. The viewBox for every icon NOT on our 24 grid - which is every icon the set\n`
  + `     draws, because its box is "0 0 256 256". A name absent from this map is on the 24 grid\n`
  + `     and is stroked, not filled. */\n`
  + frames.join('\n'));
src = src.replace(/export const AUTHORED_NAMES = \[[\s\S]*?\n\];/,
  `export const AUTHORED_NAMES = [\n  ${Object.keys(AUTHORED).map((n) => `'${n}'`).join(', ')},\n];`);
src = src.replace(/export const INSTRUMENT_STROKE = [\d.]+;/,
  `export const INSTRUMENT_STROKE = ${INSTRUMENT_STROKE};`);
writeFileSync('web/lib/icons.js', src);

console.log(`wrote ${Object.keys(CHROME).length + Object.keys(FILLED).length + Object.keys(AUTHORED).length} icons `
  + `(${Object.keys(CHROME).length} Phosphor, ${Object.keys(FILLED).length} fill-weight, `
  + `${Object.keys(AUTHORED).length} authored)`);
