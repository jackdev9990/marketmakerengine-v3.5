/* Hold the drawing system's icon family to its contract.
 *
 *   node tools/verify-draw-icons.mjs        (npm run verify:drawicons, and part of npm run check)
 *
 * Every rule below is a failure this family can actually have, and most of them are invisible in
 * a diff and obvious in the toolbar - which is the worst possible combination:
 *
 *   TWINS       two names drawing the same picture is not a duplicate definition, it is two
 *               controls the user cannot tell apart.
 *   INK         a glyph that wanders outside 2..26 is clipped by the 28 box; one that spans less
 *               than half the box is a postage stamp beside its neighbours.
 *   FILL        every part is a filled path. A stroked part in this family carries the wrong
 *               weight and cannot be told apart from the chrome set.
 *   COVERAGE    every tool in web/lib/tools.js has a glyph here. A tool without one renders an
 *               empty square in the rail, and nothing else fails.
 *   GENERATED   the module is exactly what the generator emits. Hand-editing the generated file
 *               is how a set drifts from the script that is supposed to define it.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DRAW_ICONS, DRAW_STRIP, DRAW_BOX } from '../web/lib/draw-icons.js';
import { ICONS as CHROME_ICONS } from '../web/lib/icons.js';
import { moduleText } from './gen-draw-icons.mjs';

const fail = [];
const bad = (msg) => fail.push(msg);

/* ---------------------------------------------------------------- 1. TWINS */
const bySig = new Map();
for (const [name, parts] of Object.entries(DRAW_ICONS)) {
  const sig = JSON.stringify(parts);
  if (bySig.has(sig)) bad(`identical geometry: ${bySig.get(sig)} and ${name} draw the same picture`);
  else bySig.set(sig, name);
}

/* ------------------------------------------------------------------ 2. INK
 * Walk the segments rather than scanning the digits: half of these paths are written with
 * RELATIVE commands, where -5.2 is a legal step and reading it as an absolute coordinate is
 * nonsense. Arc radii and flags are not points on the canvas and are skipped. */
function points(d) {
  const tok = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  const out = [];
  let i = 0, cmd = 'm', x = 0, y = 0, sx = 0, sy = 0;
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) { cmd = tok[i]; i++; if (cmd.toLowerCase() === 'z') { x = sx; y = sy; continue; } }
    const rel = cmd === cmd.toLowerCase();
    const k = cmd.toLowerCase();
    const need = ARGS[k];
    if (need == null) return out;
    const a = tok.slice(i, i + need).map(Number);
    if (a.length < need) return out;
    i += need;
    if (k === 'h') { x = rel ? x + a[0] : a[0]; }
    else if (k === 'v') { y = rel ? y + a[0] : a[0]; }
    else if (k === 'a') { x = rel ? x + a[5] : a[5]; y = rel ? y + a[6] : a[6]; }
    else {
      for (let j = 0; j + 1 < a.length; j += 2) {
        const px = rel ? x + a[j] : a[j];
        const py = rel ? y + a[j + 1] : a[j + 1];
        out.push([px, py]);
        if (j + 2 >= a.length) { x = px; y = py; }
      }
    }
    if (k === 'm') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
    out.push([x, y]);
  }
  return out;
}

const [, , BOX_W, BOX_H] = DRAW_BOX.split(' ').map(Number);
const MARGIN = 2;              /* the ink window, measured off the reference's own glyphs */
const MIN_SPAN = 13;           /* half the box: below that a glyph reads as a different size */
/* The one glyph the span rule does not apply to, with its reason stated rather than skipped
   silently. A list of exceptions with no reasons is how a rule stops meaning anything. */
const SMALL = { dotCursor: 'a dot cursor IS a dot - drawn any larger it becomes the circle tool' };

for (const [name, parts] of Object.entries(DRAW_ICONS)) {
  if (!Array.isArray(parts) || !parts.length) { bad(`${name}: no parts`); continue; }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const part of parts) {
    if (typeof part !== 'string') { bad(`${name}: a part is not a filled path string`); continue; }
    if (!/^[Mm]/.test(part)) bad(`${name}: a path does not start with a move`);
    for (const [px, py] of points(part)) {
      if (!Number.isFinite(px) || !Number.isFinite(py)) { bad(`${name}: unparsed coordinate`); continue; }
      minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
  }
  if (!Number.isFinite(minX)) { bad(`${name}: no coordinates`); continue; }
  const out = [];
  if (minX < MARGIN - 0.51) out.push(`left ${minX.toFixed(2)}`);
  if (minY < MARGIN - 0.51) out.push(`top ${minY.toFixed(2)}`);
  if (maxX > BOX_W - MARGIN + 0.51) out.push(`right ${maxX.toFixed(2)}`);
  if (maxY > BOX_H - MARGIN + 0.51) out.push(`bottom ${maxY.toFixed(2)}`);
  if (out.length) bad(`${name}: outside the ${MARGIN}..${BOX_W - MARGIN} ink window - ${out.join(', ')}`);
  const span = Math.max(maxX - minX, maxY - minY);
  if (span < MIN_SPAN && !SMALL[name]) {
    bad(`${name}: spans only ${span.toFixed(1)} of ${BOX_W} - too small beside its neighbours`);
  }
}

