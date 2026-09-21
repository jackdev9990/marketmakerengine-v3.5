/* Hold the icon set to its contract.
 *
 *   node tools/verify-icons.mjs        (npm run verify:icons, and part of npm run check)
 *
 * Every rule below exists because the set had already broken it. regTrend and linreg were
 * byte-identical geometry under two names. Anchor dots came in seven different radii. Glyphs ran
 * from 5px wide to 23px wide on the same 24 grid, so a row of buttons visibly jumped. Three icon
 * packages were being drawn from at once. Material ships `circle` and no oval, so Circle and
 * Ellipse briefly became one picture in one menu. None of that is visible in a diff, and all of it
 * is visible in a toolbar, which is the worst possible combination - so it is checked here.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ICONS, FRAME, AUTHORED_NAMES, INSTRUMENT_STROKE } from '../web/lib/icons.js';
import { DRAW_ICONS } from '../web/lib/draw-icons.js';

const fail = [];
const bad = (msg) => fail.push(msg);

/* ---------------------------------------------------------------- 1. NO TWINS
 * Two names drawing the same picture is not a duplicate definition, it is two controls the user
 * cannot tell apart. */
const bySig = new Map();
for (const [name, parts] of Object.entries(ICONS)) {
  const sig = JSON.stringify(parts);
  if (bySig.has(sig)) bad(`identical geometry: ${bySig.get(sig)} and ${name} draw the same icon`);
  else bySig.set(sig, name);
}

/* ------------------------------------------------------------- 2. INK WINDOW
 * Authored geometry is held to 2 .. 22 on our 24 grid. Material's entries are not measured at
 * all: they live on a 960 box with a negative y origin, their data cannot violate their own
 * contract, and the loose path scan below cannot tell a bezier's control point from a point on
 * the curve anyway. */
const AUTHORED = new Set(AUTHORED_NAMES);
const MIN_SPAN = 5;

/* Every coordinate a path visits, in absolute terms.
 *
 * A regex over the digits in a `d` string does not work here, and the first version of this file
 * shipped one that did not. Half the authored glyphs are written with RELATIVE segments - `l2.6
 * 3.5h-5.2z` - where the numbers are deltas, so -5.2 is a perfectly legal step and 3.5 may land
 * anywhere. Read as absolute coordinates those are nonsense, and the guard that skipped the
 * nonsense also skipped a genuine `M12 -3v6`. So the segments are actually walked. */
function pathPoints(d, see) {
  const tok = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  /* per command: how many numbers it takes, and which of those are x/y pairs (arc's radii and
     flags are not points on the canvas) */
  const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  let i = 0;
  let cmd = 'm';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const key = cmd.toLowerCase();
    const rel = cmd === key && key !== 'z';
    const n = ARGS[key];
    if (n === undefined) return false;          // a command we do not model - refuse to guess
    if (key === 'z') { x = sx; y = sy; see(x, y); continue; }
    if (i + n > tok.length) return false;
    const a = tok.slice(i, i + n).map(Number);
    i += n;
    if (key === 'h') { x = rel ? x + a[0] : a[0]; }
    else if (key === 'v') { y = rel ? y + a[0] : a[0]; }
    else if (key === 'a') { x = rel ? x + a[5] : a[5]; y = rel ? y + a[6] : a[6]; }
    else {
      /* every (x, y) pair the segment names, control points included: a curve bulges toward its
         handles, so a handle off the grid is a glyph off the grid */
      for (let k = 0; k < n; k += 2) {
        const px = rel ? x + a[k] : a[k];
        const py = rel ? y + a[k + 1] : a[k + 1];
        if (k + 2 === n) { x = px; y = py; }
        see(px, py);
      }
    }
    see(x, y);
    if (key === 'm') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
  }
  return true;
}

function bounds(parts, name) {
  let lo = Infinity;
  let hi = -Infinity;
  const see = (...vs) => { for (const v of vs) { if (v < lo) lo = v; if (v > hi) hi = v; } };
  for (const p of parts) {
    if (typeof p === 'string' || p.d) {
      const d = typeof p === 'string' ? p : p.d;
      if (!pathPoints(d, see)) bad(`${name}: path uses a segment this check cannot read: ${d.slice(0, 40)}`);
    } else if (p.c) {
      see(p.c[0] - p.c[2]); see(p.c[0] + p.c[2]);
      see(p.c[1] - p.c[2]); see(p.c[1] + p.c[2]);
    } else {
      see(p.r[0]); see(p.r[1]);
      see(p.r[0] + p.r[2]); see(p.r[1] + p.r[3]);
    }
  }
  return [lo, hi];
}

for (const [name, parts] of Object.entries(ICONS)) {
  if (!parts.length) { bad(`${name} has no parts`); continue; }
  if (!AUTHORED.has(name)) continue;              // Material's own grid; see above
  const [lo, hi] = bounds(parts, name);
  if (lo < 2 || hi > 22) bad(`${name} leaves the grid (${lo} .. ${hi}, allowed 2 .. 22)`);
  if (hi - lo < MIN_SPAN) bad(`${name} is only ${(hi - lo).toFixed(1)} across - too small to sit beside the rest`);
}

