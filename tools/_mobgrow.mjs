/* The phone's window is smaller, so the growing has to work. Pan to the old edge and check more
   history arrives and the view does not jump. */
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
let fetches = 0;
page.on('request', (r) => { if (r.url().includes('/api/bars') && r.url().includes('tf=15')) fetches++; });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2000);
const bars = () => page.evaluate(() => globalThis.__barsN ?? null);
console.log('window fetches at boot:', fetches);
/* Drag right, hard, several times - that walks back through history. */
/* Long gestures: 700 bars at nine points each is 6,300 points of travel, so a handful of
   flicks does not get near the old edge and proves nothing. */
for (let round = 1; round <= 8; round++) {
  await page.evaluate(async () => {
    const cv = document.getElementById('chart');
    const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, buttons: t === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', 40, 420);
    /* One long drag: down at the left, out to the right edge, repeated within the gesture by
       lifting and re-planting, which is what a thumb does when it runs out of screen. */
    for (let sweep = 0; sweep < 6; sweep++) {
      for (let i = 1; i <= 18; i++) { ev('pointermove', 40 + i * 18, 420); await new Promise((r) => setTimeout(r, 6)); }
      ev('pointerup', 364, 420);
      ev('pointerdown', 40, 420);
    }
    ev('pointerup', 364, 420);
  });
  await page.waitForTimeout(1600);
}
await page.waitForTimeout(2500);
console.log('window fetches after the pan back:', fetches, '(more than one means the window grew)');
console.log('oldest bar on screen is the oldest loaded?', await page.evaluate(() => {
  const t = globalThis.__vpTrace; return t ? JSON.stringify(t) : 'n/a';
}));
await page.screenshot({ path: '_eye/grow.png' });
console.log('ERRORS:', errs.slice(0, 3).join(' | ') || 'none');
await b.close();
