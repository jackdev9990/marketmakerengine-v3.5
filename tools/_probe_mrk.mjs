/* 21z.3 - WHICH markers code does the page actually execute?
 * Records: the resource entries for markers.js, an in-module window flag injected via route
 * rewrite, the boot-time import outcome, and whether drawMarkers or the drawLevels stub ran.
 *   node tools/_probe_mrk.mjs
 */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) return join(root, d, sub, 'chrome.exe');
  }
  throw new Error('no chromium');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.25 });
page.on('pageerror', (e) => console.log('pageerror:', e.message));

/* Rewrite markers.js AS THE PAGE FETCHES IT: stamp a window flag from inside the module body. */
let served = 0;
await page.route('**/lib/markers.js*', async (route) => {
  const res = await route.fetch();
  let body = await res.text();
  served++;
  body += '\n;window.__MRK_MODULE_RAN = (window.__MRK_MODULE_RAN || 0) + 1;';
  await route.fulfill({ response: res, body });
});

await page.goto('https://app.liquiditycharts.xyz/chart.html?static=25', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('canvas', { timeout: 30000 });
await page.waitForTimeout(9000);

const out = await page.evaluate(() => ({
  moduleRan: window.__MRK_MODULE_RAN || 0,
  res: performance.getEntriesByType('resource')
    .filter((e) => /markers/i.test(e.name))
    .map((e) => ({ url: e.name, size: e.transferSize, decoded: e.decodedBodySize })),
  legend: [...document.querySelectorAll('*')].some((el) => el.textContent === 'Auto Markers'),
}));
console.log(JSON.stringify(out, null, 1));
console.log('route rewrites served:', served);

await browser.close();