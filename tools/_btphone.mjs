/* The markers on a phone: are they on their prices, and does the key stay out of the way? */
import { chromium, devices } from 'playwright-core';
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
for (const [name, vp] of [['portrait', { width: 390, height: 844 }], ['landscape', { width: 844, height: 390 }]]) {
  const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
    name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 50, date: null,
  }], active: 0 })), 'orderflow.tabs.v2');
  const q = ['btMarket.show:1', 'btMarket.sizeKey:1'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
  await page.goto(ORIGIN + '/chart.html?' + q, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(14000);
  await page.screenshot({ path: join(DIR, name + '.png') });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  console.log(name, overflow ? 'HORIZONTAL OVERFLOW' : 'no overflow', errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 3).join(' | ') : 'clean');
  await page.close();
}
await browser.close();
