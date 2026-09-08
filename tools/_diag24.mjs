/* DIAG session 19g: liquidation map flow + the watchlist delete plate's current look. */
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
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true }],
    active: 0,
  }));
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSDT']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);

/* 1. + -> Liquidation map */
await page.click('.mtabs-add');
await page.waitForSelector('.msheet-row', { timeout: 8000 });
const labels = await page.evaluate(() => [...document.querySelectorAll('.msheet-row')].map((r) => r.textContent.trim()));
console.log('SHEET ROWS:', JSON.stringify(labels));
await page.evaluate(() => {
  const row = [...document.querySelectorAll('.msheet-row')].find((r) => /liquidation map/i.test(r.textContent || ''));
  if (!row) throw new Error('no liq map row');
  row.click();
});
await page.waitForTimeout(5000);
const st = await page.evaluate(() => {
  const t = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || '{"tabs":[]}');
  return {
    n: t.tabs.length,
    active: t.active,
    last: t.tabs[t.tabs.length - 1],
    chooser: !!document.querySelector('.newtab') && !document.querySelector('.newtab').hidden,
    canvases: [...document.querySelectorAll('canvas')].map((c) => ({ w: c.width, h: c.height })).slice(0, 3),
  };
});
console.log('LIQMAP STATE:', JSON.stringify(st));
await page.screenshot({ path: '_mrk/s24-liqmap.png' });

/* 2. reuse: + -> Liquidation map again - switch, no twin */
await page.click('.mtabs-add');
await page.waitForSelector('.msheet-row', { timeout: 8000 });
await page.evaluate(() => {
  const row = [...document.querySelectorAll('.msheet-row')].find((r) => /liquidation map/i.test(r.textContent || ''));
  row.click();
});
await page.waitForTimeout(2500);
const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.tabs.v2') || '{"tabs":[]}').tabs.length);
console.log('after 2nd liq map, tabs:', st2);

/* 3. the delete plate: swipe and photograph */
await page.tap('#dock .dock-btn:nth-child(1)').catch((e) => console.log('dock:', String(e).slice(0, 80)));
await page.waitForSelector('.wlp-row', { timeout: 30000 });
await page.waitForTimeout(1200);
const cdp = await context.newCDPSession(page);
await page.screenshot({ path: '_mrk/s24-plate-rest.png' });
const rowHit = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.wlp-row')][0];
  const g = row.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 130), y: g.y + g.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rowHit.x, y: rowHit.y }] });
for (let i = 1; i <= 4; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: rowHit.x + (-90 * i) / 4, y: rowHit.y }] });
  await page.waitForTimeout(40);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(600);
await page.screenshot({ path: '_mrk/s24-plate-swiped.png' });

console.log('ERRORS:', JSON.stringify(errs.slice(0, 10)));
await browser.close();
console.log('DIAG DONE');
