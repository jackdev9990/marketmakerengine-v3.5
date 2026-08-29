/* The auto-marker tags at three vertical scales, so the crowded case is actually looked at.
 *   node tools/_mrktagshot.mjs [origin]      (defaults to localhost:8080; needs npm run serve)
 *   node tools/_mrktagshot.mjs https://liquiditycharts.xyz
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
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

mkdirSync('_mrktag', { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1.5 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
/* Every period, every level, labels and prices on - the worst case somebody can actually switch
   on - seeded into storage before the app boots, which is the only way in from outside. */
await page.addInitScript(() => {
  const flat = { chart: { clusterMode: 'Void', textMode: 'Void' } };
  for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
    flat[g] = { enable: true, labels: true, prices: true, lines: true, dashed: true };
    for (const l of ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']) flat[g][l] = true;
  }
  localStorage.setItem('orderflow.settings.v7', JSON.stringify(flat));
});
/* Production by default is wrong here - the squash drags need a chart that is already loaded -
   but the origin has to be reachable, because he reviews on the main domain. */
const ORIGIN = process.argv[2] ?? process.env.LC_ORIGIN ?? 'http://localhost:8080';
await page.goto(`${ORIGIN}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
await page.screenshot({ path: '_mrktag/1-all-levels.png' });

/* Now squash the price axis - which is what "zoom hard" does to a set of levels. */
const box = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
for (const [i, drag] of [140, 280].entries()) {
  await page.mouse.move(box.x + box.w - 30, box.y + box.h / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.w - 30, box.y + box.h / 2 + drag, { steps: 20 });
  await page.mouse.up();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `_mrktag/${i + 2}-squashed.png` });
}
await browser.close();
console.log(errors.length ? `ERRORS: ${errors.slice(0, 6).join(' | ')}` : 'no console errors');
