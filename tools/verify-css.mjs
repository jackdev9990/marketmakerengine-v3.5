/* Every class the client USES must be DEFINED by a stylesheet THE PAGE THAT USES IT LOADS.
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
//
// NOT PRECEDED BY A WORD CHARACTER. Unanchored, this also matched the tail of any function whose
// name ends in `el`: viewLabel('liqmap', 'Liquidation map') read as el('liqmap', ...), and the
// label was split into two class names nobody had ever written a rule for. The gate reported
// "UNSTYLED: Liquidation, map" and the real answer was that neither of them is a class.
//
// NOT PRECEDED BY A WORD CHARACTER. Unanchored, this also matched the tail of any function whose
// name ends in `el` - viewLabel('liqmap', 'Liquidation map') read as el('liqmap', ...) - and the
// label was then split into two class names nobody had ever written a rule for. The gate reported
// "UNSTYLED: Liquidation, map" and the real answer was that neither is a class.
for (const m of js.matchAll(/(?<![\w$])el\('[a-z]+',\s*'([^']*)'/g)) add(m[1]);
for (const m of js.matchAll(/classList\.(?:add|toggle|remove)\('([\w-]+)'/g)) used.add(m[1]);
// concatenated modifiers: ' on', ' danger', ' has-sub'
for (const m of js.matchAll(/\+\s*'\s+([a-zA-Z][\w-]*)'/g)) used.add(m[1]);

const missing = [...used].filter((c) => !defined.has(c)).sort();

/* PER PAGE. "Defined somewhere in web/*.css" is not enough: the shell and the chart panel are two
 * documents loading different stylesheets, so rules written for one are simply absent in the
 * other. That is not hypothetical - the period-picker and new-tab rules went into panels.css,
 * which only the shell loads, and both components rendered naked inside the chart panel while
 * this check reported everything styled. A page's reachable CSS is what its own <link>s pull in. */
const pages = readdirSync(WEB).filter((f) => f.endsWith('.html'));
const perPage = [];
for (const page of pages) {
  const html = readFileSync(join(WEB, page), 'utf8');
  const links = [...html.matchAll(/<link[^>]+href="\/([\w.-]+\.css)"/g)].map((m) => m[1]);
  const reach = new Set(
    links.flatMap((f) =>
      existsSync(join(WEB, f))
        ? [...readFileSync(join(WEB, f), 'utf8').matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[2 - 1])
        : [],
    ),
  );
  // the modules this page actually pulls in, followed one level through its own imports
  const entry = [...html.matchAll(/<script[^>]+src="\/([\w.-]+\.js)"/g)].map((m) => m[1]);
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f) || !existsSync(join(WEB, f))) return;
    seen.add(f);
    const src = readFileSync(join(WEB, f), 'utf8');
    for (const m of src.matchAll(/from '\.\/([\w./-]+\.js)'/g)) walk(m[1]);
  };
  entry.forEach(walk);
  const pageJs = [...seen].map((f) => readFileSync(join(WEB, f), 'utf8')).join('\n');
  const pageUsed = new Set();
  const addP = (v) => v.split(/\s+/).forEach((c) => c && !c.includes('$') && pageUsed.add(c));
  for (const m of pageJs.matchAll(/class="([^"]+)"/g)) addP(m[1]);
  for (const m of pageJs.matchAll(/(?<![\w$])el\('[a-z]+',\s*'([^']*)'/g)) addP(m[1]);
  for (const m of pageJs.matchAll(/classList\.(?:add|toggle|remove)\('([\w-]+)'/g)) pageUsed.add(m[1]);
  for (const m of pageJs.matchAll(/\+\s*'\s+([a-zA-Z][\w-]*)'/g)) pageUsed.add(m[1]);
  const gaps = [...pageUsed].filter((c) => defined.has(c) && !reach.has(c)).sort();
  if (gaps.length) perPage.push([page, links, gaps]);
}

console.log(`stylesheets: ${sheets.join(', ')}`);
for (const [page, links, gaps] of perPage) {
  console.log(`\nSTYLED BUT UNREACHABLE from ${page} (loads ${links.join(', ')}):`);
  for (const c of gaps) console.log('  ' + c);
}
console.log(`classes used: ${used.size}, defined: ${defined.size}`);
if (perPage.length) process.exitCode = 1;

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
if (bad) process.exitCode = 1;   // never CLEAR a failure the per-page check already set
void resolve;
