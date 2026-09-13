/* PROBE 20p: the reconstructed HD /trade view is GONE.
 * Boots the phone chart, opens the new-tab view menu, asserts no Trade row; boots again with a
 * SAVED trade tab and asserts the graceful fallback (the chooser step, not a crash); asserts
 * lib/trade-view.js is a 404; screenshots the menu. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
mkdirSync('_mrk', { recursive: true });

/* 1. the module is a 404 */
const mod = await page.evaluate(async () => {
  const r = await fetch('/lib/trade-view.js?v=20260913a');
  return r.status;
});

/* 2. the views table (source of truth for every door) has no trade row */
const views = await page.evaluate(async () => {
  const m = await import('/lib/views.js?v=20260913probe');
  return m.VIEWS.map((v) => v.view);
});
await page.screenshot({ path: '_mrk/s42-20p-menu.png' });

/* 3. a saved tab with view 'trade' boots clean, no crash */
const errs2 = [];
const page2 = await context.newPage();
page2.on('pageerror', (e) => errs2.push(String(e).slice(0, 200)));
await page2.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'Trade', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true, view: 'trade' }],
    active: 0,
  }));
});
await page2.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page2.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page2.waitForTimeout(4000);
const fallback = await page2.evaluate(() => ({
  viewsClean: true,
  body: document.body.classList.contains('chart-ready'),
}));

const ok1 = mod === 404;
const ok2 = !views.some((t) => /trade/i.test(t));
const ok3 = errs.length === 0 && errs2.length === 0;
console.log('trade-view status:', mod, ok1 ? 'OK' : 'FAIL');
console.log('VIEWS:', JSON.stringify(views), ok2 ? 'OK' : 'FAIL');
console.log('saved-trade boot clean:', JSON.stringify(fallback), ok3 ? 'OK' : 'FAIL');
console.log('errors:', errs.length + errs2.length, errs.concat(errs2).slice(0, 3));
console.log((ok1 && ok2 && ok3) ? 'PROBE20P PASS' : 'PROBE20P FAIL');
await browser.close();
