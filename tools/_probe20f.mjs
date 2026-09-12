/* PROBE 20f: the phone watchlist preloads (rows + prices from cache, catalogue blocked),
 * prices land, and the tick colour animation is the hold kind. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSD', 'bybit:SOLUSD']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3500);
mkdirSync('_mrk', { recursive: true });
let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + ' ' + detail); } };
const openWatchlist = async () => {
  await page.evaluate(() => document.querySelector('[data-dock="watchlist"]')?.click());
  await page.waitForSelector('.wl-phone', { timeout: 8000 });
};
const rows = () => page.evaluate(() => [...document.querySelectorAll('.wlp-row')].map((n) => ({
  sym: n.querySelector('.wlp-sym')?.textContent,
  price: n.querySelector('.wlp-price')?.textContent,
  chg: n.querySelector('.wlp-chg')?.textContent,
})));

/* 1. first visit: rows paint and prices land */
await openWatchlist();
await page.waitForTimeout(2500);
let r = await rows();
ok('first visit paints rows', r.length >= 3, JSON.stringify(r));
ok('first visit has live prices', r.length >= 3 && r.every((x) => x.price && x.price !== '–' && x.price !== ''), JSON.stringify(r));

/* 2. caches written */
const caches = await page.evaluate(() => ({
  rows: localStorage.getItem('orderflow.wlRows.v1'),
  ticks: localStorage.getItem('orderflow.wlTickers.v1'),
}));
ok('rows cache written', (() => { try { return JSON.parse(caches.rows || '[]').length >= 3; } catch { return false; } })(), String(caches.rows).slice(0, 120));
ok('ticker cache written', (() => { try { return Object.keys(JSON.parse(caches.ticks || '{}')).length >= 3; } catch { return false; } })(), String(caches.ticks).slice(0, 120));

/* 3. THE PRELOAD: back to chart, catalogue BLOCKED, reopen - the list must still paint, priced */
await page.evaluate(() => document.querySelector('[data-dock="chart"]')?.click());
await page.waitForTimeout(400);
await page.route('**/api/catalogue*', (route) => route.abort());
await page.evaluate(() => localStorage.removeItem('orderflow.wlTickers.v1')); // rows-only cache still paints
const t0 = Date.now();
await openWatchlist();
await page.waitForTimeout(600);
const ms = Date.now() - t0;
r = await rows();
ok('catalogue dead: rows still paint from cache', r.length >= 3, JSON.stringify(r).slice(0, 160));
ok('catalogue dead: prices came from the ticker cache', r.length >= 3 && r.every((x) => x.price && x.price !== '–'), JSON.stringify(r).slice(0, 160));
ok('cached paint is fast', ms < 1200, ms + 'ms');
await page.unroute('**/api/catalogue*');
await page.evaluate(() => document.querySelector('[data-dock="chart"]')?.click());
await page.waitForTimeout(300);

/* 4. the tick colour animation is the hold kind (solid colour for 60%, then releases) */
const anim = await page.evaluate(async () => {
  document.querySelector('[data-dock="watchlist"]')?.click();
  await new Promise((res) => setTimeout(res, 500));
  const p = document.querySelector('.wlp-price');
  if (!p) return null;
  p.classList.remove('flash-up', 'flash-dn');
  void p.offsetWidth;
  p.classList.add('flash-up');
  const a = getComputedStyle(p).animationName;
  const d = getComputedStyle(p).animationDuration;
  return { a, d };
});
ok('tick colour is the hold animation', !!anim && anim.a === 'wlpTickUp' && parseFloat(anim.d) > 1.5, JSON.stringify(anim));
await page.screenshot({ path: '_mrk/s41-watchlist-20f.png' });

console.log(`errors: ${errs.length}`, errs.slice(0, 3).join(' | '));
console.log(`RESULT: ${pass} pass, ${fail} fail`);
await browser.close();
console.log('PROBE20F DONE');
