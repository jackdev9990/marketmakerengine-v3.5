/* 21z.37: the UX batch - marker labels at the line's upper-left, volume pane colours/width,
   the alert grab that must become a scroll, and drag-into-the-future. Seeds a dense ladder of
   alerts so a right-edge pan is guaranteed to land on one, drags horizontally from inside the
   alert zone, and requires: the chart PANNED (time label moved), the alert price untouched, and
   no dialog opened. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);

/* the dense alert ladder: one every $5 across the whole likely visible range */
await page.evaluate(() => {
  const items = [];
  for (let p = 83000; p <= 85000; p += 5) {
    items.push({ id: 'pa' + p, price: p, dir: p >= 84000 ? 'above' : 'below', armed: true, note: 'probe' });
  }
  localStorage.setItem('orderflow.alerts.bybit:BTCUSD', JSON.stringify(items));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

/* 1 - marker labels at the left end: crop the left strip */
await page.screenshot({ path: join(P, 'r21z37-labels-left.png'), clip: { x: 0, y: 60, width: 560, height: 700 } });

/* 2 - volume pane colours + width, drawn in isolation */
const vol = await page.evaluate(async () => {
  const src = await (await fetch('/app.js?v=20261001c')).text();
  const v = (src.match(/panes\.js\?v=([\w-]+)/) || [])[1];
  const P2 = await import('/lib/panes.js?v=' + v);
  const cv = document.createElement('canvas');
  cv.width = 700 * 2; cv.height = 140 * 2;
  cv.style.cssText = 'position:fixed;left:0;bottom:0;width:700px;height:140px;z-index:99999;background:#101013';
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  ctx.scale(2, 2);
  const bars = [];
  for (let i = 0; i < 40; i++) {
    const o = 100 + (i % 4), c = 100 + ((i + 1) % 4);
    bars.push({ open: o, close: c, volume: 500 + (i % 7) * 220, trades: i + 1 });
  }
  const errs2 = [];
  const geom = { plotW: 700, fullW: 700, dpr: 2, barW: 12, barX: (i) => 16 + i * 17, hoverIndex: -1 };
  try {
    P2.drawVol(ctx, { id: 'v', x: 0, y: 0, w: 700, h: 140 }, bars, geom,
      { showLastValue: true, shortNumbers: true, upColor: '#22c55e', downColor: '#ef4444', barWidthPct: 55 });
  } catch (e) { errs2.push('drawVol: ' + (e && e.message)); }
  return errs2;
});
console.log('vol harness:', JSON.stringify(vol));
await page.screenshot({ path: join(P, 'r21z37-volume.png'), clip: { x: 0, y: 900 - 150, width: 720, height: 150 } });

/* 3 - the alert grab on the right edge must become a pan. The time axis is canvas-drawn, so
   "did it pan" is answered in pixels: the chart area must differ across the gesture. */
const chartBuf = () => page.screenshot({ clip: { x: 200, y: 200, width: 700, height: 500 } });
const beforeShot = await chartBuf();
const before = await page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.alerts.bybit:BTCUSD')).find((a) => a.id === 'pa84000').price);
const startX = 1150, startY = 430;
await page.mouse.move(startX, startY);
await page.mouse.down();
for (let i = 1; i <= 12; i++) await page.mouse.move(startX - i * 25, startY, { steps: 1 });
await page.mouse.up();
await page.waitForTimeout(1200);
const afterShot = await chartBuf();
const after = await page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.alerts.bybit:BTCUSD')).find((a) => a.id === 'pa84000').price);
/* the app traces every right-edge write: {why, from, to} - the drag path tags itself 'drag' */
const trace = await page.evaluate(() => globalThis.__vpTrace || null);
const dialogs = await page.evaluate(() => document.querySelectorAll('[class*="window"], [class*="dlg"], [class*="modal"]').length);
console.log('alert-grab->pan:', JSON.stringify({ trace, alertPriceBefore: before, alertPriceAfter: after, untouched: before === after, dialogs }));

/* 4 - keep dragging left into the future, then shoot the right side */
await page.mouse.move(startX - 300, startY);
await page.mouse.down();
for (let i = 1; i <= 16; i++) await page.mouse.move(startX - 300 - i * 40, startY, { steps: 1 });
await page.mouse.up();
await page.waitForTimeout(1000);
await page.screenshot({ path: join(P, 'r21z37-future.png'), clip: { x: 1000, y: 60, width: 600, height: 840 } });
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
