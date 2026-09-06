/* Haptic audit: stub navigator.vibrate, tap close icons, count pulses. Pulse must fire on PRESS
   (pointerdown), and the close itself must still work. */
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
page.on('pageerror', (e) => errs.push(String(e).slice(0, 250)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 250)); });

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true, tpoMode: false, liqMode: false }], active: 0 }));
  /* the stub: every pulse lands here - production code calls navigator.vibrate unguarded-free */
  navigator.vibrate = (p) => { window.__vb = (window.__vb ?? 0) + 1; window.__vbp = p; return true; };
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout'));
await page.waitForTimeout(4000);

const vb = () => page.evaluate(() => ({ n: window.__vb ?? 0, p: window.__vbp ?? null }));
const cdp = await ctx.newCDPSession(page);
const tapAt = async (sel) => {
  const r = await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  if (!r) return false;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] });
  await page.waitForTimeout(40);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return true;
};

/* 1. mobile sheet close (open the hub via the ellipsis, then tap the sheet's x) */
const hubTap = await tapAt('.mobilebar [data-act="more"], .mobilebar .mb-end [data-act="more"]');
await page.waitForTimeout(700);
const sheetOpen = await page.evaluate(() => !!document.querySelector('.msheet'));
await tapAt('.msheet-close');
await page.waitForTimeout(500);
console.log('hub tap:', hubTap, '| sheet open:', sheetOpen,
  '| after msheet-close pulses:', JSON.stringify(await vb()),
  '| sheet gone:', await page.evaluate(() => !document.querySelector('.msheet')));

/* 2. mobile tab close (the x on the active view tab) */
const hadTabs = await page.evaluate(() => document.querySelectorAll('.mtab, [class*="mtab"]').length);
await tapAt('.mtab-x');
await page.waitForTimeout(700);
console.log('tab close: tabs seen:', hadTabs,
  '| after mtab-x pulses:', JSON.stringify(await vb()),
  '| view page showing:', await page.evaluate(() => !!document.querySelector('.newtab, .view-choices, [class*="newtab"]')));
console.log('page errors:', errs.length, errs.slice(0, 3));
await browser.close();
