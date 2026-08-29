/* The tick control, end to end: the stepper steps the ladder, the value opens it, a pick lands. */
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
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const val = () => page.locator('#tickVal').inputValue();
const height = () => page.evaluate(() => {
  const h = document.body.getBoundingClientRect().height;
  const stage = document.querySelector('.stage').getBoundingClientRect().height;
  return { body: Math.round(h), stage: Math.round(stage) };
});
console.log('tick at boot', await val(), JSON.stringify(await height()));
await page.locator('#tickDown').click(); await page.waitForTimeout(1200);
console.log('after minus ', await val());
await page.locator('#tickDown').click(); await page.waitForTimeout(1200);
console.log('after minus ', await val());
await page.locator('#tickUp').click(); await page.waitForTimeout(1200);
console.log('after plus  ', await val());
// the value opens the ladder; the keypad must NOT appear (no layout change)
await page.locator('#tickVal').click(); await page.waitForTimeout(700);
console.log('sheet open  ', await page.locator('.msheet-title').textContent(), JSON.stringify(await height()));
await page.locator('.msheet-row', { hasText: 'x20' }).first().click();
await page.waitForTimeout(1800);
console.log('after pick  ', await val(), JSON.stringify(await height()));
await page.screenshot({ path: '_mob/tick-after.png' });
console.log('ERRORS:', errs.slice(0, 6).join(' | ') || 'none');
await b.close();
