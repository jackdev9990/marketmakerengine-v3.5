/* Drive the phone view bar: open two views, switch between them, close one. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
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
const OUT = '_mob';
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
const tabs = async (tag) => {
  const t = await page.evaluate(() => [...document.querySelectorAll('.mtab')]
    .map((n) => (n.className.includes('on') ? '[' : '') + n.textContent.trim() + (n.className.includes('on') ? ']' : '')));
  console.log(tag.padEnd(18), t.join(' | '));
};
await tabs('boot');
const add = async (label) => {
  await page.locator('.mtabs-add').click();
  await page.waitForTimeout(400);
  await page.locator('.msheet-row', { hasText: label }).first().click();
  await page.waitForTimeout(2500);
};
await add('Liquidations');
await tabs('after liqs');
await page.screenshot({ path: join(OUT, 'tabs-liqs.png') });
await add('News');
await tabs('after news');
// switch back to the chart
await page.locator('.mtab').first().click();
await page.waitForTimeout(2500);
await tabs('back to chart');
await page.screenshot({ path: join(OUT, 'tabs-chart.png') });
// switch to liquidations by tapping its tab
await page.locator('.mtab').nth(1).click();
await page.waitForTimeout(2500);
await tabs('tap liqs');
await page.screenshot({ path: join(OUT, 'tabs-liqs2.png') });
// close the active tab
await page.locator('.mtab.on .mtab-x').click();
await page.waitForTimeout(2000);
await tabs('after close');
console.log('ERRORS:', errs.slice(0, 8).join(' | ') || 'none');
await b.close();
