/* 21u prod probe: THE MICROSCOPE ZOOM + THE FAR-VIEW FOOTPRINT.
 *
 * Loads the live chart, reads __clusDiag, drives real wheel events on the canvas and asserts the
 * microscope rule: the bar width GROWS (the time zoom happened) while the drawn cell height
 * STAYS (the price span was pinned, so candles keep their height instead of stretching).
 * Then zooms back out past the start - the far view where the footprint must still be visible
 * as solid green/red bars (bw under NARROW_PX) - and screenshots all three states.
 * BASE env defaults to prod; OUT env names the shot directory. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) return join(root, d, sub, 'chrome.exe');
  }
  throw new Error('no chromium');
}

const BASE = process.env.BASE || 'https://liquiditycharts.xyz';
const OUT = join(process.cwd(), process.env.OUT || '_mrk/21u');
mkdirSync(OUT, { recursive: true });
const errs = [];
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 45_000 });
await page.waitForTimeout(2500);

const diag = () => page.evaluate(() => {
  const d = window.__clusDiag || {};
  return { bw: +(d.bw ?? NaN), cellH: +(d.cellH ?? NaN), clusCellH: +(d.clusCellH ?? NaN), showClusters: d.showClusters };
});
/* The wheel listener lives on the main chart canvas - the biggest one on the page. */
const wheel = (dy) => page.evaluate((deltaY) => {
  const cvs = [...document.querySelectorAll('canvas')];
  const cv = cvs.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const r = cv.getBoundingClientRect();
  cv.dispatchEvent(new WheelEvent('wheel', {
    deltaY, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5,
    bubbles: true, cancelable: true,
  }));
}, dy).catch(() => {});
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) });

await shot('01-default');
const before = await diag();
for (let i = 0; i < 5; i++) { await wheel(-120); await page.waitForTimeout(450); }
await page.waitForTimeout(1200);
await shot('02-zoom-in');
const afterIn = await diag();
for (let i = 0; i < 14; i++) { await wheel(120); await page.waitForTimeout(250); }
await page.waitForTimeout(1200);
await shot('03-far');
const afterOut = await diag();

console.log('before   ', JSON.stringify(before));
console.log('after in ', JSON.stringify(afterIn));
console.log('after out', JSON.stringify(afterOut));
const bwGrow = afterIn.bw > before.bw * 1.5;
const cellStable = before.cellH > 0 && Math.abs(afterIn.cellH - before.cellH) / before.cellH < 0.05;
console.log('microscope:', bwGrow && cellStable ? 'PASS (bw grew, cellH pinned)' : 'FAIL',
  `(bw ${before.bw} -> ${afterIn.bw}, cellH ${before.cellH} -> ${afterIn.cellH})`);
console.log('far view: clusters', afterOut.showClusters, `(bw ${afterOut.bw}, cellH ${afterOut.cellH})`);
console.log('errors:', errs.length);
for (const e of errs.slice(0, 6)) console.log('  ', e);
await browser.close();