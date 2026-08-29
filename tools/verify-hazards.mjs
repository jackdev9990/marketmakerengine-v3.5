/* Patterns that pass every test and then fail on real data.
 *
 * The first entry is the one that cost an afternoon: Math.max(...arr.map(...)) spreads an array
 * onto the call stack, so it works on the 26 bars a test uses and throws RangeError on the half a
 * million a year of one-minute bars holds - taking the whole canvas frame with it, which presents
 * as a black chart with no error anywhere on screen.
 *
 * Only patterns actually hit in this codebase belong here. A hazard list nobody trusts is one that
 * grew by speculation.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const FILES = [
  'web/app.js',
  ...readdirSync('web/lib').filter((f) => f.endsWith('.js')).map((f) => `web/lib/${f}`),
];

const HAZARDS = [
  {
    // .map(...) makes the length data-dependent by construction; a literal list is fine
    re: /Math\.(?:max|min)\(\s*\.\.\.[\w.]+\.map\(/g,
    say: 'Math.max/min spread over a mapped array - use maxOf/minOf from lib/extent.js',
  },
  {
    re: /\.push\(\s*\.\.\.[\w.]+\s*\)/g,
    say: 'push() spread over an array - loop instead; the stack is not a buffer',
  },
  {
    /* The bars occupy the plot MINUS the CPL, profile and CPR gutters. Measuring a bar width or a
       cursor fraction against the full width put the crosshair, the drag and the zoom anchor all
       on the wrong bar, by an error that grew across the screen. Use plotGeom(). */
    re: /barWidth\([^)]*clientWidth[^)]*\)/g,
    say: 'bar width measured against the full plot width - use plotGeom().width, the bars area',
  },
];

let bad = 0;
for (const file of FILES) {
  if (file.endsWith('extent.js') || file.endsWith('verify-hazards.mjs')) continue;   // documents them
  const src = readFileSync(file, 'utf8');
  for (const h of HAZARDS) {
    for (const m of src.matchAll(h.re)) {
      const line = src.slice(0, m.index).split('\n').length;
      console.error(`  ${file}:${line}  ${h.say}`);
      bad++;
    }
  }
}
console.log(`hazard patterns: ${HAZARDS.length}, hits: ${bad}`);
process.exitCode = bad ? 1 : 0;
