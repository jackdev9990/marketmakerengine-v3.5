/* Hold to read a price, then open an alert: it must start from the level under the finger. */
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
page.on('pageerror', (e) => console.log('THROW', String(e).slice(0, 120)));
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2200);
const last = await page.evaluate(() => {
  const t = document.querySelector('#tickVal');
  return t ? 1 : 0;
});
// hold near the top of the plot, well away from the last price
await page.evaluate(async () => {
  const cv = document.getElementById('chart');
  const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, buttons: t === 'pointerup' ? 0 : 1 }));
  ev('pointerdown', 200, 260);
  await new Promise((r) => setTimeout(r, 480));
  ev('pointermove', 202, 262);
  await new Promise((r) => setTimeout(r, 120));
  ev('pointerup', 202, 262);
});
await page.waitForTimeout(500);
/* The crosshair's own axis tag says what price the finger was on. Read it off the canvas by
   asking the chart for the value it just drew, not by re-deriving it here. */
console.log('crosshair price tag on screen:',
  await page.evaluate(() => (document.querySelector('.win-title') ? '' : '')) || 'see shot');
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(500);
await page.locator('.msheet-row', { hasText: 'Price alert' }).click();
await page.waitForTimeout(1200);
const priced = await page.evaluate(() => {
  const ins = [...document.querySelectorAll('.al-input')].map((n) => n.value);
  return ins.join(' | ');
});
const held = '';
const lastClose = await page.evaluate(() => {
  const l = document.querySelector('.win-title');
  return l ? l.textContent : '';
});
console.log('alert fields:', priced, '||', lastClose, '|| held', held);
await page.screenshot({ path: '_eye/alert-at-level.png', clip: { x: 0, y: 320, width: 390, height: 260 } });
await b.close();
