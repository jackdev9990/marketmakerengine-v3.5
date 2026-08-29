/* What does the chart DO when the window is stretched?
 *
 *   LCPORT=8085 node tools/_stretch.mjs
 *
 * Two things a person can mean by "it feels weird when I stretch it", and they are different
 * defects with different fixes:
 *
 *   1. WHAT THE VIEW HOLDS. A chart can preserve the BAR COUNT - the same bars, drawn wider,
 *      so the picture literally stretches - or preserve the BAR SPACING, so a wider window
 *      reveals more history at the same bar width. The reference tools do the second; a chart
 *      that does the first re-reads as a rubber sheet, and every reading taken off it moves.
 *   2. WHAT THE FRAME LOOKS LIKE MID-DRAG. A canvas whose backing store is resized on the next
 *      animation frame shows the PREVIOUS bitmap scaled to the new box until that frame lands.
 *      At a drag's frame rate that is a visibly rubbery chart.
 *
 * Reports both, plus whether the price scale holds still.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
const PORT = process.env.LCPORT || 8080;
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`http://localhost:${PORT}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 });
await page.waitForTimeout(3500);

/* The canvas is the thing being stretched, so measure IT, not the window. */
const read = () => page.evaluate(() => {
  const cv = document.getElementById('chart');
  const vp = globalThis.__vp ? globalThis.__vp() : {};
  const plot = globalThis.__colEdges ?? {};
  return {
    cssW: cv.clientWidth,
    cssH: cv.clientHeight,
    backW: cv.width,
    backH: cv.height,
    dpr: devicePixelRatio,
    count: vp.count,
    right: vp.right,
    plotW: plot.plotW,
  };
});

console.log('width  cssW  back/dpr  bars    barPx   plotW   backing');
let prev = null;
for (const W of [900, 1000, 1100, 1250, 1400, 1600, 1800]) {
  await page.setViewportSize({ width: W, height: 900 });
  await page.waitForTimeout(700);
  const r = await read();
  const barPx = r.count ? (r.plotW ?? r.cssW) / r.count : 0;
  const backOk = r.backW === Math.round(r.cssW * Math.min(2, r.dpr)) ? 'ok' : `MISMATCH ${r.backW} vs ${Math.round(r.cssW * Math.min(2, r.dpr))}`;
  console.log(`${String(W).padStart(5)}  ${String(r.cssW).padStart(4)}  ${String(Math.round(r.backW / Math.min(2, r.dpr))).padStart(8)}`
    + `  ${String(Math.round(r.count ?? 0)).padStart(5)}  ${barPx.toFixed(2).padStart(6)}  ${String(Math.round(r.plotW ?? 0)).padStart(5)}   ${backOk}`);
  prev = r;
}

/* Held constant across the whole sweep? Bar count constant = the picture stretches.
   Bar width constant = the window reveals more bars, which is what the reference tools do. */
console.log('');
const first = 900; const last = 1800;
await page.setViewportSize({ width: first, height: 900 });
await page.waitForTimeout(700);
const a = await read();
await page.setViewportSize({ width: last, height: 900 });
await page.waitForTimeout(700);
const b = await read();
const aBar = (a.plotW ?? a.cssW) / a.count;
const bBar = (b.plotW ?? b.cssW) / b.count;
console.log(`900 -> 1800px:  bars ${Math.round(a.count)} -> ${Math.round(b.count)}`
  + `   bar width ${aBar.toFixed(2)} -> ${bBar.toFixed(2)}px`);
console.log(Math.abs(a.count - b.count) < 0.5
  ? '  => BAR COUNT is preserved: the same bars are drawn wider. The picture STRETCHES.'
  : '  => BAR SPACING is preserved: a wider window reveals more bars.');

/* Mid-drag: does a resize leave the canvas showing a scaled old bitmap for a frame? Force a
   synchronous read straight after the box changes, before any animation frame can land. */
const lag = await page.evaluate(async () => {
  const cv = document.getElementById('chart');
  const before = { w: cv.width, h: cv.height, cssW: cv.clientWidth };
  cv.style.width = `${cv.clientWidth - 120}px`;
  const mid = { w: cv.width, h: cv.height, cssW: cv.clientWidth };
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const after = { w: cv.width, h: cv.height, cssW: cv.clientWidth };
  cv.style.width = '';
  return { before, mid, after };
});
const stretchedFor = lag.mid.w === lag.before.w && lag.mid.cssW !== lag.before.cssW;
console.log(`\nmid-resize backing store: ${lag.before.w} -> (immediately) ${lag.mid.w} -> (after 2 frames) ${lag.after.w}`);
console.log(stretchedFor
  ? '  => the old bitmap is SCALED to the new box until the next frame lands (rubbery drag)'
  : '  => the backing store follows the box without a scaled frame');

console.log(errs.length ? `\nERRORS ${[...new Set(errs)].slice(0, 4).join(' | ')}` : '\nno console errors');
await browser.close();
