/* Does the alert start from the price the finger was holding, or from the last trade? */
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
page.on('pageerror', (e) => console.log('THROW', String(e).slice(0, 130)));
await page.goto('http://localhost:8080/chart.html?static=25', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(3000);
const legendClose = () => page.evaluate(() => {
  /* The legend's own C figure, which is the last trade. */
  return globalThis.__lastClose ?? null;
});
/* Hold at two different heights. If the alert were prefilled from the last trade both would
   come back identical; if it takes the level under the finger they differ, and the higher hold
   gives the higher price. */
async function holdAt(y) {
  await page.evaluate(async (yy) => {
    const cv = document.getElementById('chart');
    const ev = (t, x, y2) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y2, isPrimary: true, buttons: t === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', 200, yy);
    await new Promise((r) => setTimeout(r, 460));
    for (let i = 0; i < 3; i++) { ev('pointermove', 200 + i, yy + i); await new Promise((r) => setTimeout(r, 40)); }
    ev('pointerup', 202, yy + 2);
  }, y);
  await page.waitForTimeout(500);
  await page.locator('.mobilebar [data-act="more"]').click();
  await page.waitForTimeout(450);
  await page.locator('.msheet-row', { hasText: 'Price alert' }).click();
  await page.waitForTimeout(1100);
  const v = await page.evaluate(() => [...document.querySelectorAll('.al-input')].map((n) => n.value)[1]);
  await page.locator('.al-foot .btn, .win-close').last().click().catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(600);
  return v;
}
const high = await holdAt(260);
const low = await holdAt(620);
console.log('hold high ->', high);
console.log('hold low  ->', low);
console.log(high !== low ? 'OK: the alert takes the level under the finger'
  : 'FAIL: both holds gave the same price - it is still using the last trade');
await b.close();
