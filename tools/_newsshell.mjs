/* Scratch: put the news feed in the split grid the way a user would, and shoot it.
 *
 *   node tools/_newsshell.mjs [port]
 *
 * Chart on the left, news on the right, from the Add Widget drawer - which is the layout the owner
 * asked for in as many words ("you can have half split screen, so you can have this on the right
 * side"). Also proves the widget card exists, the cell reloads onto the feed, and nothing in
 * either document throws.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const PORT = process.argv[2] ?? '8080';
const OUT = '_news';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);
console.log('shell cells at start:', await page.locator('iframe').count());

/* The drawer, then the News card. */
/* The drawer lives in the shell and is opened by the panel's File menu, which routes a
   shell-action message up. Posting that message is the same door, without driving two menus. */
await page.evaluate(() => window.postMessage({ t: 'shell-action', name: 'addWidget' }, '*'));
await page.waitForSelector('.aw', { timeout: 8000 });
const cards = await page.locator('.aw-card, .aw-item').count();
console.log('widget cards:', cards);
await page.locator('.aw').getByText('News', { exact: true }).first().click();
await page.waitForTimeout(4000);
const frames = page.frames().filter((f) => f.url().includes('view=news'));
console.log('cells:', await page.locator('iframe').count(), 'news cells:', frames.length);
if (frames.length) {
  await frames[0].waitForSelector('.nw-row', { timeout: 20_000 });
  console.log('rows in the news cell:', await frames[0].locator('.nw-row').count());
}
await page.screenshot({ path: join(OUT, 'split.png') });

/* Reload: the cell must come back as the feed, not as a chooser. */
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
const after = page.frames().filter((f) => f.url().includes('view=news'));
console.log('after reload, news cells:', after.length);
if (after.length) {
  await after[0].waitForSelector('.nw-row', { timeout: 20_000 });
  console.log('rows after reload:', await after[0].locator('.nw-row').count());
}
await page.screenshot({ path: join(OUT, 'split-reload.png') });

await browser.close();
console.log(errors.length ? `CONSOLE ERRORS:\n  ${errors.slice(0, 8).join('\n  ')}` : 'no console errors');
