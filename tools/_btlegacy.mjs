/* A workspace saved BEFORE tonight's change must open on the new behaviour, not on a half of each.
 *
 *   node tools/_btlegacy.mjs <outdir>
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const DIR = process.argv[2];
const ORIGIN = process.env.URL ?? 'http://localhost:8080';
mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
/* The shape a workspace from yesterday actually has: every field flattened, including the ones
   that no longer exist. */
await page.evaluate(([tabsKey, setKey]) => {
  localStorage.setItem(tabsKey, JSON.stringify({ tabs: [{
    name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '5m', tick: 10, date: '2026-08-17',
  }], active: 0 }));
  localStorage.setItem(setKey, JSON.stringify({
    btMarket: {
      show: true, shape: 'Circle', minRadius: 3, maxRadius: 22, hardCap: 30, sensitivity: 10,
      autoScale: true, offsetPct: -65, splitHorizontally: 3, smartOverlap: true,
      smartOverlapDistance: 3, showText: true, hideTextBelowRadius: 12, behindCandles: false,
      filterBelow: 100000, filterAbove: 0, body: true, border: true, borderWidth: 1,
    },
    chart: { clusterMode: 'Void' },
  }));
}, ['orderflow.tabs.v2', 'orderflow.settings.v7']);
await page.goto(ORIGIN + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(14000);
const marks = await page.evaluate(() => (window.__marks ? window.__marks() : []));
const store = await page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}'));
await page.screenshot({ path: join(DIR, 'legacy.png') });
const bt = store.btMarket || {};
console.log('marks drawn:', marks.length);
console.log('dead fields left in the store:',
  ['offsetPct', 'autoScale'].filter((k) => bt[k] !== undefined).join(', ') || 'none');
console.log('split now:', bt.splitHorizontally === undefined ? 'default (0)' : bt.splitHorizontally);
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 3).join(' | ') : 'clean');
await browser.close();
