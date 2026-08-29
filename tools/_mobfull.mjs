/* The thumb bar's last two verbs: undo and full screen. */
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
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 110)); });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2200);
await page.locator('.mobilebar [data-act="full"]').click();
await page.waitForTimeout(1200);
console.log('after full:', await page.evaluate(() => ({
  fs: !!document.fullscreenElement,
  bodyClass: document.body.className,
  bar: getComputedStyle(document.querySelector('header.bar')).display,
  tabs: getComputedStyle(document.querySelector('#mtabs')).display,
  thumb: getComputedStyle(document.querySelector('.mobilebar')).display,
})));
await page.screenshot({ path: '_eye/fullscreen.png' });
await page.locator('.mobilebar [data-act="undo"]').click().catch((e) => errs.push('undo click ' + String(e).split('\n')[0]));
await page.waitForTimeout(600);
console.log('ERRORS:', errs.slice(0, 4).join(' | ') || 'none');
await b.close();
