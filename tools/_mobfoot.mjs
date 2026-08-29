/* THE PRODUCT: a footprint on a phone, at a tick where the numbers are drawn. */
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
for (const W of [390, 360]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: W, height: 844 } });
  const page = await ctx.newPage();
  await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(2200);
  /* Zoom in to a handful of bars, the way anybody reading a footprint does, then raise the tick
     until the chart stops saying it cannot print the numbers. */
  await page.evaluate(async () => {
    const cv = document.getElementById('chart');
    const ev = (t, id, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, isPrimary: id === 10, buttons: t === 'pointerup' ? 0 : 1 }));
    const cx = 180; const cy = 430;
    ev('pointerdown', 10, cx - 30, cy); ev('pointerdown', 11, cx + 30, cy);
    for (let i = 1; i <= 14; i++) { const d = 30 + i * 12; ev('pointermove', 10, cx - d, cy); ev('pointermove', 11, cx + d, cy); await new Promise((r) => setTimeout(r, 20)); }
    ev('pointerup', 10, cx - 200, cy); ev('pointerup', 11, cx + 200, cy);
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `_eye/foot-${W}.png` });
  console.log(W, 'tick', await page.locator('#tickVal').inputValue());
  await ctx.close();
}
await b.close();
