/* Inject an anchored VWAP with bands on and shoot it. node tools/_avwapbands.mjs <outDir> <tag> */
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
const TAG = process.argv[3] || 'bands';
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
const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();
await frame.locator('canvas').first().click({ position: { x: 900, y: 900 } });
await page.keyboard.press('w');
await page.waitForTimeout(250);
await page.mouse.click(360, 620);
await page.waitForTimeout(900);
// turn every band on, keep default colours
const key = await page.evaluate((pct) => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('orderflow.drawings.'));
  const items = JSON.parse(localStorage.getItem(k));
  const bands = {};
  for (let n = 1; n <= 3; n++) for (const s of ['l', 'u']) bands[s + n] = { on: true };
  items[0].bands = bands;
  items[0].bandFill = true;
  if (pct) { items[0].bandMode = 'Percentage'; items[0].bandMult = [0.15, 0.3, 0.5]; }
  localStorage.setItem(k, JSON.stringify(items));
  return k;
}, !!process.env.PCT);
console.log('key', key);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
writeFileSync(join(OUT, `${TAG}-full.png`), await page.screenshot());
writeFileSync(join(OUT, `${TAG}-crop.png`), await page.screenshot({ clip: { x: 300, y: 200, width: 900, height: 560 } }));
console.log('errors', errs.slice(0, 5));
await browser.close();
