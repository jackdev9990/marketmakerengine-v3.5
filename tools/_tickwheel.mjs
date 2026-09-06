/* Tick-wheel audit: tap the phone's tick chip, check the wheel opens, flicks, applies. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 250)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 250)); });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true, tpoMode: false, liqMode: false }], active: 0 }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout'));
await page.waitForTimeout(4000);
mkdirSync('_mrk', { recursive: true });
const cdp = await ctx.newCDPSession(page);
const touchFlick = async (x, y0, y1, ms) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  const steps = Math.max(2, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const y = y0 + (y1 - y0) * (i / steps);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await page.waitForTimeout(ms / steps);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

/* THE TICK CHIP IS THE SAME DOOR: the wheel is born of the scroll, dies at the drum's rest. */
const tk = await page.locator(':root[data-mobile] .mobilebar .stepper .val').first().boundingBox();
const tx = tk.x + tk.width / 2, ty = tk.y + tk.height / 2;
await touchFlick(tx, ty, ty - 120, 130);
await page.waitForTimeout(300);
console.log('tick wheel open:', !!(await page.$('.wp-back')), '| centred:', await page.evaluate(() => document.querySelector('.wp-item.on')?.textContent ?? null),
  '| chip mini:', await page.evaluate(() => document.querySelector('.wp-mini span.c')?.textContent ?? 'NONE'));
await page.screenshot({ path: '_mrk/wheel-05-tick.png' });
await page.waitForFunction(() => !document.querySelector('.wp-back'), null, { timeout: 6000 });
console.log('faded after rest:', !(await page.$('.wp-back')),
  '| chip shows:', await page.evaluate(() => document.querySelector('.mobilebar .stepper .val')?.value ?? null),
  '| mini gone:', await page.evaluate(() => !document.querySelector('.wp-mini')));
console.log('page errors:', errs.length, errs.slice(0, 5));
await browser.close();

