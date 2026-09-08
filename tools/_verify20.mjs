/* VERIFY session 19b: watchlist swipe-to-reveal-delete + the crosshair tag's alert seed (+).
   Screenshots into _mrk/s20-*.png. */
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
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 140)); });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
const cdp = await context.newCDPSession(page);
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const swipe = async (x, y, dx) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 4; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 4, y }] });
    await page.waitForTimeout(40);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const tapCanvas = async (x, y) => {
  await page.evaluate(({ x, y }) => {
    document.getElementById('chart').dispatchEvent(new PointerEvent('pointerdown', {
      clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, bubbles: true,
    }));
  }, { x, y });
};
/* ---- 1. watchlist: open the view (seed favourites; centre the hub row in its scroller) ---- */
await page.evaluate(() => {
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSDT']));
});
/* the phone watchlist pairs favourites against the catalogue - wait for the boot warm to land */
await page.waitForFunction(() => (localStorage.getItem('orderflow.catalogue.v1') || '').length > 100, null, { timeout: 45000 });
await page.tap('.mtabs-more').catch(() => {});
await page.waitForTimeout(700);
await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => /watch/i.test(b.textContent));
  let n = r;
  while (n && n.scrollHeight <= n.clientHeight + 2) n = n.parentElement;
  if (n && r) {
    const rr = r.getBoundingClientRect();
    const nr = n.getBoundingClientRect();
    n.scrollTop += rr.top - (nr.top + nr.height / 2);
  }
});
await page.waitForTimeout(300);
const hubHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => /watch/i.test(b.textContent));
  if (!r) return null;
  const g = r.getBoundingClientRect();
  const n = document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2);
  return n && r.contains(n) ? { x: g.x + g.width / 2, y: g.y + g.height / 2 } : null;
});
if (!hubHit) { console.log('FAIL watchlist row not in hub'); await browser.close(); process.exit(1); }
await tap(hubHit.x, hubHit.y);
await page.waitForSelector('.wlp-row', { timeout: 45000 });
await page.waitForTimeout(1200);
const rows0 = await page.evaluate(() => ({
  in: document.querySelectorAll('.wlp-row .wl-in').length,
  del: document.querySelectorAll('.wlp-row .wl-del').length,
  first: document.querySelector('.wlp-row .wlp-sym')?.textContent,
}));
console.log('WL0:', JSON.stringify(rows0));
ok('watchlist: rows rebuilt with inner + delete plate', rows0.in >= 2 && rows0.del === rows0.in);
/* ---- 2. swipe the BTCUSD row left: plate reveals ---- */
const rowHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.wlp-row')].find((n) => /btc/i.test(n.textContent) && n.querySelector('.wl-in'));
  if (!r) return null;
  const g = r.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 130), y: g.y + g.height / 2 };
});
if (!rowHit) { console.log('FAIL no btc row'); await browser.close(); process.exit(1); }
await swipe(rowHit.x, rowHit.y, -90);
await page.waitForTimeout(500);
const sw = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.wlp-row')].find((n) => /btc/i.test(n.textContent));
  const inner = row && row.querySelector('.wl-in');
  return { t: inner ? inner.style.transform : null, swiped: row ? row.classList.contains('swiped') : false };
});
console.log('SWIPE:', JSON.stringify(sw));
ok('watchlist: swipe reveals plate', sw.swiped && /-72/.test(sw.t || ''));
await page.screenshot({ path: '_mrk/s20-swipe.png' });
/* ---- 3. tap Delete: the row goes, the favourites list follows ---- */
const delHit = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.wlp-row')].find((n) => /btc/i.test(n.textContent));
  const b = row && row.querySelector('.wl-del');
  if (!b) return null;
  const g = b.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await tap(delHit.x, delHit.y);
await page.waitForTimeout(900);
const after = await page.evaluate(() => ({
  rows: document.querySelectorAll('.wlp-row').length,
  stored: (JSON.parse(localStorage.getItem('orderflow.favourites.v1') || '[]').some((k) => /btc/i.test(k))),
}));
console.log('DELETE:', JSON.stringify(after));
ok('watchlist: delete removes row', after.rows === 1);
ok('watchlist: delete persists', !after.stored);
/* ---- 4. the crosshair tag's +: hold -> pin -> tap the + -> silent alert ---- */
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
/* the phone watchlist pairs favourites against the catalogue - wait for the boot warm to land */
await page.waitForFunction(() => (localStorage.getItem('orderflow.catalogue.v1') || '').length > 100, null, { timeout: 45000 });
await page.waitForTimeout(1500);
const alertsBefore = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('orderflow.alerts.')).reduce((n, k) => n + JSON.parse(localStorage.getItem(k) || '[]').length, 0));
/* hold at the middle of the price pane: readout deploys, lifting PINS it */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 150, y: 260 }] });
await page.waitForTimeout(850);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(500);
/* the + sits on the tag at the pinned cursor height, on the axis just past the plot */
const pn = await page.evaluate(() => (globalThis.__panes ? globalThis.__panes() : null));
const plusX = pn ? pn.plotW + 12 : 0;
const plusY = 260;
await tapCanvas(plusX, plusY);
await page.waitForTimeout(600);
const alertsAfter = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('orderflow.alerts.')).reduce((n, k) => n + JSON.parse(localStorage.getItem(k) || '[]').length, 0));
console.log('ALERTS:', JSON.stringify({ before: alertsBefore, after: alertsAfter }));
ok('crosshair +: tap adds an alert, no dialog', alertsAfter === alertsBefore + 1);
await page.screenshot({ path: '_mrk/s20-alert.png', clip: { x: 0, y: 150, width: 390, height: 220 } });

ok('0 page errors', errs.length === 0);
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await browser.close();
console.log('VERIFY20 DONE');
