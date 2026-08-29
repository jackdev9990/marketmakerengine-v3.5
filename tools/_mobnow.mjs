/* The Now chip: absent while following, present once the view has left the live edge, and it
   actually brings the chart back. */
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
await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2000);
const vis = () => page.locator('.mb-now').isVisible();
console.log('at the live edge, chip shown?', await vis());
await page.evaluate(async () => {
  const cv = document.getElementById('chart');
  const ev = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1 }));
  ev('pointerdown', 300, 420);
  for (let i = 1; i <= 10; i++) { ev('pointermove', 300 + i * 12, 420); await new Promise((r) => setTimeout(r, 20)); }
  ev('pointerup', 420, 420);
});
await page.waitForTimeout(1200);
console.log('after panning back in time, chip shown?', await vis());
await page.screenshot({ path: '_mob/now-chip.png' });
await page.locator('.mb-now').click();
await page.waitForTimeout(1600);
console.log('after pressing it, chip shown?', await vis());
console.log('ERRORS:', errs.slice(0, 4).join(' | ') || 'none');
await b.close();
