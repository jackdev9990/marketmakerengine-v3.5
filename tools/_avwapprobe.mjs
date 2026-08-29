/* Anchored-VWAP visual probe: create one, verify it stored, shoot full + crops.
   node tools/_avwapprobe.mjs <outDir> [tag] */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) { const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  }
  throw new Error('no chromium');
}
const OUT = process.argv[2];
const TAG = process.argv[3] || 'a';
const BASE = process.argv[4] || 'http://localhost:8080';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1000);
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('orderflow.drawings.')) localStorage.removeItem(k); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
const shot = async (name, clip) => writeFileSync(join(OUT, `${TAG}-${name}.png`), await page.screenshot(clip ? { clip } : {}));

const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();
await frame.locator('canvas').first().click({ position: { x: 900, y: 900 } });
await page.waitForTimeout(300);
await page.keyboard.press('w');
await page.waitForTimeout(250);
await page.mouse.move(500, 620);
await page.waitForTimeout(300);
await shot('0-armed');                       // cursor armed, before the click
await page.mouse.click(500, 620);
await page.waitForTimeout(1200);
const stored = await page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('orderflow.drawings.'));
  return k ? localStorage.getItem(k) : null;
});
console.log('stored:', stored);
await shot('1-fresh');                        // just placed = selected
await page.mouse.move(1300, 900);             // pointer away from everything
await page.waitForTimeout(400);
await shot('2-selected');
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
await shot('3-idle');
await shot('3c-anchor', { x: 380, y: 380, width: 620, height: 400 });
await shot('3c-right', { x: 1180, y: 300, width: 500, height: 260 });
// hover the curve near the right side
await page.mouse.move(1300, 420);
await page.waitForTimeout(300);
for (let y = 380; y < 470; y += 3) { await page.mouse.move(1300, y); }
await page.waitForTimeout(400);
await shot('4-hover', { x: 1100, y: 330, width: 580, height: 220 });
console.log('errors', errs.slice(0, 6));
console.log('files', readdirSync(OUT));
await browser.close();
