/* PROBE 19y: the three wheels via CDP touch - open on drag, spin, horizontal veto, low-tab drum */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSD', 'bybit:SOLUSD']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
const cdp = await context.newCDPSession(page);
const flick = async (x, y0, y1, ms = 140) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  const steps = Math.max(3, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * (i / steps) }] });
    await page.waitForTimeout(ms / steps);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const hDrag = async (x, y, total = 96) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (total * i) / 8, y }] });
    await page.waitForTimeout(20);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const state = () => page.evaluate(() => {
  const on = document.querySelector('.wp-item.on');
  const drum = document.querySelector('.wp-rest');
  return {
    open: !!document.querySelector('.wp-back'),
    centre: on ? on.textContent.trim() : null,
    drum: drum ? { up: drum.style.display !== 'none', rungs: [...drum.querySelectorAll('span')].map((s) => s.textContent) } : null,
  };
});
const centreOf = (sel) => page.evaluate((s) => {
  const n = document.querySelector(s);
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, sel);

for (const [name, sel] of [['TF', '#tfBtn'], ['TICK', '.mobilebar .stepper'], ['PAIR', '#symBtn']]) {
  const c = await centreOf(sel);
  if (!c) { console.log(name + ': no chip'); continue; }
  await flick(c.x, c.y, c.y - 110);
  await page.waitForTimeout(800);
  const s = await state();
  console.log(`${name}: open=${s.open} centre=${JSON.stringify(s.centre)} lowTab=${JSON.stringify(s.drum)}`);
  if (!s.open) continue;
  await page.screenshot({ path: `_mrk/s39-wheel-${name}.png` });
  const v = await centreOf('.wp-view');
  await flick(v.x, v.y, v.y - 100);
  await page.waitForTimeout(500);
  const s2 = await state();
  console.log(`  after spin: centre=${JSON.stringify(s2.centre)} lowTab=${JSON.stringify(s2.drum)}`);
  const hx = await centreOf('.wp-view');
  await hDrag(hx.x - 48, hx.y);
  await page.waitForTimeout(500);
  const s3 = await state();
  console.log(`  after horiz: centre=${JSON.stringify(s3.centre)}`);
  await page.touchscreen.tap(30, 180).catch(() => {});
  await page.waitForTimeout(600);
}
console.log('errors:', errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
console.log('PROBE19Y DONE');
