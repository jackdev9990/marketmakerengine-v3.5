/* 21z.16: the "go to 2028" probe. Four routes into the future, driven on the real page:
 *   1. drag pan          (pointer down, sweep left)
 *   2. wheel pan         (shift+wheel - the shift+deltaY branch)
 *   3. horizontal wheel  (deltaX - trackpad/tilt)
 *   4. the date jump     (#dateInput set to a 2028 date + change - the new future route)
 * Each reports how far past the last candle the viewport reached. A wall shows up as a route
 * whose overshoot stays 0. Usage: node tools/_future21z16.mjs [origin] (default prod).
 */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const ORIGIN = process.argv[2] || 'https://liquiditycharts.xyz';
const OUT = process.env.OUT || '_mrk/future21z16.png';

const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(ORIGIN + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);

const cvBox = await page.evaluate(() => {
  const cvs = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height);
  const cv = cvs[0];
  const r = cv.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});

const vp0 = await page.evaluate(() => window.__vp());
const overshoot = (vp) => Math.round((vp.right ?? vp.total - 1) - (vp.total - 1));

// 1. drag pan into the future: press mid-chart, sweep left two screens
const cx = cvBox.x + cvBox.w * 0.6, cy = cvBox.y + cvBox.h * 0.5;
await page.mouse.move(cx, cy);
await page.mouse.down();
for (let i = 0; i < 24; i++) { await page.mouse.move(cx - (i + 1) * 45, cy, { steps: 2 }); await page.waitForTimeout(16); }
await page.mouse.up();
await page.waitForTimeout(400);
const drag = await page.evaluate(() => window.__vp());

// 2. shift+wheel pan: a synthetic wheel WITH the modifier, exactly what the handler reads
await page.evaluate(() => {
  const cvs = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height);
  const r = cvs[0].getBoundingClientRect();
  for (let i = 0; i < 6; i++) {
    cvs[0].dispatchEvent(new WheelEvent('wheel', { deltaY: 120, shiftKey: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true }));
  }
});
const shift = await page.evaluate(() => window.__vp());
await page.evaluate(() => {
  const cvs = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height);
  const r = cvs[0].getBoundingClientRect();
  cvs[0].dispatchEvent(new WheelEvent('wheel', { deltaX: -600, deltaY: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true }));
});
const deltaX = await page.evaluate(() => window.__vp());

// 4. THE DATE JUMP: 2028-06-15 through the very control the period menu drives
const jump = await page.evaluate(() => {
  const d = document.querySelector('#dateInput');
  d.value = '2028-06-15';
  d.dispatchEvent(new Event('change', { bubbles: true }));
  return { vp: window.__vp(), trace: window.__vpTrace || null };
});
await page.waitForTimeout(500);
const jumpAfter = await page.evaluate(() => window.__vp());
await page.screenshot({ path: OUT });

const rows = { drag, shift, deltaX, jumpAfter };
const screen = (vp) => overshoot(vp) / Math.max(1, vp.count);   // overshoot in screens
const failed = Object.entries(rows).some(([, vp]) => screen(vp) <= 0.05);
console.log(JSON.stringify({
  origin: ORIGIN, start: vp0, rows,
  overshoot: {
    drag: overshoot(drag), shiftWheel: overshoot(shift), deltaX: overshoot(deltaX),
    dateJump: overshoot(jumpAfter),
  },
  screens: Object.fromEntries(Object.entries(rows).map(([k, vp]) => [k, +screen(vp).toFixed(2)])),
  traceWhy: jump.trace && jump.trace.why,
  errs,
}, null, 1));
console.log(failed && !errs.length ? 'RESULT: a route failed to leave the last candle' : 'RESULT: every route reaches the future');
await browser.close();
