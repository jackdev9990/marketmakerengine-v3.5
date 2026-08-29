/* Find settings fields that exist in the tree but are never read by any code path.
 *
 * A settings panel full of controls that do nothing is worse than a smaller one that works, so
 * this runs as a check rather than living on trust.
 *
 * Two passes, because two kinds of field need two kinds of proof:
 *
 *   STATIC   fields read as a literal path - cfg('va.imbalancePerc') - are found by scanning the
 *            source. Cheap, and enough for anything app.js consumes directly.
 *
 *   RUNTIME  fields read through a computed path - cfg(`${group}.${level}`), which is how the six
 *            marker panels and the two statistics strips are written - cannot be found by reading
 *            source text. So the renderers are actually RUN against a recording accessor, and the
 *            audit asserts every field was touched. That is a stronger proof than a grep: it shows
 *            the value reached a draw call, not merely that its name appears somewhere.
 *
 *   node tools/audit-settings.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { defaults } from '../web/lib/settings.js';
import { buildTpoConfig } from '../web/lib/tpo-render.js';
import { buildMarkerConfig } from '../web/lib/markers.js';
import { buildBigTradeConfig, buildFlowConfig } from '../web/lib/bigtrades.js';
import { buildCprConfig } from '../web/lib/cpr.js';

const tree = defaults();
const allPaths = [];
for (const [g, group] of Object.entries(tree)) {
  for (const k of Object.keys(group.fields)) allPaths.push(`${g}.${k}`);
}

/* ---------------------------------------------------------------- runtime */

const read = new Set();
const cfg = (path) => {
  read.add(path);
  const [g, k] = path.split('.');
  return tree[g]?.fields[k]?.value;
};

/* Every builder that maps a panel onto a renderer. Running them records the paths they consume.
   Run twice, with every boolean off and then on, because a colour behind a ternary - "use the
   custom colour when the custom-colour box is ticked" - is only read down one branch. */
const runBuilders = () => {
  buildTpoConfig(cfg, 'monospace');
  buildMarkerConfig(cfg, 10, 'monospace');
  for (const g of ['btLimit', 'btMarket', 'btLive']) buildBigTradeConfig(cfg, g, 'monospace');
  buildFlowConfig(cfg);
  buildCprConfig(cfg, 'monospace');
};
runBuilders();
for (const group of Object.values(tree)) {
  for (const f of Object.values(group.fields)) if (f.kind === 'bool') f.value = !f.value;
}
runBuilders();

/* ----------------------------------------------------------------- static */

/* web/lib holds DIRECTORIES now as well as modules, and readFileSync on one throws EISDIR - which
   took the whole suite down the day a subdirectory first appeared there. Read what is in the
   folder, one level, and let the tree grow without this being the thing that notices. */
const files = ['web/app.js', ...readdirSync('web/lib', { withFileTypes: true })
  .filter((e) => e.isFile() && e.name.endsWith('.js'))
  .map((e) => `web/lib/${e.name}`)];
const code = files.map((f) => readFileSync(f, 'utf8')).join('\n');

/* A path built by a TEMPLATE LITERAL, e.g. cfg(`vwap.vwap${n}Width`) for the second and third
 * VWAP lines. The literal string never appears in the source, so a plain text search calls the
 * field dead when it is read on every frame. Rebuilding the path with its digit runs turned back
 * into an interpolation slot finds the loop that reads it. */
const seenAsTemplate = (path) => {
  if (!/\d/.test(path)) return false;
  // escape the regex metacharacters a settings path can contain, then turn digit runs into a slot
  const pattern = path
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\d+/g, '\\$\\{[^}]+\\}');
  return new RegExp('`' + pattern + '`').test(code);
};

const seenStatically = (path) => {
  const [, k] = path.split('.');
  if (code.includes(`'${path}'`) || code.includes(`"${path}"`) || code.includes('`' + path + '`')) return true;
  // a field consumed as a property of a flattened config object, e.g. cfg.imbalancePerc
  const patterns = [`cfg.${k}`, `.${k}'`, `.${k})`, `.${k},`, `.${k} `, `.${k};`, `${k}:`];
  const hits = patterns.filter((p) => code.includes(p)).length;
  return code.includes(`cfg.${k}`) || hits >= 2;
};

/* A field the panel SHOWS DISABLED, with the reason on it, is not a dead control - it is an
   honest one. Those are exempt here and counted separately, so the exemption stays visible. */
const isBlocked = (path) => {
  const [g, k] = path.split('.');
  return !!tree[g]?.fields[k]?.disabled;
};

const blocked = allPaths.filter(isBlocked);
const dead = allPaths.filter((p) => !read.has(p) && !seenStatically(p) && !seenAsTemplate(p) && !isBlocked(p));

console.log(`fields declared:   ${allPaths.length}`);
console.log(`read at runtime:   ${read.size}`);
console.log(`shown disabled:    ${blocked.length}`);
console.log(`never read:        ${dead.length}`);
if (dead.length) console.log(dead.map((d) => '  ' + d).join(String.fromCharCode(10)));
process.exitCode = dead.length ? 1 : 0;
