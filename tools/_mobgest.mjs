/* WHAT A THUMB ACTUALLY GETS. Drives the real gestures on the phone chart and reports what
   changed, how long the frames took, and whether the page itself moved. */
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

const vp = () => page.evaluate(() => {
  const s = globalThis.__mobState?.() || {};
  return s;
});
const probe = () => page.evaluate(() => ({
  scrollY: window.scrollY,
  scrollX: window.scrollX,
  docScrollW: document.documentElement.scrollWidth,
  vw: window.innerWidth,
  visual: window.visualViewport ? { scale: +window.visualViewport.scale.toFixed(3), ox: Math.round(window.visualViewport.offsetLeft), oy: Math.round(window.visualViewport.offsetTop) } : null,
}));
// frame timing while a gesture runs
await page.evaluate(() => {
  globalThis.__frames = [];
  let last = performance.now();
  const tick = (t) => { globalThis.__frames.push(t - last); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});

const box = await page.locator('#chart').boundingBox();
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;

console.log('before', JSON.stringify(await probe()));

// A HORIZONTAL PAN, the way a thumb does it: down, twelve moves, up.
await page.evaluate(() => { globalThis.__frames.length = 0; });
await page.touchscreen.tap(cx, cy).catch(() => {});
await page.waitForTimeout(300);
const t0 = Date.now();
await page.mouse.move(cx + 120, cy);
await page.mouse.down();
for (let i = 1; i <= 14; i++) await page.mouse.move(cx + 120 - i * 16, cy + (i % 3) - 1);
await page.mouse.up();
console.log('pan took', Date.now() - t0, 'ms');
await page.waitForTimeout(900);
const frames = await page.evaluate(() => globalThis.__frames.slice(-90));
const sorted = [...frames].sort((a, b) => a - b);
const p50 = sorted[Math.floor(sorted.length * 0.5)] || 0;
const p95 = sorted[Math.floor(sorted.length * 0.95)] || 0;
console.log(`frames n=${frames.length} p50=${p50.toFixed(1)}ms p95=${p95.toFixed(1)}ms worst=${Math.max(...frames).toFixed(1)}ms`);
console.log('after pan', JSON.stringify(await probe()));

// A DOUBLE TAP - does the page zoom?
await page.touchscreen.tap(cx, cy);
await page.waitForTimeout(60);
await page.touchscreen.tap(cx, cy);
await page.waitForTimeout(700);
console.log('after double tap', JSON.stringify(await probe()));

// A VERTICAL DRAG at the very bottom of the stage - does the page rubber-band?
await page.mouse.move(cx, box.y + box.height - 12);
await page.mouse.down();
for (let i = 1; i <= 10; i++) await page.mouse.move(cx, box.y + box.height - 12 - i * 20);
await page.mouse.up();
await page.waitForTimeout(500);
console.log('after vertical drag', JSON.stringify(await probe()));

await page.screenshot({ path: '_mob/gesture.png' });
console.log('ERRORS:', errs.slice(0, 6).join(' | ') || 'none');
await b.close();
