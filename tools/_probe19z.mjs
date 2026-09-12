/* PROBE 19z: automarker prices on the scale, plates never cut by the pane edge.
 * Boots the phone chart with markers on (default seed), screenshots at rest, pans the chart
 * vertically and horizontally with CDP touch, screenshots again, and reads the settings tree
 * the migration wrote. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
mkdirSync('_mrk', { recursive: true });

const mig = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return {
    mrkTagsRight: localStorage.getItem('orderflow.migrated.mrkTagsRight'),
    pocLabelPos: s.mrkDay?.fields?.pocLabelPos?.value,
    pocPricePos: s.mrkDay?.fields?.pocPricePos?.value,
    dayEnable: s.mrkDay?.fields?.enable?.value,
    rendering: s.mrk?.fields?.rendering?.value,
  };
});
console.log('migration:', JSON.stringify(mig));
await page.screenshot({ path: '_mrk/s40-markers-rest.png' });

const cdp = await context.newCDPSession(page);
/* vertical pan: drag the chart body up (scroll back in time / levels move down the pane) */
const chartC = await page.evaluate(() => {
  const c = document.querySelector('#chart');
  const r = c.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
const drag = async (x, y, dx, dy, steps = 10) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
    await page.waitForTimeout(30);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(500);
};
await drag(chartC.x, chartC.y, 0, 140);           /* levels slide down - edge approach */
await page.screenshot({ path: '_mrk/s40-markers-pan-v.png' });
await drag(chartC.x, chartC.y, -160, 0);          /* pan back into history */
await page.screenshot({ path: '_mrk/s40-markers-pan-h.png' });
await drag(chartC.x, chartC.y, 0, -260);
await drag(chartC.x, chartC.y, 0, -260);
await page.screenshot({ path: '_mrk/s40-markers-pan-v2.png' });
console.log('errors:', errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
console.log('PROBE19Z DONE');
