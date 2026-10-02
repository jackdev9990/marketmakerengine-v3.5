/* 21z.60 patch: the liquidation feed ground ramp in panel.css - squared 16% -> linear 58%,
   with the ramp comment re-stamped. (The flows-view.js and mobile.css pieces went in first.) */
import { readFileSync, writeFileSync } from 'node:fs';
const p = new URL('../web/panel.css', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
let s = readFileSync(p, 'utf8');

/* 1 - the ground: squared 16% -> linear 58%, both sides. Anchor on the two declarations. */
let n = 0;
s = s.replace(/background:\s*color-mix\(in srgb, var\(--sell\) calc\(var\(--fl-heat, 0\) \* var\(--fl-heat, 0\) \* 16%\), transparent\);/g,
  () => { n++; return 'background: color-mix(in srgb, var(--sell) calc(var(--fl-heat, 0) * 58%), transparent);'; });
s = s.replace(/background:\s*color-mix\(in srgb, var\(--buy\) calc\(var\(--fl-heat, 0\) \* var\(--fl-heat, 0\) \* 16%\), transparent\);/g,
  () => { n++; return 'background: color-mix(in srgb, var(--buy) calc(var(--fl-heat, 0) * 58%), transparent);'; });
if (n !== 2) { console.error('ground anchors hit ' + n + ' (want 2)'); process.exit(1); }
console.log('ok  ground ramp -> linear 58% (2 rules)');

/* 2 - stamp the ramp comment so the next reader knows the squared-16% essay is retired. */
const cmRe = /(\/\* EIGHT COLUMNS, not nine:[^]*?)SQUARED,[^]*?invisible until it matters\. \*\/(\r?\n)(\s*)background: color-mix\(in srgb, var\(--sell\) calc\(var\(--fl-heat, 0\) \* 58%\)/;
const note = [
  'THE GROUND IS THE SIZE, mixed from one number the row carries - see --fl-heat in',
  '     flows-view.js. WHITE-TO-COLOUR, LINEAR - owner, 2026-10-02: "can we do white to red? So',
  "     white meaning it's the lowest and red is like one million and above... when the amount is",
  "     big, it's like a darker green or darker red. And when the amount is small, there's like a",
  '     light green white mix, light red white-ish mix." He was reading the OLD ground, which was',
  '     SQUARED and capped at sixteen per cent - built the day the ramp read as a candy stripe, when',
  '     squaring held ordinary prints quiet and the sixteen kept a whale from becoming a banner. The',
  '     cost of that restraint was exactly what he named: from the $50K floor to a quarter million',
  '     every row sat in the same two-to-nine-per-cent band, which on a dark panel reads as one',
  '     light red-ish wash - nothing could be told apart, so nothing could be read.',
  '',
  '     The new ground spends the ink he asked for: LINEAR against the log ramp (each doubling still',
  "     worth the same step), from the floor's four per cent - a whited mix, barely there - through",
  '     $100K at nine, $250K at seventeen, $500K at twenty-seven, to the million at fifty-eight: a',
  '     dark, saturated band, the colour he calls "red". The whale ink over it was already white',
  "     (weightOf flips the coin and the size at $250K), the million's own backdrop effect is",
  "     untouched, and the reference terminal's no-grounds taste loses to the owner's explicit ask",
  '     for a ramp he can read across the room. */',
].join('\n');
let didComment = false;
s = s.replace(cmRe, (m, head, eol, indent) => {
  didComment = true;
  return head + note + eol + indent + 'background: color-mix(in srgb, var(--sell) calc(var(--fl-heat, 0) * 58%)';
});
if (!didComment) { console.error('ramp comment anchor miss'); process.exit(1); }
console.log('ok  ramp comment stamped');

writeFileSync(p, s);
console.log('panel.css written');
