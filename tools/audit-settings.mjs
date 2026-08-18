/* Find settings fields that exist in the tree but are never read by any code path.
 *
 * A settings panel full of controls that do nothing is worse than a smaller one that works, so
 * this runs as a check rather than living on trust.
 *
 *   node tools/audit-settings.mjs
 */
import { readFileSync } from 'node:fs';

const settings = readFileSync('web/lib/settings.js', 'utf8');
const code = ['web/app.js', 'web/lib/draw.js', 'web/lib/panes.js', 'web/lib/menu.js', 'web/lib/tabs.js']
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

// field declarations look like `        someKey: bool('...` inside a group's `fields` object
const declared = [...settings.matchAll(/^ {8}(\w+):\s*(?:bool|num|pick|color|\{)/gm)].map((m) => m[1]);
const unique = [...new Set(declared)];

const dead = unique.filter((k) => {
  // referenced as cfg('group.key'), setV(..., 'group.key', ...), or cfg.key inside a draw config
  const patterns = [`.${k}'`, `.${k}"`, `cfg.${k}`, `.${k})`, `.${k},`, `.${k} `, `.${k};`, `${k}:`];
  const hits = patterns.filter((p) => code.includes(p)).length;
  // `key:` alone is weak evidence (it appears when building a draw config), so require a real read
  return !code.includes(`.${k}'`) && !code.includes(`cfg.${k}`) && hits < 2;
});

console.log(`fields declared: ${unique.length}`);
console.log(`never read:      ${dead.length}`);
if (dead.length) console.log('\n' + dead.map((d) => '  ' + d).join('\n'));
process.exitCode = dead.length ? 1 : 0;
