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
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('pageerror', (e) => console.log('PAGEERR', String(e)));
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
const before = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('orderflow.settings.v7') || 'null');
  return { markers: raw && raw.markers, keys: Object.keys(localStorage) };
});
console.log('BEFORE', JSON.stringify(before.markers), before.keys.join(','));
await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  raw.markers = { ...(raw.markers||{}), show: true };
  localStorage.setItem('orderflow.settings.v7', JSON.stringify(raw));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
const after = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('orderflow.settings.v7') || 'null');
  return raw && raw.markers;
});
console.log('AFTER', JSON.stringify(after));
await page.screenshot({ path: '_mrk/13-on.png' });
await page.screenshot({ path: '_mrk/13-crop.png', clip: { x: 850, y: 80, width: 650, height: 700 } });
await browser.close();
