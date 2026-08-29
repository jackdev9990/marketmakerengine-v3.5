/* Every line style a menu OFFERS must resolve in the table that STROKES it.
 *
 * A dash pattern is drawn twice: once as the line on the chart, and once as the little sample the
 * dropdown draws beside each option. Those came from two copies of the same eight entries, in
 * draw.js and tools.js, with the option NAMES written out a third time in the drawing dialog. Three
 * copies of one list is not a hypothetical: edit a pattern in one file and the menu goes on
 * previewing a line the chart no longer draws, or an option appears that strokes as solid because
 * its name resolves to nothing. Neither throws. Both look like a rendering bug.
 *
 * So this asserts the shape rather than the spelling: the offered list is the stroking table's own
 * keys, every offered name resolves, and the legacy lowercase aliases older drawings still carry
 * resolve too - without leaking into the menu, where they would read as duplicate entries.
 */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const url = (p) => pathToFileURL(p).href;
const { DASH_PATTERNS, DASH_NAMES } = await import(url('web/lib/draw.js'));

let bad = 0;
const fail = (msg) => { console.error(`  ${msg}`); bad++; };

/* 1. The menu list IS the stroking table's keys, in its order. */
const keys = Object.keys(DASH_PATTERNS);
if (DASH_NAMES.join('|') !== keys.join('|')) {
  fail(`DASH_NAMES drifted from DASH_PATTERNS: [${DASH_NAMES}] vs [${keys}]`);
}

/* 2. Every offered name strokes as something, and every pattern is a list of positive numbers -
      a stray zero or a negative silently disables the browser's dash, drawing solid. */
for (const n of DASH_NAMES) {
  const p = DASH_PATTERNS[n];
  if (!Array.isArray(p)) { fail(`'${n}' is offered but has no pattern`); continue; }
  if (n !== 'Solid' && !p.length) fail(`'${n}' is offered but strokes solid`);
  for (const seg of p) {
    if (!Number.isFinite(seg) || seg <= 0) fail(`'${n}' has a non-positive segment: [${p}]`);
  }
}

/* 3. tools.js re-exports the same eight, plus its own legacy lowercase names. Older drawings store
      'dashed'/'dotted', so those must still resolve - and must NOT be in the menu list, or the
      dropdown shows Dashed twice. */
const T = await import(url('web/lib/tools.js'));
for (const n of DASH_NAMES) {
  if (T.DASH_PATTERNS[n] !== DASH_PATTERNS[n]) fail(`tools.js '${n}' is not draw.js's '${n}'`);
}
for (const legacy of ['dashed', 'dotted']) {
  if (!Array.isArray(T.DASH_PATTERNS[legacy])) fail(`legacy '${legacy}' no longer resolves`);
  if (DASH_NAMES.includes(legacy)) fail(`legacy '${legacy}' leaked into the offered list`);
}

/* 4. Nobody spells the list out again. A fourth copy is the defect this file exists to prevent, and
      it would pass every check above while still going stale on the next edit. */
for (const f of ['web/lib/drawing-dialog.js', 'web/lib/settings.js', 'web/lib/tools.js']) {
  const src = readFileSync(f, 'utf8');
  /* An ARRAY LITERAL naming several patterns is the tell. A single name in prose or as a default
     value is fine - it is the list that goes stale, not a mention. */
  for (const m of src.matchAll(/\[[^[\]]*'(?:Solid|Dashed|ShortDash2)'[^[\]]*\]/g)) {
    const named = DASH_NAMES.filter((n) => m[0].includes(`'${n}'`)).length;
    if (named >= 3) fail(`${f} spells the dash list out again: ${m[0].slice(0, 60)}...`);
  }
}

console.log(bad
  ? `dash vocabulary: ${bad} problem(s)`
  : `dash vocabulary: ${DASH_NAMES.length} patterns, one table, offered list matches strokes`);
process.exitCode = bad ? 1 : 0;
