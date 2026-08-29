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
const ctx = await b.newContext({
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  screen: { width: 390, height: 844 },
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
console.log('data-mobile?', await page.evaluate(() => document.documentElement.hasAttribute('data-mobile')));
console.log(await page.evaluate(() => {
  const r = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)} @${Math.round(b.y)}`; };
  return { mtabs: r('#mtabs'), bar: r('header.bar'), stage: r('.stage'), mobilebar: r('.mobilebar'), scrollW: document.documentElement.scrollWidth };
}));
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(700);
await page.screenshot({ path: '_mob/landscape-sheet.png' });
await page.mouse.click(200, 200); await page.waitForTimeout(500);
await page.screenshot({ path: '_mob/landscape.png' });
console.log('ERRORS:', errs.slice(0, 4).join(' | ') || 'none');
await b.close();
