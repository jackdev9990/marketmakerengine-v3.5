/* The liquidation ladder itself: the plot, and the readout a hovered level opens.
 *
 *   node tools/shot-liqmap.mjs out.png [origin] [coin]
 *
 * Two shots - the whole tab, and the same tab with the pointer parked on the thickest bar it can
 * find - because the two complaints this lane keeps getting are about the BARS ("too thick", "not
 * showing every one") and about what a bar SAYS, and neither survives being described.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'liqmap.png';
const ORIGIN = process.argv[3] ?? 'http://localhost:8080';
const COIN = process.argv[4] ?? 'BTC';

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

const b = await chromium.launch({ executablePath: findChromium() });
const page = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await page.goto(`${ORIGIN}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
await page.waitForTimeout(11_000);

await page.evaluate(() => document.querySelector('.tab-add')?.click());
await page.waitForSelector('.newtab-menu', { timeout: 15_000 });
await page.click('.newtab-mrow:has(.newtab-mlabel:text-is("Liquidation map"))');
const picker = await page.waitForSelector('.ip-root', { timeout: 8000 }).catch(() => null);
if (picker) {
  await page.fill('.ip-root input', COIN).catch(() => {});
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const mark = document.querySelector('.ip-root .ip-mark');
    (mark?.closest('button, [role="row"], .ip-row') ?? mark?.parentElement)?.click();
  });
}
await page.waitForTimeout(18_000);
await page.screenshot({ path: OUT });

/* The ladder is drawn flush to the right wall of the plot; the widest bar is the one worth
   pointing at, and the renderer already knows where every bar is. */
const box = await page.evaluate(() => {
  const bars = window.__liqBars?.() ?? [];
  if (!bars.length) return null;
  let best = null;
  for (const r of bars) if (!best || r.x < best.x) best = r;
  const cv = document.querySelector('canvas#chart');
  const rect = cv.getBoundingClientRect();
  return { x: rect.left + best.x + 6, y: rect.top + (best.y0 + best.y1) / 2, count: bars.length };
});
if (!box) {
  console.log(`${OUT} - no bars reported`);
} else {
  await page.mouse.move(box.x, box.y);
  await page.waitForTimeout(900);
  await page.screenshot({ path: OUT.replace(/\.png$/, '-hover.png') });
  console.log(`${OUT} and -hover.png; ${box.count} bars on screen`);
}
await b.close();
