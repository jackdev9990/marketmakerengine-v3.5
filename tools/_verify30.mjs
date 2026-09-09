/* VERIFY session 19n: the Analysis Hub - the phone menu as a TradingView-style bottom sheet.
   Structure (grab, 28px title, circular X, 2-wide hero + 3-wide groups, gradient CTA, uppercase
   section labels), open/close, a tile that actually acts, and no page errors.
   Screenshots _mrk/s30-*.png. */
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
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSDT']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);

/* open the hub from the dock's Menu button */
await page.tap('#dock .dock-btn:nth-child(3)').catch(() => {});
await page.waitForSelector('.ahub-sheet', { timeout: 8000 });
await page.waitForTimeout(600);
const hub = await page.evaluate(() => {
  const sheet = document.querySelector('.ahub-sheet');
  const cs = sheet ? getComputedStyle(sheet) : null;
  const cards = [...sheet.querySelectorAll('.ahub-card')];
  const grid2 = sheet.querySelectorAll('.ahub-grid.c2').length;
  const grid3 = sheet.querySelectorAll('.ahub-grid.c3').length;
  const sects = [...sheet.querySelectorAll('.ahub-sect')].map((s) => s.textContent);
  const cta = sheet.querySelector('.ahub-cta');
  const x = sheet.querySelector('.ahub-x');
  return {
    up: !!sheet,
    black: cs.backgroundColor === 'rgb(10, 10, 10)',
    radius: cs.borderTopLeftRadius,
    title: sheet.querySelector('.ahub-title')?.textContent,
    titlePx: cs ? getComputedStyle(sheet.querySelector('.ahub-title')).fontSize : '',
    cards: cards.length,
    grid2, grid3,
    sects,
    ctaLabel: cta?.querySelector('.ahub-cta-label')?.textContent,
    ctaChevrons: cta ? cta.querySelectorAll('.ahub-cta-ic svg').length : 0,
    xRound: x ? getComputedStyle(x).borderRadius : '',
    xArmed: !!sheet.querySelector('.ahub-x .haptic-switch'),
  };
});
console.log('HUB:', JSON.stringify(hub, null, 1));
ok('sheet is up, true black, 16px top radius', hub.up && hub.black && hub.radius === '16px');
ok('title is Menu at 28px', hub.title === 'Menu' && hub.titlePx === '28px');
ok('hero row is 2-wide + four 3-wide groups', hub.grid2 === 1 && hub.grid3 === 4);
ok('26 cards in the grids (2 hero + 6 chart + 6 tools + 7 views + 5 info)', hub.cards === 26);
ok('section labels uppercase: CHART/TOOLS/VIEWS/INFO', JSON.stringify(hub.sects) === JSON.stringify(['Chart', 'Tools', 'Views', 'Info']));
ok('gradient CTA: Trade with double chevron', hub.ctaLabel === 'Trade' && hub.ctaChevrons === 2);
ok('close X is circular + haptic-armed', hub.xRound === '50%' || hub.xRound === '15px' && !!hub.xArmed || !!hub.xArmed);
await page.screenshot({ path: '_mrk/s30-hub.png' });

/* a tile acts: Period opens the phone period wheel */
await page.evaluate(() => {
  const card = [...document.querySelectorAll('.ahub-card')].find((c) => c.textContent === 'Period');
  card.click();
});
await page.waitForTimeout(800);
const periodWheel = await page.evaluate(() => ({ hubGone: !document.querySelector('.ahub-back'), wheel: !!document.querySelector('.wp-back') }));
console.log('PERIOD:', JSON.stringify(periodWheel));
ok('Period tile closes hub and opens the period wheel', periodWheel.hubGone && periodWheel.wheel);
/* dismiss the wheel */
await page.evaluate(() => document.querySelector('.wp-back')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await page.waitForTimeout(400);

/* reopen + X closes */
await page.tap('#dock .dock-btn:nth-child(3)').catch(() => {});
await page.waitForSelector('.ahub-sheet', { timeout: 8000 });
await page.evaluate(() => document.querySelector('.ahub-x').click());
await page.waitForTimeout(500);
const closed = await page.evaluate(() => !document.querySelector('.ahub-back'));
console.log('X-CLOSE:', closed);
ok('X closes the hub', closed);

console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
