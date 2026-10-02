/* 21z.63 debug: step 3 (parked draft + right-click + next click) with full dumps.
   Run: node tools/_dbg63.mjs */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 } })).newPage();
page.on('pageerror', (e) => console.log('PAGEERROR:', String(e).slice(0, 140)));
const dump = async (m) => {
  const d = await page.evaluate(() => ({
    cnt: Object.keys(localStorage).filter((k) => k.startsWith('orderflow.drawings.'))
      .reduce((a, k) => { try { const v = JSON.parse(localStorage.getItem(k)); return a + (Array.isArray(v) ? v.length : 0); } catch { return a; } }, 0),
    items: (() => { const k = Object.keys(localStorage).find((k) => k.startsWith('orderflow.drawings.')); return k ? JSON.parse(localStorage.getItem(k)) : []; })(),
    menu: !!document.querySelector('.ctxmenu'),
    dbgDown: window.__dbgDown ?? null,
  }));
  console.log(m, JSON.stringify(d).slice(0, 600));
};
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m',
      name: '', tpoMode: false, liqMode: false, followNow: true, tick: 8, shown: {} }],
    active: 0,
  }));
});
await page.goto('https://app.liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y }; });
const at = (dx, dy) => ({ x: rect.x + dx, y: rect.y + dy });
const MEASURE = '.rail button.tool[aria-label="Measure tool"]';

await page.click(MEASURE);
await page.mouse.click(at(500, 400).x, at(500, 400).y);
await page.waitForTimeout(200);
await dump('after click(500,400):');

await page.mouse.click(at(600, 420).x, at(600, 420).y, { button: 'right' });
await page.waitForTimeout(250);
await dump('after right-click(600,420):');

await page.mouse.click(at(950, 450).x, at(950, 450).y);
await page.waitForTimeout(300);
await dump('after click(950,450):');

await browser.close();