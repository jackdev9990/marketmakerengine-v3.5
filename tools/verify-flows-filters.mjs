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

/* STAKING IS METERED IN COIN, NOT IN DOLLARS, and the fixture is what says so: the smallest row
   is $5.55M and a $6.15M row also appears, so no dollar threshold sits between them - while every
   one of the twenty-eight rows is at or above 100.0K HYPE and three are exactly that. A floor in
   the thing being moved rather than in what it happens to be worth that week. */
const stakeHype = (() => {
  const v = rows.map((t) => /Large HYPE (?:Staked|Unstake Initiated|Unstake Finalized): ([\d,.]+)([KMB]?) HYPE/.exec(t))
    .filter(Boolean)
    .map((m) => Number(m[1].replace(/,/g, '')) * ({ '': 1, K: 1e3, M: 1e6, B: 1e9 }[m[2]] ?? 1))
    .filter(Number.isFinite);
  return v.length ? Math.min(...v) : NaN;
})();

/* The channel's own away-distance ceiling, which is the other half of the imminent rule. */
const away = rows.map((t) => /Imminent (?:Short|Long) Liquidation: \$[\d,.]+[KMB]? @ ([\d.]+)% away/.exec(t))
  .filter(Boolean).map((m) => Number(m[1]));

console.log(`fixture: ${rows.length} messages`);
console.log(`measured floors: liq ${liqFloor} imminent ${immFloor} twap ${twapFloor} stake ${stakeHype} HYPE away<=${Math.max(...away)}%`);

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

const stake = /HL_STAKE_HYPE \?\? ([\d_]+)/.exec(src('src/live/hlStake.ts'));
check('the staking floor is the measured one, in coin',
  stake && Number(stake[1].replace(/_/g, '')) === stakeHype,
  `code ${stake ? stake[1] : 'not found'}, measured ${stakeHype} HYPE`);

/* The seven-day queue, which is the other measured number in that file - and the only one derived
   from the channel's own BEHAVIOUR rather than from a threshold. Every finalization whose
   initiation also falls inside the fixture pairs with it at seven days, so a finalization is
   scheduled rather than read. If that pairing ever stops holding, the row is being read from
   somewhere after all and the scheduler is guessing. */
const pairs = (() => {
  const ev = [];
  /* The raw lines, because `rows` above has dropped the timestamp column and the timestamp IS the
     measurement here. */
  for (const line of readFileSync(FIXTURE, 'utf8').split('\n').filter(Boolean)) {
    const cols = line.split('\t');
    const m = /Large HYPE (Unstake Initiated|Unstake Finalized): ([\d,.]+)([KMB]?) HYPE/.exec(ent(cols.slice(3).join('\t')));
    if (!m) continue;
    ev.push({
      kind: m[1],
      size: Number(m[2].replace(/,/g, '')) * ({ '': 1, K: 1e3, M: 1e6, B: 1e9 }[m[3]] ?? 1),
      ts: Date.parse(cols[0] ?? ''),
    });
  }
  const init = ev.filter((e) => e.kind === 'Unstake Initiated' && Number.isFinite(e.ts));
  const used = new Set();
  let matched = 0;
  let worst = 0;
  for (const f of ev.filter((e) => e.kind === 'Unstake Finalized' && Number.isFinite(e.ts))) {
    for (let i = 0; i < init.length; i++) {
      if (used.has(i) || Math.abs(init[i].size - f.size) > 1) continue;
      const d = f.ts - init[i].ts;
      if (d < 6.9 * 86_400_000 || d > 7.1 * 86_400_000) continue;
      used.add(i); matched++;
      worst = Math.max(worst, Math.abs(d - 7 * 86_400_000));
      break;
    }
  }
  return { matched, worst };
})();
const queue = /HL_UNSTAKE_MS \?\? (\d+) \* 86_400_000/.exec(src('src/live/hlStake.ts'));
check('a finalization is its initiation, seven days later',
  pairs.matched >= 5 && pairs.worst < 5 * 60_000,
  `${pairs.matched} pairs, worst off by ${Math.round(pairs.worst / 1000)}s`);
check('and the code waits exactly that long',
  queue && Number(queue[1]) === 7, `code ${queue ? queue[1] : 'not found'} days`);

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

/* NO CASCADE SUMMARY. Theirs prints one and ours deliberately does not - a tape is rows, and the
   run of them IS the cascade. This is the check that the line does not come back by accident. */
check('no cascade summary is built', !/CASCADE_|fl-cascade/.test(view));

/* WHAT THE FEED OPENS ON, and it is ONE thing now.
 *
 * "Just the liquidations by default, in settings so you can add the realized and other things like
 * TWAP, realized, or those other ones." A window called Liquidations opens on liquidations; the
 * imminent warnings, the announced TWAP size, the large closes, deposits and staking are all still
 * built and recorded, and each is one switch with a live count beside it. Read out of the code
 * rather than trusted, because a default is the one setting nobody ever chooses on purpose. */
const kinds = /const DEFAULT_KINDS = \[([^\]]*)\]/.exec(view);
const opens = kinds ? kinds[1].split(',').map((k) => k.trim().replace(/'/g, '')).filter(Boolean) : [];
check('the feed opens on liquidations and nothing else',
  opens.length === 1 && opens[0] === 'liq',
  `code [${opens.join(', ')}]`);
/* And the migrations that take the other kinds away from existing readers are still in place -
   without them a narrower default reaches nobody who has ever opened the feed. */
check('and the readers who already had deposits on get the new default once',
  /QUIET_MIGRATION_KEY/.test(view) && /dropKindsOnce\(kinds, QUIET_KINDS, QUIET_MIGRATION_KEY\)/.test(view));
check('and the ones who already had imminent and TWAP on get it too',
  /LIQONLY_MIGRATION_KEY/.test(view)
  && /const LIQONLY_KINDS = \['imminent', 'twap'\]/.test(view)
  && /dropKindsOnce\(kinds, LIQONLY_KINDS, LIQONLY_MIGRATION_KEY\)/.test(view));
/* THEIR CLOSE RULE IS THE PROFIT, measured rather than assumed. Across the 78 "trader closed ...
   realizing +X profit" rows in this fixture there is not one loss and not one profit under about
   five hundred thousand dollars. Ours published on notional alone, which is why one afternoon
   carried 202 close rows against their 7 - and 115 of ours were losses. */
const closeProfits = rows.map((t) => /realizing \+(\$[\d,.]+[KMB]?) profit/.exec(t))
  .filter(Boolean).map((m) => usd(m[1])).filter(Number.isFinite);
const closeLosses = rows.filter((t) => /realizing -\$/.test(t)).length;
const closeFloor = closeProfits.length ? Math.min(...closeProfits) : NaN;
const hlLiqSrc = src('src/live/hlLiq.ts');
const codePnl = Number(/HL_CLOSE_PNL \?\? ([\d_]+)/.exec(hlLiqSrc)?.[1]?.replace(/_/g, '') ?? 0);
check('a close is published on its PROFIT, at the floor they publish at',
  closeProfits.length >= 20 && codePnl > 0 && codePnl <= closeFloor * 1.02,
  `code ${codePnl.toLocaleString()}, measured ${Math.round(closeFloor).toLocaleString()} over ${closeProfits.length} rows`);
check('and a losing close is never published - neither is one of theirs',
  closeLosses === 0 && /\(liq\.pnl \?\? 0\) < CLOSE_PNL/.test(hlLiqSrc),
  `${closeLosses} losing rows in ${rows.length} messages`);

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
