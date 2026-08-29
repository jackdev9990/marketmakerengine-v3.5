/* A CHART TYPE BELONGS TO A CHART TAB, and to nothing else.
 *
 *   node tools/verify-tabmodes.mjs [port|origin]
 *
 * The market profile and the liquidation ladder are CHART TYPES, carried per tab as `tpoMode` and
 * `liqMode` beside the timeframe and the tick. The panel-wide settings they mirror are shared, so
 * the flags have to be written and read back exactly right or a chart type escapes the tab that
 * chose it.
 *
 * It escaped. Reported 2026-08-25: "I was on the liquidation heat map, closed it, went to the
 * liquidation feed, then opened a new Bybit chart from the instrument picker - and it opens the
 * liquidation heat map again."
 *
 * The route was three steps, each reasonable on its own:
 *   1. stateToTab stamps the panel's current settings onto the ACTIVE tab, and it did that for
 *      view tabs too - so a liquidation FEED, which is not a chart at all, got `liqMode: true`
 *      written onto it while the ladder happened to be the last chart type used.
 *   2. tabToState read that back on the next visit and turned the panel setting ON.
 *   3. a new tab cloned from the active one inherited the flag, and came up as a ladder.
 *
 * So this drives the real page with the poisoned record in localStorage - the shape that is in
 * his browser right now - and asserts the panel comes back clean AND repairs the record. Anything
 * that re-introduces the leak fails here rather than a fortnight later on a chart nobody ordered.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ARG = process.argv[2] || '';
const ORIGIN = /^https?:\/\//.test(ARG) ? ARG.replace(/\/$/, '') : `http://localhost:${/^\d+$/.test(ARG) ? ARG : 8085}`;

let failed = 0;
const ok = (n) => console.log(`  ok    ${n}`);
const bad = (n, d) => { failed++; console.log(`  FAIL  ${n}${d ? `\n        ${d}` : ''}`); };
const check = (n, c, d) => (c ? ok(n) : bad(n, d));

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

console.log(`\nliquiditycharts - a chart type belongs to a chart tab - ${ORIGIN}\n`);
await page.goto(`${ORIGIN}/chart.html`, { waitUntil: 'domcontentloaded' });

/* The workspace exactly as the leak leaves it: a liquidation FEED carrying a chart type, and the
   panel setting still on from the ladder that was closed. */
await page.evaluate(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    active: 0,
    tabs: [
      {
        name: 'Liquidations', view: 'rekt', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
        timeframe: '15m', tick: 10, followNow: true, liqMode: true, tpoMode: true,
      },
      { name: '', venue: 'bybit', symbol: 'ETHUSD', market: 'inverse', timeframe: '15m', tick: 10, followNow: true },
    ],
  }));
  const k = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(k) || '{}');
  s.liqmap = { ...(s.liqmap || {}), chartMode: true };
  s.tpo = { ...(s.tpo || {}), chartMode: true };
  localStorage.setItem(k, JSON.stringify(s));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);

const read = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  const t = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || '{}');
  return {
    liq: s?.liqmap?.chartMode === true,
    tpo: s?.tpo?.chartMode === true,
    tabs: (t.tabs || []).map((x) => ({ view: x.view || null, liq: x.liqMode, tpo: x.tpoMode })),
  };
});

const onFeed = await read();
check('standing on a feed tab, the ladder is off', !onFeed.liq, 'liqmap.chartMode came back true');
check('and so is the profile', !onFeed.tpo, 'tpo.chartMode came back true');
check('and the feed tab no longer claims a chart type at all',
  onFeed.tabs[0] && onFeed.tabs[0].liq === undefined && onFeed.tabs[0].tpo === undefined,
  `the record still reads ${JSON.stringify(onFeed.tabs[0])}`);

/* And the ordinary chart tab beside it must come up as an ordinary chart. */
await page.evaluate(() => {
  const tabs = [...document.querySelectorAll('#tabs .tab, #tabs button')];
  (tabs[1] || tabs[0])?.click();
});
await page.waitForTimeout(4000);

const onChart = await read();
check('switching to a plain chart tab leaves the ladder off', !onChart.liq);
check('and the profile off', !onChart.tpo);
check('and that tab records itself as a plain chart',
  onChart.tabs[1] && onChart.tabs[1].liq === false && onChart.tabs[1].tpo === false,
  `the record reads ${JSON.stringify(onChart.tabs[1])}`);

check('no page errors while any of that happened', errors.length === 0, errors.slice(0, 2).join('\n        '));

await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
