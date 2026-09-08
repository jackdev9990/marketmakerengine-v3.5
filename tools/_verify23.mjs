/* VERIFY session 19e: close icons actually carry the iOS switch haptic (the `switch` attribute
   the helper documented but never set), Android's pulse is 18ms, and the watchlist delete ticks. */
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
  /* The stub is the only way to SEE a vibration in a headless run: the OS-level iOS tick cannot
     be felt here - what this proves is that the close gesture really reaches navigator.vibrate,
     and the `[switch]` attribute checks prove the iPhone's own generator is armed. */
  window.__vib = [];
  try {
    Object.defineProperty(navigator, 'vibrate', { value: (p) => { window.__vib.push(p); return true; }, configurable: true });
  } catch { navigator.vibrate = (p) => { window.__vib.push(p); return true; }; }
  /* TWO real chart tabs, so closing one leaves the other and the strip shrinks - the LAST-tab
     close correctly becomes a fresh tab and keeps the count, by design. */
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [
      { name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true },
      { name: 'ETHUSDT', venue: 'bybit', symbol: 'ETHUSDT', market: 'linear', timeframe: '15m', tickMult: 10, followNow: true },
    ],
    active: 1,
  }));
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSDT']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
const vib = () => page.evaluate(() => window.__vib.splice(0));
const cdp = await context.newCDPSession(page);
const cdTap = async (x, y) => {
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


/* 1. the active tab's X is armed with a SWITCH checkbox */
const tabX = await page.evaluate(() => {
  const b = document.querySelector('.haptic-switch');
  return b ? { inTabX: !!b.closest('.mtab-x'), switch: b.getAttribute('switch') !== null } : null;
});
console.log('TAB-X:', JSON.stringify(tabX));
ok('tab X carries a switch-checkbox', !!tabX && tabX.inTabX && tabX.switch);

/* 2. the sheet's close, and a real pulse on dismiss */
await page.tap('.mtabs-add');
await page.waitForSelector('.msheet-close', { timeout: 8000 });
const sheetClose = await page.evaluate(() => {
  const b = document.querySelector('.msheet-close .haptic-switch');
  return b ? { switch: b.getAttribute('switch') !== null } : null;
});
console.log('SHEET-CLOSE:', JSON.stringify(sheetClose));
ok('sheet close carries a switch-checkbox', !!sheetClose && sheetClose.switch);
await page.tap('.msheet-close');
let sheetGone = false;
for (let i = 0; i < 15 && !sheetGone; i++) {
  await page.waitForTimeout(100);
  sheetGone = await page.evaluate(() => document.querySelectorAll('.msheet').length === 0);
}
const sheetVib = await vib();
console.log('vib after sheet close:', JSON.stringify(sheetVib));
ok('sheet closes AND vibrates (18)', sheetGone && sheetVib.includes(18));

/* 3. the tab X: closes the tab AND vibrates (two tabs seeded, so the strip shrinks) */
const before = await page.evaluate(() => document.querySelectorAll('.mtab').length);
const xHit = await page.evaluate(() => {
  const b = document.querySelector('.mtab.on .mtab-x');
  if (!b) return null;
  const g = b.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await cdTap(xHit.x, xHit.y);
await page.waitForTimeout(1500);
const after = await page.evaluate(() => document.querySelectorAll('.mtab').length);
const tabVib = await vib();
console.log('vib after tab close:', JSON.stringify(tabVib), 'tabs', before, '->', after);
ok('tab X closes the tab AND vibrates (18)', after === before - 1 && tabVib.includes(18));

/* 4. the watchlist delete plate ticks too (swipe reveals it, then tap the plate) */
await page.waitForFunction(() => (localStorage.getItem('orderflow.catalogue.v1') || '').length > 100, null, { timeout: 45000 });
await page.tap('#dock .dock-btn:nth-child(1)').catch(() => {});
await page.waitForSelector('.wlp-row', { timeout: 30000 });
await page.waitForTimeout(1000);
const rowHit = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.wlp-row')][0];
  if (!row) return null;
  const g = row.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 130), y: g.y + g.height / 2 };
});
await swipe(rowHit.x, rowHit.y, -90);
await page.waitForTimeout(500);
const delHit = await page.evaluate(() => {
  const b = document.querySelector('.wlp-row .wl-del');
  if (!b) return null;
  const g = b.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
const rows0 = await page.evaluate(() => document.querySelectorAll('.wlp-row').length);
await cdTap(delHit.x, delHit.y);
await page.waitForTimeout(900);
const del = await page.evaluate(() => ({
  rows: document.querySelectorAll('.wlp-row').length,
  favs: JSON.parse(localStorage.getItem('orderflow.favourites.v1') || '[]').length,
}));
const delVib = await vib();
console.log('vib after delete:', JSON.stringify(delVib));
ok('watchlist delete: row goes, favourites shrink, vibrates (18)',
  del.rows === rows0 - 1 && del.favs === 1 && delVib.includes(18));

ok('0 page errors', errs.length === 0);
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await browser.close();
console.log('VERIFY23 DONE');

