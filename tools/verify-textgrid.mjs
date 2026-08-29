/* EVERY CANVAS THAT DRAWS TEXT PUTS IT ON THE DEVICE GRID.
 *
 *   npm run verify:textgrid
 *
 * A glyph drawn at a fractional device offset is re-rasterised differently on every frame - stems
 * land between pixel centres and the hinting picks a different compromise - so the labels crawl
 * and fizz while the view moves. Measured on the real chart before this was fixed: 94% of the
 * glyph draws in a drag were asked for at a fractional device pixel, and 43% even at rest. That is
 * the whole of the "cheap and glitchy when I move around" report, and a screenshot cannot show it
 * because it is the difference BETWEEN frames.
 *
 * The fix is one line per canvas - snapTextOn, in draw.js - which is exactly the kind of rule that
 * holds until somebody adds the ninth canvas. So this gate asks two questions:
 *
 *   1. does snapTextOn actually snap, and leave alone the things it must not?
 *   2. is every 2D context in web/ either wrapped in it or listed here as text-free, with a reason?
 *
 * verify:render measures the RENDERERS through a stub and is the other half of this: it says the
 * marks land on the grid, this says the rule is wired to every surface that ships.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { snapTextOn } from '../web/lib/draw.js';

let failures = 0;
const fail = (m) => { failures++; console.log(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  ok    ${m}`);

/* ------------------------------------------------------------------ behaviour */

/** A context that records the coordinates that actually reach the canvas. */
function fakeCtx(a = 1.5, d = 1.5, e = 0, f = 0, skew = false) {
  const seen = [];
  return {
    seen,
    getTransform: () => ({ a, b: skew ? 0.3 : 0, c: skew ? 0.2 : 0, d, e, f }),
    fillText: (t, x, y, mw) => seen.push({ t, x, y, mw }),
    strokeText: (t, x, y) => seen.push({ t, x, y }),
  };
}
const onGrid = (v, scale, offset) => Math.abs((v * scale + offset) - Math.round(v * scale + offset)) < 1e-9;

console.log('\nsnapTextOn puts a glyph on a whole device pixel');
{
  const c = snapTextOn(fakeCtx());
  c.fillText('x', 100.37, 42.9);
  c.fillText('y', 7, 13);          // whole CSS pixels, which at 1.5x are NOT whole device ones
  c.strokeText('z', 3.3, 9.1);
  const bad = c.seen.filter((s) => !onGrid(s.x, 1.5, 0) || !onGrid(s.y, 1.5, 0));
  (bad.length ? fail : ok)(`three draws, all on the grid at 1.5x${bad.length ? `: ${JSON.stringify(bad[0])}` : ''}`);
  /* The whole-CSS-pixel case is the trap: it LOOKS snapped and at 1.5x it is half a device pixel
     out, which is the worst possible placement rather than a near miss. */
  const seven = c.seen.find((s) => s.t === 'y');
  (seven && Math.abs(seven.x - 7) > 1e-9 ? ok : fail)(`a whole CSS pixel is moved, not trusted (7 -> ${seven?.x})`);
}

console.log('\nand it respects the transform it is given');
{
  const c = snapTextOn(fakeCtx(2, 2, 0.5, 0.25));
  c.fillText('x', 10.3, 20.7);
  const s = c.seen[0];
  (onGrid(s.x, 2, 0.5) && onGrid(s.y, 2, 0.25) ? ok : fail)('a translated context still lands on whole pixels');
}
{
  const c = snapTextOn(fakeCtx(1.5, 1.5, 0, 0, true));
  c.fillText('x', 10.37, 20.71);
  const s = c.seen[0];
  /* Rotated or skewed there is no axis-aligned grid to land on, and moving the glyph would be a
     change with no benefit. It must pass through untouched. */
  (s.x === 10.37 && s.y === 20.71 ? ok : fail)('a skewed context is left alone');
}
{
  const c = snapTextOn(fakeCtx());
  snapTextOn(c);
  c.fillText('x', 100.37, 42.9);
  (c.seen.length === 1 ? ok : fail)(`wrapping twice draws once (${c.seen.length})`);
}
{
  /* maxWidth is part of the call and dropping it silently would squash long labels differently -
     the kind of change that shows up as a caption that used to fit and now does not. */
  const c = snapTextOn(fakeCtx());
  c.fillText('x', 1.3, 2.4, 88);
  (c.seen[0].mw === 88 ? ok : fail)(`maxWidth survives the wrapper (${c.seen[0].mw})`);
}
{
  const c = { getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), fillText: () => {} };
  let threw = false;
  try { snapTextOn(c); } catch { threw = true; }
  (threw ? fail : ok)('a context with no strokeText is wrapped, not rejected');
}

/* ------------------------------------------------------------------ coverage */

/* Canvases that draw no text at all. Each one is a claim that can be checked by reading the file,
   and the reason is here so the next person does not have to re-derive it. */
const EXEMPT = {
  'web/lib/color-picker.js': 'the saturation/value square - a gradient, no glyphs',
  'web/lib/heatmap.js': 'an offscreen intensity field read back as pixels - the legend\'s numbers '
    + 'are drawn on the chart\'s own context, which is wrapped',
  'web/lib/cursors.js': 'draws cursor sprites into a data URL, no text',
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'vendor') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.js')) out.push(p.split('\\').join('/'));
  }
  return out;
}

console.log('\nevery 2D context in web/ is wrapped or exempt');
const files = walk('web');
let found = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    if (!/getContext\(\s*['"]2d['"]/.test(line)) return;
    found++;
    if (/snapTextOn\s*\(/.test(line)) { ok(`${f}:${i + 1} wrapped`); return; }
    /* AN EXEMPTION IS A CLAIM, AND THIS CHECKS IT.
     *
     * The claim is "this context draws no text". The first version of this list took that on
     * trust and was wrong twice on its first run: liqshot's export context draws three labels,
     * and heatmap's line looked guilty while its text actually goes to the chart's own wrapped
     * context. The variable the context is assigned to tells those two apart - `cctx.fillText`
     * never appears, `ctx.fillText` does - so the name is what gets checked, not the file. */
    const ident = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/.exec(line)?.[1];
    if (ident && new RegExp(`\\b${ident}\\.(fillText|strokeText)\\b`).test(src)) {
      fail(`${f}:${i + 1} draws text on \`${ident}\` and is not wrapped in snapTextOn`);
      return;
    }
    const why = EXEMPT[f];
    if (why) { ok(`${f}:${i + 1} exempt - ${why}`); return; }
    fail(`${f}:${i + 1} draws to a 2D context that is not wrapped in snapTextOn`);
    console.log('        wrap it, or add it to EXEMPT in this file with the reason it draws no text');
  });
}
(found ? ok : fail)(`${found} contexts examined`);

/* An exemption for a file that no longer has a canvas is a stale claim, and stale claims are how a
   list like this stops meaning anything. */
for (const f of Object.keys(EXEMPT)) {
  let src = '';
  try { src = readFileSync(f, 'utf8'); } catch { /* gone */ }
  if (!/getContext\(\s*['"]2d['"]/.test(src)) fail(`${f} is exempt but has no 2D context any more - drop it`);
}

console.log(failures ? `\n${failures} FAILING` : '\nevery glyph on every surface lands on a whole device pixel');
process.exitCode = failures ? 1 : 0;
