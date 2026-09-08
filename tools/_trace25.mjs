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
page.on('console', (m) => errs.push('console: ' + m.type() + ' ' + m.text().slice(0, 120)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true }],
    active: 0,
  }));
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSDT']));
  /* log the gestures the row actually receives */
  window.__log = [];
  const orig = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (this.classList && this.classList.contains('wlp-row') && ['pointerdown','pointercancel','pointerup','touchmove'].includes(type)) {
      const tgt = this;
      orig.call(this, type, function (ev) { window.__log.push(type + (ev.pointerId != null ? ':' + ev.pointerId : '') + (type === 'touchmove' ? ' prev=' + (ev.defaultPrevented ? 'vetoed' : 'ok') : '')); if (fn) return fn.call(tgt, ev); }, opts);
    } else orig.call(this, type, fn, opts);
  };
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForFunction(() => (localStorage.getItem('orderflow.catalogue.v1') || '').length > 100, null, { timeout: 45000 });
await page.tap('#dock .dock-btn:nth-child(1)').catch(() => {});
await page.waitForSelector('.wlp-row', { timeout: 30000 });
await page.waitForTimeout(1200);
const cdp = await context.newCDPSession(page);
const rowHit = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wlp-row')];
  const r = rows[rows.length - 1];
  const g = r.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 120), y: g.y + g.height / 2, h: g.height };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rowHit.x, y: rowHit.y }] });
await page.waitForTimeout(700);
const mid = await page.evaluate(() => ({
  log: window.__log.splice(0),
  draggingRow: !!document.querySelector('.wlp-row.dragging'),
  ta: getComputedStyle(document.querySelector('.wlp-row')).touchAction,
}));
console.log('AFTER HOLD:', JSON.stringify(mid));
for (let i = 1; i <= 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: rowHit.x, y: rowHit.y - (rowHit.h + 6) * (i / 6) }] });
  await page.waitForTimeout(80);
}
const mid2 = await page.evaluate(() => ({ log: window.__log.splice(0), draggingRow: !!document.querySelector('.wlp-row.dragging') }));
console.log('AFTER MOVES:', JSON.stringify(mid2));
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(1200);
const fin = await page.evaluate(() => ({
  log: window.__log.splice(0),
  dom: [...document.querySelectorAll('.wlp-row .wlp-sym')].map((n) => n.textContent),
  favs: JSON.parse(localStorage.getItem('orderflow.favourites.v1') || '[]'),
}));
console.log('AFTER END:', JSON.stringify(fin));
console.log('ERRORS:', JSON.stringify(errs.slice(0, 6)));
await browser.close();
console.log('TRACE DONE');
