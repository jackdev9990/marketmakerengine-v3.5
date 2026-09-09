/* VERIFY 19r: mrkLabelsBack2 - the labels migration that can finally reach every device.
   Seed the stuck state EXACTLY as the owner's phone could hold it: all six groups bare text
   (labels off), prev-day high/low off, and 19m's mrkLabelsBack flag ALREADY SPENT so nothing
   older can save it. Boot, assert the new migration ran and the plates come back. */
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
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
  const bad = {};
  for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
    bad[g] = { labels: false, labelsBordered: false };
  }
  bad.mrkPrevDay = { labels: false, labelsBordered: false, high: false, low: false };
  localStorage.setItem('orderflow.settings.v7', JSON.stringify(bad));
  /* every OLDER migration spent - nothing but mrkLabelsBack2 may save this device */
  for (const m of ['mrkMatch', 'mrkBorders', 'mrkBoxesBack', 'mrkLabelsBack', 'mrkExoLook', 'mrkStarter', 'mrkTagsReset', 'mrkColumn', 'mrkExact', 'mrkGrid', 'mrkRightTags', 'mrkVa']) {
    localStorage.setItem(`orderflow.migrated.${m}`, '1');
  }
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForFunction(() => {
  const d = window.__mrkDiag;
  return d && d.levels && /dvah=/.test(d.levels);
}, null, { timeout: 90000 });
await page.waitForTimeout(5000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
const st = await page.evaluate(() => {
  const patch = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  const gs = ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth'];
  return {
    allLabels: gs.every((g) => patch[g]?.labels === true),
    allBordered: gs.every((g) => patch[g]?.labelsBordered === true),
    pdHigh: patch.mrkPrevDay?.high === true,
    pdLow: patch.mrkPrevDay?.low === true,
    flag: localStorage.getItem('orderflow.migrated.mrkLabelsBack2') === '1',
    nLevels: (window.__mrkDiag?.levels || '').split(',').length,
  };
});
console.log('STATE:', JSON.stringify(st));
ok('migration ran (flag planted)', st.flag);
ok('labels back on, all six groups', st.allLabels);
ok('labels bordered, all six groups', st.allBordered);
ok('prev-day high/low back on', st.pdHigh && st.pdLow);
ok('levels live', st.nLevels >= 18);
await page.screenshot({ path: '_mrk/s31-labels-back.png' });
console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
