/* VERIFY session 19i: (1) the alert clock badge is its own white circle hanging off the logo's
   top-right corner, NOT clipped by it, (2) a real-touch swipe tracks the finger the whole way
   (no mid-gesture freeze) and settles on the open plate. Screenshot _mrk/s26-*.png. */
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
  localStorage.setItem('orderflow.alerts.bybit:BTCUSD', JSON.stringify([
    { id: 'probe1', price: 73000, side: 'below', note: 'probe', createdAt: Date.now(), armed: true },
  ]));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForFunction(() => (localStorage.getItem('orderflow.catalogue.v1') || '').length > 100, null, { timeout: 45000 });
await page.tap('#dock .dock-btn:nth-child(1)').catch(() => {});
await page.waitForSelector('.wlp-row', { timeout: 30000 });
await page.waitForTimeout(1800);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);

/* 1. the badge: exists on the BTC row, painted, and hangs OUTSIDE the logo circle */
const badge = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.wlp-row')].find((r) => /BTC/i.test(r.querySelector('.wlp-sym')?.textContent || ''));
  if (!row) return null;
  const b = row.querySelector('.wlp-badge');
  const mark = row.querySelector('.wlp-mark');
  if (!b || !mark) return null;
  const rb = b.getBoundingClientRect();
  const rm = mark.getBoundingClientRect();
  const cs = getComputedStyle(b);
  return {
    w: rb.width, h: rb.height,
    visible: rb.width > 0 && rb.height > 0 && cs.visibility !== 'hidden',
    bg: cs.backgroundColor,
    overhangRight: +(rm.right - rb.right).toFixed(1),   /* >0 means the badge leaves the circle */
    overhangTop: +(rb.top - rm.top).toFixed(1),
    corner: cs.top + '/' + cs.right,
  };
});
console.log('BADGE:', JSON.stringify(badge));
ok('badge exists and is painted', !!badge && badge.visible);
ok('badge is a white face', !!badge && (badge.bg === 'rgb(255, 255, 255)' || badge.bg === '#fff'));
ok('badge hangs outside the logo circle (right + top overhang)', !!badge && badge.overhangRight < 0 && badge.overhangTop < 0);
await page.screenshot({ path: '_mrk/s26-badge.png' });

/* 2. real-touch swipe: the row must track the finger at EVERY step and settle open */
const cdp = await context.newCDPSession(page);
const rowHit = await page.evaluate(() => {
  const r = document.querySelectorAll('.wlp-row')[1]; /* the ETH row; BTC keeps its badge shot */
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rowHit.x, y: rowHit.y }] });
await page.waitForTimeout(80);
const xs = [];
for (let i = 1; i <= 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: rowHit.x - 84 * (i / 6), y: rowHit.y }] });
  await page.waitForTimeout(50);
  const tx = await page.evaluate(() => {
    const r = document.querySelectorAll('.wlp-row')[1];
    return new DOMMatrixReadOnly(getComputedStyle(r.querySelector('.wl-in')).transform).m41;
  });
  xs.push(Math.round(tx));
}
console.log('TRACK:', JSON.stringify(xs));
ok('swipe tracks the finger and never freezes mid-slide', xs[5] <= -60 && xs.slice(1).every((v, i, a) => i === 0 || v <= a[i - 1]));
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(500);
const settled = await page.evaluate(() => {
  const r = document.querySelectorAll('.wlp-row')[1];
  const inner = r.querySelector('.wl-in');
  return {
    swiped: r.classList.contains('swiped'),
    tx: new DOMMatrixReadOnly(getComputedStyle(inner).transform).m41,
    stillSwiping: r.classList.contains('swiping'),
  };
});
console.log('SETTLED:', JSON.stringify(settled));
ok('swipe settles on the open plate', settled.swiped && Math.round(settled.tx) === -72 && !settled.stillSwiping);
await page.screenshot({ path: '_mrk/s26-swiped.png' });

console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
