/* The print readout on a phone: long-press a bubble, then lift. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const DIR = process.argv[2];
const ORIGIN = process.env.URL ?? 'http://localhost:8080';
mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 50, date: null,
}], active: 0 })), 'orderflow.tabs.v2');
const q = ['btMarket.show:1'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto(ORIGIN + '/chart.html?' + q, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(15000);
const marks = await page.evaluate(() => (window.__marks ? window.__marks() : []));
console.log('marks:', marks.length);
const target = marks.sort((a, b) => b.r - a.r)[0];
if (!target) { console.log('no marks'); await browser.close(); process.exit(1); }
const box = await page.locator('canvas#chart').boundingBox();
const px = box.x + target.x; const py = box.y + target.y;
await page.touchscreen.tap(px, py);          // a tap first: it must not leave anything behind
await page.waitForTimeout(400);
await page.screenshot({ path: join(DIR, 'after-tap.png') });
/* A REAL long press, through the touch pipeline - a mouse press is a different code path and
   would leave the readout up on release, which is correct for a mouse and says nothing about a
   finger. */
const cdp = await page.context().newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
  type,
  touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: 6, radiusY: 6, force: 1, id: 1 }],
});
await touch('touchStart', px, py);
await page.waitForTimeout(900);
await touch('touchMove', px + 1, py + 1);
await page.waitForTimeout(500);
await page.screenshot({ path: join(DIR, 'held.png') });
await touch('touchEnd', px + 1, py + 1);
await page.waitForTimeout(700);
await page.screenshot({ path: join(DIR, 'released.png') });
const left = await page.evaluate(() => (window.__marks ? 'ok' : 'no hook'));
console.log('after release, hook:', left);
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 3).join(' | ') : 'clean');
await browser.close();
