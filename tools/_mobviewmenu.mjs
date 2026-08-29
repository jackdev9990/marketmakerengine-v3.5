/* The hub must be reachable while a VIEW is open - that is where the toolbar and the thumb bar
   both stand down. */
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
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
await page.locator('.mtabs-add').first().click();
await page.waitForTimeout(500);
await page.locator('.msheet-row', { hasText: 'News' }).click();
await page.waitForTimeout(3000);
console.log('on a news tab. toolbar visible?', await page.locator('header.bar').isVisible());
console.log('thumb bar visible?', await page.locator('.mobilebar').isVisible());
await page.locator('.mtabs-more').click();
await page.waitForTimeout(700);
console.log('hub opened from the view bar?', await page.locator('.msheet-title').textContent().catch(() => 'NO'));
await page.screenshot({ path: '_mob/view-menu.png' });
await page.locator('.msheet-row', { hasText: 'Theme' }).click();
await page.waitForTimeout(1200);
console.log('theme sheet from a view?', await page.locator('.win-title, .msheet-title').first().textContent().catch(() => 'NO'));
await page.screenshot({ path: '_mob/view-theme.png' });
console.log('ERRORS:', errs.slice(0, 4).join(' | ') || 'none');
await b.close();
