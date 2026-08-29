/* A phone has no right-click, so the object tree is its only route to a drawing's settings.
   Draw something, then check it can be reached and edited. Also: does full screen work. */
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
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 140)); });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2000);

/* Draw a trend line with two taps of the rail's line tool. */
await page.locator('.mobilebar [data-act="draw"]').click();
await page.waitForTimeout(500);
const tools = await page.locator('.rail button').count();
console.log('rail buttons', tools);
await page.locator('.rail button').nth(2).click();   // the trend line
await page.waitForTimeout(400);
await page.evaluate(async () => {
  const cv = document.getElementById('chart');
  const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, buttons: t === 'pointerup' ? 0 : 1 }));
  ev('pointerdown', 120, 400); await new Promise((r) => setTimeout(r, 60));
  for (let i = 1; i <= 8; i++) { ev('pointermove', 120 + i * 20, 400 + i * 10); await new Promise((r) => setTimeout(r, 25)); }
  ev('pointerup', 280, 480);
});
await page.waitForTimeout(900);
await page.screenshot({ path: '_mob/obj-drawn.png' });

await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(500);
await page.locator('.msheet-row', { hasText: 'Object tree' }).click();
await page.waitForTimeout(1200);
console.log('object tree rows', await page.locator('.ot-row').count());
await page.screenshot({ path: '_mob/obj-tree.png', clip: { x: 0, y: 190, width: 390, height: 260 } });
console.log('footer', await page.evaluate(() => { const f = document.querySelector('.ot-foot, .objpanel .btn'); if (!f) return 'absent'; const b = f.getBoundingClientRect(); return `${Math.round(b.y)}..${Math.round(b.bottom)} of ${innerHeight}`; }));
console.log('ERRORS:', errs.slice(0, 4).join(' | ') || 'none');
await b.close();
