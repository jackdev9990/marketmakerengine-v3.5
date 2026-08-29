/* What the chart actually computes for every period, read out of the running app. */
import { boot } from './_mrkdrive.mjs';

const set = { 'markers.show': true };
/* every period on, so all six report */
for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
  set[`${g}.enable`] = true;
  for (const k of ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']) set[`${g}.${k}`] = true;
}
const { browser, page, errors } = await boot({ set, wait: 12000 });

const out = await page.evaluate(async () => {
  const L = await import('/lib/levels.js');
  const M = await import('/lib/marker-source.js');
  const S = await import('/lib/settings.js');
  const t = S.loadSettings();
  const tick = t.chart.fields.tickSize.value;
  const win = L.markerWindow(Date.now());
  const q = new URLSearchParams({ symbol: 'BTCUSD', venue: 'bybit', tf: '1440', tick: String(tick), from: win.from, to: win.to });
  const r = await fetch(`/api/bars?${q}`).then((x) => x.json());
  const qi = new URLSearchParams({ symbol: 'BTCUSD', venue: 'bybit', tf: '15', tick: String(tick), from: '2026-08-17', to: win.to });
  const ri = await fetch(`/api/bars?${qi}`).then((x) => x.json());
  const merged = L.mergeMarkerSeries(r.bars || [], ri.bars || []);
  const levels = L.periodLevels(merged, { valueAreaPct: 0.68, tickSize: tick, session: 'Default UTC', rawPoc: {}, now: (ri.bars || []).at(-1)?.timeEnd });
  const g = {};
  for (const l of levels) {
    (g[l.prefix] ||= { coverage: l.coverage })[l.level] = { p: l.price, exact: l.exact };
  }
  return { win, tick, dailyBars: (r.bars || []).length, merged: merged.length, mSrc: M.clearMarkerSeries ? 'ok' : 'no', g };
});

console.log(`window ${out.win.from}..${out.win.to}  tick ${out.tick}  daily bars ${out.dailyBars}`);
for (const [prefix, v] of Object.entries(out.g)) {
  const cov = `${(v.coverage * 100).toFixed(1)}%`;
  const parts = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']
    .filter((k) => v[k])
    .map((k) => `${k}=${v[k].p.toFixed(1)}${v[k].exact ? '' : '*'}`);
  console.log(`${prefix.padEnd(3)} cov ${cov.padStart(6)}  ${parts.join(' ')}`);
}
await browser.close();
console.log(errors.length ? `ERRORS: ${errors.slice(0, 4).join(' | ')}` : 'no console errors');
console.log('* = derived from the row grid, so roundable');
