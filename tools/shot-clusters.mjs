/* Photograph every cluster type, at two zoom levels, into one directory.
 *
 *   node tools/shot-clusters.mjs out/dir [width] [height]
 *
 * The cluster grid is the product's face and it can only be judged by looking at it. This drives
 * the real app - the shell, the panel frame, the live data - sets the mode through ?set= and takes
 * a full frame plus a tight crop of the right-hand bars, where the cells are biggest.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2] ?? 'clusters';
const W = Number(process.argv[3] ?? 1680);
const H = Number(process.argv[4] ?? 1000);
const ONLY = process.argv[5] ?? '';
const ZOOM_STEPS = Number(process.argv[6] ?? 4);

const MODES = [
  ['Volume Cluster', 'Volume'],
  ['Delta Cluster', 'Delta'],
  ['Bid-Ask Profile', 'Bid-Ask'],
  ['Volume Profile', 'Volume'],
  ['Delta Profile', 'Delta'],
  ['Delta Ladder', 'Bid-Ask'],
  ['Delta Ladder Profile', 'Bid-Ask'],
  ['Boxed Cluster', 'Bid-Ask'],
];

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

for (const [mode, text] of MODES) {
  if (ONLY && !mode.toLowerCase().includes(ONLY.toLowerCase())) continue;
  /* Straight to the CHART document, not the shell: ?set= lives on the chart frame, and the shell
     builds its panel URL from its own layout, so an override on the shell never reaches the chart. */
  const q = `set=chart.clusterMode:${encodeURIComponent(mode)}&set=chart.textMode:${encodeURIComponent(text)}`;
  await page.goto(`http://localhost:8080/chart.html?${q}`, { waitUntil: 'domcontentloaded' });
  const frame = page;
  await page.waitForSelector('body.chart-ready', { timeout: 60_000 });
  await page.waitForTimeout(3500);
  const box = await frame.locator('#chart').boundingBox();
  for (let i = 0; i < ZOOM_STEPS; i++) { await page.keyboard.press('+'); await page.waitForTimeout(90); }
  await page.waitForTimeout(700);
  await page.mouse.move(box.x + 6, box.y + 6);

  await page.screenshot({ path: join(DIR, `${slug(mode)}-wide.png`) });
  /* Tight on the right-hand bars, where a cell is at its largest and any seam, misfit number or
     smeared border shows at full size. */
  await page.screenshot({
    path: join(DIR, `${slug(mode)}-crop.png`),
    clip: { x: box.x + box.width * 0.55, y: box.y + box.height * 0.18, width: box.width * 0.42, height: box.height * 0.55 },
  });

  /* Zoomed further IN: the widest a cell ever gets, where every seam and misfit number is at
     full size. */
  for (let i = 0; i < 5; i++) { await page.keyboard.press('+'); await page.waitForTimeout(90); }
  await page.mouse.move(box.x + 6, box.y + 6);
  await page.waitForTimeout(900);
  await page.screenshot({
    path: join(DIR, `${slug(mode)}-zoom.png`),
    clip: { x: box.x + box.width * 0.30, y: box.y + box.height * 0.10, width: box.width * 0.55, height: box.height * 0.60 },
  });
  console.log(`  ${mode}`);
}

await browser.close();
if (errors.length) {
  console.log('CONSOLE ERRORS:');
  for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ' + e);
} else console.log('no console errors');
