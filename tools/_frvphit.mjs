/* Does a click on the histogram actually select the profile - and does a click on the bare chart
   beside it leave it alone? The hit test changed; a gate proves the geometry, this proves the hand. */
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
await page.mouse.move(box.x + box.width * 0.30, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.70, y, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(1200);

const diag = () => frame.evaluate(() => window.__frvpDiag || null);
const d0 = await diag();
console.log('histogram at x', Math.round(d0.x0), '..', Math.round(d0.x0 + d0.maxW), ' rows', d0.rows);

const selected = () => frame.evaluate(() => !!document.querySelector('.draw-bar, .drawing-bar, [class*="drawbar"]'));

/* 1. a click INSIDE the histogram must select */
await page.mouse.click(box.x + d0.x0 + d0.maxW * 0.5, box.y + (d0.by0 !== undefined ? 0 : 0) + box.height * 0.45);
await page.waitForTimeout(600);
const onBar = await frame.evaluate(() => (window.__frvpDiag || {}).selected === true);
console.log('click on the histogram selects:', onBar);

/* 2. Escape, then a click well past the far edge must NOT select */
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.mouse.click(box.x + d0.x0 + d0.maxW + 140, box.y + box.height * 0.45);
await page.waitForTimeout(600);
const offBar = await frame.evaluate(() => (window.__frvpDiag || {}).selected === true);
console.log('click 140px past the histogram selects:', offBar, offBar ? ' <-- WRONG' : ' (correct)');
await browser.close();