/* -------------------------------------------------------------- 3. COVERAGE
 * The rail and the flyouts draw a tool by the `icon` on its spec. A spec naming a glyph this
 * family does not have renders an empty square and fails nowhere else. */
const toolsSrc = readFileSync(fileURLToPath(new URL('../web/lib/tools.js', import.meta.url)), 'utf8');
const wanted = new Set([...toolsSrc.matchAll(/\bicon:\s*'([\w-]+)'/g)].map((m) => m[1]));
/* EITHER FAMILY, because tools.js names both. The rail and the flyouts ask the drawing set first
   and fall through to the chrome set for anything it does not have - that is exactly what
   chrome.js's icon() does - so a name this family lacks is a fault only when the chrome set lacks
   it too. Read as "must be a drawing icon", this rule failed on the colour channels, whose pencil
   and paint bucket are chrome and always were: the button they dress is a colour swatch, not an
   instrument. */
for (const name of [...wanted].sort()) {
  if (!DRAW_ICONS[name] && !CHROME_ICONS[name]) {
    bad(`web/lib/tools.js names icon '${name}', which neither family draws`);
  }
}

/* ------------------------------------------------------------- 4. GENERATED */
const onDisk = readFileSync(fileURLToPath(new URL('../web/lib/draw-icons.js', import.meta.url)), 'utf8');
if (onDisk.replace(/\r\n/g, '\n') !== moduleText().replace(/\r\n/g, '\n')) {
  bad('web/lib/draw-icons.js is not what tools/gen-draw-icons.mjs emits - run the generator');
}

/* ------------------------------------------------------------------ 5. MASS
 *
 * NO GLYPH IS A SOLID SHAPE.
 *
 * The two arrow marks were written with FILL - a bare filled polygon - and came out two and a half
 * times the ink of the median glyph: a pair of black stamps in a column of drawn marks. That is
 * the one weight failure this family can have, it is invisible in a diff, and measuring it here
 * would need a rasteriser. It does not need one: a solid glyph is a glyph that calls FILL, and the
 * only legitimate callers are the two primitives that build a hairline out of it - OUTLINE, which
 * pairs an outer polygon with a counter-wound inner one, and HEAD, which is a small arrowhead.
 *
 * So the rule is stated where the geometry is written: nothing in the glyph TABLE may call FILL.
 * tools/_iconmass.mjs rasterises the set when the question is "how heavy", rather than "solid". */
const genSrc = readFileSync(fileURLToPath(new URL('./gen-draw-icons.mjs', import.meta.url)), 'utf8');
const tableAt = genSrc.indexOf('export const TV_ICONS');
if (tableAt < 0) bad('gen-draw-icons.mjs no longer declares TV_ICONS - this rule cannot see the table');
else {
  const table = genSrc.slice(tableAt, genSrc.indexOf('export const TV_STRIP'));
  for (const line of table.split('\n')) {
    const m = /^\s*([\w]+):/.exec(line);
    if (/FILL\(/.test(line)) {
      bad(`${m ? m[1] : 'a glyph'} draws a solid shape (FILL) - use OUTLINE, or HEAD for an arrowhead`);
    }
  }
}

/* ---------------------------------------------------------------- 6. STRIP */
for (const [name, v] of Object.entries(DRAW_STRIP)) {
  if (!v.box || !Array.isArray(v.parts) || !v.parts.length) bad(`strip glyph ${name}: malformed`);
  if (v.box === DRAW_BOX) bad(`strip glyph ${name}: on the 28 box - it belongs in DRAW_ICONS`);
}

if (fail.length) {
  console.error(`draw icons: ${fail.length} problem${fail.length === 1 ? '' : 's'}`);
  for (const f of fail) console.error('  ' + f);
  process.exit(1);
}
console.log(`draw icons OK - ${Object.keys(DRAW_ICONS).length} instruments on the ${DRAW_BOX} box, `
  + `${Object.keys(DRAW_STRIP).length} strip glyph, ${wanted.size} tool names covered`);
