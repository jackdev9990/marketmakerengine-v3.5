/* when does the wheel die? sample state through the gesture timeline */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true, tpoMode: false, liqMode: false }], active: 0 }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout'));
await page.waitForTimeout(3000);
const cdp = await ctx.newCDPSession(page);
const t0 = Date.now();
const stamp = () => `t+${Date.now() - t0}`;
const state = () => page.evaluate(() => ({
  open: !!document.querySelector('.wp-back'),
  out: !!document.querySelector('.wp-back.wp-out'),
}));

await page.tap('#tfBtn');
console.log(stamp(), 'after tap open:', JSON.stringify(await state()));
for (let i = 0; i < 8; i++) { await page.waitForTimeout(400); console.log(stamp(), 'idle', JSON.stringify(await state())); }

/* re-open and flick */
await page.tap('#tfBtn');
await page.waitForTimeout(400);
console.log(stamp(), 'reopen:', JSON.stringify(await state()));
const vr = await page.evaluate(() => { const r = document.querySelector('.wp-view').getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, h: r.height }; });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: vr.x, y: vr.top + vr.h * 0.75 }] });
for (let i = 1; i <= 8; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: vr.x, y: vr.top + vr.h * 0.75 - (vr.h * 0.6) * (i / 8) }] });
  await page.waitForTimeout(15);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
console.log(stamp(), 'flick released');
for (let i = 0; i < 12; i++) { await page.waitForTimeout(400); console.log(stamp(), 'coast', JSON.stringify(await state())); }
await browser.close();
