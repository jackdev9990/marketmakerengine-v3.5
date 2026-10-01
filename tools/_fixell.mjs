/* Repair double-encoded UTF-8 in place: '…' that became the rune run U+00E2 U+20AC U+00A6
   ('â€¦' - the bytes C3 A2 E2 82 AC C2 A6) goes back to the real ellipsis U+2026.
   Prints the repair count and fails loudly if anything unexpected remains.
   Usage: node tools/_fixell.mjs web/lib/newtab.js */
import { readFileSync, writeFileSync } from 'node:fs';

const path = process.argv[2];
const txt = readFileSync(path, 'utf8');
const BAD = /\u00E2\u20AC\u00A6/g; // 'â€¦'
const n = (txt.match(BAD) ?? []).length;
if (!n) { console.log(path + ': nothing to fix'); process.exit(0); }
const out = txt.replace(BAD, '\u2026');
/* any other double-encoded survivor (Ã/Â + control-range rune) stays visible as failure */
if (/[\u00C3\u00C2][\u0080-\u00BF]/.test(out)) {
  console.error(path + ': OTHER mojibake still present after ellipsis fix - inspect by hand');
  process.exit(1);
}
writeFileSync(path, out);
console.log(path + ': fixed ' + n + ' ellipsis site(s)');
