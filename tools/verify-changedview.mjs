/* "What have I changed?" must answer with what the reader changed, and nothing else.
 *
 * The Changed view lists every setting whose value differs from its default. Its baseline was
 * defaults() - the bare tree - and that is not what any install holds: applying an appearance
 * WRITES a palette into the tree, plus a table of chart settings, because that is how a theme
 * changes the chart. So on the shipped theme - on any theme - a dozen colours nobody had ever
 * seen a control for were listed as "changed", and the one number the reader actually typed was
 * somewhere below them.
 *
 * The property: the baseline the view compares against has to equal what a FRESH install holds
 * after that appearance is applied. Then a fresh install reports nothing changed, which is the
 * only honest answer for one.
 *
 *   node tools/verify-changedview.mjs
 */
import { defaults } from '../web/lib/settings.js';
import { THEMES, withAppearanceDefaults } from '../web/lib/appearance.js';

/* applyAppearance touches documentElement and localStorage; this runs in node, so give it the two
   surfaces it reaches for and nothing else. */
globalThis.document = { documentElement: { dataset: {} } };
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { applyAppearance } = await import('../web/lib/appearance.js');

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

for (const theme of THEMES) {
  /* what a fresh install holds once this appearance has been applied */
  const applied = defaults();
  applyAppearance(theme, applied);

  /* what the Changed view will compare against */
  const base = withAppearanceDefaults(defaults(), theme);

  const diffs = [];
  for (const [g, group] of Object.entries(applied)) {
    for (const [k, field] of Object.entries(group.fields || {})) {
      const want = base?.[g]?.fields?.[k];
      if (!want) continue;
      if (JSON.stringify(want.value) !== JSON.stringify(field.value)) diffs.push(`${g}.${k}`);
    }
  }
  check(`a fresh install on ${theme} reports nothing changed`, diffs.length === 0,
    `${diffs.length} would be listed: ${diffs.slice(0, 8).join(', ')}`);
}

console.log(failed ? `\n${failed} appearance(s) would lie about what was changed`
  : '\nthe Changed view answers with what was changed');
process.exitCode = failed ? 1 : 0;
