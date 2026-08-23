/* The settings search answers the question that was typed.
 *
 * Eight hundred and seventy-five settings across sixty pages is past the size where anybody
 * browses, so search IS the navigation - and it was ranking on the wrong evidence. Every field
 * under Auto-Markers carries the words "auto" and "markers" in its page address, so searching for
 * "auto markers" returned dEQ five times before it returned the switch that turns the feature on,
 * and never returned the PAGE at all, because pages were not in the index.
 *
 * This asserts the three properties that make it usable: a page is findable by its own name, a
 * name beats an address, and one row of the page is one result.
 *
 *   node tools/verify-search.mjs
 */

import { searchResults } from '../web/lib/settings-dialog.js';
import { defaults } from '../web/lib/settings.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const S = defaults();
const find = (q) => searchResults(S, q);
const labels = (q) => find(q).map((r) => `${r.kind === 'place' ? '[page] ' : ''}${r.label}`);
const rankOf = (q, pred) => find(q).findIndex(pred);

/* ---------------------------------------------------- a page is a destination */

for (const [q, page] of [
  ['auto markers', 'Markers'],
  ['markers', 'Markers'],
  ['tpo', 'TPO'],
  ['big trades', 'Big Trades'],
  ['value area', 'Value Area'],
  ['cluster', 'Cluster'],
]) {
  const at = rankOf(q, (r) => r.kind === 'place' && r.label === page);
  check(`"${q}" offers the ${page} page`, at >= 0 && at < 3,
    `rank ${at} in: ${labels(q).slice(0, 6).join(' | ')}`);
}

/* A destination has to be reachable, or it is a row that does nothing when picked. */
check('every page result carries somewhere to go',
  find('markers').filter((r) => r.kind === 'place').every((r) => r.tabId && r.pageId),
  find('markers').filter((r) => r.kind === 'place').map((r) => `${r.label}:${r.tabId}/${r.pageId}`).join(' '));

/* -------------------------------------------- a name beats an address */

{
  const res = find('auto markers');
  const master = res.findIndex((r) => r.path === 'markers.show');
  const noise = res.findIndex((r) => /^[dwm]|^p[dwm]/.test(r.label) && r.label.length <= 6);
  check('the master switch is offered for "auto markers"', master >= 0,
    labels('auto markers').join(' | '));
  check('and a level abbreviation does not outrank it',
    noise === -1 || (master >= 0 && master < noise),
    `switch at ${master}, ${res[noise] ? res[noise].label : 'none'} at ${noise}`);
}

check('a field found only through its page address is not an answer',
  !find('markers').some((r) => r.kind !== 'place' && !/mark/i.test(`${r.label} ${r.path}`)),
  find('markers').filter((r) => r.kind !== 'place').map((r) => r.label).join(' | '));

/* ------------------------------------------------ one row, one result */

{
  const res = find('deq');
  const rows = res.filter((r) => r.kind !== 'place' && r.label === 'dEQ');
  check('a level is one result, not one per column', rows.length <= 1,
    `${rows.length} rows labelled dEQ`);
  check('and it is still found', res.some((r) => r.label === 'dEQ' || /eq/i.test(r.path || '')),
    labels('deq').join(' | '));
}

{
  const seen = new Set();
  let dupes = 0;
  for (const r of find('color')) {
    const key = `${r.label}|${r.tab}|${r.page}`;
    if (seen.has(key)) dupes++;
    seen.add(key);
  }
  check('no two results say exactly the same thing', dupes === 0, `${dupes} duplicate rows`);
}

/* ------------------------------------------------ the vocabulary still works */

for (const [q, want] of [
  ['poc', /poc|point of control/i],
  ['pdh', /pd|previous day/i],
  ['imbalance', /imbalance/i],
  ['font', /font|text/i],
]) {
  const res = find(q);
  check(`"${q}" finds something that is about it`, res.length > 0
    && res.some((r) => want.test(`${r.label} ${r.path || ''} ${r.page || ''} ${r.keywords || ''}`)),
    labels(q).slice(0, 6).join(' | '));
}

check('a query that means nothing returns nothing', find('zzzqqq').length === 0,
  labels('zzzqqq').join(' | '));

console.log(failed ? `\n${failed} check(s) failed` : '\nthe search answers what was typed');
process.exitCode = failed ? 1 : 0;
