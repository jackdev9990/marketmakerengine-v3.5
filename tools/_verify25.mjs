/* VERIFY session 19h/19p: (1) liq map candles own a readable share of the axis, (2) the loading text
   draws clean, (3) GRIP drag reorders the phone watchlist and persists (the old system is back -
   hold the row's CENTRE ~400ms (19w, grip gone), drag, release), (4) the plate is a
   disc. Screenshots in _mrk/s25-*.png. */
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
await page.waitForTimeout(2000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);

/* 1. liq map: open it, wait for the heat, photograph */
await page.click('.mtabs-add');
await page.waitForSelector('.msheet-row', { timeout: 8000 });
await page.evaluate(() => {
  [...document.querySelectorAll('.msheet-row')].find((r) => /liquidation map/i.test(r.textContent || '')).click();
});
await page.waitForTimeout(9000);
await page.screenshot({ path: '_mrk/s25-liqmap.png' });

/* 2. + -> New chart -> pick: photograph the LOADING state, then the loaded one */
await page.click('.mtabs-add');
await page.waitForSelector('.msheet-row', { timeout: 8000 });
await page.evaluate(() => {
  [...document.querySelectorAll('.msheet-row')].find((r) => /new chart/i.test(r.textContent || '')).click();
});
await page.waitForTimeout(1200);
await page.screenshot({ path: '_mrk/s25-loading.png' });
/* the picker is open - pick ETHUSDT through it, like a finger would */
await page.waitForSelector('.ipp-input', { timeout: 15000 });
await page.fill('.ipp-input', 'ethusdt');
await page.waitForTimeout(700);
await page.evaluate(() => {
  const row = document.querySelector('button.iprow');
  if (!row) throw new Error('no picker row');
  row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  row.click();
});
const loadTxt = await page.evaluate(() => document.body.innerText.match(/loading[^\n]{0,20}/i)?.[0] || '');
console.log('LOADING TEXT:', JSON.stringify(loadTxt));
await page.waitForTimeout(4000);
/* 3. watchlist: GRIP-drag the LAST row upward (press the dots, drag, release - no hold),
       expect order swapped + saved */
await page.waitForFunction(() => (localStorage.getItem('orderflow.catalogue.v1') || '').length > 100, null, { timeout: 45000 });
await page.tap('#dock .dock-btn:nth-child(1)').catch(() => {});
await page.waitForSelector('.wlp-row', { timeout: 30000 });
ok('grip icon is gone', await page.evaluate(() => !document.querySelector('.wlp-grip')));
await page.waitForTimeout(1500);
const before = await page.evaluate(() => ({
  dom: [...document.querySelectorAll('.wlp-row .wlp-sym')].map((n) => n.textContent),
  favs: JSON.parse(localStorage.getItem('orderflow.favourites.v1') || '[]'),
}));
console.log('BEFORE:', JSON.stringify(before));
const cdp = await context.newCDPSession(page);
const rowHit = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wlp-row')];
  const g = rows[rows.length - 1].getBoundingClientRect(); /* drag the LAST row by its CENTRE */
  return { x: g.x + g.width / 2, y: g.y + g.height / 2, h: g.height };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rowHit.x, y: rowHit.y }] });
await page.waitForTimeout(450); /* the hold: past the 250ms arm, finger still */
for (let i = 1; i <= 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: rowHit.x, y: rowHit.y - (rowHit.h + 6) * (i / 6) }] });
  await page.waitForTimeout(60);
}
const midDrag = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wlp-row')];
  return rows[rows.length - 1].classList.contains('dragging') || rows.some((r) => r.style.transform !== '');
});
ok('drag: row lifted mid-hold-drag', midDrag);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(1500);
const after = await page.evaluate(() => ({
  dom: [...document.querySelectorAll('.wlp-row .wlp-sym')].map((n) => n.textContent),
  favs: JSON.parse(localStorage.getItem('orderflow.favourites.v1') || '[]'),
}));
console.log('AFTER:', JSON.stringify(after));
ok('drag: DOM order changed', JSON.stringify(after.dom) !== JSON.stringify(before.dom));
ok('drag: favourites saved in the new order', JSON.stringify(after.favs) !== JSON.stringify(before.favs));
await page.screenshot({ path: '_mrk/s25-dragged.png' });

/* 4. the swipe still reveals a clean disc; rest rows stay clean */
const swipeHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.wlp-row')][0];
  const g = r.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 120), y: g.y + g.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: swipeHit.x, y: swipeHit.y }] });
for (let i = 1; i <= 4; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: swipeHit.x + (-80 * i) / 4, y: swipeHit.y }] });
  await page.waitForTimeout(40);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(500);
await page.screenshot({ path: '_mrk/s25-swiped.png' });
const restClean = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wlp-row')];
  const unswiped = rows.filter((r) => !r.classList.contains('swiped'));
  return unswiped.every((r) => {
    const d = r.querySelector('.wl-del');
    return d && getComputedStyle(d).visibility === 'hidden';
  });
});
ok('rest: plate invisible on un-swiped rows', restClean);

ok('0 page errors', errs.length === 0);
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await browser.close();
console.log('VERIFY25 DONE');

