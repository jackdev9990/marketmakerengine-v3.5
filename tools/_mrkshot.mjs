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
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
await page.screenshot({ path: '_mrk/00-chart-default.png' });

const pages = process.argv.slice(2);
for (const p of pages) {
  await page.evaluate((id) => { location.hash = '#settings/' + id; window.dispatchEvent(new HashChangeEvent('hashchange')); }, p);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `_mrk/pg-${p}.png` });
}
const dump = await page.evaluate(() => {
  const w = document.querySelector('.win');
  return w ? w.outerHTML : '(no .win)';
});
console.log(dump.slice(0, 6000));
await browser.close();
console.log(errors.length ? 'ERRORS: ' + errors.slice(0,6).join(' | ') : 'no console errors');
