/* The fixed-range volume profile on a phone: arm it from the menu, then drag a range with one
   finger. It is the one tool here that is a DRAG rather than a tap, and a drag on the chart is
   already spoken for by panning. */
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
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(500);
await page.locator('.msheet-row', { hasText: 'Fixed range' }).click();
await page.waitForTimeout(900);
console.log('armed?', await page.evaluate(() => document.body.className));
await page.screenshot({ path: '_eye/frvp-armed.png' });
await page.evaluate(async () => {
  const cv = document.getElementById('chart');
  const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, buttons: t === 'pointerup' ? 0 : 1 }));
  ev('pointerdown', 90, 400);
  for (let i = 1; i <= 12; i++) { ev('pointermove', 90 + i * 16, 400); await new Promise((r) => setTimeout(r, 25)); }
  ev('pointerup', 282, 400);
});
await page.waitForTimeout(1400);
await page.screenshot({ path: '_eye/frvp-drawn.png' });
console.log('drawings', await page.evaluate(() => {
  try { return JSON.parse(localStorage.getItem('orderflow.keepDrawing.v1') || 'null') ? 'stored' : 'none'; } catch { return 'n/a'; }
}));
console.log('ERRORS:', errs.slice(0, 4).join(' | ') || 'none');
await b.close();
