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
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
await page.locator('.mobilebar button[data-act="style"]').click();
await page.waitForTimeout(500);
await page.locator('.msheet-row').first().click();
await page.waitForTimeout(700);
console.log(await page.evaluate(() => {
  const back = document.querySelector('.ctx-back');
  const m = document.querySelector('.ctxmenu');
  return {
    back: back ? getComputedStyle(back).backgroundColor + ' ' + JSON.stringify(back.getBoundingClientRect()) : 'MISSING',
    menu: m ? m.className + ' ' + JSON.stringify(m.getBoundingClientRect()) : 'MISSING',
  };
}));
// dismiss by tapping the backdrop
await page.mouse.click(195, 100);
await page.waitForTimeout(500);
console.log('after outside tap, menu present:', await page.locator('.ctxmenu').count(), 'backdrop:', await page.locator('.ctx-back').count());
await b.close();
