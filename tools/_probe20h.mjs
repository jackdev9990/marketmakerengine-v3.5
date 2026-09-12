/* PROBE 20h: does a touch on a wheel rung actually toggle its hidden switch? */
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
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const cdp = await context.newCDPSession(page);

/* tap the 15m chip to open the period wheel (tap-born, stays up) */
const chip = await page.evaluate(() => { const n = document.getElementById('tfBtn'); const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.touchscreen.tap(chip.x, chip.y).catch(() => {});
await page.waitForSelector('.wp-view', { timeout: 8000 });
await page.waitForTimeout(600);

const arm = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.wp-item')];
  return {
    items: items.length,
    labels: items.filter((n) => n.tagName === 'LABEL').length,
    boxes: document.querySelectorAll('.wp-item input.haptic-switch').length,
    centreChecked: items[2] ? !!items[2].querySelector('input')?.checked : null,
  };
});
console.log('armed state:', JSON.stringify(arm));

/* tap the centre rung */
await page.evaluate(() => {
  window.__chg = 0;
  window.__clicks = [];
  document.addEventListener('change', () => { window.__chg++; }, true);
  document.addEventListener('click', (e) => { window.__clicks.push((e.target.className || e.target.tagName).toString().slice(0, 40)); }, true);
  window.__closed = false;
  new MutationObserver(() => { if (!document.querySelector('.wp-back')) window.__closed = true; }).observe(document.body, { childList: true, subtree: true });
});
const centre = await page.evaluate(() => {
  const n = document.querySelector('.wp-item.on') || document.querySelectorAll('.wp-item')[10];
  const r = n.getBoundingClientRect();
  const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return {
    x: r.left + r.width / 2, y: r.top + r.height / 2,
    back: !!document.querySelector('.wp-back'),
    atPoint: at ? (at.className || at.tagName).toString().slice(0, 40) : 'nothing',
    w: r.width, h: r.height,
  };
});
console.log('pre-tap:', JSON.stringify(centre));
await page.touchscreen.tap(centre.x, centre.y).catch(() => {});
await page.waitForTimeout(120);
const early = await page.evaluate(() => ({ clicks: window.__clicks.slice(), chg: window.__chg }));
console.log('early:', JSON.stringify(early));
await page.waitForTimeout(400);
const after = await page.evaluate(() => ({
  chg: window.__chg,
  closed: window.__closed,
  panelGone: !document.querySelector('.wp-back'),
}));
console.log('after tap:', JSON.stringify(after));

/* and a drag across the wheel - do any toggles fire? */
const c1 = await page.evaluate(() => [...document.querySelectorAll('.wp-item input')].filter((b) => b.checked).length);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: centre.x, y: centre.y }] });
for (let i = 1; i <= 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: centre.x, y: centre.y - i * 18 }] });
  await page.waitForTimeout(40);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(400);
const c2 = await page.evaluate(() => [...document.querySelectorAll('.wp-item input')].filter((b) => b.checked).length);
console.log(`checked boxes before drag: ${c1}, after drag: ${c2}`);

console.log(`errors: ${errs.length}`, errs.slice(0, 3).join(' | '));
await browser.close();
console.log('PROBE20H DONE');
