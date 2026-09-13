/* 20k: the hub's Trade CTA now opens the trade view (not the DOM). */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, followNow: true, tpoMode: false, liqMode: false }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(1200);
await page.tap('#dock .dock-btn:nth-child(3)').catch(() => {});
await page.waitForSelector('.ahub-sheet', { timeout: 8000 });
await page.evaluate(() => [...document.querySelectorAll('.ahub-card')].find((c) => c.textContent.includes('Trade'))?.click());
await page.waitForTimeout(4000);
console.log('active tab:', await page.evaluate(() => document.querySelector('.mtab.on .mtab-label')?.textContent),
  '| terminal mounted:', await page.evaluate(() => !!document.querySelector('.hdtv')),
  '| mark:', await page.evaluate(() => document.querySelector('.hdtv-mark')?.textContent),
  '| book rows:', await page.evaluate(() => document.querySelectorAll('.hdtv-book-row').length));
console.log('page errors:', errs.length, errs.slice(0, 3));
await browser.close();
