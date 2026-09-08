/* VERIFY session 19d: the "+" sheet makes a chart in ONE step (no start page), and view doors
   switch to an already-open view instead of spawning twin tabs. */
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
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tickMult: 10, followNow: true }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
const state = () => page.evaluate(() => {
  const t = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || '{"tabs":[]}');
  return { n: t.tabs.length, active: t.active, last: t.tabs[t.tabs.length - 1] || null };
});
/* open the + sheet, tap a row by its label */
async function pick(label) {
  await page.click('.mtabs-add');
  await page.waitForSelector('.msheet-row', { timeout: 8000 });
  await page.evaluate((txt) => {
    const rows = [...document.querySelectorAll('.msheet-row')];
    const row = rows.find((r) => (r.textContent || '').includes(txt));
    if (!row) throw new Error('no row ' + txt);
    row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    row.click();
  }, label);
  await page.waitForTimeout(1200);
}

await pick('New chart');
let s = await state();
console.log('after New chart:', JSON.stringify(s));
ok('+ -> New chart adds a REAL chart (no fresh, no chooser)', s.n === 2 && s.last && !s.last.fresh && !s.last.view && s.last.symbol === 'BTCUSD');
const chooserGone = await page.evaluate(() => !document.querySelector('.newtab') || document.querySelector('.newtab').hidden);
ok('no start page after + -> New chart', chooserGone);

await pick('Watchlist');
s = await state();
console.log('after Watchlist:', JSON.stringify(s));
ok('+ -> Watchlist opens the watchlist tab', s.n === 3 && s.last && s.last.view === 'watchlist');
await pick('Watchlist');
s = await state();
ok('+ -> Watchlist again SWITCHES, no twin tab', s.n === 3 && s.active === 2);

await pick('New chart');
s = await state();
ok('+ -> New chart again adds another real chart', s.n === 4 && s.last && !s.last.fresh && !s.last.view);

/* the strip's active tab is the new chart and the stage is a chart (no .newtab overlay) */
const surface = await page.evaluate(() => ({
  chooser: !!document.querySelector('.newtab') && !document.querySelector('.newtab').hidden,
  tabs: document.querySelectorAll('.mtab').length,
}));
ok('surface: chooser hidden, 4 tabs drawn', !surface.chooser && surface.tabs === 4);

ok('0 page errors', errs.length === 0);
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await page.screenshot({ path: '_mrk/s22-plus-flow.png' });
await browser.close();
console.log('VERIFY22 DONE');
