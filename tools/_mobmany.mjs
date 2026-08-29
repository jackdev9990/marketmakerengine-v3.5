/* Six tabs in the view bar, and the hub scrolled to its last row. */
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
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 110)));
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2000);
for (const v of ['News', 'Liquidations feed', 'Liquidation map', 'Order book', 'Watchlist']) {
  await page.locator('.mtabs-add').click();
  await page.waitForTimeout(400);
  await page.locator('.msheet-row', { hasText: v }).first().click();
  await page.waitForTimeout(2600);
}
console.log('tabs', await page.locator('.mtab').count());
console.log('bar scrolls?', await page.evaluate(() => {
  const s = document.querySelector('.mtabs-scroll');
  return { scrollW: s.scrollWidth, clientW: s.clientWidth, scrollLeft: Math.round(s.scrollLeft) };
}));
await page.screenshot({ path: '_eye/manytabs.png', clip: { x: 0, y: 0, width: 390, height: 100 } });
// go back to the first tab and check the bar scrolls it into view
await page.evaluate(() => { document.querySelector('.mtabs-scroll').scrollLeft = 0; });
await page.locator('.mtab').first().click();
await page.waitForTimeout(2500);
console.log('after selecting the first tab, scrollLeft', await page.evaluate(() => Math.round(document.querySelector('.mtabs-scroll').scrollLeft)));
await page.screenshot({ path: '_eye/manytabs-first.png', clip: { x: 0, y: 0, width: 390, height: 100 } });
// hub, scrolled to the end
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(600);
await page.evaluate(() => { const b2 = document.querySelector('.msheet-body'); b2.scrollTop = b2.scrollHeight; });
await page.waitForTimeout(400);
await page.screenshot({ path: '_eye/hub-bottom.png' });
console.log('ERRORS:', errs.slice(0, 4).join(' | ') || 'none');
await b.close();
