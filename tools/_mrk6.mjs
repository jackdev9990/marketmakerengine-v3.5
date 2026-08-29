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
page.on('console', (m) => { const t = m.text(); if (t.startsWith('MRKTRACE')) console.log(t.slice(0,1400)); });
await page.addInitScript(() => {
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    if (k === 'orderflow.settings.v7') {
      let show = null;
      try { show = JSON.parse(v).markers.show; } catch {}
      console.log('MRKTRACE write markers.show=' + show + '\n' + new Error().stack);
    }
    return orig.call(this, k, v);
  };
});
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  raw.markers.show = true;
  localStorage.setItem('orderflow.settings.v7', JSON.stringify(raw));
});
console.log('--- reload ---');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
console.log('AFTER', await page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.settings.v7')).markers.show));
await browser.close();
