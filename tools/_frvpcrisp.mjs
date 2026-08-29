/* HOW OFTEN IS THE CHART ACTUALLY "STILL"?
 *
 * The whole lattice discipline - the footprint's cell edges, its digits, and now the profile -
 * hangs off one flag: crisp, which is true when this frame's viewport signature matches the last
 * one. On a chart with a LIVE TAPE the price scale is autoscaled from the bars, so every print
 * that moves the high or the low changes that signature. If the answer here is "rarely", then
 * none of that sharpening is reaching the screen the owner is actually looking at.
 */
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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1.5 });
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

/* Sampled off the drawing layer's own geometry, which is handed the same flag the bars get. */
await frame.evaluate(() => {
  window.__crispLog = { frames: 0, crisp: 0 };
  const c = document.getElementById('chart');
  const obs = () => {
    const g = window.__toolGeomPeek;
    if (g) { window.__crispLog.frames++; if (g.crisp) window.__crispLog.crisp++; }
    requestAnimationFrame(obs);
  };
  void c; obs();
});
/* The flag is not on window, so read it where it IS: the profile writes its own diagnostic every
   paint, and the chart hands the same geometry to both. A profile has to exist for that. */
const box = await frame.locator('#chart').boundingBox();
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const y = box.y + box.height * 0.45;
await page.mouse.move(box.x + box.width * 0.34, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.62, y, { steps: 12 });
await page.mouse.up();
await page.mouse.move(box.x + 20, box.y + 10);
await page.waitForTimeout(1500);

const samples = [];
for (let i = 0; i < 40; i++) {
  samples.push(await frame.evaluate(() => (window.__frvpDiag || {}).crispFrame));
  await page.waitForTimeout(250);
}
const known = samples.filter((v) => v !== undefined);
const on = known.filter(Boolean).length;
console.log(`samples with a value: ${known.length} of ${samples.length}`);
console.log(`crisp was true in ${on} of ${known.length}  (${known.length ? Math.round(on / known.length * 100) : 0}%)`);
await browser.close();
