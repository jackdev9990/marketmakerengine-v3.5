/* 21z.58: see what the owner sees - the last candles at his default, markers on, CPR on,
   dpr3, so the diagonal-line artifact and any marker glitches are visible to US too. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 3 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const shot = (name, clip) => page.screenshot({ path: join(P, name), ...(clip ? { clip } : {}) });

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(8000);
console.log('REL:', await page.evaluate(() => window.__REL));

await shot('r21z58-full.png');
/* the right half of the price pane: the last candles, the CPR zone, the axis */
await shot('r21z58-last.png', { x: 700, y: 90, width: 900, height: 620 });
/* zoom in harder: wheel-in at the last candle so a diagonal would be obvious */
const cv = await page.locator('#chart').boundingBox();
await page.mouse.move(cv.x + cv.width * 0.75, cv.y + cv.height * 0.4);
for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(120); }
await page.waitForTimeout(600);
await shot('r21z58-zoom.png', { x: 700, y: 90, width: 900, height: 620 });

/* tight clips: the candle gutter + the two rightmost candles, at their actual pixels */
const diag = await page.evaluate(() => {
  const c = document.querySelector('canvas').getBoundingClientRect();
  return { w: c.width, h: c.height, priceH: window.__clusDiag ? window.__clusDiag.count : 0 };
});
console.log('geom:', JSON.stringify(diag));
await shot('r21z58-gutter.png', { x: 640, y: 90, width: 320, height: 700 });
/* park the crosshair far from the chart so hover chrome is out of the picture */
await page.mouse.move(20, 1150);
await page.waitForTimeout(400);
await shot('r21z58-quiet.png', { x: 640, y: 90, width: 320, height: 700 });

/* make the canvas confess: every DIAGONAL segment (dx and dy both > 2) drawn in one frame,
   with the colour it was stroked in - names the diagonal-line emitter exactly */
await page.evaluate(() => {
  const proto = CanvasRenderingContext2D.prototype;
  if (window.__diagSegs) return;
  const segs = [];
  window.__diagSegs = segs;
  let cur = null;
  const mto = proto.moveTo;
  proto.moveTo = function (x, y) { cur = [x, y]; return mto.apply(this, [x, y]); };
  const lto = proto.lineTo;
  proto.lineTo = function (x, y) {
    if (cur && Math.abs(x - cur[0]) > 2 && Math.abs(y - cur[1]) > 2) {
      segs.push({ from: cur, to: [x, y], col: this.strokeStyle, w: this.lineWidth });
      if (segs.length > 40) segs.shift();
    }
    cur = [x, y];
    return lto.apply(this, [x, y]);
  };
  const str = proto.stroke;
  proto.stroke = function () { cur = null; return str.apply(this, arguments); };
});
await page.mouse.move(20, 1150);
await page.waitForTimeout(300);
const segs = await page.evaluate(() => window.__diagSegs ?? []);
console.log('diagonal segments:', JSON.stringify(segs.slice(0, 12), null, 1));



console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
