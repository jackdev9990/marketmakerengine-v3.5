/* 21z.53: wheel zoom anchors at the CURSOR even at the live edge - prod probe.
   Phase 1 (fresh, pinned): zoom-in at the RIGHT edge keeps the live pin; zoom-out too.
   Phase 2: zoom-in with the pointer at the LEFT quarter un-pins and the bar under the cursor
   stays under the cursor across notches (the anchor bar drifts <= 1.5 bars). */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));

let bad = 0;
const ok = (m) => { console.log('  ok  ' + m); };
const no = (m, d) => { bad++; console.log('  FAIL ' + m + ' - ' + d); };
const vp = () => page.evaluate(() => globalThis.__vp ? globalThis.__vp() : null);

async function boot() {
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await page.waitForTimeout(4000);
}
/* the bar index under a screen fraction, from the viewport model */
const barAt = (v, frac) => (v.right == null ? v.total - 1 - (v.count - 1) : v.right - (v.count - 1)) + frac * (v.count - 1);
const plotRight = () => page.evaluate(() => {
  const c = document.querySelector('#chart');
  return c.getBoundingClientRect().width - (globalThis.__axisW ?? 70);
});
const wheelAt = async (fracX, dy) => {
  const box = await page.locator('#chart').boundingBox();
  const px = box.x + Math.max(4, fracX * (await plotRight()));
  await page.mouse.move(px, box.y + box.height * 0.45);
  await page.mouse.wheel(0, dy);
  await page.waitForTimeout(120);
};

await boot();
let v = await vp();
if (!v) { console.error('no __vp on the page'); process.exit(1); }
console.log('fresh:', JSON.stringify(v));

/* Phase 1 - pinned at the live edge */
await wheelAt(0.95, -120);   // zoom IN at the right edge
await wheelAt(0.95, -120);
v = await vp();
if (v.right === null) ok('zoom-in at the right edge keeps the live pin');
else no('zoom-in at the right edge keeps the live pin', JSON.stringify(v));
await wheelAt(0.95, 120);    // zoom OUT at the right edge
await wheelAt(0.95, 120);
v = await vp();
if (v.right === null) ok('zoom-out at the right edge keeps the live pin');
else no('zoom-out at the right edge keeps the live pin', JSON.stringify(v));

/* Phase 2 - the cursor at the LEFT quarter owns the zoom */
await wheelAt(0.25, -120);
v = await vp();
if (v.right !== null) ok('zoom-in at the left quarter un-pins from live');
else no('zoom-in at the left quarter un-pins from live', JSON.stringify(v));
const anchor0 = barAt(v, 0.25);
let drift = 0;
for (let i = 0; i < 4; i++) {
  await wheelAt(0.25, -120);
  v = await vp();
  drift = Math.max(drift, Math.abs(barAt(v, 0.25) - anchor0));
}
if (drift <= 1.5) ok(`the bar under the cursor stays put across notches (drift ${drift.toFixed(2)} bars)`);
else no('the bar under the cursor stays put', `drift ${drift.toFixed(2)} bars`);

/* ...and zoom-out from there walks back out around the cursor, not the wall */
const anchor1 = barAt(v, 0.25);
await wheelAt(0.25, 120);
await wheelAt(0.25, 120);
v = await vp();
const drift2 = Math.abs(barAt(v, 0.25) - anchor1);
if (drift2 <= 1.5) ok(`zoom-out in history anchors at the cursor too (drift ${drift2.toFixed(2)} bars)`);
else no('zoom-out in history anchors at the cursor', `drift ${drift2.toFixed(2)} bars`);

await page.screenshot({ path: join(process.env.TEMP ?? '.', 'r21z53-zoom.png') });
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
if (bad || errs.length) process.exit(1);
