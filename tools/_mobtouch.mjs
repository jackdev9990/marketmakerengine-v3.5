/* THE CHART'S OWN GESTURES, driven as real touches rather than as a mouse.
   Pan should move the window, pinch should change how many bars are on screen, and a HOLD should
   raise the crosshair rather than pan. */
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
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2000);

/* Real pointer events of type touch - the chart listens on pointerdown/move/up. */
const touchDrag = async (x0, y0, steps) => {
  await page.evaluate(async ([x0, y0, steps]) => {
    const cv = document.getElementById('chart');
    const ev = (type, x, y, id = 1) => cv.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch',
      clientX: x, clientY: y, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1,
    }));
    ev('pointerdown', x0, y0);
    for (const [dx, dy] of steps) {
      ev('pointermove', x0 + dx, y0 + dy);
      await new Promise((r) => setTimeout(r, 16));
    }
    ev('pointerup', x0 + steps[steps.length - 1][0], y0 + steps[steps.length - 1][1]);
  }, [x0, y0, steps]);
};
const shot = () => page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || '{}');
  return { count: globalThis.__vp?.count ?? null, tabs: raw.tabs?.length ?? 0 };
});

const before = await page.screenshot({ path: '_mob/touch-before.png' });
const steps = [];
for (let i = 1; i <= 12; i++) steps.push([-i * 14, 0]);
await touchDrag(280, 420, steps);
await page.waitForTimeout(900);
await page.screenshot({ path: '_mob/touch-pan.png' });
console.log('pan: pixels differ?', Buffer.compare(before, await page.screenshot()) !== 0);

/* A HOLD, then a drag: the crosshair should follow instead of the chart panning. */
await page.evaluate(async () => {
  const cv = document.getElementById('chart');
  const ev = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 2, pointerType: 'touch',
    clientX: x, clientY: y, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1,
  }));
  ev('pointerdown', 200, 420);
  await new Promise((r) => setTimeout(r, 500));   // past HOLD_MS = 320
  for (let i = 1; i <= 6; i++) { ev('pointermove', 200 + i * 8, 420 - i * 6); await new Promise((r) => setTimeout(r, 30)); }
});
await page.waitForTimeout(500);
await page.screenshot({ path: '_mob/touch-hold.png' });
console.log('hold-then-drag ran');
await page.evaluate(() => document.getElementById('chart').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2, pointerType: 'touch', clientX: 248, clientY: 384 })));
await page.waitForTimeout(400);

/* PINCH: two fingers apart, then together. */
const pinch = async (from, to) => page.evaluate(async ([from, to]) => {
  const cv = document.getElementById('chart');
  const ev = (type, id, x, y) => cv.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch',
    clientX: x, clientY: y, isPrimary: id === 10, buttons: type === 'pointerup' ? 0 : 1,
  }));
  const cx = 195; const cy = 430;
  ev('pointerdown', 10, cx - from, cy);
  ev('pointerdown', 11, cx + from, cy);
  for (let i = 1; i <= 10; i++) {
    const d = from + ((to - from) * i) / 10;
    ev('pointermove', 10, cx - d, cy);
    ev('pointermove', 11, cx + d, cy);
    await new Promise((r) => setTimeout(r, 25));
  }
  ev('pointerup', 10, cx - to, cy);
  ev('pointerup', 11, cx + to, cy);
}, [from, to]);
const shotA = await page.screenshot();
await pinch(50, 150);
await page.waitForTimeout(900);
const shotB = await page.screenshot({ path: '_mob/touch-pinch.png' });
console.log('pinch changed the view?', Buffer.compare(shotA, shotB) !== 0);
console.log('ERRORS:', errs.slice(0, 5).join(' | ') || 'none');
await b.close();
