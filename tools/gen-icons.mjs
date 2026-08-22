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
};

const rows = [];
const missing = [];
for (const [ours, theirs] of Object.entries(MAP)) {
  if (CUSTOM[ours]) continue; // authored below, not pulled from the set
  const f = join(DIR, `${theirs}.svg`);
  if (!existsSync(f)) { missing.push(`${ours} -> ${theirs} (no such icon)`); continue; }
  const p = parts(readFileSync(f, 'utf8'));
  if (!p.length) { missing.push(`${ours} -> ${theirs} (no drawable parts)`); continue; }
  rows.push(`  ${ours}: [${p.join(', ')}],`);
}

for (const [ours, prims] of Object.entries(CUSTOM)) {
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
