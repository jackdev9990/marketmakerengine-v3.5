/* The theme applied before the first paint.
 *
 * The stylesheet's own :root is dark and every light theme is applied by JavaScript writing custom
 * properties onto documentElement. That work lives in app.js, which imports forty modules - so
 * every refresh painted the dark stylesheet, held it for as long as the graph took to evaluate,
 * and then flipped. A dark flash on a light chart, once per refresh.
 *
 * theme-boot.js is a blocking script in <head> that replays what was applied. It carries no
 * palette table of its own, deliberately: a second copy would drift the first time a colour was
 * touched, and the failure mode of that drift is the same flash in a different colour.
 *
 * So the thing to check is the ROUND TRIP - that the recording is exactly what was applied, for
 * every theme, and that the boot script replays it faithfully.
 *
 *   node tools/verify-themeboot.mjs
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const ROOT = fileURLToPath(new URL('../web/', import.meta.url));

/* A document just complete enough for the appearance module: a root element with a dataset and a
 * style declaration that records rather than renders. */
function freshDoc() {
  const applied = new Map();
  const root = {
    dataset: {},
    style: {
      setProperty: (k, v) => applied.set(k, v),
      removeProperty: (k) => applied.delete(k),
      getPropertyValue: (k) => applied.get(k) ?? '',
    },
  };
  return { root, applied };
}

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
let doc = freshDoc();
globalThis.document = { documentElement: doc.root };

const A = await import('../web/lib/appearance.js');
const THEMES = Object.keys(A.CHROME_THEMES || {});
check('there are chrome themes to check', THEMES.length > 3, `${THEMES.length} found`);

/* Every theme, not a sample. The one that drifts will be the one nobody checked. */
const mismatches = [];
for (const name of THEMES) {
  store.clear();
  doc = freshDoc();
  globalThis.document = { documentElement: doc.root };
  A.applyChromeTheme(name);

  const recorded = JSON.parse(store.get('orderflow.chromeVars') || '{}');
  const applied = Object.fromEntries(doc.applied);
  const keysMatch = Object.keys(applied).length === Object.keys(recorded).length;
  const valuesMatch = Object.entries(applied).every(([k, v]) => recorded[k] === v);
  if (!keysMatch || !valuesMatch) {
    mismatches.push(`${name}: applied ${Object.keys(applied).length}, recorded ${Object.keys(recorded).length}`);
  }
  /* The native-chrome flag has to survive too, or a refresh loses the square corners and the
     system font while keeping the colours - which reads as a half-applied theme. */
  if (!!doc.root.dataset.chromeNative !== (store.get('orderflow.chromeNative') === '1')) {
    mismatches.push(`${name}: native flag not recorded`);
  }
}
check(`all ${THEMES.length} themes record exactly what they apply`, !mismatches.length,
  mismatches.slice(0, 4).join('\n        '));

/* Replaying the recording into a fresh document must reproduce it. This is what the boot script
   does, expressed here so the contract is asserted rather than assumed. */
store.clear();
doc = freshDoc();
globalThis.document = { documentElement: doc.root };
A.applyChromeTheme('Windows');
const recorded = JSON.parse(store.get('orderflow.chromeVars'));
const before = Object.fromEntries(doc.applied);

const replay = freshDoc();
for (const [k, v] of Object.entries(recorded)) replay.root.style.setProperty(k, v);
check('replaying the recording reproduces the theme',
  JSON.stringify(Object.fromEntries(replay.applied)) === JSON.stringify(before));

/* Turning a chrome theme OFF must clear the recording, or the next refresh restores what was just
   removed - a theme that cannot be switched off is worse than one that flashes. */
A.applyChromeTheme('nothing-by-this-name');
check('clearing the theme clears the recording', !store.get('orderflow.chromeVars'),
  store.get('orderflow.chromeVars'));

/* The boot script itself: blocking, in <head>, before the stylesheets, and on both documents. A
   module script would be deferred until after parsing, which is already too late. */
const boot = readFileSync(resolve(ROOT, 'theme-boot.js'), 'utf8');
check('the boot script carries no palette of its own',
  !/#[0-9a-f]{6}/i.test(boot), 'a colour literal here is a second source of truth');
check('the boot script is not a module', !/\bimport\b|\bexport\b/.test(boot));

for (const page of ['chart.html', 'index.html']) {
  /* MARKUP ONLY. These are position checks - which tag comes first - and they were run over the
     raw file, so a COMMENT that mentions style.css counted as the stylesheet. A note explaining
     why a font preload was changed put the word 900 bytes before the tag it describes, and the
     gate failed a page whose tags were in exactly the right order. Prose is not markup. */
  const html = readFileSync(resolve(ROOT, page), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const atBoot = html.indexOf('theme-boot.js');
  const atCss = html.indexOf('style.css');
  check(`${page} loads the boot script before the stylesheet`,
    atBoot > 0 && atBoot < atCss, `boot at ${atBoot}, css at ${atCss}`);
  check(`${page} loads it synchronously`,
    !/theme-boot\.js"[^>]*\b(defer|async|type="module")/.test(html));
}

console.log(`\n${failed ? failed + ' FAILING' : 'all theme-boot checks pass'}`);
process.exitCode = failed ? 1 : 0;
