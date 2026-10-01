/* 21z.52b probe: the alert seed + lives ON THE CHART at the plot's right edge (not on the
   price axis, not on the CPR wall), appears ONLY while the cursor is inside the right-edge
   reveal band, disappears when the hand moves left, and a press on it still drops an alert.
   Asserts through window.__plusHit() (the frame's hit box) + the alerts localStorage count.
   Run: node tools/_plusseed.mjs https://liquiditycharts.xyz */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
const fail = (m) => { console.log('FAIL: ' + m); process.exitCode = 1; };
const plusHit = () => page.evaluate(() => (window.__plusHit ? window.__plusHit() : null));
const alertsCount = () => page.evaluate(() => {
  let n = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('orderflow.alerts.')) n += JSON.parse(localStorage.getItem(k) || '[]').length;
  }
  return n;
});
const move = (x, y) => page.mouse.move(x, y).then(() => page.waitForTimeout(350));

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
console.log('REL:', await page.evaluate(() => window.__REL));

/* geometry: the canvas is full-stage and the price axis is drawn INSIDE it, so plotW is a bit
   less than canvas width; the + hit boxes are in canvas space */
const g = await page.evaluate(() => {
  const c = document.querySelector('canvas').getBoundingClientRect();
  return { left: c.left, top: c.top, W: c.width, H: c.height };
});
const y = g.top + g.H * 0.35;
console.log('canvas:', JSON.stringify(g));

/* 1. inside the band: + present, and its hit box is ON THE CHART (well left of the canvas edge,
   which is where the axis strip sits) */
await move(g.left + g.W - 60, y);
let hit = await plusHit();
console.log('in band:', JSON.stringify(hit));
if (!hit) fail('no + hit inside the reveal band');
else if (hit.x + hit.w > g.W - 30) fail('the + sits on/over the axis strip, not on the chart: ' + JSON.stringify(hit));

/* 2. far left of the band: + gone entirely */
await move(g.left + g.W - 400, y);
hit = await plusHit();
console.log('far left:', JSON.stringify(hit));
if (hit) fail('the + is still hit-able after moving left out of the band');

/* 3. on the axis strip itself (canvas right edge): + still there - the band covers the walk */
await move(g.left + g.W - 14, y);
hit = await plusHit();
console.log('on axis:', JSON.stringify(hit));
if (!hit) fail('no + while hovering the axis strip inside the band');

/* 4. a press on the + drops a silent alert */
const before = await alertsCount();
const cx = g.left + hit.x + hit.w / 2;
const cy = g.top + hit.y + hit.h / 2;
await page.mouse.click(cx, cy);
await page.waitForTimeout(600);
const after = await alertsCount();
console.log(`alerts before: ${before}  after: ${after}`);
if (after <= before) fail('the click on the + did not place an alert');

/* 5. and moving away afterwards, the + is gone again */
await move(g.left + g.W - 400, y);
if (await plusHit()) fail('the + came back while the hand was far left');
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();