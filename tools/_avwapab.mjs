/* The same crossing, at 1:1, for A/B on the stroke. node tools/_avwapab.mjs <out> <tag> */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) { const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  }
  throw new Error('no chromium');
}
const OUT = process.argv[2];
const TAG = process.argv[3];
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 1 });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1000);
/* A FIXED anchor and a frozen view, so two runs differ only in what changed in the paint. */
await page.evaluate(() => {
  const key = 'orderflow.drawings.bybit:BTCUSD';
  const t = Math.floor((Date.now() - 3 * 3600e3) / 900e3) * 900e3;
  localStorage.setItem(key, JSON.stringify([{ id: 'ab', type: 'avwap', width: 2, points: [{ t, price: 0 }] }]));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
writeFileSync(join(OUT, `ab-${TAG}.png`), await page.screenshot());
await browser.close();
