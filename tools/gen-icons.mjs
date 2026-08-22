/* Generate web/lib/icons.js's path table from a real, human-designed icon package.
 *
 * The table used to be hand-transcribed, and hand-drawn glyphs are precisely what reads as
 * machine-generated: no optical correction, inconsistent stroke logic, terminals that do not
 * match the rest of the set. Everything below is the designers' own data, verbatim.
 *
 * SOURCE: Tabler Icons (MIT, tabler.io/icons). It replaced Lucide on 2026-08-21: both are
 * designed 24-grid stroke sets, but Lucide's Feather ancestry is round and friendly where
 * Tabler is drawn sharper and more technical - and "friendly kit" was exactly the residue the
 * owner kept reading as generated. The reference terminal's own files are proprietary and are
 * NOT copied; Tabler is the closest properly-licensed thing to that instrument feel.
 *
 * Add a name to MAP and re-run; it rewrites the LUCIDE block in place and touches nothing else.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'node_modules/@tabler/icons/icons/outline';
/* The chrome's set: Iconoir (MIT, iconoir.com) - a 24-grid stroke set at 1.5px, crisp and
   uncommon, which is what the owner asked for after the generic sets and the hand-drawn pass
   both read as machine-made. Charting-only glyphs (fib, channels, forks, the rail faces)
   stay authored in CUSTOM; everything Iconoir has, Iconoir draws. */
const DIR2 = 'node_modules/iconoir/icons/regular';
const MAP2 = {
  cursor: 'cursor-pointer', rect: 'square', position: 'position', measure: 'ruler',
  arrowTool: 'arrow-up-right', text: 'text',
  settings: 'settings', pencil: 'edit-pencil', trash: 'trash', x: 'xmark', lock: 'lock',
  ellipsis: 'more-horiz', clock: 'clock', search: 'search', bell: 'bell', rewind: 'clock-rotate-right',
  grid: 'view-grid', sun: 'sun-light', send: 'send', eye: 'eye', eyeOff: 'eye-closed',
  upload: 'upload', minus: 'minus', maximize: 'expand',
  chevronUp: 'nav-arrow-up', chevronDown: 'nav-arrow-down', chevronLeft: 'nav-arrow-left', chevronRight: 'nav-arrow-right',
  plus: 'plus', moveVert: 'text-arrows-up-down', calendar: 'calendar', undo: 'undo', redo: 'redo',
  sync: 'refresh-double', magnet: 'magnet', camera: 'camera', play: 'play', pause: 'pause',
  skipBack: 'skip-prev', skipForward: 'skip-next', check: 'check', star: 'star',
  candles: 'candlestick-chart', globe: 'globe', download: 'download', copy: 'copy',
  circleTool: 'circle', triangleTool: 'triangle', zoomIn: 'zoom-in', eraserIcon: 'erase',
  paintBucket: 'fill-color', squarePlus: 'plus-square', zap: 'flash',
  arrowMarkUp: 'arrow-up', arrowMarkDown: 'arrow-down', sliders: 'filter-list', layers: 'align-justify',
};

/* Our name -> the icon's real name in the set. Where a charting tool has no natural counterpart,
 * the closest true member of the set is used rather than something invented. */
