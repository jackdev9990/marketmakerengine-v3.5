/* Hold the anchored VWAP's anchor and drag it: the crosshair and both axis coordinates must
   follow the hand. node tools/_avwapdrag.mjs <out> <tag> [base] */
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
const TAG = process.argv[3] || 'drag';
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
await frame.locator('canvas').first().click({ position: { x: 900, y: 700 } });
await page.keyboard.press('w');
await page.waitForTimeout(250);
await page.mouse.click(400, 560);
await page.waitForTimeout(900);
const anchor = await page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('orderflow.drawings.'));
  return JSON.parse(localStorage.getItem(k))[0].points[0];
});
console.log('anchor', anchor);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

/* Grab the anchor handle. It sits on the line's first point, which is the anchor bar's own
   value - so find it by hovering along the column until the pointer turns into a move cursor. */
let grabbed = null;
for (let y = 300; y < 800 && !grabbed; y += 2) {
  await page.mouse.move(400, y);
  const cur = await frame.locator('#chart').evaluate((n) => n.style.cursor);
  if (cur === 'move') grabbed = { x: 400, y };
}
console.log('grab at', grabbed);
if (grabbed) {
  await page.mouse.move(grabbed.x, grabbed.y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(grabbed.x + i * 22, grabbed.y - i * 6);
  await page.waitForTimeout(500);
  writeFileSync(join(OUT, `${TAG}-mid.png`), await page.screenshot());
  writeFileSync(join(OUT, `${TAG}-mid-time.png`), await page.screenshot({ clip: { x: 600, y: 950, width: 1080, height: 100 } }));
  await page.mouse.up();
  await page.waitForTimeout(400);
  writeFileSync(join(OUT, `${TAG}-after.png`), await page.screenshot());
}
console.log('errors', errs.slice(0, 5));
await browser.close();
