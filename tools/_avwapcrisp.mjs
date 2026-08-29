/* A 1:1 pixel look at the anchored VWAP where it crosses busy cells.
   node tools/_avwapcrisp.mjs <out> <tag> [base] */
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
const TAG = process.argv[3] || 'crisp';
const BASE = process.argv[4] || 'http://localhost:8080';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1000);
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('orderflow.drawings.')) localStorage.removeItem(k); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();
await frame.locator('canvas').first().click({ position: { x: 900, y: 700 } });
await page.keyboard.press('w');
await page.waitForTimeout(250);
await page.mouse.click(360, 520);
await page.waitForTimeout(900);
await page.keyboard.press('Escape');
await page.mouse.move(1500, 980);
await page.waitForTimeout(900);
// TRUE 1:1 pixels - no device scaling, no resampling
writeFileSync(join(OUT, `${TAG}-1x.png`), await page.screenshot({ clip: { x: 330, y: 380, width: 640, height: 260 } }));
writeFileSync(join(OUT, `${TAG}-1x-right.png`), await page.screenshot({ clip: { x: 1180, y: 380, width: 500, height: 220 } }));
writeFileSync(join(OUT, `${TAG}-full.png`), await page.screenshot());
console.log('errors', errs.slice(0, 4));
await browser.close();
