/* Compare OUR settings defaults against the values his Exocharts install actually holds.
 *
 *   npm run verify:exoparity
 *
 * Why this is a check and not a document. The imbalance ratio sat at 3.0 in our config for weeks
 * as a placeholder while his install had 2.5, so every imbalance and stacked-imbalance marking we
 * drew was computed against the wrong threshold. Nothing failed, nothing looked broken, and the
 * only way it surfaced was somebody reading his store by hand. A number that silently disagrees
 * with the reference tool is exactly the class of bug a test should own.
 *
 * The comparison is by EXACT leaf name, never fuzzy. `imbalancePerc` on our side is matched to
 * `imbalancePerc` (or `...settings.imbalancePerc`) on his, and anything that does not match by
 * name is simply not compared. A guessed pairing that reports a false mismatch would train us to
 * ignore the output, which is worse than comparing less.
 *
 * A setting is only a HARD failure when his value is UNIFORM across all 25 of his chart tabs -
 * that is him having one answer. Where his own tabs disagree, ours only has to be one of the
 * values he actually uses; being outside that set is reported as drift, because it means we
 * invented a value neither he nor the reference tool ever chose.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defaults } from '../web/lib/settings.js';

const here = dirname(fileURLToPath(import.meta.url));
const exo = JSON.parse(readFileSync(join(here, '..', 'reference', 'exo-settings.json'), 'utf8'));

// His keys indexed by leaf name. A leaf appearing under several parents (imbalancePerc exists
// bare, and again under the left and right cluster panels) is ambiguous, so prefer the bare one.
const byLeaf = new Map();
for (const [path, rec] of Object.entries(exo)) {
  const leaf = path.split('.').pop().replace(/\[\]$/, '');
  const existing = byLeaf.get(leaf);
  const depth = path.split('.').length;
  if (!existing || depth < existing.depth) byLeaf.set(leaf, { path, rec, depth });
}

// Our settings groups mapped to his key prefixes. Without this our `cpl.pocBorder` matches his
// chart-wide `pocBorder` instead of `CPL_pocBorder` - the left cluster panel compared against the
// main chart, which is a different setting that happens to share a name. Curated deliberately:
// a wrong pairing reports a mismatch that is not real, and a check that cries wolf gets ignored.
const GROUP_PREFIX = {
  cpl: ['CPL_'],
  cprSettings: ['CPR_'],
  cprVaPoc: ['CPR_'],
  cprDisplay: ['CPR_'],
  cpr: ['CPR_'],
  tpo: ['TPO_'],
  tpoVp: ['TPO_'],
  oi: ['OI_'],
  nl: ['NL_'],
  ns: ['NS_'],
  dbars: ['DBars_', 'DBArs_'],
  cvd: ['DBArs_CVD_'],
};

// Leaf names too generic to pair on name alone. His `height` is a window's height, ours is an
// indicator pane's - same word, unrelated setting. These are only compared when a group prefix
// above resolves them to a specific key.
const GENERIC = new Set([
  'height', 'width', 'size', 'source', 'type', 'name', 'mode', 'value', 'style',
  'top', 'left', 'right', 'bottom', 'x', 'y', 'count', 'length', 'text', 'title',
]);

// Which of his families a bare name-match is allowed to reach, per group of ours. Without this,
// our footprint bar statistics `rowHeight` pairs with his DOM ladder's `rowHeight` - the same word
// for two unrelated surfaces - and the check reports a mismatch that is not one. Everything of
// ours describes the chart unless it is explicitly a DOM surface.
const GROUP_FAMILY = { domWin: 'DOM', dom: 'DOM', tape: 'DOM' };

// His keys are not consistently cased - `CPL_pocBorder` sits beside `CPL_TextType` - so a prefix
// lookup has to be case-insensitive or it silently finds nothing and falls through to a worse match.
const byLowerKey = new Map();
for (const path of Object.keys(exo)) byLowerKey.set(path.toLowerCase(), path);

/** Resolve one of our settings to his key, or null when no confident pairing exists. */
function resolve(group, leaf) {
  const prefixes = GROUP_PREFIX[group];
  for (const prefix of prefixes || []) {
    const path = byLowerKey.get((prefix + leaf).toLowerCase());
    if (path) return { path, rec: exo[path], exact: true };
  }
  // A group with its own prefix is its own surface. Falling back to the bare chart-wide name pairs
  // our composite-profile-left `pocFill` with the MAIN chart's `pocFill`, and our per-pane
  // `textType` with the main cluster's - same word, different control. Better to compare nothing.
  if (prefixes) return null;
  if (GENERIC.has(leaf)) return null;
  const hit = byLeaf.get(leaf);
  if (!hit) return null;
  // A nested `tools.` path is a drawing-tool default that happens to live inside a chart tab.
  // It is not the chart setting of the same name.
  if (hit.path.includes('tools.')) return null;
  if (hit.rec.family !== (GROUP_FAMILY[group] || 'Chart tabs')) return null;
  return { path: hit.path, rec: hit.rec, exact: false };
}

