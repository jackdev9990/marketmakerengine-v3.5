/* The markers and the settings window in the OTHER appearance. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const BASE = process.env.URL || 'http://localhost:8080';
const APPEARANCE = process.argv[3] || 'familiar';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript((app) => {
  try {
    localStorage.setItem('orderflow.appearance.attr', app);
    /* the one-shot that forces TradingView on an install that has not seen it */
    localStorage.setItem('orderflow.migrated.tvDefault', '1');
    localStorage.setItem('orderflow.migrated.tvDefault2', '1');
    localStorage.setItem('orderflow.appearance.v1', app === 'familiar' ? 'Familiar' : 'Own identity');
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (p, v) => { const a = p.split('.'); let o = s; for (const k of a.slice(0, -1)) o = (o[k] = o[k] || {}); o[a[a.length - 1]] = v; };
    set('markers.show', true);
    set('appearance.theme', app === 'familiar' ? 'Familiar' : 'Own identity');
    const tabs = { tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '4h', tick: 10, followNow: true }], active: 0 };
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify(tabs));
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
  } catch { /* first load */ }
}, APPEARANCE);
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
await page.screenshot({ path: process.argv[2] ?? '_mk9/theme.png' });
await page.evaluate(() => { location.hash = '#settings/mrk'; });
await page.waitForTimeout(1500);
const win = await page.$('.win');
if (win) await win.screenshot({ path: (process.argv[2] ?? '_mk9/theme.png').replace(/\.png$/, '-set.png') });
console.log('appearance', await page.evaluate(() => ({ attr: document.documentElement.getAttribute('data-appearance'), key: localStorage.getItem('orderflow.appearance.v1'), boot: localStorage.getItem('orderflow.appearance.attr') })));
console.log('ERRORS', errs.slice(0, 3).join(' | ') || 'none');
await browser.close();
