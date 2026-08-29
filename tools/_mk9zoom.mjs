/* Tight, magnified crops of a marker tag and its axis tag, to judge sharpness. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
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
const OUT = process.argv[2] ?? '_mk9/zoom.png';
const PATCH = JSON.parse(process.argv[3] ?? '{}');
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1 });
await page.addInitScript((patch) => {
  try {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (path, val) => {
      const parts = path.split('.');
      let o = s;
      for (const p of parts.slice(0, -1)) o = (o[p] = o[p] || {});
      o[parts[parts.length - 1]] = val;
    };
    set('markers.show', true);
    for (const k of Object.keys(patch)) set(k, patch[k]);
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
  } catch { /* nothing stored yet */ }
}, PATCH);
await page.goto((process.env.URL || 'http://localhost:8080') + '/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(11000);
/* Magnify the real pixels 4x with nearest-neighbour, so blur is blur and not the viewer's. */
const shots = [
  { name: 'name', x: 40, y: 150, w: 180, h: 60 },
  { name: 'price', x: 1330, y: 150, w: 170, h: 60 },
  { name: 'stack', x: 40, y: 590, w: 200, h: 70 },
];
for (const s of shots) {
  const buf = await page.screenshot({ clip: { x: s.x, y: s.y, width: s.w, height: s.h } });
  const b64 = buf.toString('base64');
  const scaled = await page.evaluate(async ({ b64, w, h }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w * 4; c.height = h * 4;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    x.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png').split(',')[1];
  }, { b64, w: s.w, h: s.h });
  const { writeFileSync } = await import('node:fs');
  writeFileSync(OUT.replace(/\.png$/, `-${s.name}.png`), Buffer.from(scaled, 'base64'));
}
await browser.close();
console.log('ok');
