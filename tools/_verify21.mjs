/* VERIFY session 19c: the bottom bar scrolls to reach undo/full-screen (glued start is sticky),
   and auto-marker labels sit at the LEFT end of their dashed lines on the phone. */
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
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 10, followNow: true, shown: { 'markers.show': true } }],
    active: 0,
  }));
  localStorage.setItem('orderflow.settings.v7', JSON.stringify({ markers: { show: true }, mrkDay: { enable: true, open: true, high: true, low: true, poc: true, vah: true, val: true }, mrkPrevDay: { enable: true, open: true, high: true, low: true, close: true, poc: true, vah: true, val: true } }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);

/* ---- the bar ---- */
const bar = await page.evaluate(() => {
  const sc = document.getElementById('mbScroll');
  if (!sc) return null;
  const start = sc.querySelector('.mb-start');
  const end = sc.querySelector('.mb-end');
  const full = end && end.querySelector('[data-act="full"]');
  const r = (n) => { const g = n.getBoundingClientRect(); return { l: Math.round(g.left), r: Math.round(g.right), w: Math.round(g.width) }; };
  return {
    pos: getComputedStyle(start).position,
    startIn: sc.contains(start),
    endIn: sc.contains(end),
    scrollable: sc.scrollWidth > sc.clientWidth + 2,
    start: r(start),
    end: r(end),
    fullBtn: full ? r(full) : null,
    vw: innerWidth,
  };
});
console.log('BAR:', JSON.stringify(bar));
ok('bar: start is sticky inside the scroller', bar && bar.pos === 'sticky' && bar.startIn);
ok('bar: end cluster rides the scroll row', bar && bar.endIn);
ok('bar: row actually scrolls', bar && bar.scrollable);
/* scroll to the far right: full screen must sit fully on screen */
await page.evaluate(() => { const sc = document.getElementById('mbScroll'); sc.scrollLeft = sc.scrollWidth; });
await page.waitForTimeout(500);
const atEnd = await page.evaluate(() => {
  const sc = document.getElementById('mbScroll');
  const full = sc.querySelector('[data-act="full"]');
  const g = full.getBoundingClientRect();
  const start = sc.querySelector('.mb-start').getBoundingClientRect();
  return { fullL: Math.round(g.left), fullR: Math.round(g.right), vw: innerWidth, startL: Math.round(start.left) };
});
console.log('AT-END:', JSON.stringify(atEnd));
ok('bar: full screen fully reachable at scroll end', atEnd.fullL >= 0 && atEnd.fullR <= atEnd.vw + 1);
await page.screenshot({ path: '_mrk/s21-bar-end.png', clip: { x: 0, y: innerHeightSafe(), width: 390, height: 70 } });
function innerHeightSafe() { return Math.round(page.viewportSize().height) - 80; }
/* back to the left: the glued start is home, buttons reachable */
await page.evaluate(() => { const sc = document.getElementById('mbScroll'); sc.scrollLeft = 0; });
await page.waitForTimeout(400);
const atStart = await page.evaluate(() => {
  const sc = document.getElementById('mbScroll');
  const startEl = sc.querySelector('.mb-start');
  const start = startEl.getBoundingClientRect();
  const sym = startEl.querySelector('.sym-group') || startEl;
  const g = sym.getBoundingClientRect();
  return { startL: Math.round(start.left), symL: Math.round(g.left), symR: Math.round(g.right) };
});
console.log('AT-START:', JSON.stringify(atStart));
ok('bar: glued start back at the left edge', atStart.startL <= 12 && atStart.symL >= 0);

/* ---- markers: photograph the chart with levels on ---- */
await page.waitForTimeout(2500);
await page.screenshot({ path: '_mrk/s21-markers.png', clip: { x: 0, y: 60, width: 390, height: 300 } });

ok('0 page errors', errs.length === 0);
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await browser.close();
console.log('VERIFY21 DONE');