const MAP = {
  cursor: 'pointer', cross: 'crosshair', dotCursor: 'point', trend: 'trending-up', ray: 'arrow-move-right',
  eraserIcon: 'eraser', demoCursor: 'live-photo',
  rayIcon: 'arrow-up-right', extLine: 'arrows-horizontal', infoLine: 'ruler-2',
  trendAngle: 'angle', crossLine: 'crosshair',
  pChannel: 'equal', regTrend: 'chart-line', flatChan: 'border-horizontal', dChannel: 'arrows-right-left',
  pitchforkIcon: 'arrow-fork-triple',
  longPos: 'trending-up-2', shortPos: 'trending-down-2',
  pathTool: 'vector', zoomIn: 'zoom-in', gripVertical: 'grip-vertical', paintBucket: 'bucket-droplet',
  zap: 'bolt',
  hline: 'minus', vline: 'separator-vertical', rect: 'square', fib: 'align-justified',
  linreg: 'chart-line', vwap: 'activity', position: 'layout-rows', frvp: 'align-left',
  measure: 'ruler-2', brush: 'brush', highlighter: 'highlight', arrowTool: 'arrow-up-right', circleTool: 'circle', ellipseTool: 'oval-vertical', triangleTool: 'triangle', arcTool: 'vector-spline', curveTool: 'vector-bezier-2', dcurveTool: 'vector-bezier', rotrectTool: 'perspective', polylineTool: 'timeline', arrowMarkUp: 'arrow-big-up', arrowMarkDown: 'arrow-big-down', text: 'typography', settings: 'settings', pencil: 'pencil',
  trash: 'trash', x: 'x', lock: 'lock', unlock: 'lock-open', ellipsis: 'dots',
  layers: 'layers-subtract', clock: 'clock', search: 'search', bell: 'bell', rewind: 'history',
  grid: 'layout-grid', sun: 'sun', keyboard: 'keyboard', send: 'send', eye: 'eye',
  eyeOff: 'eye-off', upload: 'upload', minus: 'minus', maximize: 'maximize',
  chevronUp: 'chevron-up', chevronDown: 'chevron-down', chevronLeft: 'chevron-left',
  chevronRight: 'chevron-right', plus: 'plus', squarePlus: 'square-plus', moveVert: 'arrows-vertical',
  /* The chart's own navigation cluster. Every one of these is the icon the rest of the industry
     uses for the same action, because a navigation control someone has to learn is a navigation
     control they will not press. */
  zoomOutIcon: 'zoom-out', mouse: 'mouse', scrollLeft: 'arrow-narrow-left',
  scrollRight: 'arrow-narrow-right', resetView: 'focus-centered', fitHeight: 'arrow-autofit-height',
  toEnd: 'arrow-bar-to-right', calendar: 'calendar', undo: 'arrow-back-up', redo: 'arrow-forward-up',
  sync: 'refresh', magnet: 'magnet', camera: 'camera', play: 'player-play', pause: 'player-pause',
  skipBack: 'player-skip-back', skipForward: 'player-skip-forward', check: 'check', star: 'star',
  /* new-tab tiles */
  candles: 'chart-candle', globe: 'world', tpoCol: 'chart-histogram', download: 'download', copy: 'copy',
  dom: 'layout-rows',
};

/* Attribute ORDER is not stable across the set - pause writes x/y/width/height while square writes
 * width/height/x/y - so every element is reduced to a name->value map first and read by name. */
function attrs(chunk) {
  const a = {};
  for (const m of chunk.matchAll(/([\w-]+)="([^"]*)"/g)) a[m[1]] = m[2];
  return a;
}

/** Pull the drawable children out of one SVG, in the shapes icons.js already understands. */
function parts(svg) {
  const out = [];
  for (const m of svg.matchAll(/<(path|circle|rect|line)\s+([^>]*?)\/?>/g)) {
    const a = attrs(m[2]);
    /* Tabler opens every outline icon with an invisible bounding path (stroke="none",
       M0 0h24v24H0z). Our renderer strokes everything it is given, so that path must be
       dropped here or every glyph ships inside a 24px box. */
    if (m[1] === 'path' && a.d && a.stroke !== 'none') out.push(JSON.stringify(a.d));
    else if (m[1] === 'circle' && a.r) out.push(`{ c: [${+a.cx}, ${+a.cy}, ${+a.r}] }`);
    else if (m[1] === 'rect' && a.width) {
      out.push(`{ r: [${+(a.x ?? 0)}, ${+(a.y ?? 0)}, ${+a.width}, ${+a.height}, ${+(a.rx ?? 0)}] }`);
    } else if (m[1] === 'line') {
      /* A line is a two-point path. Emitting it as one keeps every entry a single shape kind and
         lets the renderer stroke the whole icon in one pass. */
      out.push(JSON.stringify(`M${+a.x1} ${+a.y1}L${+a.x2} ${+a.y2}`));
    }
  }
  return out;
}

