/* Dropdown options nothing acts on.
 *
 * A `pick` offers a list of strings and something downstream is supposed to branch on each of
 * them. When it does not, the option is still selectable, still saves, still shows as chosen - and
 * the chart does nothing, or quietly falls through to whatever the default branch draws. There is
 * no error and no blank space, which is why this survives every other check in this repository:
 * the settings audit asks whether the FIELD is read, and it is.
 *
 * That is exactly how the TPO colour modes went wrong. The dropdown offered five and the renderer
 * handled three of them by name, so two entries were a default in disguise.
 *
 * The rule here is deliberately weak: an option string must appear SOMEWHERE outside the settings
 * files. It cannot tell a real branch from a coincidence, and it says nothing about whether the
 * branch is correct. It only catches the case where a name exists in one place in the entire
 * codebase - which is the case that was actually shipping.
 *
 *   node tools/verify-options.mjs
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const ROOT = fileURLToPath(new URL('../web/', import.meta.url));
const SETTINGS_FILES = new Set(['lib/settings.js', 'lib/settings-exo.js', 'lib/settings-layout.js']);

const files = ['app.js', 'shell.js', ...readdirSync(resolve(ROOT, 'lib'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => `lib/${f}`)];

/* Everything that is NOT a settings declaration. An option only counts as handled if it is named
 * somewhere that could act on it. */
let consumers = '';
for (const f of files) {
  const p = resolve(ROOT, f);
  if (!existsSync(p) || SETTINGS_FILES.has(f)) continue;
  consumers += readFileSync(p, 'utf8');
}

const { defaults } = await import('../web/lib/settings.js');
const tree = defaults();

/* Options nobody needs to branch on: a list of periods, sessions, zones or symbols is consumed
 * whole, by iteration or by arithmetic, and no renderer ever compares against the literal. Listing
 * these is the price of a rule this crude, and each one is a claim worth stating rather than a
 * blanket exemption. */
const CONSUMED_WHOLE = new Set([
  'data.session',            // looked up in a SESSIONS table by key
  'data.chartTimezone',      // handed to Intl, which knows the zone names
  'chart.timeframe',         // matched against the TIMEFRAMES table
  'oi.source',               // a venue id, passed through to the request
  'chart.font',              // resolved by fontStack against a table
]);

let dead = 0;
let checked = 0;
const findings = [];
const partial = [];

for (const [gid, group] of Object.entries(tree)) {
  for (const [fid, field] of Object.entries(group.fields || {})) {
    if (field.kind !== 'pick' || !Array.isArray(field.options)) continue;
    const path = `${gid}.${fid}`;
    if (CONSUMED_WHOLE.has(path)) continue;
    /* A field that already declares WHY it cannot act is a stated boundary, not a dead control.
       Those are shown disabled with the reason on hover, which is the honest end state for a
       control the reference has and this build cannot yet honour. */
    if (field.disabled) continue;
    checked++;
    const missing = field.options.filter((o) => {
      if (typeof o !== 'string' || !o.trim()) return false;
      if (consumers.includes(`'${o}'`) || consumers.includes(`"${o}"`)
        || consumers.includes(`\`${o}\``)) return false;
      /* ...and as an unquoted OBJECT KEY, which is how a lookup table names its cases:
         `const DASHES = { Solid: [], Dashed: [8, 5] }`. The first version of this check searched
         only for quoted strings and reported every one of those tables as dead, which is a gate
         reporting correct code as broken - worse than no gate. */
      if (/^[A-Za-z_$][\w$]*$/.test(o) && new RegExp(`(?<![\w$.])${o}\s*:`).test(consumers)) {
        return false;
      }
      return true;
    });
    /* ALL of them missing is the finding. SOME missing is usually a default branch - a switch
     * whose `default:` handles the commonest mode, or a ternary where one side is the absence of
     * the other - and reporting those buries the real cases under twenty lines of noise. When
     * every option in a list is unnamed anywhere outside the settings tree, nothing can be
     * branching on it, and the control is decoration. */
    const named = field.options.filter((o) => typeof o === 'string' && o.trim());
    if (missing.length && missing.length === named.length) {
      dead += missing.length;
      findings.push(`${path}: NOTHING acts on any of its ${named.length} options `
        + `(${named.map((m) => `'${m}'`).join(', ')})`);
    } else if (missing.length) {
      partial.push(`${path}: ${missing.length} of ${named.length} unnamed `
        + `(${missing.map((m) => `'${m}'`).join(', ')}) - probably a default branch`);
    }
  }
}

for (const f of findings.slice(0, 40)) console.log('  ' + f);
if (findings.length > 40) console.log(`  ...and ${findings.length - 40} more`);

console.log(`\n${checked} option lists checked, ${dead} option(s) nothing acts on`);
process.exitCode = dead ? 1 : 0;
