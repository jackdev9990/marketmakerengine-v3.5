/* An element toggled with `.hidden` must not be given a display by CSS.
 *
 * `hidden` works because the UA stylesheet says `[hidden] { display: none }`. That rule has the
 * weakest specificity in the cascade, so the moment an author rule says `.thing { display: flex }`
 * the attribute stops doing anything at all - and it fails SILENTLY: the JavaScript sets the
 * property, reads it back true, and every test that asserts on `el.hidden` passes while the thing
 * sits on screen in plain view.
 *
 * That is exactly how the liquidation feed shipped a filter panel that was permanently open and a
 * jump-to-latest pill that never went away. Nothing threw, nothing logged, and the state probe
 * agreed with the code. Only a screenshot showed it.
 *
 * The fix is one line per offender - `.thing[hidden] { display: none }` - and the point of this
 * gate is that nobody has to remember it.
 *
 *   node tools/verify-hidden.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));

const cssFiles = readdirSync(WEB).filter((f) => f.endsWith('.css'));
const css = cssFiles.map((f) => readFileSync(join(WEB, f), 'utf8')).join('\n');

const jsFiles = [
  ...readdirSync(WEB).filter((f) => f.endsWith('.js')).map((f) => f),
  ...readdirSync(join(WEB, 'lib')).filter((f) => f.endsWith('.js')).map((f) => join('lib', f)),
];

/** The display an author rule gives this class on its own, or 'guarded' if it handles [hidden]. */
function displayOf(cls) {
  let found = null;
  const rule = /([^{}]+)\{([^}]*)\}/g;
  let m;
  while ((m = rule.exec(css))) {
    const sel = m[1];
    const body = m[2];
    if (!new RegExp(`(^|[\\s,>])\\.${cls}(?![\\w-])`).test(sel)) continue;
    if (sel.includes('[hidden]')) return 'guarded';
    const d = body.match(/display:\s*([a-z-]+)/g);
    if (d) found = d[d.length - 1].split(':')[1].trim();
  }
  return found;
}

let bad = 0;
let checked = 0;

for (const file of jsFiles) {
  const src = readFileSync(join(WEB, file), 'utf8');

  /* Map each local variable to the class it was built with. Two shapes cover this codebase: the
     `el(tag, cls)` helper, and a plain createElement followed by className. */
  const varClass = new Map();
  for (const m of src.matchAll(/\b(?:const|let|var)\s+(\w+)\s*=\s*el\(\s*['"][^'"]+['"]\s*,\s*['"`]([^'"`]+)/g)) {
    varClass.set(m[1], m[2].trim().split(/\s+/)[0]);
  }
  for (const m of src.matchAll(/(\w+)\.className\s*=\s*['"`]([^'"`]+)/g)) {
    if (!varClass.has(m[1])) varClass.set(m[1], m[2].trim().split(/\s+/)[0]);
  }

  for (const m of src.matchAll(/(\w+)\.hidden\s*=/g)) {
    const cls = varClass.get(m[1]);
    if (!cls) continue;
    checked++;
    const d = displayOf(cls);
    if (d && d !== 'guarded' && d !== 'none') {
      console.log(`  FAIL  ${file}: ${m[1]}.hidden is overridden by .${cls} { display: ${d} }`);
      console.log(`        add   .${cls}[hidden] { display: none; }`);
      bad++;
    }
  }
}

console.log(`checked ${checked} hidden-toggled elements`);
if (bad) {
  console.log(`${bad} element${bad === 1 ? '' : 's'} cannot actually hide`);
  process.exit(1);
}
console.log('every hidden-toggled element can actually hide');
