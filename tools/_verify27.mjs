/* VERIFY session 19j: (1) the delete plate is a square red slab, not a disc, (2) the alert badge
   wears the ALARM-CLOCK glyph (bells - more parts than the plain clock), (3) the period and tick
   chips pre-show their wheel neighbours at rest (.wp-rest drums), (4) swipe still settles.
   Screenshots _mrk/s27-*.png. */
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
  localStorage.setItem('orderflow.alerts.bybit:BTCUSD', JSON.stringify([
    { id: 'probe1', price: 73000, side: 'below', note: 'probe', createdAt: Date.now(), armed: true },
  ]));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);

/* 1. rest drums: two, showing the neighbours each side of the current rung */
const drums = await page.evaluate(() => {
  return [...document.querySelectorAll('.wp-rest')].map((b) => ({
    shown: b.style.display !== 'none',
    rungs: [...b.querySelectorAll('span')].map((s) => s.textContent),
  }));
});
console.log('DRUMS:', JSON.stringify(drums));
ok('two rest drums pre-shown', drums.length === 2 && drums.every((d) => d.shown));
ok('period drum shows 10m / 15m / 30m', !!drums[0] && drums[0].rungs.join('|') === '10m|15m|30m');
ok('tick drum shows a centre rung with two different neighbours', !!drums[1] && drums[1].rungs[1] !== '' && drums[1].rungs[0] !== drums[1].rungs[1] && drums[1].rungs[2] !== drums[1].rungs[1]);
await page.screenshot({ path: '_mrk/s27-rest.png' });

/* 2. open the watchlist, then the badge wears the alarm-clock glyph (bells = extra parts) */
await page.waitForFunction(() => (localStorage.getItem('orderflow.catalogue.v1') || '').length > 100, null, { timeout: 45000 });
await page.tap('#dock .dock-btn:nth-child(1)').catch(() => {});
await page.waitForSelector('.wlp-row', { timeout: 30000 });
await page.waitForTimeout(1200);
const badge = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.wlp-row')].find((r) => /BTC/i.test(r.querySelector('.wlp-sym')?.textContent || ''));
  const b = row?.querySelector('.wlp-badge svg');
  if (!b) return null;
  return { parts: b.childNodes.length, circled: !!b.querySelector('circle') };
});
console.log('BADGE:', JSON.stringify(badge));
ok('badge svg is the alarm clock (three circles: body + two bells)', !!badge && badge.parts === 3 && badge.circled);
await page.locator('.wlp-row', { hasText: 'BTCUSD.P' }).first().locator('.wlp-mark').screenshot({ path: '_mrk/s27-badge-closeup.png' }).catch(() => {});

/* 3. square red slab: swipe the ETH row open, inspect the plate */
const cdp = await context.newCDPSession(page);
const rowHit = await page.evaluate(() => {
  const r = document.querySelectorAll('.wlp-row')[1];
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rowHit.x, y: rowHit.y }] });
await page.waitForTimeout(60);
for (let i = 1; i <= 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: rowHit.x - 84 * (i / 6), y: rowHit.y }] });
  await page.waitForTimeout(45);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(500);
const plate = await page.evaluate(() => {
  const r = document.querySelectorAll('.wlp-row')[1];
  const del = r.querySelector('.wl-del');
  const cs = getComputedStyle(del);
  const g = del.getBoundingClientRect();
  const row = r.getBoundingClientRect();
  return {
    swiped: r.classList.contains('swiped'),
    bg: cs.backgroundColor,
    radius: cs.borderRadius,
    fullHeight: Math.abs(g.height - row.height) < 1.5,
    squareW: Math.round(g.width),
  };
});
console.log('PLATE:', JSON.stringify(plate));
ok('swipe settles open on the square slab', plate.swiped);
ok('plate is flat red, square corners, full row height', /232, 84, 73|236, 69, 69|242, 54, 73/.test(plate.bg) && (plate.radius === '0px') && plate.fullHeight);
await page.screenshot({ path: '_mrk/s27-swiped.png' });

console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
