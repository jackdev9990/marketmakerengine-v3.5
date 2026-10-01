/* 21z.41: zooming OUT on a TPO chart used to run the price window past the mode's zoom
   ceiling - the time axis clamped at its session wall, the price kept exploding, and the
   profiles shrank to nothing: "all of the days disappear", dark screen. Now the price moves
   by the EFFECTIVE time factor, so it stops exactly when the time axis stops. Drives a real
   TPO chart on the live site: zoom out until the count wall, keep notching, and assert the
   span froze AND the canvas is still drawing profiles. usage: node tools/_shot42-tpowall.mjs [base] */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
mkdirSync('_mrk', { recursive: true });
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 860 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.addInitScript(() => {
  try {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ symbol: 'BTCUSD', venue: 'bybit', market: 'futures', timeframe: '30m', tick: 100, followNow: true, tpoMode: true }],
      active: 0,
    }));
  } catch { /* private mode */ }
});
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('iframe').length > 0, null, { timeout: 60000 });
let panel = null;
for (let i = 0; i < 40 && !panel; i++) {
  const f = page.frames().find((fr) => fr.url().includes('chart.html'));
  if (f && await f.evaluate(() => !!document.getElementById('chart')).catch(() => false)) panel = f;
  else await page.waitForTimeout(1500);
}
if (!panel) { console.log('NO PANEL FRAME'); process.exit(1); }
const bars = await panel.waitForFunction(() => (globalThis.__vp ? globalThis.__vp().total : 0) > 60, null, { timeout: 60000 })
  .then(() => true).catch(() => false);
if (!bars) { console.log('NO BARS'); await browser.close(); process.exit(1); }
await page.waitForTimeout(1500);

const vp = () => panel.evaluate(() => globalThis.__vp());
const zoomOut = () => panel.evaluate(() => {
  const cv = document.getElementById('chart');
  const r = cv.getBoundingClientRect();
  cv.dispatchEvent(new WheelEvent('wheel', {
    deltaY: 120, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5,
    cancelable: true, bubbles: true,
  }));
});

const before = await vp();
console.log('before:', JSON.stringify(before));
/* Zoom out until the count wall (or 40 notches, whichever first). */
let prev = before;
let wallHits = 0;
let notches = 0;
for (let i = 0; i < 40; i++) {
  notches = i + 1;
  await zoomOut();
  await page.waitForTimeout(90);
  const now = await vp();
  if (Math.abs(now.count - prev.count) < 1e-9) wallHits++;
  else wallHits = 0;
  prev = now;
  if (wallHits >= 1) break;
}
const atWall = { ...prev };
console.log('at wall:', JSON.stringify(atWall), 'after', notches, 'notches');
/* Six more notches AT the wall: the span must not move a hair. */
for (let k = 0; k < 6; k++) { await zoomOut(); await page.waitForTimeout(70); }
const after = await vp();
const spanBefore = atWall.hi - atWall.lo;
const spanAfter = after.hi - after.lo;
const frozen = Math.abs(spanAfter - spanBefore) / spanBefore < 0.001;
console.log('span at wall', spanBefore.toFixed(2), '-> after 6 dead notches', spanAfter.toFixed(2), frozen ? 'FROZEN' : 'STILL GROWING');
/* The canvas must still be drawing profiles: sample the frame, count lit pixels. */
const lit = await panel.evaluate(() => {
  const cv = document.getElementById('chart');
  const ctx = cv.getContext('2d');
  const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 16) {
    if (data[i] + data[i + 1] + data[i + 2] > 120) n++;
  }
  return n;
});
console.log('lit samples:', lit, '(want > 6000 - the days are on screen)');
await page.screenshot({ path: '_mrk/r21z41-tpo-wall.png' });
const pass = frozen && lit > 6000 && after.count >= prev.count - 1;
console.log(pass ? '21z.41 TPO WALL: PASS' : '21z.41 TPO WALL: FAIL');
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
process.exit(pass && errs.length === 0 ? 0 : 1);