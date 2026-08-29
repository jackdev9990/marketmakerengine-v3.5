/* Screenshot one of the panel VIEWS - the order book, the watchlist, the feed - by seeding the
 * tab record that selects it and reloading.
 *
 * A view lives on a tab, not in the settings tree, so the indicator shot script cannot reach one.
 *
 *   node tools/shot-view.mjs out.png 1500 950 book
 *   node tools/shot-view.mjs out.png 1500 950 ""        # the widget menu itself
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'view.png';
const W = Number(process.argv[3] ?? 1500);
const H = Number(process.argv[4] ?? 950);
const VIEW = process.argv[5] ?? '';
const WAIT = Number(process.argv[6] ?? 8000);
const TABS_KEY = 'orderflow.tabs.v2';
/* A second server on another port is how a session tests a new route without restarting the one
   the other sessions are using: URL=http://localhost:8090/ node tools/shot-view.mjs ... */
const URL = process.env.URL ?? 'http://localhost:8080/';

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
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(([key, view]) => {
  const tab = {
    fresh: true, name: view ? 'View' : 'New Tab',
    venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
    timeframe: '15m', tick: 100, date: null,
  };
  if (view) tab.view = view;
  localStorage.setItem(key, JSON.stringify({ tabs: [tab], active: 0 }));
}, [TABS_KEY, VIEW]);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('.newtab', { timeout: 25_000 }).catch(() => console.log('  (no view page)'));
await page.waitForTimeout(WAIT);
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H} view=${VIEW || '(menu)'}`);
if (errors.length) {
  console.log('CONSOLE ERRORS:');
  for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ' + e);
} else console.log('no console errors');
await browser.close();