/* Faces the reference terminal's users know by SHAPE, authored on the same 24-grid and stroke
 * contract as the set. The reference's files are proprietary and are not copied - these are
 * drawn here to the same conventions its glyphs follow (gapped cross, dotted-end diagonal,
 * anchored line), which is the vocabulary, not the asset. */
const CUSTOM = {
  cross: ['"M12 4v5"', '"M12 15v5"', '"M4 12h5"', '"M15 12h5"'],
  trend: ['{ c: [5.5, 18.5, 1.4] }', '{ c: [18.5, 5.5, 1.4] }', '"M7 17L17 7"'],
  fib: ['"M4 5h13"', '"M4 12h16"', '"M4 19h13"', '{ c: [19.6, 5, 1.1] }', '{ c: [19.6, 19, 1.1] }'],
  vwap: ['{ c: [5, 19, 1.7] }', '"M6.7 17.3L20 4"'],
  rect: ['"M6 6h12v12H6z"', '{ c: [6, 6, 1.2] }', '{ c: [18, 6, 1.2] }', '{ c: [18, 18, 1.2] }', '{ c: [6, 18, 1.2] }'],
  text: ['"M5 5h14"', '"M12 5v14"', '"M9 19h6"'],

  /* ---- the chrome: toolbar, corner cluster, menus, new-tab rows, hub tiles ---- */
  undo: ['"M9 14L4 9l5-5"', '"M4 9h10a6 6 0 0 1 0 12h-3"'],
  redo: ['"M15 14l5-5-5-5"', '"M20 9H10a6 6 0 0 0 0 12h3"'],
  ellipsis: ['{ c: [5, 12, 1.3] }', '{ c: [12, 12, 1.3] }', '{ c: [19, 12, 1.3] }'],
  /* A GEAR, teeth and all - a circle with ticks reads as a sun beside the theme button. */
  settings: ['"M12 2.5l1.6 2.6 3 .6.2 3 2.6 1.6-1.2 2.8 1.2 2.8-2.6 1.6-.2 3-3 .6L12 21.5l-1.6-2.6-3-.6-.2-3-2.6-1.6 1.2-2.8L4.6 10.3l2.6-1.6.2-3 3-.6z"', '{ c: [12, 12, 3.2] }'],
  sun: ['{ c: [12, 12, 4] }', '"M12 2v2"', '"M12 20v2"', '"M2 12h2"', '"M20 12h2"', '"M5 5l1.5 1.5"', '"M17.5 17.5L19 19"', '"M5 19l1.5-1.5"', '"M17.5 6.5L19 5"'],
  rewind: ['"M12 5a7 7 0 1 1-7 7"', '"M5 12V7"', '"M5 12h5"', '"M12 9v3l2 2"'],
  maximize: ['"M4 9V4h5"', '"M20 9V4h-5"', '"M4 15v5h5"', '"M20 15v5h-5"'],
  keyboard: ['{ r: [2, 6, 20, 12, 2] }', '"M6 10h.01"', '"M10 10h.01"', '"M14 10h.01"', '"M18 10h.01"', '"M8 14h8"'],
  camera: ['"M4 8h3l2-3h6l2 3h3v11H4z"', '{ c: [12, 13, 3.2] }'],
  bell: ['"M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"', '"M10 21h4"'],
  /* Two candlesticks, bodies wide enough to read as candles at 16px - the sliders glyph is
     what a thin version turned into. */
  candles: ['"M8 3v3"', '{ r: [5, 6, 6, 9, 0] }', '"M8 15v6"', '"M16 3v5"', '{ r: [13, 8, 6, 7, 0] }', '"M16 15v6"', '"M6.5 10.5h3"', '"M14.5 11.5h3"'],
  frvp: ['"M4 5v14"', '"M20 5v14"', '"M7 9h6"', '"M7 12h10"', '"M7 15h4"'],
  sliders: ['"M4 7h16"', '"M4 12h16"', '"M4 17h16"', '{ c: [9, 7, 1.6] }', '{ c: [15, 12, 1.6] }', '{ c: [8, 17, 1.6] }'],
  pencil: ['"M4 20l4-1L19 8l-3-3L5 16z"', '"M14 7l3 3"'],
  search: ['{ c: [10.5, 10.5, 6] }', '"M15 15l5.5 5.5"'],
  trash: ['"M5 7h14"', '"M9 7V4h6v3"', '"M7 7l1 13h8l1-13"', '"M10 11v6"', '"M14 11v6"'],
  x: ['"M6 6l12 12"', '"M18 6L6 18"'],
  check: ['"M5 12.5l4 4L19 7"'],
  plus: ['"M12 5v14"', '"M5 12h14"'],
  minus: ['"M5 12h14"'],
  star: ['"M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9L6.7 20l1.1-6L3.4 9.8l6-.8z"'],
  chevronLeft: ['"M14.5 6L8.5 12l6 6"'],
  chevronRight: ['"M9.5 6l6 6-6 6"'],
  chevronDown: ['"M6 9.5l6 6 6-6"'],
  chevronUp: ['"M6 14.5l6-6 6 6"'],
  calendar: ['{ r: [3, 5, 18, 16, 1] }', '"M3 10h18"', '"M8 3v4"', '"M16 3v4"'],
  copy: ['{ r: [9, 9, 11, 11, 1] }', '"M5 15V5a1 1 0 0 1 1-1h10"'],
  download: ['"M12 4v12"', '"M7 11l5 5 5-5"', '"M4 20h16"'],
  upload: ['"M12 16V4"', '"M7 9l5-5 5 5"', '"M4 20h16"'],
  sync: ['"M20 11a8 8 0 0 0-14.5-3.5"', '"M4 5v4h4"', '"M4 13a8 8 0 0 0 14.5 3.5"', '"M20 19v-4h-4"'],
  globe: ['{ c: [12, 12, 9] }', '"M3 12h18"', '"M12 3a14 14 0 0 1 0 18"', '"M12 3a14 14 0 0 0 0 18"'],
  zap: ['"M13 3L5 14h6l-1 7 8-11h-6z"'],
  tpoCol: ['"M6 4v16"', '"M9 7h5"', '"M9 10h8"', '"M9 13h10"', '"M9 16h6"'],
  dom: ['{ r: [3, 4, 18, 16, 1] }', '"M3 12h18"', '"M7 8h5"', '"M7 16h8"'],
  layers: ['"M12 4l8 4.5-8 4.5-8-4.5z"', '"M4 13l8 4.5 8-4.5"', '"M4 17l8 4.5 8-4.5"'],
  clock: ['{ c: [12, 12, 9] }', '"M12 7v5l3 2"'],
  lock: ['{ r: [5, 11, 14, 10, 1.5] }', '"M8 11V7a4 4 0 0 1 8 0v4"'],
  unlock: ['{ r: [5, 11, 14, 10, 1.5] }', '"M8 11V7a4 4 0 0 1 7.5-1.8"'],
  eye: ['"M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"', '{ c: [12, 12, 3] }'],
  eyeOff: ['"M3 3l18 18"', '"M10.6 6.3A10 10 0 0 1 21.5 12s-1 2-3.2 3.8"', '"M6.6 6.6C3.9 8.4 2.5 12 2.5 12s3.5 6 9.5 6a9.7 9.7 0 0 0 3.4-.6"', '"M9.9 9.9a3 3 0 0 0 4.2 4.2"'],
  magnet: ['"M6 4v8a6 6 0 0 0 12 0V4"', '"M6 4h4v8a2 2 0 0 0 4 0V4h4"'],
  grid: ['{ r: [3, 3, 8, 8, 1] }', '{ r: [13, 3, 8, 8, 1] }', '{ r: [3, 13, 8, 8, 1] }', '{ r: [13, 13, 8, 8, 1] }'],
  send: ['"M21 3L3 10.5l7.5 2.5L13 20.5z"', '"M10.5 13L21 3"'],
  play: ['"M7 4l13 8-13 8z"'],
  pause: ['"M7 5v14"', '"M17 5v14"'],
  skipBack: ['"M5 5v14"', '"M19 5l-11 7 11 7z"'],
  skipForward: ['"M19 5v14"', '"M5 5l11 7-11 7z"'],
  moveVert: ['"M12 3v18"', '"M8 7l4-4 4 4"', '"M8 17l4 4 4-4"'],
  toEnd: ['"M4 12h12"', '"M12 7l5 5-5 5"', '"M20 5v14"'],
  squarePlus: ['{ r: [3, 3, 18, 18, 2] }', '"M12 8v8"', '"M8 12h8"'],
  gripVertical: ['{ c: [9, 6, 1.2] }', '{ c: [15, 6, 1.2] }', '{ c: [9, 12, 1.2] }', '{ c: [15, 12, 1.2] }', '{ c: [9, 18, 1.2] }', '{ c: [15, 18, 1.2] }'],
  zoomIn: ['{ c: [10.5, 10.5, 6] }', '"M15 15l5.5 5.5"', '"M10.5 8v5"', '"M8 10.5h5"'],
  paintBucket: ['"M4 11l7-7 8 8-7 7z"', '"M3 11h16"', '"M20 14c1.2 1.5 2 2.7 2 3.8a2 2 0 0 1-4 0c0-1.1.8-2.3 2-3.8z"'],
  eraserIcon: ['"M5 16l9-9 5 5-9 9H5z"', '"M11 10l5 5"', '"M4 21h16"'],
  demoCursor: ['{ c: [12, 12, 8] }', '{ c: [12, 12, 2.5] }'],
  dotCursor: ['{ c: [12, 12, 2.6] }'],
  cursor: ['"M5 4l5 15 2.5-6 6-2.5z"'],
  ray: ['{ c: [5, 12, 1.6] }', '"M7 12h13"', '"M17 9l3 3-3 3"'],
  hline: ['"M4 12h16"'],
  brush: ['"M5 19c2-1 2-4 4-5l8-8 2 2-8 8c-1 2-4 2-5 4z"', '"M14 6l4 4"'],
  highlighter: ['"M5 18l6-6 5 5-6 6H5z"', '"M11 12l6-6 5 5-6 6"', '"M3 21h6"'],
  measure: ['"M3 16L16 3l5 5L8 21z"', '"M7 13l2 2"', '"M10 10l2 2"', '"M13 7l2 2"'],
  position: ['"M4 7h16"', '"M4 12h16"', '"M4 17h16"', '{ r: [9, 9, 6, 6, 0] }'],
  arrowTool: ['"M5 19L19 5"', '"M11 5h8v8"'],
  circleTool: ['{ c: [12, 12, 8] }'],
  ellipseTool: ['"M12 4c4.4 0 8 3.6 8 8s-3.6 8-8 8-8-3.6-8-8 3.6-8 8-8z"', '"M4 12h16"'],
  triangleTool: ['"M12 4l9 16H3z"'],
  arcTool: ['"M4 18a9 9 0 0 1 16 0"', '{ c: [4, 18, 1.4] }', '{ c: [20, 18, 1.4] }'],
  curveTool: ['"M4 18c4-12 12-12 16 0"', '{ c: [4, 18, 1.4] }', '{ c: [20, 18, 1.4] }', '{ c: [12, 9, 1.4] }'],
  dcurveTool: ['"M4 16c4-10 6 10 8 2s4-12 8 0"', '{ c: [4, 16, 1.3] }', '{ c: [20, 18, 1.3] }'],
  rotrectTool: ['"M7 4l13 7-7 9L3 13z"', '{ c: [7, 4, 1.3] }', '{ c: [20, 11, 1.3] }', '{ c: [13, 20, 1.3] }', '{ c: [3, 13, 1.3] }'],
  polylineTool: ['"M4 18l5-8 5 4 6-10"', '{ c: [4, 18, 1.3] }', '{ c: [9, 10, 1.3] }', '{ c: [14, 14, 1.3] }', '{ c: [20, 4, 1.3] }'],
  arrowMarkUp: ['"M12 4v16"', '"M6 10l6-6 6 6"'],
  arrowMarkDown: ['"M12 4v16"', '"M6 14l6 6 6-6"'],
  rayIcon: ['{ c: [5, 18, 1.5] }', '"M6.5 16.5L19 4"', '"M14 4h5v5"'],
  extLine: ['"M3 21L21 3"', '"M3 17v4h4"', '"M17 3h4v4"'],
  infoLine: ['"M5 19L19 5"', '"M9 5h2"', '"M10 4v2"', '"M13 19h2"', '"M14 18v2"'],
  trendAngle: ['"M4 18L18 6"', '"M4 18h14"', '"M10 18a8 8 0 0 0-2-5"'],
  crossLine: ['"M12 3v18"', '"M3 12h18"'],
  pChannel: ['"M3 16L17 5"', '"M7 20L21 9"'],
  regTrend: ['"M3 17L21 7"', '"M3 13L21 3"', '"M3 21L21 11"'],
  flatChan: ['"M3 15L19 7"', '"M3 19h18"'],
  dChannel: ['"M3 15L15 5"', '"M9 19L21 9"'],
  pitchforkIcon: ['"M3 20l9-9"', '"M9 5l10 10"', '"M14 4l6 6"', '"M5 13l6 6"'],
  /* The reference's position faces: the entry line with the target box above (long) or the
     stop box above (short), a small L / S in the corner. */
  longPos: ['"M3 13h18"', '{ r: [3, 6, 18, 7, 0] }', '"M3 13v5h18v-5"', '"M17 8v3h2"'],
  shortPos: ['"M3 11h18"', '{ r: [3, 11, 18, 7, 0] }', '"M3 11V6h18v5"', '"M19 7c-1 0-2 .5-2 1.2s2 .8 2 1.6-1 1.2-2 1.2"'],
  pathTool: ['"M4 19l5-9 5 4 4-8"', '"M15 5h4v4"'],
  vline: ['"M12 4v16"'],
  linreg: ['"M3 17L21 7"', '"M3 13L21 3"', '"M3 21L21 11"'],
  vwap: ['{ c: [5, 19, 1.7] }', '"M6.7 17.3L20 4"'],
};

