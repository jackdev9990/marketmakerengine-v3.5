/* THE PROFILE AT THE PIXEL.
 *
 * "Cheap" and "low quality" are usually not a shape problem, they are an EDGE problem: a rectangle
 * drawn at a fractional coordinate is resampled across two columns of pixels, and a shape whose
 * every edge is a two-pixel gradient reads as soft next to a footprint whose every cell edge sits
 * on the device grid. You cannot see it at 1x and you cannot un-see it at 9x.
 *
 * Shoots the real chart at a FRACTIONAL device ratio - which is what Windows display scaling
 * actually gives you, and the state the whole lattice discipline exists for - finds the scanline
 * crossing the most bar tips, and magnifies it with no smoothing.
 *
 *   node tools/_frvppx.mjs out.png [dpr]
 */
import { chromium } from 'playwright-core';
import { createCanvas, loadImage } from 'canvas';
import { readdirSync, existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '_frvp/px.png';
const DPR = Number(process.argv[3] ?? 1.5);
const ZOOM = 9;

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
const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: DPR });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
const fh = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const dd = f.contentDocument;
    if (dd && dd.body && dd.body.classList.contains('chart-ready') && dd.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frame = await fh.asElement().contentFrame();
await page.waitForTimeout(3500);

const box = await frame.locator('#chart').boundingBox();
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const y = box.y + box.height * 0.45;
await page.mouse.move(box.x + box.width * 0.34, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.62, y, { steps: 12 });
await page.mouse.up();
/* Off the drawing AND still: the crisp path only runs once the viewport has stopped moving, so a
   shot taken mid-gesture would be measuring the deliberately-soft state instead. */
await page.mouse.move(box.x + 20, box.y + 10);
await page.waitForTimeout(1600);

const d = await frame.evaluate(() => window.__frvpDiag || {});
if (!d.maxW) { console.log('no profile placed'); await browser.close(); process.exit(1); }

/* The WHOLE histogram column first, and the strip is chosen FROM it: guessing a y lands on empty
   chart as often as on a bar, and a probe that has to be aimed by hand is one nobody re-runs. */
const pad = 26;
const wide = OUT.replace(/\.png$/, '-raw.png');
await page.screenshot({
  path: wide,
  clip: {
    x: Math.max(0, box.x + d.x0 - pad),
    y: box.y + 40,
    width: Math.min(d.maxW + pad * 2, 420),
    height: box.height - 80,
  },
});
await browser.close();

const img = await loadImage(wide);
const full = createCanvas(img.width, img.height);
const fg = full.getContext('2d');
fg.drawImage(img, 0, 0);
const data = fg.getImageData(0, 0, img.width, img.height).data;

const tonesAt = (yy) => {
  const set = new Set();
  for (let x = 0; x < img.width; x++) {
    const i = (yy * img.width + x) * 4;
    set.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  }
  return set;
};
/* AIMED BY THE PROFILE'S OWN COLOUR, not by tone count alone. The busiest scanline on the whole
   image is the chart legend - antialiased type is the richest thing on any screenshot - so the
   first version of this measured the softness of a caption. Only rows that actually contain the
   value area's blue are candidates, and among those the busiest is the one crossing the most
   bar tips: exactly where an edge either is one device pixel wide or is not. */
const VA = [0x5c, 0x82, 0xb0];
const hasProfile = (yy) => {
  for (let x = 0; x < img.width; x++) {
    const i = (yy * img.width + x) * 4;
    if (Math.abs(data[i] - VA[0]) < 10 && Math.abs(data[i + 1] - VA[1]) < 10
      && Math.abs(data[i + 2] - VA[2]) < 10) return true;
  }
  return false;
};
let bestY = -1;
let bestN = 0;
for (let yy = 0; yy < img.height; yy++) {
  if (!hasProfile(yy)) continue;
  const n = tonesAt(yy).size;
  if (n > bestN) { bestN = n; bestY = yy; }
}
if (bestY < 0) { console.log('no value-area rows found in the crop'); process.exit(1); }

const H2 = 46;
const y0 = Math.max(0, Math.min(img.height - H2, bestY - Math.floor(H2 / 2)));
const c = createCanvas(img.width * ZOOM, H2 * ZOOM);
const g = c.getContext('2d');
g.imageSmoothingEnabled = false;
g.drawImage(img, 0, y0, img.width, H2, 0, 0, img.width * ZOOM, H2 * ZOOM);
writeFileSync(OUT, c.toBuffer('image/png'));
unlinkSync(wide);

/* THE NUMBER, so this is not only a picture. A hard edge steps from ground to fill in ONE pixel.
 * A resampled one takes two or three, and every in-between tone exists in the image for no reason
 * in the data - so counting the tones on the busiest scanline counts the softness directly.
 * Averaged over the band, because one line can be lucky. */
let tot = 0;
let rows = 0;
for (let yy = y0; yy < y0 + H2; yy++) {
  if (!hasProfile(yy)) continue;
  tot += tonesAt(yy).size;
  rows++;
}
/* THE ROW EDGES, measured down a COLUMN.
 *
 * The horizontal tips are one edge per row; the row boundaries are two, and they are the ones
 * computed with Math.round in CSS space - which at a fractional device ratio lands half of them
 * between device pixels by construction. A column driven straight down the inside of the
 * histogram crosses every one of them, and a stack of hard-edged rows has only as many tones as
 * it has row COLOURS. Every tone beyond that is a blend that exists for no reason in the data. */
const colAt = (xx) => {
  const set = new Set();
  for (let yy = 0; yy < img.height; yy++) {
    const i = (yy * img.width + xx) * 4;
    if (data[i + 3] === 0) continue;
    set.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  }
  return set;
};
/* Well inside the bars, so the column never leaves the shape through a short row - and BOUNDED to
   the profile's own vertical extent. Run down the whole crop it also crosses candles, cluster
   cells, gridlines and the crosshair, and counts their tones as though the profile had made them:
   the first version of this reported forty-six for a shape that only has four colours in it. */
const insideX = Math.max(0, Math.min(img.width - 1, Math.round(pad * DPR) + 4));
const topPx = Math.max(0, Math.round((d.y0 - 40) * DPR));
const botPx = Math.min(img.height - 1, Math.round((d.y1 - 40) * DPR));
const colSet = new Set();
for (let yy = topPx; yy <= botPx; yy++) {
  const i = (yy * img.width + insideX) * 4;
  colSet.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
}
const colTones = colSet.size;

console.log(`${OUT}  dpr=${DPR}  ${img.width}x${H2} device px, magnified ${ZOOM}x`);
/* This number can never reach four on the real chart, and that is not the profile's fault: rows
   with almost no volume are drawn a single device pixel wide, so a column even three pixels in
   passes OUTSIDE them and reads the cluster cell behind. Use tools/_frvpedge.mjs for the edge
   quality itself - it draws the histogram alone on a flat ground, where the answer is exact. What
   this one is good for is the picture beside it. */
console.log(`tones down a column inside the histogram: ${colTones}   (cluster cells behind short rows count too - see _frvpedge.mjs)`);
console.log(`tones on the busiest scanline: ${bestN}`);
console.log(`mean tones per profile scanline: ${(tot / Math.max(1, rows)).toFixed(1)}  (over ${rows} rows)`);
