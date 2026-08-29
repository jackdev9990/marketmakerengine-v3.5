/* The anchored VWAP on a phone. node tools/_avwapphone.mjs <out> <tag> */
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
const TAG = process.argv[3] || 'phone';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
});
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith('orderflow.drawings.'))
    || 'orderflow.drawings.bybit:BTCUSD';
  localStorage.setItem(key, JSON.stringify([{
    id: 'ph1', type: 'avwap', width: 2, points: [{ t: Math.floor((Date.now() - 3600e3) / 900e3) * 900e3, price: 0 }],
  }]));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
console.log('keys', await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('orderflow.drawings.')).map((k) => `${k}=${localStorage.getItem(k)}`)));
writeFileSync(join(OUT, `${TAG}.png`), await page.screenshot());
console.log('errors', errs.slice(0, 5));
await browser.close();
