/* VERIFY session 19l: the rest drums follow the view - visible on the chart, GONE on the
   watchlist (no stray wheel floating over it), hidden while their own wheel spins, back on
   return. Screenshots _mrk/s28-*.png. */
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
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSDT']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
const drumState = () => page.evaluate(() => [...document.querySelectorAll('.wp-rest')].map((b) => b.style.display !== 'none'));

/* 1. chart tab: drums on */
await page.waitForFunction(() => document.querySelectorAll('.wp-rest').length === 2, null, { timeout: 20000 });
ok('chart: both rest drums pre-shown', (await drumState()).every(Boolean));
await page.screenshot({ path: '_mrk/s28-chart.png' });

/* 2. wheel open (chip scroll gesture - taps open nothing on phone): drums step down; back on close */
const chipHit = await page.evaluate(() => {
  const b = document.querySelector('#tfBtn');
  const g = b.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
const cdp2 = await context.newCDPSession(page);
await cdp2.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: chipHit.x, y: chipHit.y }] });
await page.waitForTimeout(60);
for (let i = 1; i <= 4; i++) {
  await cdp2.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: chipHit.x, y: chipHit.y - 12 * i }] });
  await page.waitForTimeout(40);
}
await cdp2.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForSelector('.wp-panel', { timeout: 6000 }).catch(() => {});
await page.waitForTimeout(500);
const wheelUp = await page.evaluate(() => !!document.querySelector('.wp-panel'));
const onWheel = await drumState();
console.log('WHEEL-UP:', wheelUp, 'DRUMS-WHILE-WHEEL:', JSON.stringify(onWheel));
ok('wheel open: rest drums hidden', wheelUp && (onWheel.length === 0 || onWheel.every((v) => !v)));
await page.screenshot({ path: '_mrk/s28-wheel.png' });
/* outside pointerdown on the backdrop dismisses the wheel */
await page.evaluate(() => {
  const back = document.querySelector('.wp-back');
  back?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
});
await page.waitForTimeout(600);
const wheelDown = await page.evaluate(() => !document.querySelector('.wp-panel'));
const afterClose = await drumState();
console.log('WHEEL-CLOSED:', wheelDown, 'DRUMS-AFTER:', JSON.stringify(afterClose));
ok('wheel closed: drums return', wheelDown && afterCache(afterClose));
function afterCache(s) { return s.length === 2 && s.every(Boolean); }
/* 3. watchlist view: no stray wheel over the list */
await page.tap('#dock .dock-btn:nth-child(1)').catch(() => {});
await page.waitForSelector('.wlp-row', { timeout: 30000 });
await page.waitForTimeout(900);
const onView = await drumState();
console.log('DRUMS-ON-WATCHLIST:', JSON.stringify(onView));
ok('watchlist: no stray drums floating over the list', onView.length === 0 || onView.every((v) => !v));
await page.screenshot({ path: '_mrk/s28-watchlist.png' });

/* 4. back to the chart: drums return */
await page.tap('#dock .dock-btn:nth-child(2)').catch(() => {});
await page.waitForTimeout(1200);
const back = await drumState();
console.log('DRUMS-BACK-ON-CHART:', JSON.stringify(back));
ok('back on chart: both drums return', back.length === 2 && back.every(Boolean));
await page.screenshot({ path: '_mrk/s28-return.png' });

console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
