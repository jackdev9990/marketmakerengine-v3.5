/* THE CURSOR HAS TO NAME THE GESTURE. Over a fixed-range profile's boundary the drag changes the
   range, so the pointer must say resize; over its histogram the drag carries the shape, so it
   must say move. Read back off the canvas's own computed style, not off the code that sets it. */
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
const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
const fh = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const d = f.contentDocument;
    if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frame = await fh.asElement().contentFrame();
await page.waitForTimeout(3500);
const box = await frame.locator('#chart').boundingBox();
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const y = box.y + box.height * 0.45;
const L = 0.32, R = 0.58;
await page.mouse.move(box.x + box.width * L, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * R, y, { steps: 12 });
await page.mouse.up();
await page.mouse.move(box.x + 20, box.y + 10);
await page.waitForTimeout(1000);

const cursorAt = async (px, py) => {
  await page.mouse.move(px, py);
  await page.waitForTimeout(280);
  return frame.evaluate(() => getComputedStyle(document.getElementById('chart')).cursor);
};
const d = await frame.evaluate(() => window.__frvpDiag || {});
const cases = [
  ['the left boundary ', box.x + box.width * L,          y,  'ew-resize'],
  ['the right boundary', box.x + box.width * R,          y,  'ew-resize'],
  ['the histogram     ', box.x + d.x0 + d.maxW * 0.5,    y,  'move'],
  ['bare chart        ', box.x + box.width * 0.85,       y,  null],
];
let bad = 0;
for (const [label, px, py, want] of cases) {
  const got = await cursorAt(px, py);
  const ok = want === null ? (got !== 'move' && got !== 'ew-resize') : got === want;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} -> ${got}${want ? '  (wanted ' + want + ')' : '  (wanted: neither)'}`);
}
console.log(bad ? `${bad} cursor(s) misreport the gesture` : 'the cursor names the gesture everywhere');
await browser.close();
process.exit(bad ? 1 : 0);
