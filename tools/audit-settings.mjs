/* Find settings fields that exist in the tree but are never read by any code path.
 *
 * A settings panel full of controls that do nothing is worse than a smaller one that works, so
 * this runs as a check rather than living on trust.
 *
 *   node tools/audit-settings.mjs
 */
import { readFileSync } from 'node:fs';

const settings = readFileSync('web/lib/settings.js', 'utf8');
const code = [
  'web/app.js',
  'web/lib/draw.js',
  'web/lib/panes.js',
  'web/lib/menu.js',
  'web/lib/tabs.js',
  'web/lib/chrome.js',
  'web/lib/fallbacks.js',
  'web/lib/viewport.js',
  // settings-layout.js is deliberately NOT scanned: it only NAMES paths to place them in the
  // dialog. Counting that as a read would let the layout certify its own controls as working.
]
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

// field declarations look like `        someKey: bool('...` inside a group's `fields` object
const declared = [...settings.matchAll(/^ {8}(\w+):\s*(?:bool|num|pick|color|dis|\{)/gm)].map((m) => m[1]);
const unique = [...new Set(declared)];

// A control declared with `dis(...)` is deliberately inert and carries its reason on the control
// itself. Those are documented gaps, not dead wiring, so they are exempt.
const inert = new Set([...settings.matchAll(/^ {8}(\w+):\s*dis\(/gm)].map((m) => m[1]));

const dead = unique.filter((k) => {
  if (inert.has(k)) return false;
  // referenced as cfg('group.key'), setV(..., 'group.key', ...), or cfg.key inside a draw config
  const patterns = [`.${k}'`, `.${k}"`, `cfg.${k}`, `.${k})`, `.${k},`, `.${k} `, `.${k};`, `${k}:`];
  const hits = patterns.filter((p) => code.includes(p)).length;
  // `key:` alone is weak evidence (it appears when building a draw config), so require a real read
  // a bare quoted literal counts: the palette and layout read fields by name, not by path
  const strong = code.includes(`.${k}'`) || code.includes(`cfg.${k}`) || code.includes(`'${k}'`);
  return !strong && hits < 2;
});

console.log(`fields declared: ${unique.length}`);
console.log(`never read:      ${dead.length}`);
console.log(`inert (declared): ${inert.size}`);
if (dead.length) console.log('\n' + dead.map((d) => '  ' + d).join('\n'));
process.exitCode = dead.length ? 1 : 0;
