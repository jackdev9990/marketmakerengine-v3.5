/* Every settings path spelled as a string must exist in the settings tree.
 *
 * `v(S.settings, 'a.b')` and `cfg('a.b')` return undefined for a path that is not there, and
 * `setV(S.settings, 'a.b', x)` happily CREATES it - so a typo or a stale path does not throw, does
 * not warn, and does not show up in any other gate. The setting simply never moves, and the code
 * that reads the real field keeps returning the old value.
 *
 * That is not hypothetical. A one-shot migration meant to turn the DOM's own price scale off
 * wrote `cprDisplay.domOwnScale` while the field lives at `cprSettings.domOwnScale`. It moved
 * nothing - and because a one-shot burns its key on the way past, every install that loaded that
 * build was permanently skipped by a migration that had never fired. It shipped, and only a
 * dump of saved settings from production showed it.
 *
 * The settings audit asks whether a declared field is READ. This asks the mirror question: does
 * the path this code names actually exist.
 *
 *   node tools/verify-setpaths.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));

globalThis.localStorage = {
  getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null,
};
const noop = () => {};
globalThis.document = {
  addEventListener: noop, removeEventListener: noop,
  createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop }, appendChild: noop, setAttribute: noop }),
  querySelector: () => null, querySelectorAll: () => [],
  body: { appendChild: noop, contains: () => false },
};
globalThis.window = globalThis;

const { defaults } = await import('../web/lib/settings.js');
const tree = defaults();

/* The tree declares groups as { fields: {...} } while a saved settings object holds the values
   flat, and `v`/`setV` walk the saved shape. So each step resolves against the node itself or
   through its `fields` wrapper - both spellings name the same leaf. */
const step = (node, part) => {
  if (node == null || typeof node !== 'object') return undefined;
  if (part in node) return node[part];
  if (node.fields && typeof node.fields === 'object' && part in node.fields) return node.fields[part];
  return undefined;
};
const has = (path) => {
  let node = tree;
  for (const part of path.split('.')) {
    const next = step(node, part);
    if (next === undefined && !(node && typeof node === 'object'
      && (part in node || (node.fields && part in node.fields)))) return false;
    node = next;
  }
  return true;
};

const files = [
  'app.js',
  ...readdirSync(join(WEB, 'lib')).filter((f) => f.endsWith('.js')).map((f) => join('lib', f)),
];

/* Only the call shapes that take a WHOLE path as one literal. Anything built from a variable or a
   template is skipped - this gate is for the typo, not for dynamic access. */
const CALLS = [
  /\bv\(\s*S\.settings\s*,\s*'([^']+)'/g,
  /\bsetV\(\s*S\.settings\s*,\s*'([^']+)'/g,
  /\bcfg\(\s*'([^']+)'\s*\)/g,
];

let bad = 0;
let checked = 0;
const seen = new Set();

for (const file of files) {
  const src = readFileSync(join(WEB, file), 'utf8');
  for (const re of CALLS) {
    for (const m of src.matchAll(re)) {
      const path = m[1];
      if (!path.includes('.')) continue;           // a bare key is a different namespace
      checked++;
      if (has(path)) continue;
      const key = `${file}|${path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      /* Name the nearest real neighbour - a wrong path is nearly always the right leaf under the
         wrong branch, and saying so turns a failure into a fix. */
      const leaf = path.split('.').pop();
      const near = [];
      const walk = (node, prefix) => {
        for (const k of Object.keys(node || {})) {
          if (k === 'fields') { walk(node[k], prefix); continue; }
          if (k === leaf) near.push(prefix + k);
          else if (node[k] && typeof node[k] === 'object') walk(node[k], `${prefix}${k}.`);
        }
      };
      walk(tree, '');
      console.log(`  FAIL  ${file}: '${path}' is not in the settings tree`);
      if (near.length) console.log(`        did you mean  ${near.join('  or  ')}`);
      bad++;
    }
  }
}

console.log(`checked ${checked} settings paths`);
if (bad) {
  console.log(`${bad} path${bad === 1 ? ' names' : 's name'} nothing - those reads return undefined and those writes go nowhere`);
  process.exit(1);
}
console.log('every settings path names a real field');
