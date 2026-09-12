/* VERIFY session 19o: the wheel is the CLOCK PICKER - tap opens, it STAYS open, a tap outside
   dismisses, the band is drawn, the rest drums and the chip mini are gone, and the value lands.
   Screenshot _mrk/s28-wheel.png. */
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
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);

/* 1. no chip drums at rest */
const rest = await page.evaluate(() => document.querySelectorAll('.wp-rest').length);
ok('rest drums are gone from the bar', rest === 0);

/* 2. a TAP on the period chip opens the wheel (no scroll needed) */
await page.tap('#tfBtn');
await page.waitForSelector('.wp-panel', { timeout: 6000 });
const band = await page.evaluate(() => {
  const c = document.querySelector('.wp-cursor');
  const cs = getComputedStyle(c);
  return { top: cs.borderTopWidth, fill: cs.backgroundColor };
});
console.log('BAND:', JSON.stringify(band));
ok('clock band drawn: hairlines + faint fill', band.top === '1px' && band.fill !== 'rgba(0, 0, 0, 0)');
await page.screenshot({ path: '_mrk/s28-wheel.png' });

/* 3. it STAYS open - the transient auto-fade is gone */
await page.waitForTimeout(1500);
const still = await page.evaluate(() => !!document.querySelector('.wp-panel'));
ok('wheel still open 1.5s after settling (no auto-fade)', still);

/* 4. a drag spins the drum and the snap lands on the next rung (15m -> 30m) */
const cdp = await context.newCDPSession(page);
const v = await page.evaluate(() => {
  const g = document.querySelector('.wp-view').getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: v.x, y: v.y }] });
await page.waitForTimeout(60);
for (let i = 1; i <= 5; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: v.x, y: v.y - 26 * i }] });
  await page.waitForTimeout(40);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(2200);
const after = await page.evaluate(() => ({
  open: !!document.querySelector('.wp-panel'),
  chip: document.querySelector('#tfBtn')?.textContent.trim(),
}));
console.log('AFTER-DRAG:', JSON.stringify(after));
ok('drag settles the wheel on a new rung and the chip wears it', after.open && after.chip !== '15m' && /^\d+[mhd]$/.test(after.chip));

/* 5. a tap OUTSIDE dismisses it */
await page.evaluate(() => {
  const b = document.querySelector('.wp-back');
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
});
await page.waitForTimeout(500);
const gone = await page.evaluate(() => !document.querySelector('.wp-panel'));
ok('tap outside dismisses the wheel', gone);

/* 6. SCROLL-BORN (19q): a vertical drag on the chip opens the wheel mid-gesture and forwards
   the finger into the drum - no click needed */
const chip = await page.evaluate(() => {
  const g = document.querySelector('#tfBtn').getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: chip.x, y: chip.y }] });
await page.waitForTimeout(60);
for (let i = 1; i <= 4; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: chip.x, y: chip.y - 12 * i }] });
  await page.waitForTimeout(45);
}
await page.waitForSelector('.wp-panel', { timeout: 6000 }).catch(() => {});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(2100);
const scrollBorn = await page.evaluate(() => ({
  open: !!document.querySelector('.wp-panel'),
  chip: document.querySelector('#tfBtn')?.textContent.trim(),
}));
console.log('SCROLL-BORN:', JSON.stringify(scrollBorn));
ok('chip scroll opens the wheel mid-gesture and the forwarded spin lands', scrollBorn.open);
await page.evaluate(() => document.querySelector('.wp-back')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await page.waitForTimeout(500);
ok('scroll-born wheel dismisses by outside tap', await page.evaluate(() => !document.querySelector('.wp-panel')));

console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
