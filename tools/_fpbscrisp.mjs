/* IS THE STRIP ON THE PIXEL GRID? Measured, not looked at.
 *
 * At a fractional device ratio - 1.25 and 1.5 are what Windows ships - an edge drawn on a CSS
 * pixel lands between two device pixels and the canvas lights BOTH, at half strength each. So the
 * question "does it look crisp" has a number behind it: walk a scanline across the strip and
 * count how many of its cell boundaries are a single hard step and how many are a two-pixel ramp.
 * A boundary that ramps is a soft edge; a row of them is the shimmer you see when the chart moves.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
const PORT = process.env.LCPORT || 8080;
const DSF = Number(process.env.DSF || 1.5);
const TAG = process.env.TAG || 'after';
mkdirSync('_fpbs', { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, deviceScaleFactor: DSF });
await page.goto(`http://localhost:${PORT}/chart.html?set=fpbs.show:1`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 });
await page.waitForTimeout(3500);

/* Read the strip's own pixels off the canvas at DEVICE resolution: the backing store is the
   lattice in question, and a screenshot of it is the same numbers. */
const out = await page.evaluate(() => {
  const cv = document.getElementById('chart');
  const g = cv.getContext('2d');
  const H = cv.height, W = cv.width;
  const band = g.getImageData(0, Math.max(0, H - Math.round(H * 0.18)), Math.min(W, 1400), Math.round(H * 0.18));
  return { w: band.width, h: band.height, data: Array.from(band.data) };
});
const { w, h, data } = out;
const at = (x, y) => {
  const i = (y * w + x) * 4;
  return [data[i], data[i + 1], data[i + 2]];
};
const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= 6;
let hard = 0, ramp = 0;
const lines = [];
for (let y = 4; y < h - 4; y += 3) {
  let steps = 0, ramps = 0;
  for (let x = 2; x < w - 3; x++) {
    const a = at(x - 1, y), b = at(x, y), c = at(x + 1, y);
    if (near(a, b)) continue;
    steps++;
    // a hard step: the new colour holds for the next pixel. a ramp: x is a blend on its way to c.
    if (!near(b, c)) ramps++;
  }
  hard += steps - ramps; ramp += ramps;
  if (steps) lines.push(`  y=${y}  boundaries ${steps}  soft ${ramps}`);
}
const total = hard + ramp;
console.log(`dpr ${DSF}  (${TAG})`);
console.log(lines.slice(0, 8).join('\n'));
console.log(`boundaries: ${total}   hard ${hard}   SOFT ${ramp}  (${total ? ((ramp / total) * 100).toFixed(1) : '0'}% of edges are two-pixel ramps)`);
const cvbb = await page.locator('#chart').boundingBox();
await page.screenshot({ path: `_fpbs/crisp-${TAG}-${String(DSF).replace('.', '_')}.png`, clip: { x: cvbb.x, y: cvbb.y + cvbb.height - 200, width: Math.min(1200, cvbb.width), height: 200 } });
await browser.close();