// Differences that have been looked at and left alone, with the reason. These are visual calls
// that are his to make, not drift to be silently "corrected" - copying his personal opacity and
// font sizes would change how the product looks for everyone on the strength of one install.
// A difference NOT in this list fails the check, which is the point: new drift gets noticed.
const ACKNOWLEDGED = new Map([
  ['chart.indicatorBorderWidth', 'His indicator panes carry a 2px border, ours 1px. Visual, his call.'],
  ['va.nakedPocOpacity', 'He fades naked POCs to 20, we use 55. Ours is more visible on purpose.'],
  ['domWin.showTape', 'He hides the tape beside the DOM. Showing it is a better first-run default.'],
  ['chart.candleBodyOpacity', 'He runs candle bodies at 70-75, ours are solid. Visual, his call.'],
  ['chart.topInfoFontSize', 'His top info line is 12-17px, ours 11px. Visual, his call.'],
  ['cprSettings.tickMultiplier', 'His 8 suits the BTC tabs he keeps open. As a universal default it would be wrong for every other instrument, so ours stays 1.'],
]);

// Ours, flattened to leaf name -> default value.
const tree = defaults();
const ours = [];
for (const [group, g] of Object.entries(tree)) {
  for (const [key, field] of Object.entries(g.fields || {})) {
    const value = field && typeof field === 'object' && 'value' in field ? field.value : field;
    const options = field && typeof field === 'object' && Array.isArray(field.options) ? field.options : null;
    ours.push({ path: group + '.' + key, group, leaf: key, value, options });
  }
}

const norm = (v) => (typeof v === 'number' && Number.isInteger(v) ? v : v);
const same = (a, b) => {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  return String(a) === String(b);
};

const hardFails = [];
const drift = [];
let compared = 0;
let agreed = 0;

for (const o of ours) {
  const hit = resolve(o.group, o.leaf);
  if (!hit) continue;
  const { path, rec } = hit;
  if (typeof rec.value === 'object') continue;
  // Only compare like with like. Comparing a string mode against a number proves nothing.
  if (typeof rec.value !== typeof o.value) continue;
  // Two dropdowns sharing a name but not one option are two different controls. Our `oi.source`
  // picks the VENUE (bybit, binance-um); his OI_Source picks what the line plots (OI Close, OI
  // Delta). Reporting that as a mismatch would be noise, and "fixing" it would be a bug.
  if (o.options && o.options.length) {
    const mine = new Set(o.options.map((x) => String(x).toLowerCase()));
    const theirs = rec.observed.map((x) => String(x).toLowerCase());
    if (!theirs.some((x) => mine.has(x))) continue;
  }
  compared++;
  if (rec.uniform) {
    if (same(norm(o.value), norm(rec.value))) agreed++;
    else hardFails.push({ ours: o.path, theirs: path, ourValue: o.value, theirValue: rec.value, family: rec.family, exact: hit.exact });
  } else {
    const inSet = rec.observed.some((v) => same(norm(o.value), norm(v)));
    if (inSet) agreed++;
    else drift.push({ ours: o.path, theirs: path, ourValue: o.value, observed: rec.observed.slice(0, 8), family: rec.family, exact: hit.exact });
  }
}

console.log('exo parity');
console.log('  our settings      : ' + ours.length);
console.log('  his settings      : ' + Object.keys(exo).length);
console.log('  compared by name  : ' + compared);
console.log('  agree             : ' + agreed);
console.log('  disagree (uniform): ' + hardFails.length);
console.log('  outside his set   : ' + drift.length);

const unreviewed = [...hardFails, ...drift].filter((f) => !ACKNOWLEDGED.has(f.ours));
const reviewed = [...hardFails, ...drift].filter((f) => ACKNOWLEDGED.has(f.ours));

if (unreviewed.length) {
  console.log('\nDIFFERENCES NOT YET REVIEWED');
  for (const f of unreviewed) {
    const his = 'theirValue' in f ? JSON.stringify(f.theirValue) + ' (uniform)' : JSON.stringify(f.observed);
    console.log('  ' + (f.exact ? '[prefix] ' : '[byname] ') + f.ours + ' = ' + JSON.stringify(f.ourValue));
    console.log('            his ' + f.theirs + ' = ' + his + '  <' + f.family + '>');
  }
}

if (reviewed.length) {
  console.log('\nKNOWN AND DELIBERATE (' + reviewed.length + ')');
  for (const f of reviewed) console.log('  ' + f.ours + ' - ' + ACKNOWLEDGED.get(f.ours));
}

if (unreviewed.length) {
  console.log('\nFAIL: ' + unreviewed.length + ' setting(s) disagree with his install and are not accounted for.');
  console.log('Either match his value, or add the path to ACKNOWLEDGED with the reason.');
  process.exit(1);
}
console.log('\nPASS - ' + agreed + ' settings agree, ' + reviewed.length + ' differ deliberately.');
