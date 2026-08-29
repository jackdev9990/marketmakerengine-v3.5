import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: W < 900, hasTouch: W < 900, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', (e.stack || String(e)).slice(0, 700)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 400)); });
await page.goto(`http://localhost:8080/chart.html${process.env.HASH || ''}`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => console.log('never became chart-ready'));
await page.waitForTimeout(2500);
if (process.env.SETHASH) { await page.evaluate((h) => { location.hash = h; }, process.env.SETHASH); await page.waitForTimeout(2500); }
console.log('body', await page.evaluate(() => document.body.className));
console.log('windows', await page.evaluate(() => [...document.querySelectorAll('.win')].map((n) => n.className + ':' + (n.querySelector('.win-title')?.textContent || ''))));
console.log('bar visible', await page.locator('header.bar').isVisible());
console.log('mtabs visible', await page.locator('#mtabs').isVisible());
await page.screenshot({ path: '_eye/hashprobe.png' });
await b.close();
