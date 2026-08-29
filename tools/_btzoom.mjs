/* Probe: where do the big-trade bubbles land, and do they move when you zoom?
 *   node tools/_btzoom.mjs <outdir>
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}

const DIR = process.argv[2];
mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => {
  localStorage.setItem(key, JSON.stringify({ tabs: [{
    name: 'BT', venue: 'bybit', symbol: 'BTCUSDT', market: 'linear',
    timeframe: '5m', tick: 10, date: '2026-08-23',
  }], active: 0 }));
}, 'orderflow.tabs.v2');

const sets = ['btMarket.show:1', 'btLimit.show:0', 'chart.clusterMode:Void', 'chart.candleMode:Color Candle']
  .map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto('http://localhost:8080/chart.html?' + sets, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(6000);

for (const [name, presses] of [['0-base', 0], ['1-in', 4], ['2-in-more', 4], ['3-out', -8], ['4-out-more', -4]]) {
  for (let i = 0; i < Math.abs(presses); i++) {
    await page.keyboard.press(presses > 0 ? '+' : '-');
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(DIR, name + '.png') });
}
await browser.close();
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 6).join(' | ') : 'no console errors');
