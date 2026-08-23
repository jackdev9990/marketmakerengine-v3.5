/* The feed's publish THRESHOLDS still match the ones measured off the reference channel.
 *
 * Sibling to verify-flows.mjs, which checks the same channel's GRAMMAR - how a row is spelled.
 * This one checks the numbers that decide whether a row exists at all.
 *
 * Every number in this feed - what counts as a liquidation worth printing, how far away an
 * imminent one may be, how big a TWAP has to be, where a row turns hot - was measured off
 * twenty days of Hyperdash's Flows channel rather than chosen. A measured number is only worth
 * anything while something checks it is still the number in the code, so this reads the fixture,
 * re-derives the floors, and fails if the code has drifted from them.
 *
 * Re-measure with:
 *   node tools/hyperdash-flows-scrape.mjs 200 tools/fixtures/hyperdash-flows-history.txt
 *   node tools/hyperdash-flows-thresholds.mjs
 */
import { readFileSync, existsSync } from 'node:fs';

const FIXTURE = 'tools/fixtures/hyperdash-flows-history.txt';
let fails = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `   ${detail}` : ''}`);
  if (!ok) fails++;
};

if (!existsSync(FIXTURE)) {
  console.error(`missing ${FIXTURE} - run tools/hyperdash-flows-scrape.mjs`);
  process.exit(1);
}

const ent = (s) => s.replace(/&#0?(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
const usd = (s) => {
  const m = /^\$?([\d,.]+)([KMB])?$/.exec(String(s).replace(/\s/g, ''));
  if (!m) return NaN;
  const v = Number(m[1].replace(/,/g, ''));
  return v * (m[2] === 'B' ? 1e9 : m[2] === 'M' ? 1e6 : m[2] === 'K' ? 1e3 : 1);
};
const rows = readFileSync(FIXTURE, 'utf8').split('\n').filter(Boolean)
  .map((l) => ent(l.split('\t').slice(3).join('\t')));

const floor = (re) => {
  const v = rows.map((t) => re.exec(t)).filter(Boolean).map((m) => usd(m[1])).filter(Number.isFinite);
  return v.length ? Math.min(...v) : NaN;
};

const liqFloor = floor(/Liquidated (?:Short|Long): (\$[\d,.]+[KMB]?)/);
const immFloor = floor(/Imminent (?:Short|Long) Liquidation: (\$[\d,.]+[KMB]?)/);
const twapFloor = floor(/TWAP Started: (?:Buy|Sell) (\$[\d,.]+[KMB]?)/);

/* The channel's own away-distance ceiling, which is the other half of the imminent rule. */
const away = rows.map((t) => /Imminent (?:Short|Long) Liquidation: \$[\d,.]+[KMB]? @ ([\d.]+)% away/.exec(t))
  .filter(Boolean).map((m) => Number(m[1]));

console.log(`fixture: ${rows.length} messages`);
console.log(`measured floors: liq ${liqFloor} imminent ${immFloor} twap ${twapFloor} away<=${Math.max(...away)}%`);

/* A floor is the threshold rounded down to the round number a person would type. */
const roundedDown = (v, step) => Math.floor(v / step) * step;

const src = (p) => readFileSync(p, 'utf8');

const twap = /HL_TWAP_USD \?\? ([\d_]+)/.exec(src('src/live/hlTwap.ts'));
check('TWAP floor is the measured one', twap && Number(twap[1].replace(/_/g, '')) === roundedDown(twapFloor, 1e6),
  `code ${twap ? twap[1] : 'not found'}, measured ${twapFloor}`);
/* The feed applies the same floor to the archive, which holds rows recorded under an older one.
   Two numbers, one rule: if they drift the scrollback starts disagreeing with the live tape. */
const twapClient = /const TWAP_MIN = ([\d_]+)/.exec(src('web/lib/flows-view.js'));
check('the feed applies the TWAP floor to history too',
  twap && twapClient && twapClient[1].replace(/_/g, '') === twap[1].replace(/_/g, ''),
  `client ${twapClient ? twapClient[1] : 'not found'}, server ${twap ? twap[1] : 'not found'}`);

const worker = src('src/liqmap/worker.ts');
const imm = /LIQMAP_IMMINENT_USD \?\? ([\d_]+)/.exec(worker);
check('imminent floor is the measured one', imm && Number(imm[1].replace(/_/g, '')) === roundedDown(immFloor, 1e6),
  `code ${imm ? imm[1] : 'not found'}, measured ${immFloor}`);
const pct = /LIQMAP_IMMINENT_PCT \?\? ([\d.]+)/.exec(worker);
check('imminent distance is the measured one', pct && Number(pct[1]) * 100 === Math.max(...away),
  `code ${pct ? pct[1] : 'not found'}, measured ${Math.max(...away)}%`);

const view = src('web/lib/flows-view.js');
const min = /const DEFAULT_MIN = ([\d_]+)/.exec(view);
check('the feed floor is the measured one', min && Number(min[1].replace(/_/g, '')) === roundedDown(liqFloor, 1e4),
  `code ${min ? min[1] : 'not found'}, measured ${liqFloor}`);

/* Their cascade is a PAIR of qualifying prints, so ours must not want three. */
const cmin = /const CASCADE_MIN = (\d+)/.exec(view);
check('a cascade is a pair, as theirs is', cmin && Number(cmin[1]) === 2, `code ${cmin ? cmin[1] : 'not found'}`);
const cusd = /const CASCADE_USD = ([\d_]+)/.exec(view);
const smallestCascade = floor(/Liquidation Cascade - (\$[\d,.]+[KMB]?) Total/);
check('the cascade floor is under their smallest', cusd && Number(cusd[1].replace(/_/g, '')) <= smallestCascade,
  `code ${cusd ? cusd[1] : 'not found'}, their smallest ${smallestCascade}`);

/* The explosion bands, which are thresholds about how LOUD a row is. */
const boom = new Map();
for (const t of rows) {
  const m = /Liquidated (?:Short|Long): (\$[\d,.]+[KMB]?)/.exec(t);
  if (!m) continue;
  const tier = (t.match(/\u{1F4A5}/gu) || []).length;
  if (!boom.has(tier)) boom.set(tier, []);
  boom.get(tier).push(usd(m[1]));
}
const bandFloor = (tier) => Math.min(...(boom.get(tier) || [NaN]));
const fmt = src('web/lib/flows-format.js');
const hot = /const HOT_USD = ([\d_]+)/.exec(fmt);
const whale = /const WHALE_USD = ([\d_]+)/.exec(fmt);
check('hot begins where their first band does',
  hot && Number(hot[1].replace(/_/g, '')) === roundedDown(bandFloor(1), 1e4),
  `code ${hot ? hot[1] : 'not found'}, measured ${bandFloor(1)}`);
check('whale begins where their third band does',
  whale && Number(whale[1].replace(/_/g, '')) === roundedDown(bandFloor(3), 1e4),
  `code ${whale ? whale[1] : 'not found'}, measured ${bandFloor(3)}`);

console.log(fails ? `\n${fails} threshold(s) have drifted from the measured channel` : '\nfeed thresholds match the measured channel');
process.exit(fails ? 1 : 0);
