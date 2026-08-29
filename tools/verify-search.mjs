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
import { TABS, PAGES } from '../web/lib/settings-layout.js';
import { tokenise, rankOne } from '../web/lib/search-match.js';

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

/* ------------------------------------------ the OTHER search box, over the same words

 * The indicators window filtered on name.includes(query), and the entry is called "Auto-Markers
 * (day / week levels)". A hyphen is not a space, so typing "auto markers" - the name on the
 * feature s own settings tab - matched nothing at all, in the one window whose entire job is
 * finding an indicator by name. Both boxes now rank through search-match.js, so these are the
 * properties that have to hold for a NAME rather than for a settings path. */
{
  const hits = (label, q, extra) => rankOne({ label, ...(extra || {}) }, tokenise(q));
  const MRK = "Auto-Markers (day / week levels)";

  check("a hyphen in the name is not a wall", hits(MRK, "auto markers") > 0);
  check("nor is the order the words are typed in", hits(MRK, "markers auto") > 0);
  check("nor is half a name", hits(MRK, "markers") > 0);
  check("an abbreviation finds the thing it abbreviates",
    hits("Anchored VWAP", "av") > 0 && hits("Point of control", "poc") > 0);
  check("a description is evidence, and weaker evidence than a name",
    hits(MRK, "horizontal lines", { keywords: "the horizontal lines you would draw every morning" }) > 0
      && hits("Volume", "markers", { keywords: "per-bar traded volume" }) === 0);
  check("a word that is in nothing matches nothing", hits(MRK, "zzzqqq") === 0);
}

/* ---------------------------------------- a page is findable by what it SAYS

 * Every page carries section headings now - "the size filter", "how a cell is shaded", "naked
 * points of control" - and those are the words a reader has actually seen. They belonged in the
 * index for the same reason the page name does. */
{
  for (const [q, page] of [
    ['how a cell is shaded', 'Cluster'],
    ['size filter', 'Cluster'],
    ['which prints count', 'Data Source'],
    ['naked points of control', 'POC'],
  ]) {
    const at2 = rankOf(q, (r) => r.kind === 'place' && r.label === page);
    check(`"${q}" offers the ${page} page`, at2 >= 0 && at2 < 3,
      `rank ${at2} in: ${labels(q).slice(0, 5).join(' | ')}`);
  }
}

/* -------------------------------------------- no page says the same thing twice

 * Headings are what a reader navigates a long page by. Two sections under one word is worse than
 * no heading at all: it reads as the same section appearing twice, and the second one looks like a
 * mistake somebody left behind - which, the first time this ran, it was. */
{
  const dupes = [];
  for (const tab of TABS) {
    for (const page of PAGES[tab.id] || []) {
      const heads = (page.rows || []).map((r) => (r && typeof r === 'object' ? r.head : null)).filter(Boolean);
      const seen = new Set();
      for (const h of heads) {
        if (seen.has(h)) dupes.push(`${tab.label} > ${page.label}: "${h}"`);
        seen.add(h);
      }
    }
  }
  check('no settings page repeats a heading', dupes.length === 0, dupes.join('; '));
}


console.log(failed ? `\n${failed} check(s) failed` : '\nthe search answers what was typed');
process.exitCode = failed ? 1 : 0;
