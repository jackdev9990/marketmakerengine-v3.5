/* Indicator PANES on a phone: add CVD and open interest, then look at what a pane's own chrome
   does with 390 points. */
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
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)); });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2200);
const add = async (name) => {
  await page.locator('.mobilebar [data-act="indicators"]').click();
  await page.waitForTimeout(900);
  await page.locator('.im-row', { hasText: name }).first().click();
  await page.waitForTimeout(900);
  await page.keyboard.press('Escape');
  await page.mouse.click(195, 24);
  await page.waitForTimeout(1400);
};
await add('Delta Bars');
await page.screenshot({ path: '_eye/pane-cvd.png' });
await add('Open Interest');
await page.waitForTimeout(2000);
await page.screenshot({ path: '_eye/pane-two.png' });
console.log('panes', await page.evaluate(() => {
  const g = globalThis.__toolGeom;
  return g ? { priceH: Math.round(g.priceH || 0) } : 'n/a';
}));
console.log('ERRORS:', errs.slice(0, 4).join(' | ') || 'none');
await b.close();
