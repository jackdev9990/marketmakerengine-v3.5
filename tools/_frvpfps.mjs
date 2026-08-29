/* WHAT DOES DRAGGING A PROFILE ACTUALLY COST?
 *
 * "Smooth" is not a colour and not a shape - it is the ninety-fifth percentile frame time while
 * the hand is moving. A chart that renders a beautiful still frame and drops to twenty a second
 * under the pointer feels cheap in a way no screenshot will ever show, and this is the only
 * instrument that can see it.
 *
 * Samples requestAnimationFrame inside the chart frame across three gestures - carrying the
 * profile, stretching its edge, and panning the chart with one placed - and reports the budget
 * that matters: how many frames missed 16.7ms.
 *
 *   node tools/_frvpfps.mjs [dpr]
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
const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: DPR });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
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
  let last = performance.now();
  window.__fpsOn = true;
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
  if (!ms.length) { console.log(`${label}: no frames`); return; }
  const s = [...ms].sort((a, b) => a - b);
  const p = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
  const over = ms.filter((v) => v > 16.7).length;
  const bad = ms.filter((v) => v > 33).length;
  console.log(
    `${label.padEnd(26)} frames ${String(ms.length).padStart(4)}`
    + `  median ${p(0.5).toFixed(1)}ms  p95 ${p(0.95).toFixed(1)}ms  worst ${s[s.length - 1].toFixed(1)}ms`
    + `  over 16.7ms: ${(over / ms.length * 100).toFixed(0)}%  over 33ms: ${(bad / ms.length * 100).toFixed(0)}%`,
  );
};

/* Baseline: a live chart with nothing placed on it, so the profile's cost is measured against
   what the chart costs anyway rather than against zero. */
await start();
await page.waitForTimeout(2500);
report('idle, no profile', await stop());

/* Place one across a good slice of the plot. */
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const y = box.y + box.height * 0.45;
await page.mouse.move(box.x + box.width * 0.30, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.60, y, { steps: 12 });
await page.mouse.up();
await page.mouse.move(box.x + 20, box.y + 10);
await page.waitForTimeout(1200);

await start();
await page.waitForTimeout(2500);
report('idle, one profile', await stop());

const d = await frame.evaluate(() => window.__frvpDiag || {});
const gesture = async (label, from, to, yy) => {
  await page.mouse.move(from, yy);
  await page.waitForTimeout(200);
  await start();
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(from + (to - from) * (i / 40), yy);
    await page.waitForTimeout(12);
  }
  await page.mouse.up();
  const ms = await stop();
  report(label, ms);
  await page.waitForTimeout(400);
};

await gesture('carrying the profile', box.x + d.x0 + d.maxW * 0.5, box.x + d.x0 + d.maxW * 0.5 + 260, y);
const d2 = await frame.evaluate(() => window.__frvpDiag || {});
await gesture('stretching its edge', box.x + box.width * 0.60 + 260, box.x + box.width * 0.60 + 480, y);
void d2;
await gesture('panning with one placed', box.x + box.width * 0.80, box.x + box.width * 0.45, box.y + box.height * 0.8);

console.log('');
const diag = await frame.evaluate(() => window.__frvpDiag || {});
console.log(`profile: ${diag.rows} rows over ${diag.bars} bars, ${Math.round(diag.maxW)}px wide, crisp=${diag.crispFrame}`);
await browser.close();
