/* Magnify a region of an existing PNG 4x, nearest-neighbour, using the browser's canvas. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
const [src, out, X, Y, W, H, Z] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage();
const b64 = readFileSync(src).toString('base64');
const res = await page.evaluate(async ({ b64, x, y, w, h, z }) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = w * z; c.height = h * z;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
  return c.toDataURL('image/png').split(',')[1];
}, { b64, x: +X, y: +Y, w: +W, h: +H, z: +(Z || 4) });
writeFileSync(out, Buffer.from(res, 'base64'));
await browser.close();
console.log('ok', out);
