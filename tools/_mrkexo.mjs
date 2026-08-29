/* Every level the owner read back from Exocharts, against what the running chart computes.
 *
 *   node tools/_mrkexo.mjs [http://localhost:8080]
 */
import { boot } from './_mrkdrive.mjs';

/* CAPTURED out of the reference terminal's own window, 2026-08-24 11:15 UTC, BTCUSD Bybit
   inverse (powershell -File tools/capture-exo.ps1). Read off a screenshot rather than read
   aloud, and its labels round to the dollar.

   Only `pd*` is worth failing on. A developing level moves under both tools while they are
   being compared, so d* is here to be looked at, not asserted - the previous day is the number
   that has stopped moving, which is the whole reason this file used to disagree with itself. */
const EXO = {
  dHigh: 77977, dOpen: 77745, dVAH: 77383, dPOC: 76991, dVAL: 76859, dLow: 76622,
  pdVAH: 77093,
};
const set = { 'markers.show': true };
for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
  set[`${g}.enable`] = true;
  for (const k of ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']) set[`${g}.${k}`] = true;
}
const { browser, page, errors } = await boot({ set, wait: 16000 });

const got = await page.evaluate(async () => {
  const L = await import('/lib/levels.js');
  const M = await import('/lib/marker-source.js');
  const S = await import('/lib/settings.js');
  const t = S.loadSettings();
  const cfg = (p) => { const [g, k] = p.split('.'); return t[g]?.fields[k]?.value; };
  /* the finest grid this dataset can serve, the way the chart learns it */
  const probe = await fetch('/api/bars?symbol=BTCUSD&venue=bybit&tf=1440&tick=1&from=2026-08-23&to=2026-08-23')
    .then((r) => r.json());
  const finest = probe.source?.finest || probe.tick || 1;
  const out = {};
  const ticks = {};
  for (const fam of M.FAMILIES) {
    const tick = cfg(`mrk.${fam.tickKey}TickSync`) ? cfg('chart.tickSize')
      : finest * Math.max(1, cfg(`mrk.${fam.tickKey}Tick`) || 1);
    const spec = { venue: 'bybit', symbol: 'BTCUSD', tick, date: Date.now() };
    let bars = M.markerSeries(spec, fam, () => {});
    for (let i = 0; i < 60 && bars === null; i++) {
      await new Promise((r) => setTimeout(r, 250));
      bars = M.markerSeries(spec, fam, () => {});
    }
    ticks[fam.kind] = M.servedTick(spec, fam) || tick;
    const ls = L.periodLevels(bars || [], {
      kinds: [fam.kind],
      valueAreaPct: cfg('mrk.vaPercent') / 100,
      vaPairs: cfg('mrk.vaPairs'),
      tickSize: ticks[fam.kind],
    });
    for (const l of ls) out[l.id] = l.price;
  }
  return { out, ticks, pct: cfg('mrk.vaPercent'), pairs: cfg('mrk.vaPairs'), finest };
});

console.log(`va ${got.pct}%  pairs ${got.pairs}  finest grid ${got.finest}  `
  + `row sizes: day ${got.ticks.day}, week ${got.ticks.week}, month ${got.ticks.month}\n`);

let exact = 0;
let close = 0;
const rows = [];
for (const [id, want] of Object.entries(EXO)) {
  const key = id.replace(/^(pd|pw|pm|d|w|m)/, (p) => p) // ids are already prefix+Level
    .replace(/High$/, 'high').replace(/Low$/, 'low').replace(/Open$/, 'open')
    .replace(/VAH$/, 'vah').replace(/VAL$/, 'val').replace(/POC$/, 'poc');
  const mine = got.out[key];
  const d = mine == null ? null : mine - want;
  const mark = d == null ? ' MISSING' : Math.abs(d) <= 1 ? ' EXACT' : Math.abs(d) <= 25 ? ' close' : ' OFF';
  if (mark === ' EXACT') exact++; else if (mark === ' close') close++;
  rows.push(`  ${id.padEnd(7)} exo ${String(want).padStart(9)}   ours ${String(mine ?? '-').padStart(9)}`
    + `   ${(d == null ? '' : (d > 0 ? '+' : '') + d.toFixed(1)).padStart(9)}${mark}`);
}
console.log(rows.join('\n'));
console.log(`\n${exact} exact, ${close} within $25, ${Object.keys(EXO).length - exact - close} out`);
await browser.close();
console.log(errors.length ? `ERRORS: ${errors.slice(0, 4).join(' | ')}` : 'no console errors');
