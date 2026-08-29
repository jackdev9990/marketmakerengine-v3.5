/* Screenshot the fresh-tab menu at two widths - it must hang off the top-left corner. */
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

const out = process.argv[2] ?? '.';
const browser = await chromium.launch({ executablePath: findChromium() });
for (const w of [1600, 900, 520]) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } });
  await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ fresh: true, name: 'New Tab', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
        timeframe: '15m', tick: 100, date: null }],
      active: 0,
    }));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  let f = null;
  for (let i = 0; i < 60 && !f; i++) {
    for (const fr of page.frames()) {
      if (await fr.locator('.newtab-menu').count().catch(() => 0)) { f = fr; break; }
    }
    if (!f) await page.waitForTimeout(500);
  }
  if (!f) { console.log(w + ': FAIL no menu'); await page.close(); continue; }
  await page.waitForTimeout(800);
  const box = await f.locator('.newtab-menu').boundingBox();
  const rows = await f.locator('.newtab-mrow').count();
  const cols = await f.locator('.newtab-mcol').count();
  console.log(w + ': menu at x=' + Math.round(box.x) + ' y=' + Math.round(box.y)
    + ' w=' + Math.round(box.width) + ' h=' + Math.round(box.height)
    + ' rows=' + rows + ' stray-cols=' + cols);
  await page.screenshot({ path: join(out, 'newtab-' + w + '.png') });
  await page.close();
}
await browser.close();