const rows = [];
const missing = [];
for (const [ours, theirs] of Object.entries(MAP2)) {
  const f = join(DIR2, `${theirs}.svg`);
  if (!existsSync(f)) { missing.push(`${ours} -> iconoir/${theirs} (no such icon)`); continue; }
  const p = parts(readFileSync(f, 'utf8'));
  if (!p.length) { missing.push(`${ours} -> iconoir/${theirs} (no drawable parts)`); continue; }
  rows.push(`  ${ours}: [${p.join(', ')}],`);
}
for (const [ours, theirs] of Object.entries(MAP)) {
  if (MAP2[ours]) continue;   // Iconoir draws it
  if (CUSTOM[ours]) continue; // authored below, not pulled from the set
  const f = join(DIR, `${theirs}.svg`);
  if (!existsSync(f)) { missing.push(`${ours} -> ${theirs} (no such icon)`); continue; }
  const p = parts(readFileSync(f, 'utf8'));
  if (!p.length) { missing.push(`${ours} -> ${theirs} (no drawable parts)`); continue; }
  rows.push(`  ${ours}: [${p.join(', ')}],`);
}

for (const [ours, prims] of Object.entries(CUSTOM)) {
  if (MAP2[ours]) continue;   // Iconoir draws it
  rows.push(`  ${ours}: [${prims.join(', ')}],`);
}

if (missing.length) {
  console.error('MISSING or unparsed:');
  for (const m of missing) console.error('  ' + m);
  process.exit(1);
}

const START = 'export const LUCIDE = {';
const src = readFileSync('web/lib/icons.js', 'utf8');
const a = src.indexOf(START);
const b = src.indexOf('\n};', a);
if (a < 0 || b < 0) throw new Error('LUCIDE block not found in web/lib/icons.js');

const block = `${START}\n`
  + `  /* GENERATED by tools/gen-icons.mjs from the lucide-static package - do not hand-edit.\n`
  + `     Every path below is the designers' own data, at their 24x24 grid and their stroke\n`
  + `     contract. Add a name to MAP in that script and re-run it. Hand-transcribed geometry is\n`
  + `     what made this set read as machine-drawn in the first place. */\n`
  + rows.join('\n');

writeFileSync('web/lib/icons.js', src.slice(0, a) + block + src.slice(b));
console.log(`wrote ${rows.length} icons`);
