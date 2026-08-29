/* Click "Large" in the Big Trades quick menu and check the circles actually grew. */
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
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '5m', tick: 10, date: '2026-08-17',
}], active: 0 })), 'orderflow.tabs.v2');
await page.goto(ORIGIN + '/chart.html?set=' + encodeURIComponent('btMarket.show:1'), { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(16000);
const before = await page.evaluate(() => (window.__marks || (() => []))().map((m) => m.r));
await page.mouse.click(120, 166);          // the legend row opens the quick menu
await page.waitForTimeout(600);
await page.screenshot({ path: join(DIR, 'menu.png') });
const rows = await page.evaluate(() => [...document.querySelectorAll('*')]
  .filter((e) => e.children.length === 0 && e.textContent.trim() === 'Large')
  .map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, cls: e.className }; }));
console.log('Large rows found:', JSON.stringify(rows));
if (rows[0]) await page.mouse.click(rows[0].x, rows[0].y);
await page.waitForTimeout(1500);
const after = await page.evaluate(() => (window.__marks || (() => []))().map((m) => m.r));
await page.screenshot({ path: join(DIR, 'large.png') });
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
console.log(`marks ${before.length} -> ${after.length}, mean radius ${avg(before).toFixed(1)} -> ${avg(after).toFixed(1)}`);
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 3).join(' | ') : 'clean');
await browser.close();
