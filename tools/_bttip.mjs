/* Hover a big-trade bubble and screenshot the readout. */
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
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(([key, tf, tick, date]) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: tf, tick, date,
}], active: 0 })), ['orderflow.tabs.v2', process.env.TF ?? '5m', Number(process.env.TICK ?? 10), process.env.DATE ?? '2026-08-17']);
const q = (process.env.SETS ?? 'btMarket.show:1,chart.clusterMode:Void').split(',').map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto(ORIGIN + '/chart.html?' + q, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(Number(process.env.WAIT ?? 15000));
/* Ask the page where a mark is, then point at it - a hard-coded pixel is a test of the fixture. */
const marks = await page.evaluate(() => (window.__marks ? window.__marks() : []));
console.log('marks published:', marks.length);
const target = marks.sort((a, b) => b.r - a.r)[0];
if (!target) { console.log('no marks to hover'); await browser.close(); process.exit(1); }
const box = await page.locator('canvas#chart').boundingBox().catch(() => null);
const ox = box ? box.x : 0; const oy = box ? box.y : 0;
await page.mouse.move(ox + target.x, oy + target.y);
await page.waitForTimeout(600);
await page.screenshot({ path: join(DIR, 'tip.png') });
console.log(`hovered ${Math.round(target.usd)} at ${target.price} r=${target.r.toFixed(1)}`,
  errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 3).join(' | ') : 'clean');
await browser.close();
