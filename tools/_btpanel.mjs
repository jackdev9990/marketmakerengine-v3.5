/* Open the Big Trades settings window and shoot it, plus the Big Trades PANE. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const DIR = process.argv[2];
const ORIGIN = process.env.URL ?? 'http://localhost:8080';
mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 980 } });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e && e.stack ? e.stack : e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text() + ' @ ' + JSON.stringify(m.location())); });
await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '5m', tick: 10, date: '2026-08-17',
}], active: 0 })), 'orderflow.tabs.v2');
const q = ['btMarket.show:1', 'btPane.show:1', 'chart.clusterMode:Void'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto(ORIGIN + '/chart.html?' + q + '#settings/btMarket', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(12000);
await page.screenshot({ path: join(DIR, 'panel.png') });
// close whatever is open, then shoot the chart with its pane
await page.keyboard.press('Escape');
await page.waitForTimeout(1200);
await page.screenshot({ path: join(DIR, 'pane.png') });
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 4).join(' | ') : 'clean');
await browser.close();
