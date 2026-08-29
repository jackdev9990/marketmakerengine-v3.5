/* Screenshot the big-trade panel under a set of option combinations. */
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
const CASES = [
  ['a-key', ['btMarket.show:1', 'btMarket.sizeKey:1']],
  ['b-fixed', ['btMarket.show:1', 'btMarket.sizeKey:1', 'btMarket.sizeBasis:Fixed (USD)', 'btMarket.sizeMaxUsd:5000000']],
  ['c-size-only', ['btMarket.show:1', 'btMarket.labelContent:Size']],
  ['d-no-text', ['btMarket.show:1', 'btMarket.showText:0']],
  ['e-both-panels', ['btMarket.show:1', 'btLimit.show:1', 'btLimit.sizeKey:1', 'btMarket.sizeKey:1']],
  ['f-label-right', ['btMarket.show:1', 'btMarket.labelPlace:Right', 'btMarket.hideTextBelowRadius:0']],
];
const browser = await chromium.launch({ executablePath: findChromium() });
for (const [name, sets] of CASES) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
    name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '5m', tick: 10, date: '2026-08-17',
  }], active: 0 })), 'orderflow.tabs.v2');
  const q = [...sets, 'chart.clusterMode:Void', 'chart.candleMode:Color Candle'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
  await page.goto(ORIGIN + '/chart.html?' + q, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(7000);
  await page.screenshot({ path: join(DIR, name + '.png') });
  console.log(name, errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 3).join(' | ') : 'clean');
  await page.close();
}
await browser.close();
