/* Every class the client USES must be DEFINED by a stylesheet.
 *
 * An unstyled class is invisible in review and obvious to the user: the element renders as naked
 * inline text in the middle of a dark tool. It has already happened twice here, both times because
 * a module was added and the stylesheet was not, so the file list is discovered rather than listed.
 *
 *   node tools/verify-css.mjs
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));

const sheets = readdirSync(WEB).filter((f) => f.endsWith('.css'));
const css = sheets.map((f) => readFileSync(join(WEB, f), 'utf8')).join('\n');

const sources = [
  ...readdirSync(WEB).filter((f) => f.endsWith('.js') || f.endsWith('.html')),
  ...(existsSync(join(WEB, 'lib'))
    ? readdirSync(join(WEB, 'lib')).filter((f) => f.endsWith('.js')).map((f) => join('lib', f))
    : []),
];
const js = sources.map((f) => readFileSync(join(WEB, f), 'utf8')).join('\n');

const defined = new Set([...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]));

const used = new Set();
const add = (v) => v.split(/\s+/).forEach((c) => c && !c.includes('$') && used.add(c));
for (const m of js.matchAll(/class="([^"]+)"/g)) add(m[1]);
for (const m of js.matchAll(/className\s*=\s*'([^']+)'/g)) add(m[1]);
// el('div', 'a b') and el('button', 'a' + (x ? ' b' : ''))
for (const m of js.matchAll(/el\('[a-z]+',\s*'([^']*)'/g)) add(m[1]);
for (const m of js.matchAll(/classList\.(?:add|toggle|remove)\('([\w-]+)'/g)) used.add(m[1]);
// concatenated modifiers: ' on', ' danger', ' has-sub'
for (const m of js.matchAll(/\+\s*'\s+([a-zA-Z][\w-]*)'/g)) used.add(m[1]);

const missing = [...used].filter((c) => !defined.has(c)).sort();

console.log(`stylesheets: ${sheets.join(', ')}`);
console.log(`classes used: ${used.size}, defined: ${defined.size}`);

let bad = missing.length;
if (missing.length) console.log('\nUNSTYLED:\n  ' + missing.join('\n  '));

/* A truncated stylesheet is the other failure that looks like nothing until it looks like
 * everything, so the braces are counted too. */
for (const f of sheets) {
  const t = readFileSync(join(WEB, f), 'utf8');
  const o = (t.match(/\{/g) || []).length;
  const c = (t.match(/\}/g) || []).length;
  if (o !== c) {
    console.log(`\n${f}: UNBALANCED - ${o} open, ${c} close`);
    bad++;
  }
}

if (!bad) console.log('every used class is styled, every sheet balanced');
process.exitCode = bad ? 1 : 0;
void resolve;
