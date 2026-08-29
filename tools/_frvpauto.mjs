/* Does the Automatic layout actually reach the chart, and does the field it does not read LOOK
   like a field that is not read? Both answered off the live DOM rather than off the source. */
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
/* A fresh frame after every reload: the panel iframe is replaced, so a handle kept across one
   is detached and every call on it throws. */
const chartFrame = async () => {
  const h = await page.waitForFunction(() => {
    for (const f of document.querySelectorAll('iframe')) {
      const d = f.contentDocument;
      if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
    }
    return null;
  }, null, { timeout: 60_000 });
  return h.asElement().contentFrame();
};
let frame = await chartFrame();
await page.waitForTimeout(3500);

const rows = [];
for (const [a, b] of [[0.46, 0.52], [0.14, 0.90]]) {
  const box = await frame.locator('#chart').boundingBox();
  await frame.evaluate(() => document.getElementById('frvpBtn').click());
  await page.waitForTimeout(250);
  const y = box.y + box.height * 0.45;
  await page.mouse.move(box.x + box.width * a, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * b, y, { steps: 14 });
  await page.mouse.up();
  await page.mouse.move(box.x + 20, box.y + 10);
  await page.waitForTimeout(1100);
  const d = await frame.evaluate(() => window.__frvpDiag || {});
  rows.push({ bars: d.bars, rows: d.rows, step: d.step });
  await frame.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('orderflow.drawings.')) localStorage.setItem(k, '[]');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  frame = await chartFrame();
  await page.waitForTimeout(3000);
}
console.log('short range:', JSON.stringify(rows[0]));
console.log('long  range:', JSON.stringify(rows[1]));
console.log('the row count follows the range:',
  rows[1].bars > rows[0].bars && rows[1].rows > rows[0].rows ? 'yes' : 'NO  <-- broken');

/* ...and the Row Size field, which Automatic does not read. */
const b2 = await frame.locator('#chart').boundingBox();
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const yy = b2.y + b2.height * 0.45;
await page.mouse.move(b2.x + b2.width * 0.35, yy);
await page.mouse.down();
await page.mouse.move(b2.x + b2.width * 0.65, yy, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(900);
await page.mouse.dblclick(b2.x + b2.width * 0.38, yy + 40);
await page.waitForTimeout(1000);
const fld = await frame.evaluate(() => {
  const i = document.querySelector('.dd-page input.dd-visnum');
  if (!i) return null;
  return {
    disabled: i.disabled, opacity: getComputedStyle(i).opacity, cursor: getComputedStyle(i).cursor,
    note: (document.querySelector('.dd-page .dd-note') || {}).textContent || null,
  };
});
console.log('Row Size field:', JSON.stringify(fld));
console.log('it reads as not-in-force:',
  fld && fld.disabled && Number(fld.opacity) < 0.6 && fld.note ? 'yes' : 'NO  <-- looks live');
await browser.close();
