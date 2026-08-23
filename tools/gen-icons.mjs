/* Generate web/lib/icons.js's path table.
 *
 * ONE SET. That is the whole point of this file.
 *
 * SOURCE: Material Symbols, Outlined, weight 300 (Google, Apache-2.0). 7,798 icons, which is deep
 * enough that every generic slot in this app is filled by a real member of the set rather than by
 * something approximated - the map below misses nothing.
 *
 * This is the fourth set this project has worn, and the reasons the first three came off are worth
 * keeping, because they are the same three mistakes any replacement can repeat:
 *
 *   Lucide     Feather ancestry - too soft, too friendly for a terminal.
 *   Tabler     2px terminals that read heavy beside everything else in the window.
 *   Iconoir    a pictogram set: a horseshoe magnet, a globe with continents drawn on it, an eye
 *              that is a squashed lens. Fine on a marketing page, wrong in a trading window.
 *
 * Material Outlined 300 is the owner's pick and it is a good one for this: geometric, neutral,
 * never cute, and drawn to a published optical spec rather than to a house style.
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

const DIR = 'node_modules/@material-symbols/svg-300/outlined';

/* ------------------------------------------------------------------ CONTRACT
 * Measured off Material's own files, not invented:
 *
 *   grid        viewBox "0 -960 960 960" - a 960 box with a NEGATIVE y origin. Nothing in this
 *               project may assume a 24 box any more; see FRAME below.
 *   drawing     FILLED outlines, not strokes. There is no stroke-width to match.
 *   weight      the bar of `remove` is 45.38/960 wide = 1.134 on a 24 grid. That number is the
 *               whole reason INSTRUMENT_STROKE exists: our own glyphs are stroked, and at the 1.5
 *               they used to carry they were the heaviest thing in a menu of Material 300.
 *   ink         220..740 of 960 for a simple glyph = 5.5..18.5 on a 24 grid.
 *
 * Two rules of our own, which are why an earlier set could not be read:
 *
 *   SILHOUETTE  two tools in the same menu must differ in OUTLINE, not in detail.
 *   MINIATURE   a drawing tool's icon is a small picture of what the tool draws.
 */
const INSTRUMENT_STROKE = 1.134;

/* ------------------------------------------------------------------- CHROME
 * ours: 'their-file-name'. Every generic slot in the app. */
const CHROME = {
  /* pointer and window */
  cursor: 'arrow_selector_tool', x: 'close', check: 'check', plus: 'add', minus: 'remove',
  maximize: 'open_in_full', ellipsis: 'more_horiz', squarePlus: 'add_box',
  chevronUp: 'keyboard_arrow_up', chevronDown: 'keyboard_arrow_down',
  chevronLeft: 'keyboard_arrow_left', chevronRight: 'keyboard_arrow_right',

  /* actions */
  settings: 'settings', pencil: 'edit', trash: 'delete', copy: 'content_copy',
  search: 'search', star: 'star', bell: 'notifications', calendar: 'calendar_month',
  clock: 'schedule', send: 'send', upload: 'upload', download: 'download',
  camera: 'photo_camera', lock: 'lock', unlock: 'lock_open',
  eye: 'visibility', eyeOff: 'visibility_off',
  sync: 'refresh', rewind: 'history', undo: 'undo', redo: 'redo',
  zap: 'bolt', grid: 'grid_view', sun: 'light_mode', layers: 'layers',
  sliders: 'filter_list', globe: 'language',
  /* The news feed's own door. Material's `newspaper` is a folded broadsheet - a silhouette no
     other icon in this set shares, which is the rule a menu glyph has to pass. */
  newspaper: 'newspaper',
  /* INDICATORS. The thumb bar wore `trend` for this and `pencil` for drawing, and a trend line
     beside a pencil is two drawing tools: the one control that adds a study read as the one that
     draws a line. Material's `query_stats` is a chart with a magnifier on it - the search-and-add
     the phone sheet actually is - and shares its silhouette with nothing else in the set. */
  studies: 'query_stats',

  /* transport */
  play: 'play_arrow', pause: 'pause', skipBack: 'skip_previous', skipForward: 'skip_next',

  /* the chart's navigation cluster */
  mouse: 'mouse', scrollLeft: 'arrow_back', scrollRight: 'arrow_forward',
  zoomIn: 'zoom_in', zoomOutIcon: 'zoom_out',
  resetView: 'restart_alt',          // put the view back the way it started
  fitHeight: 'unfold_more',          // auto-scale: let the top and bottom move apart
  toEnd: 'last_page',                // lock to the newest bar

  /* new-tab tiles and hub rows */
  candles: 'candlestick_chart', dom: 'table_rows', tpoCol: 'bar_chart', panes: 'view_agenda',

  /* cursor faces */
  eraserIcon: 'ink_eraser', demoCursor: 'radio_button_checked',

  /* drawing tools Material draws better than we would */
  rect: 'crop_square', rotrectTool: 'crop_rotate', circleTool: 'circle',
  triangleTool: 'change_history',
  polylineTool: 'timeline',           // points joined by straight segments - the tool, drawn
  pathTool: 'gesture',                // a freehand run, arrowless, distinct from the polyline
  ray: 'arrow_right_alt',            // the anchor is in the label, not the glyph
  trendAngle: 'square_foot',         // a set square: the angle tool, drawn as the tool
  arrowTool: 'north_east', arrowMarkUp: 'arrow_upward', arrowMarkDown: 'arrow_downward',
  text: 'title', brush: 'brush', paintBucket: 'format_color_fill',
  measure: 'straighten',
  prange: 'swap_vert',               // the extent between two prices
  drange: 'swap_horiz',              // the same reading, turned ninety degrees
  dprange: 'crop_free',              // both at once: a region
  keyboard: 'keyboard', gripVertical: 'drag_indicator',
};

