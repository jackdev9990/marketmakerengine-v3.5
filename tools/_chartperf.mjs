/* WHAT THE CHART COSTS UNDER THE HAND.
 *
 * "Smooth" is not a colour and not a shape - it is the ninety-fifth percentile frame time while
 * something is moving. A chart that renders a beautiful still frame and drops to twenty a second
 * under a drag feels cheap in a way no screenshot will ever show, and this is the only instrument
 * that can see it.
 *
 * Drives the real gestures on the real chart with a real tape behind it - idle, pan, zoom by
 * wheel, price-axis scale, and crosshair sweep - and reports the budget that matters: how many
 * frames missed 16.7ms.
 *
 *   node tools/_chartperf.mjs [dpr]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DPR = Number(process.argv[2] ?? 1.5);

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
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, deviceScaleFactor: DPR });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`http://localhost:${process.env.LCPORT || 8080}/${process.env.LCQS || ''}`, { waitUntil: 'domcontentloaded' });
const fh = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const d = f.contentDocument;
    if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frame = await fh.asElement().contentFrame();
await page.waitForTimeout(4000);
const box = await frame.locator('#chart').boundingBox();

const start = () => frame.evaluate(() => {
  window.__fps = [];
  window.__fpsOn = true;
  let last = performance.now();
  const tick = (t) => {
    if (!window.__fpsOn) return;
    window.__fps.push(t - last);
    last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const stop = () => frame.evaluate(() => { window.__fpsOn = false; return window.__fps.slice(2); });

const report = (label, ms) => {
  if (!ms.length) { console.log(`${label.padEnd(24)} no frames`); return; }
  const s = [...ms].sort((a, b) => a - b);
  const q = (f) => s[Math.min(s.length - 1, Math.floor(s.length * f))];
  const over = ms.filter((v) => v > 16.7).length;
  const bad = ms.filter((v) => v > 33).length;
  console.log(
    `${label.padEnd(24)} ${String(ms.length).padStart(4)} frames`
    + `  median ${q(0.5).toFixed(1)}  p95 ${q(0.95).toFixed(1)}  worst ${s[s.length - 1].toFixed(1)}ms`
    + `  >16.7ms ${(over / ms.length * 100).toFixed(0)}%  >33ms ${(bad / ms.length * 100).toFixed(0)}%`,
  );
};

const cx = box.x + box.width * 0.55;
const cy = box.y + box.height * 0.45;

await start();
await page.waitForTimeout(2500);
report('idle', await stop());

/* PAN: the gesture the chart spends most of its life in. */
await page.mouse.move(cx, cy);
await start();
await page.mouse.down();
for (let i = 1; i <= 50; i++) {
  await page.mouse.move(cx - i * 6, cy);
  await page.waitForTimeout(10);
}
await page.mouse.up();
report('panning', await stop());
await page.waitForTimeout(600);

/* ZOOM: every step re-buckets the whole visible window. */
await page.mouse.move(cx, cy);
await start();
for (let i = 0; i < 22; i++) {
  await page.mouse.wheel(0, i % 2 ? 120 : -120);
  await page.waitForTimeout(45);
}
report('zooming by wheel', await stop());
await page.waitForTimeout(600);

/* PRICE AXIS SCALE: a drag that changes the vertical scale on every frame. */
const ax = box.x + box.width - 24;
await page.mouse.move(ax, cy);
await start();
await page.mouse.down();
for (let i = 1; i <= 40; i++) {
  await page.mouse.move(ax, cy + i * 4);
  await page.waitForTimeout(10);
}
await page.mouse.up();
report('scaling the axis', await stop());
await page.waitForTimeout(600);

/* CROSSHAIR: no layout change at all, just the readout following the hand - so this is the pure
   cost of the hover chrome, and it should be nearly free. */
await start();
for (let i = 0; i < 60; i++) {
  await page.mouse.move(box.x + 80 + i * 12, cy + Math.sin(i / 6) * 90);
  await page.waitForTimeout(10);
}
report('crosshair sweep', await stop());

const diag = await frame.evaluate(() => ({
  bars: (window.__colEdges || []).length,
  mode: document.title,
}));
console.log(`\n${diag.bars} bar columns on screen, dpr ${DPR}`);
if (errs.length) console.log('CONSOLE ERRORS: ' + [...new Set(errs)].slice(0, 4).join(' | '));
await browser.close();