/* ---------------------------------------------------------- 2b. TWO GRIDS
 * An icon is either Material's (framed, filled) or ours (unframed, stroked, authored). A name in
 * neither camp or in both is a generator bug, and it would render at the wrong scale - a 960-grid
 * path drawn into a 24 box is a single enormous stroke off the edge of the button. */
for (const name of Object.keys(ICONS)) {
  const framed = name in FRAME;
  const authored = AUTHORED.has(name);
  if (framed && authored) bad(`${name} is both framed and authored - it cannot be on two grids`);
  if (!framed && !authored) bad(`${name} has no frame and is not authored - which grid is it on?`);
  if (framed && !/^0 0 256 256$/.test(FRAME[name])) bad(`${name} has an unexpected frame: ${FRAME[name]}`);
}
for (const name of Object.keys(FRAME)) {
  if (!(name in ICONS)) bad(`FRAME names ${name}, which the set does not draw`);
}

/* ------------------------------------------------------------- 2c. WEIGHT
 * The seam between the two grids. Phosphor Regular's outline is 16/256 = 1.5 on a 24 grid; if our
 * instruments drift off that number they become the heaviest thing in the menu, which is exactly
 * how the last set announced itself. */
if (Math.abs(INSTRUMENT_STROKE - 16 / 256 * 24) > 0.01) {
  bad(`INSTRUMENT_STROKE is ${INSTRUMENT_STROKE}; Phosphor Regular's own outline measures ${(16 / 256 * 24).toFixed(3)}`);
}

/* ----------------------------------------------------------- 3. ANCHOR MARKS
 * Iconoir marks a control point with a FILLED r=1 dot and an origin handle with a STROKED r=2
 * ring. Two vocabularies, two radii. The old set had seven, which is what made a row of drawing
 * tools look assembled rather than drawn. */
const FILLED_R = new Set([0.5, 0.9, 1, 1.2, 2.5]);
const STROKED_R = new Set([2, 3, 4, 6, 7, 8, 9, 10]);
for (const [name, parts] of Object.entries(ICONS)) {
  for (const p of parts) {
    if (!p || typeof p === 'string' || !p.c) continue;
    const r = p.c[2];
    const allowed = p.f ? FILLED_R : STROKED_R;
    if (!allowed.has(r)) {
      bad(`${name} uses a ${p.f ? 'filled' : 'stroked'} circle at r=${r}; allowed: ${[...allowed].join(', ')}`);
    }
  }
}

/* --------------------------------------------------------------- 4. ONE SET
 * The generator may name exactly one icon package. */
const gen = readFileSync('tools/gen-icons.mjs', 'utf8');
for (const pkg of ['@tabler', 'tabler/icons', 'lucide-static', 'node_modules/lucide', 'iconoir', 'heroicons', '@material-symbols', '@carbon', 'remixicon', '@iconify']) {
  if (gen.includes(`node_modules/${pkg}`)) bad(`gen-icons.mjs still reads from ${pkg} - the set is Phosphor Light, and only that`);
}
if (!gen.includes('node_modules/@phosphor-icons/core/assets/regular')) bad('gen-icons.mjs no longer reads Phosphor Regular');

/* ------------------------------------------------------- 5. EVERY NAME EXISTS
 * lucide() falls back to the cursor glyph when a name is missing, so a typo ships as a wrong icon
 * rather than as an error. These are the call shapes the app actually uses. */
function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const f = join(dir, e);
    if (statSync(f).isDirectory()) walk(f, out);
    else if (f.endsWith('.js')) out.push(f);
  }
  return out;
}
const CALLS = [
  /\blucide(?:HTML)?\(\s*'([A-Za-z]+)'/g,
  /\bdrawLucide\(\s*\w+\s*,\s*'([A-Za-z]+)'/g,
  /\bicon:\s*'([A-Za-z]+)'/g,
  /\biconBtn\(\s*'([A-Za-z]+)'/g,
];
/* THE OTHER FAMILY. The drawing system - the rail and the tool flyouts - resolves its names from
   web/lib/draw-icons.js first and falls through to this set only for chrome, so an instrument
   name that lives there is covered, not missing. That module has its own generator and its own
   verifier (tools/verify-draw-icons.mjs); this rule only needs to know the names. */
const DRAWN = new Set(Object.keys(DRAW_ICONS));

for (const file of walk('web')) {
  if (file.endsWith(join('lib', 'icons.js')) || file.endsWith(join('lib', 'draw-icons.js'))) continue;
  const src = readFileSync(file, 'utf8');
  for (const re of CALLS) {
    for (const m of src.matchAll(re)) {
      if (!(m[1] in ICONS) && !DRAWN.has(m[1])) {
        bad(`${file}: asks for icon '${m[1]}', which neither set has`);
      }
    }
  }
}

if (fail.length) {
  console.error(`icons: ${fail.length} problem${fail.length === 1 ? '' : 's'}`);
  for (const f of fail) console.error('  ' + f);
  process.exit(1);
}
console.log(`icons: ${Object.keys(ICONS).length} names, all distinct, on contract`);
