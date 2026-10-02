/* THE TV-PARITY PROBE: draw a box-bounded profile, work it the way a hand does, and read back
 * what the painter actually did. 2026-10-02, the one-to-one pass.
 *
 *   1. draw diagonally (corner to corner, the reference's gesture)
 *   2. drag the bottom-right CORNER: time AND price must both follow
 *   3. drag the histogram BODY: the whole box travels
 *   4. read __frvpDiag after each step - box bounds, row count, handle chrome
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('iframe', { timeout: 30_000 });
const fh = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const d = f.contentDocument;
    if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frame = await (await fh.asElement().contentFrame());
await page.waitForTimeout(3000);

const box = await frame.locator('#chart').boundingBox();
const diag = () => frame.evaluate(() => JSON.stringify(window.__frvpDiag || null));

// 1. draw diagonally
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const x0 = box.x + box.width * 0.35;
const y0 = box.y + box.height * 0.28;
const x1 = box.x + box.width * 0.62;
const y1 = box.y + box.height * 0.60;
await page.mouse.move(x0, y0);
await page.mouse.down();
await page.mouse.move(x1, y1, { steps: 10 });
await page.mouse.up();
await page.mouse.move(box.x + 60, box.y + 30);
await page.waitForTimeout(900);
const d0 = JSON.parse(await diag());
console.log('drawn  :', JSON.stringify({ box: d0.box, step: d0.step, rows: d0.rows, selected: d0.selected }));

// 2. drag the bottom-right CORNER (handle sits at the second anchor) down and left
const grip = await frame.evaluate(() => {
  const dd = window.__frvpDiag;
  return { x: dd.vx1, y: dd.y1 };
});
await page.mouse.move(grip.x, grip.y);
await page.mouse.down();
await page.mouse.move(grip.x - 120, grip.y + 90, { steps: 8 });
await page.mouse.up();
await page.mouse.move(box.x + 60, box.y + 30);
await page.waitForTimeout(700);
const d1 = JSON.parse(await diag());
console.log('corner :', JSON.stringify({
  vx1: d1.vx1, box: d1.box,
  movedTime: Math.abs(d1.vx1 - d0.vx1) > 40, movedPrice: d1.box && d0.box && d1.box[1] !== d0.box[1],
}));

// 3. drag the histogram BODY by its middle
const mid = await frame.evaluate(() => {
  const dd = window.__frvpDiag;
  return { x: dd.x0 + (dd.vx1 - dd.x0) * 0.12, y: (dd.y0 + dd.y1) / 2 };
});
await page.mouse.move(mid.x, mid.y);
await page.mouse.down();
await page.mouse.move(mid.x + 130, mid.y - 40, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(700);
const d2 = JSON.parse(await diag());
console.log('body   :', JSON.stringify({
  vx0: d2.vx0, box: d2.box,
  moved: Math.abs(d2.vx0 - d1.vx0) > 40,
}));

await page.screenshot({ path: '_shots/tv-interact.png' });
console.log(errors.length ? `PAGE ERRORS: ${errors.slice(0, 5).join(' | ')}` : 'no page errors');
await browser.close();
