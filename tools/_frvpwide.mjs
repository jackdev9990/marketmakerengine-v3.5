/* THE LONG RANGE, which is what a fixed-range profile is normally dragged over. Zooms the chart
   out first, then drags most of the plot, and reports the grid it chose beside the picture. */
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
const OUT = process.argv[2] ?? '_frvp/wide.png';
const ZOOMS = Number(process.argv[3] ?? 14);
const b = await chromium.launch({ executablePath: findChromium() });
const page = await b.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto((process.env.FRVP_ORIGIN || 'http://localhost:8080') + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready') && document.getElementById('chart'), null, { timeout: 60_000 });
await page.waitForTimeout(3000);
const box = await page.locator('#chart').boundingBox();
await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
for (let i = 0; i < ZOOMS; i++) { await page.keyboard.press('x'); await page.waitForTimeout(60); }
await page.waitForTimeout(1500);
await page.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const y = box.y + box.height * 0.45;
await page.mouse.move(box.x + box.width * 0.12, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.82, y, { steps: 16 });
await page.mouse.up();
await page.mouse.move(box.x + box.width * 0.05, box.y + 8);
await page.waitForTimeout(1600);
await page.screenshot({ path: OUT, clip: box });
const d = await page.evaluate(() => window.__frvpDiag || {});
console.log(`bars ${d.bars}  tick ${d.tick}  span ${(d.hi - d.lo)}  step ${d.step}  rows ${d.rows}  width ${Math.round(d.maxW)}px`);
console.log(errs.length ? errs.slice(0, 3).join('\n') : 'no errors');
await b.close();
