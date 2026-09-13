/* 20j leak probe: open the map tab, close it, the chart's own dress must come back.
 * The seed: tab 0 = plain 15m BTCUSD chart (no liq.show in its shown), tab 1 = the liquidation
 * map (liqMode). Boot lands on the map (chartMode on, liq.show forced true); closing the map
 * tab returns to the chart, and the heat overlay must return to OFF - before the fix it stayed
 * true, which is the "closed it and it transferred to my other tab". */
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
      { name: 'Liq BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '1h', tick: 100, followNow: true, liqMode: true, shown: { 'liq.show': true, 'liqmap.show': true } },
    ],
    active: 1,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const read = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return { heat: s.liq?.show ?? null, map: s.liqmap?.show ?? null, mode: s.liqmap?.chartMode ?? null };
});
const onMap = await read();
console.log('map tab open:', JSON.stringify(onMap), '| map tab active:', await page.evaluate(() => document.querySelector('.mtab.on .mtab-label')?.textContent));
await page.evaluate(() => document.querySelector('.mtab-x')?.click());
await page.waitForTimeout(1500);
const onChart = await read();
console.log('back on the chart:', JSON.stringify(onChart),
  '| active:', await page.evaluate(() => document.querySelector('.mtab.on .mtab-label')?.textContent),
  '| tabs:', await page.evaluate(() => document.querySelectorAll('.mtab').length));
console.log(onChart.heat === false ? 'PASS: the heat went home with the map' : 'FAIL: heat still on the chart');
console.log('page errors:', errs.length, errs.slice(0, 3));
await browser.close();
