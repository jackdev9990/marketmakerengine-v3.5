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
page.on('pageerror', (e) => console.log('THROW', (e.stack || String(e)).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 250)); });
page.on('response', (r) => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url().slice(-70)); });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2000);
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(600);
const rows = await page.locator('.msheet-row').allTextContents();
console.log('menu rows:', rows.map((r) => r.trim()).join(' | '));
const target = page.locator('.msheet-row', { hasText: 'Liquidation map' });
console.log('matches for "Liq Map":', await target.count());
await target.first().click({ timeout: 8000 }).catch((e) => console.log('click failed:', String(e).split('\n')[0]));
await page.waitForTimeout(4000);
console.log('body', await page.evaluate(() => document.body.className));
console.log('lv-root present?', await page.locator('.lv-root').count());
await page.screenshot({ path: '_eye/liqdbg.png' });
await b.close();
