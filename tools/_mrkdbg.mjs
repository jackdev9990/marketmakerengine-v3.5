/* DEBUG: what does the dOpen marker's price label look like? Seeds the day group with prices ON
   and screenshots the chart + a close-up of the right edge, desktop-fresh profile, phone. */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
  const st = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  st.markers = { show: true };
  st.mrkDay = Object.assign({}, st.mrkDay, { enable: true, open: true, high: true, low: true, labels: true, labelsBordered: true, prices: true, pricesBordered: true });
  for (let i = 1; i <= 60; i++) localStorage.setItem('orderflow.migrated.' + i, String(true));
  localStorage.setItem('settings.v7', JSON.stringify(st));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(10000);
const diag = await page.evaluate(() => {
  try {
    const st = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const d = window.__mrkDiag;
    const val = typeof d === 'function' ? d() : d;
    return JSON.stringify({
      openLabelPos: st.mrkDay?.openLabelPos,
      openPricePos: st.mrkDay?.openPricePos,
      flag: localStorage.getItem('orderflow.migrated.mrkDOpenRight'),
      dopen: String(val).match(/dopen=[\d.]+/)?.[0],
    });
  } catch (e) { return 'diag err: ' + e; }
});
console.log('DIAG:', diag);
console.log('ERRORS:', errs.length, errs.slice(0, 4).join(' | '));
/* pan back in time so the daily-open level (the UTC midnight price) enters the view */
const session = await page.context().newCDPSession(page);
const y = 400;
for (let k = 0; k < 6; k++) {
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 260, y }] });
  await page.waitForTimeout(50);
  for (let i = 1; i <= 6; i++) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 260 + i * 55, y }] });
    await page.waitForTimeout(30);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(350);
}
await page.waitForTimeout(2500);
await page.screenshot({ path: '_mrk/s35-dopen-pan.png' });
console.log('SHOTS TAKEN');
await browser.close();
