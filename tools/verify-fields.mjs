/* THE FIELD IS A ROLE, SO IT NEEDS A GATE.
 *
 *   node tools/verify-fields.mjs
 *
 * The control system in web/controls.css settled four roles for everything that is PRESSED, and
 * verify-buttons.mjs is what stops them drifting back apart. Nothing covered the things that are
 * TYPED INTO, and they had drifted exactly as far: five text fields across the product at four
 * heights (24, 26, 28, 38), two corners (the themed radius, and a literal 8px on the field most
 * people meet first), two grounds, and two of them painting a focused border while the document's
 * own focus ring was painted on top - two blue lines a pixel apart around a black box.
 *
 * Nobody chose any of that. Each number was reasonable where it was written and the row they made
 * together was not, which is what a stranger means when they say a screen looks machine-made.
 *
 * This reads the shape of the CSS rather than a roster of class names, so a field written next
 * month is covered the day it is written:
 *
 *   1. ONE OF THREE HEIGHTS.  A field is 24 (dense chrome), 28 (the default) or 36 (the headline
 *                             search of a window that exists to be searched) - the same rungs the
 *                             controls beside it stand on. A literal px height cannot follow an
 *                             appearance that scales its chrome.
 *   2. ONE RADIUS.            var(--r), which is themed. A literal corner is a stranger the
 *                             moment somebody switches appearance.
 *   3. ONE FOCUS.             A field states focus with its own hairline, and controls.css draws
 *                             it. A component that declares its own :focus border is the second
 *                             opinion that produced the double ring.
 *
 * Each failure names the file and the line, because a gate that says "something is wrong
 * somewhere" gets switched off.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const sheets = readdirSync(WEB).filter((f) => f.endsWith('.css'));

/* What counts as a field: a text-entry element, or a class that names itself one. `search` as a
   whole word catches .search, .set-search, .im-search, .wl-search, .nw-search and whatever is
   written next; .fld-input and .fld-pick are the settings tree's own two. */
const FIELD = /(^|[\s.#>+~])(input|textarea)\b|[\w-]*\bsearch(wrap)?\b|\bfld-(input|pick)\b/;

/* A checkbox is an input and is not a text field: it is a 16px box whose whole geometry is its
   own, and the role explicitly excludes it. The same for a colour swatch and a range slider. */
const NOT_A_FIELD = /\[type=["']?(checkbox|radio|range|color)/;

/* The three rungs, spelt as the tokens that carry them - and `auto`/`100%`, which are not a
   fourth number but an absence of one. */
const HEIGHT_OK = /^(var\(--c-sm\)|var\(--c-md\)|var\(--c-lg\)|auto|100%|inherit|var\(--m-ctl\))$/;
/* A field's corner is the themed one. --r-surface belongs to a floating sheet; a field that is
   itself a sheet edge may take it. --r-touch is the phone's, derived once in mobile.css beside
   --m-ctl: a forty-pixel control needs a bigger corner than a twenty-eight-pixel one, and that is
   a second scale for a different input device rather than a fourth opinion. */
const RADIUS_OK = /^(var\(--r\)|var\(--r-surface\)|var\(--r-touch\)|0|0px|inherit)$/;

/* Sites a rule deliberately exempts, each with the reason it is not a plain field. */
const EXEMPT = [
  /\bcontrols\.css\b/,            // the role itself, which is where these numbers are declared
  /\bnw-search\b/,                // the borderless input INSIDE the news wrapper; the wrap is the field
  /\bfld-pick-val\b/,             // the chosen value's text, not the box around it
  /\bsearchicon\b/, /\bsearchclear\b/, // the glyphs inside a field
  /\bim-searchwrap\b/, /\bip-searchwrap\b/, /\bset-searchwrap\b/, // layout wrappers, not the box
  /\bsym-root\b/,                 // positions the shared .search; the box is the role's
  /::(placeholder|-webkit-search|-webkit-input)/,
];

/* touch.css and mobile.css raise every control to the thumb rung under a coarse pointer. That is
   a deliberate second scale for a different input device, declared in one place each. */
const TOUCH_SHEETS = new Set(['touch.css', 'mobile.css']);

let failures = 0;
const fail = (file, line, msg) => { failures++; console.log(`  FAIL  ${file}:${line}  ${msg}`); };

for (const file of sheets) {
  const src = readFileSync(join(WEB, file), 'utf8');
  /* Rule by rule: the selector, then its body. Comments are stripped first so a number inside
     one is never read as a declaration. */
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(clean))) {
    const selector = m[1].trim();
    const body = m[2];
    if (!selector || selector.startsWith('@')) continue;
    const line = clean.slice(0, m.index).split('\n').length;
    if (!FIELD.test(selector)) continue;
    if (NOT_A_FIELD.test(selector)) continue;
    if (EXEMPT.some((r) => r.test(selector) || r.test(file))) continue;

    if (!TOUCH_SHEETS.has(file)) {
      const h = body.match(/(?:^|[;{\s])height:\s*([^;]+)/);
      if (h && !HEIGHT_OK.test(h[1].trim())) {
        fail(file, line, `height \`${h[1].trim()}\` on \`${selector.slice(0, 56)}\` - a field is var(--c-sm), var(--c-md) or var(--c-lg)`);
      }
    }
    const r = body.match(/(?:^|[;{\s])border-radius:\s*([^;]+)/);
    if (r && !RADIUS_OK.test(r[1].trim())) {
      fail(file, line, `radius \`${r[1].trim()}\` on \`${selector.slice(0, 56)}\` - a field's corner is var(--r), which follows the appearance`);
    }
    if (/:focus(-within)?\b/.test(selector) && /border-color:/.test(body)) {
      fail(file, line, `\`${selector.slice(0, 56)}\` states its own focused border - controls.css draws one focus for every field`);
    }
  }
}

console.log('');
if (failures) {
  console.log(`${failures} field(s) outside the role - see "the field, for TEXT" in web/controls.css`);
  process.exit(1);
}
console.log(`checked ${sheets.length} stylesheets: three field heights, one corner, one focus`);
