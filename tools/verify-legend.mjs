/* Every overlay-legend row must resolve at BOTH ends.
 *
 * The legend is the only route to some overlays' settings, and both halves of a row are strings:
 * a settings path to test whether the overlay is on, and a group to open when the gear is clicked.
 * A typo in either is silent - the row simply never appears, or its gear opens nothing - which is
 * exactly how the CVD, OI and footprint-statistics windows stayed unreachable for three rounds.
 * Two of the twelve rows were wrong the first time this ran (bigTrades.show and cpr.show do not
 * exist; the real flags are btLimit/btMarket and cprSettings).
 */

import { readFileSync } from 'node:fs';

const app = readFileSync('web/app.js', 'utf8');
const block = app.slice(app.indexOf('const legendRows = ['), app.indexOf('];', app.indexOf('const legendRows = [')));
const rows = [...block.matchAll(/\['([\w.]+)',\s*[^,]+,\s*'([\w]+)'\]/g)].map((m) => [m[1], m[2]]);
if (!rows.length) {
  console.error('verify-legend: found no legend rows - has the table moved or been renamed?');
  process.exit(1);
}

const S = (await import('../web/lib/settings.js')).defaults();
const groups = new Set(Object.keys(S));

/* A gear may open EITHER a settings group or one of the indicator windows, since openAnySettings
   tries the indicator route first. The indicator module touches the DOM at import, so its keys are
   read from the source rather than by importing it - a static read is enough for a name check. */
const indSrc = readFileSync('web/lib/indicator-dialog.js', 'utf8');
const indBlock = indSrc.slice(indSrc.indexOf('export const INDICATORS'));
for (const m of indBlock.matchAll(/^\s{2}(\w+):\s*\{/gm)) groups.add(m[1]);

let bad = 0;
for (const [path, dialog] of rows) {
  const [g, f] = path.split('.');
  if (!S[g]?.fields?.[f]) {
    console.error(`  legend row "${path}" reads a setting that does not exist`);
    bad++;
  }
  if (!groups.has(dialog)) {
    console.error(`  legend row "${path}" opens group "${dialog}" which does not exist`);
    bad++;
  }
}
console.log(`legend rows: ${rows.length}, broken: ${bad}`);
process.exit(bad ? 1 : 0);
