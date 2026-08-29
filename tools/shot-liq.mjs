/* Screenshot the liquidation map on a chosen tab.
 *
 * The map's three tabs live on the canvas overlay, not in the settings tree, so shot-view can
 * open the view but cannot reach the tab. This seeds the tab record the same way, then clicks
 * the mode button by its label and waits for the fetch behind it.
 *
 *   node tools/shot-liq.mjs out.png 1600 1000 Map|Heatmap|Stops [coin] [waitMs]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'liq.png';
const W = Number(process.argv[3] ?? 1600);
const H = Number(process.argv[4] ?? 1000);
const TAB = process.argv[5] ?? 'Map';
const COIN = process.argv[6] ?? '';
const WAIT = Number(process.argv[7] ?? 9000);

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
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
/* Name the URL, not just the status. A bare "502 (Bad Gateway)" in a console log is the one
   shape of failure this app can produce from four different endpoints. */
page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
page.on('pageerror', (e) => errors.push(String(e)));

const ORIGIN = process.env.LC_ORIGIN ?? 'http://localhost:8080';
await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => {
  localStorage.setItem(key, JSON.stringify({ tabs: [{
    fresh: true, name: 'Liq Map', view: 'liqmap',
    venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
    timeframe: '15m', tick: 100, date: null,
  }], active: 0 }));
}, 'orderflow.tabs.v2');
await page.reload({ waitUntil: 'domcontentloaded' });
/* The chart lives in /chart.html inside the shell, so every selector below is resolved against
   that frame rather than the top document - the top one only ever holds the shell chrome. */
const frame = page.frameLocator('iframe[src*="chart.html"]');
await frame.locator('.lv-canvas').waitFor({ timeout: 40_000 });
await page.waitForTimeout(7000);
if (COIN) {
  /* The chips are .ip-pill - the shared instrument-picker pill - not .lv-pill, which never
     existed. A locator that matches nothing and is swallowed by .catch() reports success and
     shoots the wrong coin, which is worse than throwing. */
  await frame.locator('.lv-pills .ip-pill', { hasText: new RegExp(`^${COIN}$`) }).first().click({ timeout: 5000 });
  await page.waitForTimeout(4000);
}
if (TAB && TAB !== 'Map') {
  await frame.locator('.lv-moderow button', { hasText: TAB }).first().click();
}
await page.waitForTimeout(WAIT);
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H} tab=${TAB}${COIN ? ' coin=' + COIN : ''}`);
if (errors.length) { console.log('CONSOLE ERRORS:'); for (const e of [...new Set(errors)].slice(0, 10)) console.log('  ' + e); }
else console.log('no console errors');
await browser.close();