/* ----------------------------------------------------------------- AUTHORED
 * The instruments, on OUR 24 grid, stroked at INSTRUMENT_STROKE so they carry the same weight as
 * Material's outlines. Every entry is a picture of the thing the tool draws, and every entry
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
  /* -- cursor faces ------------------------------------------------------ */
  /* Material draws fiber_manual_record as a hollow ring in the outlined style, which made the dot
     cursor and the circle tool the same picture. A dot cursor is a dot. */
  dotCursor: [D(12, 12, 2.5)],
  /* The crosshair, gapped at the centre so the pixel under it stays visible - which is the only
     reason a charting crosshair has a gap at all. */
  cross: ['"M12 3v6"', '"M12 15v6"', '"M3 12h6"', '"M15 12h6"'],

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

  /* -- shapes Material has no member for ---------------------------------
     Material ships `circle` and no oval, so Circle and Ellipse would be the same picture in the
     same menu. Widened until the difference survives 13px - a slightly-squashed circle does not. */
  ellipseTool: ['"M12 6.5c5 0 9 2.5 9 5.5s-4 5.5-9 5.5-9-2.5-9-5.5 4-5.5 9-5.5z"'],
  /* Three tools that all bend, so they are separated by WHAT bends: a symmetric arc struck between
     two points, a single asymmetric curve pulled by one handle, and an S pulled by two. */
  arcTool: ['"M3 18a9 9 0 0 1 18 0"', D(3, 18), D(21, 18)],
  curveTool: ['"M3 19C10 19 14 15 18 5"', D(3, 19), D(18, 5), D(18, 19)],
  dcurveTool: ['"M3 19C7 19 7 5 12 5s5 14 9 14"', D(3, 19), D(21, 19), D(12, 5)],

  /* -- brush and marker ---------------------------------------------------
     Material's `brush` draws the brush. A highlighter has to differ from that AND from the
     pencil, and a third pen-shaped outline would not: the tell is the flat chisel end and the
     solid band it has laid down, which is the only filled bar anywhere in the set. */
  highlighter: ['"M15.5 3.5l3.5 3.5-9 9H6.5v-3.5z"', '"M12 7l3.5 3.5"', '{ r: [3, 18.5, 18, 3, 1.5], f: 1 }'],

  /* -- the one piece of furniture Material has no member for --------------
     There is no magnet in 7,798 icons. This is the horseshoe every snap control has worn since
     the first drawing program, at this set's own weight. */
  magnet: ['"M6 4v8a6 6 0 0 0 12 0V4"', '"M6 9h4"', '"M14 9h4"'],
};

/* ---------------------------------------------------------------- EXTRACTION
 * Material's outlines are FILLED paths. They are taken verbatim, fill flag and all - nothing here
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
  const f = join(DIR, `${theirs}.svg`);
  if (!existsSync(f)) { missing.push(`${ours} -> material/${theirs} (no such icon)`); continue; }
  const { vb, parts } = extract(readFileSync(f, 'utf8'));
  if (!vb) { missing.push(`${ours} -> material/${theirs} (no viewBox)`); continue; }
  if (!parts.length) { missing.push(`${ours} -> material/${theirs} (no drawable parts)`); continue; }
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
  + `     divider is Material's own data, verbatim, on its own grid. Add a name to CHROME or\n`
  + `     AUTHORED in that script and re-run it. */\n`
  + rows.join('\n'));
src = replaceBlock(src, 'export const FRAME = {',
  `  /* GENERATED. The viewBox for every icon NOT on our 24 grid - which is every icon Material\n`
  + `     draws, because its box is "0 -960 960 960" with a negative y origin. A name absent from\n`
  + `     this map is on the 24 grid and is stroked, not filled. */\n`
  + frames.join('\n'));
src = src.replace(/export const AUTHORED_NAMES = \[[\s\S]*?\n\];/,
  `export const AUTHORED_NAMES = [\n  ${Object.keys(AUTHORED).map((n) => `'${n}'`).join(', ')},\n];`);
src = src.replace(/export const INSTRUMENT_STROKE = [\d.]+;/,
  `export const INSTRUMENT_STROKE = ${INSTRUMENT_STROKE};`);
writeFileSync('web/lib/icons.js', src);

console.log(`wrote ${Object.keys(CHROME).length + Object.keys(AUTHORED).length} icons `
  + `(${Object.keys(CHROME).length} Material, ${Object.keys(AUTHORED).length} authored)`);
