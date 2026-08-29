/* Prove the doors into TPO Flow: the new-tab menu row and the chromeApi action the hub and the
 * phone view bar both call. A view in views.js that no door opens is a row that does nothing. */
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
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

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
if (!f) { console.log('FAIL: no new-tab menu'); await browser.close(); process.exit(1); }

const row = f.getByRole('button', { name: /TPO Flow/ }).first();
console.log('menu row present:', await row.count() > 0, 'enabled:', await row.isEnabled());
await row.click();
await f.waitForSelector('.tpf-canvas', { timeout: 20_000 });
console.log('the row opens the board: yes');
await page.waitForTimeout(6000);

/* And it survives a reload, which is what putting the view on the tab record is for. */
const saved = await f.evaluate(() => JSON.parse(localStorage.getItem('orderflow.tabs.v2')).tabs[0]);
console.log('tab record:', JSON.stringify({ name: saved.name, view: saved.view }));
await page.reload({ waitUntil: 'domcontentloaded' });
let f2 = null;
for (let i = 0; i < 60 && !f2; i++) {
  for (const fr of page.frames()) {
    if (await fr.locator('.tpf-canvas').count().catch(() => 0)) { f2 = fr; break; }
  }
  if (!f2) await page.waitForTimeout(500);
}
console.log('reopens on the board after a reload:', !!f2);
await page.waitForTimeout(4000);
await page.screenshot({ path: '_tpo/drive/13-door.png' });
console.log(errors.length ? 'ERRORS: ' + [...new Set(errors)].join('; ') : 'no page errors');
await browser.close();
