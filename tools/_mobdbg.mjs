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
const URL = 'http://localhost:8080/';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
console.log('url after boot', page.url());
await page.locator('.mobilebar button[data-act="more"]').click();
await page.waitForTimeout(400);
await page.locator('.hub-tile', { hasText: 'News' }).first().click();
await page.waitForTimeout(2000);
console.log('url after news', page.url());
console.log('storage', await page.evaluate(() => JSON.stringify(Object.keys(localStorage))));
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('orderflow.tabs')) localStorage.removeItem(k); });
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
console.log('url after fresh', page.url());
console.log('body class', await page.evaluate(() => document.body.className));
console.log('mobilebar hidden?', await page.evaluate(() => { const m = document.getElementById('mobilebar'); return m ? [m.hidden, getComputedStyle(m).display] : 'none'; }));
console.log('tabs', await page.evaluate(() => localStorage.getItem('orderflow.tabs.v2')));
await b.close();
