/* 21z.50: the volume profile speaks TradingView's units, checked against PROD in a throwaway
   browser. Pass A seeds a DEFAULT profile - which now ships Ticks Per Row 500 counted in the
   venue's own ticks (0.1 on bybit BTCUSD) - and reads __frvpDiag step/rows plus the ten label
   fields as they print (dOI/rekt included, dashes honest). Pass B seeds his TV number again
   (TPR 500): the step must be 50 now, not the 500 the recorded grid drew on 21z.46. Pass C
   keeps 50 as the cross-check that was TV's picture back when the unit was wrong. */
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
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

async function boot(extra) {
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await page.evaluate((x) => {
    const now = Date.now(), M = 60_000;
    const d = { id: 'probe46', type: 'frvp', points: [
      { t: now - 42 * M, price: 0 }, { t: now - 12 * M, price: 0 }], ...x };
    localStorage.setItem('orderflow.drawings.bybit:BTCUSD', JSON.stringify([d]));
  }, extra);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await page.waitForTimeout(6000); // the label's feeds (OI / rekt) load when a labelled profile exists
}

/* ---- pass A: the default picture ---- */
await boot({});
const diagA = await page.evaluate(() => JSON.parse(JSON.stringify(window.__frvpDiag || null)));
await page.screenshot({ path: join(P, 'r21z46-default.png') });
console.log('A step/rows/tick:', diagA && `${diagA.step}/${diagA.rows}/${diagA.tick}`,
  'span', diagA && `${Math.round(diagA.vx0)}..${Math.round(diagA.vx1)}`);
console.log('A label:', JSON.stringify(diagA && diagA.labelRows));

/* hover the middle of the histogram: nothing should answer the cursor */
const box = await page.locator('#chart').boundingBox();
const hx = box.x + diagA.x0 + diagA.maxW / 2;
const hy = box.y + (diagA.y0 + diagA.y1) / 2;
await page.mouse.move(hx, hy);
await page.waitForTimeout(400);
await page.screenshot({ path: join(P, 'r21z46-hover.png') });

/* drag the right boundary out: the frame mid-drag must show no full-height wash */
const railY = box.y + (diagA.y0 + diagA.y1) / 2;
await page.mouse.move(box.x + diagA.vx1, railY);
await page.mouse.down();
for (let i = 1; i <= 6; i++) {
  await page.mouse.move(box.x + diagA.vx1 + i * 20, railY);
  await page.waitForTimeout(70);
}
await page.screenshot({ path: join(P, 'r21z46-drag.png') });
await page.mouse.up();

/* ---- pass B: Ticks Per Row = 500 - the number he typed, and what it means on this grid ---- */
await boot({ frvpRowsLayout: 'Ticks Per Row', frvpRowSize: 500 });
const diagB = await page.evaluate(() => window.__frvpDiag
  ? { step: window.__frvpDiag.step, rows: window.__frvpDiag.rows, tick: window.__frvpDiag.tick }
  : null);
await page.screenshot({ path: join(P, 'r21z46-tpr500.png') });
console.log('B tpr500 step/rows/tick:', diagB && `${diagB.step}/${diagB.rows}/${diagB.tick}`);

/* ---- pass C: Ticks Per Row = 50 - the translation of his TV 500 onto this grid ---- */
await boot({ frvpRowsLayout: 'Ticks Per Row', frvpRowSize: 50 });
const diagC = await page.evaluate(() => window.__frvpDiag
  ? { step: window.__frvpDiag.step, rows: window.__frvpDiag.rows }
  : null);
await page.screenshot({ path: join(P, 'r21z46-tpr50.png') });
console.log('C tpr50 step/rows:', diagC && `${diagC.step}/${diagC.rows}`);

console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();