/* WHAT DOES IT LOOK LIKE WHILE THE HAND IS ON IT?
 *
 * Every still we have ever taken of this tool was taken with the pointer parked somewhere else.
 * The report is about MOVING it, so this shoots mid-gesture: one frame while the profile is being
 * carried, one while an edge is being stretched, and one the instant the button comes up.
 *
 *   node tools/_frvpmove.mjs [outPrefix]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT = process.argv[2] ?? '_frvp/move';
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
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
/* THE CHART DIRECT, not through the shell. The shell is a grid of iframes that ten other
   sessions share a working tree with; when one of them is mid-edit the panel never reaches
   chart-ready and this probe times out on somebody else's file. `/chart.html` is the same
   document the panel loads, so the gesture under test is identical and the probe is not hostage
   to the shell booting. */
const URL0 = process.env.FRVP_ORIGIN || 'http://localhost:8080';
await page.goto(URL0 + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready')
  && document.getElementById('chart'), null, { timeout: 60_000 });
const frame = page;
await page.waitForTimeout(3500);
const box = await frame.locator('#chart').boundingBox();
const X = (f) => box.x + box.width * f;
const Y = (f) => box.y + box.height * f;

await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
await page.mouse.move(X(0.42), Y(0.45));
await page.mouse.down();
await page.mouse.move(X(0.60), Y(0.45), { steps: 8 });
await page.waitForTimeout(150);
/* MID-CREATION. The first thing anyone ever sees of this tool is the frame while the range is
   still being dragged out, and no shot we had ever caught it. */
await page.screenshot({ path: `${OUT}-a-drawing.png`, clip: { x: box.x + box.width * 0.30, y: box.y + box.height * 0.10, width: box.width * 0.60, height: box.height * 0.62 } });
await page.mouse.move(X(0.72), Y(0.45), { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(900);
const clip = { x: box.x + box.width * 0.30, y: box.y + box.height * 0.10, width: box.width * 0.60, height: box.height * 0.62 };
await page.screenshot({ path: `${OUT}-0-placed.png`, clip });

/* CARRY: press inside the histogram and move it, shooting halfway through. */
await page.mouse.move(X(0.46), Y(0.42));
await page.waitForTimeout(250);
await page.screenshot({ path: `${OUT}-1-hover.png`, clip });
await page.mouse.down();
await page.mouse.move(X(0.50), Y(0.38), { steps: 8 });
await page.waitForTimeout(120);
await page.screenshot({ path: `${OUT}-2-carrying.png`, clip });
await page.mouse.move(X(0.54), Y(0.36), { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}-3-dropped.png`, clip });

/* STRETCH: take the right anchor and pull it. */
const a = await frame.evaluate(() => (window.__frvpDiag ? [window.__frvpDiag.x0, window.__frvpDiag.x1] : null));
await page.mouse.move(X(0.80), Y(0.40));
await page.mouse.down();
await page.mouse.move(X(0.88), Y(0.40), { steps: 10 });
await page.waitForTimeout(120);
await page.screenshot({ path: `${OUT}-4-stretching.png`, clip });
await page.mouse.up();
await page.waitForTimeout(600);
await page.mouse.move(X(0.05), Y(0.05));
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}-5-rest.png`, clip });
console.log(OUT + '-{0-placed,1-hover,2-carrying,3-dropped,4-stretching,5-rest}.png', a || '');
await browser.close();
