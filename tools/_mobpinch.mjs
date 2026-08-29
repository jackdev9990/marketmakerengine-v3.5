/* Prove the ladder's touch gestures: a drag walks price, a pinch changes the row height. */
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
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
await page.locator('.mobilebar button[data-act="more"]').click();
await page.waitForTimeout(400);
await page.locator('.msheet-row', { hasText: 'Order book' }).first().click();
await page.waitForTimeout(4000);
const rh = () => page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return raw?.domWin?.rowHeight ?? '(default)';
});
console.log('rowHeight before', await rh());
// a two-finger spread over the ladder
await page.evaluate(() => {
  const cv = document.querySelector('.ladder-cv');
  const r = cv.getBoundingClientRect();
  const mk = (id, x, y) => new Touch({ identifier: id, target: cv, clientX: x, clientY: y });
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const fire = (type, pts) => cv.dispatchEvent(new TouchEvent(type, {
    bubbles: true, cancelable: true,
    touches: pts, targetTouches: pts, changedTouches: pts,
  }));
  fire('touchstart', [mk(1, cx - 40, cy), mk(2, cx + 40, cy)]);
  fire('touchmove', [mk(1, cx - 100, cy), mk(2, cx + 100, cy)]);
  fire('touchend', []);
});
await page.waitForTimeout(600);
console.log('rowHeight after spread', await rh());
await page.evaluate(() => {
  const cv = document.querySelector('.ladder-cv');
  const r = cv.getBoundingClientRect();
  const mk = (id, x, y) => new Touch({ identifier: id, target: cv, clientX: x, clientY: y });
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const fire = (type, pts) => cv.dispatchEvent(new TouchEvent(type, {
    bubbles: true, cancelable: true, touches: pts, targetTouches: pts, changedTouches: pts,
  }));
  fire('touchstart', [mk(1, cx - 120, cy), mk(2, cx + 120, cy)]);
  fire('touchmove', [mk(1, cx - 30, cy), mk(2, cx + 30, cy)]);
  fire('touchend', []);
});
await page.waitForTimeout(600);
console.log('rowHeight after squeeze', await rh());
await page.screenshot({ path: '_mob/book-pinch.png' });
await b.close();
