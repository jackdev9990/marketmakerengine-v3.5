/* 20j reorder probe: long-press a tab, drag it past a neighbour, drop - the order persists,
 * the active index keeps pointing at the same chart, a tap still switches and the cross still
 * closes. Real touch through CDP so the browser synthesises genuine pointer events. */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [
      { name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, followNow: true, tpoMode: false, liqMode: false },
      { name: 'SOLUSDT', venue: 'bybit', symbol: 'SOLUSDT', market: 'linear', timeframe: '5m', tick: 1, followNow: true, tpoMode: false, liqMode: false },
      { name: 'XRPUSDT', venue: 'bybit', symbol: 'XRPUSDT', market: 'linear', timeframe: '5m', tick: 1, followNow: true, tpoMode: false, liqMode: false },
    ],
    active: 1,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(1500);
const order = () => page.evaluate(() => [...document.querySelectorAll('.mtab .mtab-label')].map((n) => n.textContent));
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.tabs.v2') || '{}').tabs.map((t) => t.symbol));
console.log('order at rest:', JSON.stringify(await order()), '| saved:', JSON.stringify(await saved()),
  '| active:', await page.evaluate(() => document.querySelector('.mtab.on .mtab-label')?.textContent));

const cdp = await ctx.newCDPSession(page);
const b = await page.locator('.mtab').first().boundingBox();
const x = b.x + b.width / 2, y = b.y + b.height / 2;
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
await page.waitForTimeout(420);                       /* the lift arms at 280ms */
await page.screenshot({ path: '_mrk/tab-01-lifted.png' });
const lifted = await page.evaluate(() => document.querySelector('.mtab')?.classList.contains('mtab-drag'));
const second = await page.locator('.mtab').nth(1).boundingBox();
const tx = second.x + second.width + 30;
for (let k = 1; k <= 6; k++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (tx - x) * (k / 6), y }] });
  await page.waitForTimeout(40);
}
await page.waitForTimeout(250);                       /* let the neighbours slot aside */
await page.screenshot({ path: '_mrk/tab-02-drag.png' });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(500);
console.log('lifted:', lifted, '| order after drag:', JSON.stringify(await order()),
  '| saved:', JSON.stringify(await saved()),
  '| active still:', await page.evaluate(() => document.querySelector('.mtab.on .mtab-label')?.textContent),
  '| active symbol:', await page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.tabs.v2')).tabs[JSON.parse(localStorage.getItem('orderflow.tabs.v2')).active].symbol));

/* a plain tap still switches - the MIDDLE tab: the strip's right edge sits under the pinned
   "+" and a clipped tail hit-tests to the bar, so the last tab is a bad tap target here */
const t2 = await page.locator('.mtab').nth(1).boundingBox();
const txp = t2.x + 18;
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: txp, y: t2.y + t2.height / 2 }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(1200);
console.log('tap switches:', await page.evaluate(() => document.querySelector('.mtab.on .mtab-label')?.textContent));

/* the cross still closes */
const tabsBefore = await page.evaluate(() => document.querySelectorAll('.mtab').length);
await page.evaluate(() => document.querySelector('.mtab-x')?.click());
await page.waitForTimeout(800);
console.log('close works:', tabsBefore, '->', await page.evaluate(() => document.querySelectorAll('.mtab').length));
console.log('page errors:', errs.length, errs.slice(0, 3));
await browser.close();
