/* Prove the alert drag end-to-end: place one, grab it, carry it, release, read the store. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter(d => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1])))
    for (const sub of readdirSync(join(root, d)))
      if (sub.startsWith('chrome-')) { const e = join(root, d, sub, 'chrome.exe'); if (existsSync(e)) return e; }
  throw new Error('no chromium');
}
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();

// place an alert via the chart's own right-click menu at a known canvas point
const cv = frame.locator('canvas').first();
const box = await cv.boundingBox();
const px = box.x + 700, py = box.y + 400;
await page.mouse.click(px, py, { button: 'right' });
await page.waitForTimeout(400);
const add = frame.locator('.ctx-item', { hasText: 'Add alert' }).first();
if (!(await add.count())) { console.log('no Add alert item'); process.exit(1); }
await add.click();
await page.waitForTimeout(500);
// the dialog opens prefilled; confirm it
const create = frame.locator('.btn.primary, button', { hasText: /Create|Save/ }).first();
if (await create.count()) await create.click();
await page.waitForTimeout(500);

const readAlert = () => frame.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('orderflow.alerts.'));
  const v = JSON.parse(localStorage.getItem(k) || '[]');
  return v[0] ? { price: v[0].price, armed: v[0].armed, key: k } : null;
});
const before = await readAlert();
console.log('placed:', JSON.stringify(before));
if (!before) process.exit(1);

// grab the line at its y and carry it 150px up
const yLine = await frame.evaluate((price) => window.__alertY ?? null, before.price).catch(() => null);
// we don't have a debug hook; the line sits at the click y (alert placed at that price)
await page.mouse.move(px - 200, py);
await page.waitForTimeout(200);
const cursor = await frame.evaluate(() => document.querySelector('canvas').style.cursor);
console.log('hover cursor:', cursor);
await page.mouse.down();
await page.mouse.move(px - 200, py - 150, { steps: 12 });
await page.waitForTimeout(200);
await page.mouse.up();
await page.waitForTimeout(400);
const after = await readAlert();
console.log('after drag:', JSON.stringify(after));
console.log('moved:', before.price !== after.price ? 'YES' : 'NO', '| re-armed:', after.armed);
// screenshot the region with the tag
const S = String.raw`C:\Users\elias\AppData\Local\Temp\claude\C--Users-elias\9acabe1f-25bf-4117-a0d2-101fd4c5c0db\scratchpad`;
await page.screenshot({ path: join(S, 'alertdrag.png'), clip: { x: box.x + box.width - 1200, y: py - 320, width: 1200, height: 420 } });
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
