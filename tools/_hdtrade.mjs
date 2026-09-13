/* 20k trade-view probe: the view mounts from a saved tab, live HL data arrives (mark + book),
   the ticket paints and reacts (sell toggle, stop sanity), 0 page errors. */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ fresh: true, name: 'Trade', view: 'trade' }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForSelector('.hdtv', { timeout: 20000 });
await page.waitForTimeout(4500);
const read = () => page.evaluate(() => ({
  coin: document.querySelector('.hdtv-coin-name')?.textContent,
  mark: document.querySelector('.hdtv-mark')?.textContent,
  chg: document.querySelector('.hdtv-chg')?.textContent,
  verdict: document.querySelector('.hdtv-verdict-v')?.textContent,
  calc: document.querySelector('.hdtv-calc')?.textContent,
  bookRows: document.querySelectorAll('.hdtv-book-row').length,
  cta: document.querySelector('.hdtv-cta')?.textContent,
  hdHref: document.querySelector('.hdtv-hdchip')?.href,
}));
console.log('mounted:', JSON.stringify(await read()));
/* set a stop ABOVE the market on a long -> the block verdict must fire */
await page.evaluate(() => { const i = document.querySelector('.hdtv-sl .hdtv-in'); i.value = '99000'; i.dispatchEvent(new Event('input')); });
await page.waitForTimeout(150);
const blocked = await page.evaluate(() => document.querySelector('.hdtv-verdict-v')?.textContent);
console.log('wrong-side stop verdict:', blocked);
await page.evaluate(() => { const i = document.querySelector('.hdtv-sl .hdtv-in'); i.value = '74000'; i.dispatchEvent(new Event('input')); });
await page.waitForTimeout(150);
console.log('sane stop verdict:', await page.evaluate(() => document.querySelector('.hdtv-verdict-v')?.textContent));
await page.screenshot({ path: '_mrk/hdtrade-01.png' });
/* the trades tab */
await page.evaluate(() => [...document.querySelectorAll('.hdtv-ttab')].find((b) => b.textContent === 'Trades')?.click());
await page.waitForTimeout(2500);
console.log('trades rows:', await page.evaluate(() => document.querySelectorAll('.hdtv-trade').length));
await page.screenshot({ path: '_mrk/hdtrade-02.png' });
console.log('page errors:', errs.length, errs.slice(0, 3));
await browser.close();
