/* What every glyph in the drawing family actually WEIGHS on screen.
 *
 * The gate checks the ink window and a minimum span; neither says whether the set reads as one
 * size and one weight, which is the difference between a drawn family and a collected one. This
 * rasterises each glyph at the size the rail calls it and reports its ink coverage and its bounding
 * box, so the outliers can be named rather than felt.
 *
 *   node tools/_iconmass.mjs            (needs npm run serve, or set URL)
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DRAW_ICONS, DRAW_BOX } from '../web/lib/draw-icons.js';

const URL = process.env.URL ?? 'http://localhost:8099/chart.html';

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
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
await page.goto(URL, { waitUntil: 'domcontentloaded' });

const rows = await page.evaluate(async ([icons, box]) => {
  const [, , W, H] = box.split(' ').map(Number);
  const S = 28;                       /* the size the rail calls them at */
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const out = [];
  for (const [name, parts] of Object.entries(icons)) {
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.scale(S / W, S / H);
    ctx.fillStyle = '#fff';
    for (const d of parts) ctx.fill(new Path2D(d));
    ctx.restore();
    const px = ctx.getImageData(0, 0, S, S).data;
    let ink = 0, x0 = S, y0 = S, x1 = -1, y1 = -1;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const a = px[(y * S + x) * 4 + 3] / 255;
        if (a < 0.04) continue;
        ink += a;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    out.push({ name, ink: +(ink / (S * S) * 100).toFixed(2), w: x1 - x0 + 1, h: y1 - y0 + 1 });
  }
  return out;
}, [DRAW_ICONS, DRAW_BOX]);

rows.sort((a, b) => b.ink - a.ink);
const inks = rows.map((r) => r.ink).sort((a, b) => a - b);
const med = inks[Math.floor(inks.length / 2)];
console.log(`${rows.length} glyphs, median ink ${med}% of the 28 box\n`);
console.log('  ink%   box     x median  name');
for (const r of rows) {
  const x = r.ink / med;
  const flag = x > 1.9 || x < 0.5 ? '  <<<' : '';
  console.log(`  ${String(r.ink).padStart(5)}  ${String(r.w).padStart(2)}x${String(r.h).padEnd(2)}  ${x.toFixed(2).padStart(6)}    ${r.name}${flag}`);
}
await browser.close();
