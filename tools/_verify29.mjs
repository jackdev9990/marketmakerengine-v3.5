/* VERIFY session 19m: a phone stuck in the bare-text era (labels off / unbordered, the old
   one-shot migrations already spent) comes up with automarker NAME PLATES restored - labels on
   and bordered, every period - and the chart draws the levels. */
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
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
  /* THE STUCK PHONE: the bare-text era, frozen. The saved patch is the merge the loader reads. */
  const bad = {};
  for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
    bad[g] = { labels: false, labelsBordered: false };
  }
  localStorage.setItem('orderflow.settings.v7', JSON.stringify(bad));
  /* an old phone may also carry the spent flags - the new migration must not care */
  localStorage.setItem('orderflow.migrated.mrkBoxesBack', '1');
  localStorage.setItem('orderflow.migrated.mrkBorders', '1');
  localStorage.setItem('orderflow.migrated.mrkMatch', '1');
  localStorage.setItem('markers.show', 'true');
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);

const state = await page.evaluate(() => {
  const saved = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  const groups = ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth'];
  return {
    migrated: localStorage.getItem('orderflow.migrated.mrkLabelsBack') === '1',
    labels: groups.map((g) => saved[g]?.labels),
    bordered: groups.map((g) => saved[g]?.labelsBordered),
    levels: (window.__mrkDiag?.levels || '').length > 0,
  };
});
console.log('STATE:', JSON.stringify(state));
ok('migration ran', state.migrated);
ok('labels back on, every period', state.labels.length === 6 && state.labels.every((v) => v === true));
ok('labels bordered, every period', state.bordered.length === 6 && state.bordered.every((v) => v === true));
ok('marker levels are live on the chart', state.levels);
await page.screenshot({ path: '_mrk/s29-markers.png' });

console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
