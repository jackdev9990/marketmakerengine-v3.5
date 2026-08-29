/* What time does the chart itself say x=1300 is? Crosshair tag vs bubble positions. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
const barsUrls = [];
page.on('response', (r) => { if (r.url().includes('/api/bars')) barsUrls.push(r.url()); });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSDT', market: 'linear', timeframe: '5m', tick: 10, date: '2026-08-23',
}], active: 0 })), 'orderflow.tabs.v2');
await page.addInitScript(() => {
  window.__rec = { arcs: [], texts: [] };
  const P = CanvasRenderingContext2D.prototype;
  const arc = P.arc; P.arc = function (x, y, r, ...a) { window.__rec.arcs.push({ x, y, r }); return arc.call(this, x, y, r, ...a); };
  const ft = P.fillText; P.fillText = function (t, x, y, ...a) { window.__rec.texts.push({ t: String(t), x, y }); return ft.call(this, t, x, y, ...a); };
});
const sets = ['btMarket.show:1', 'chart.clusterMode:Void', 'chart.candleMode:Color Candle'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto('http://localhost:8080/chart.html?' + sets, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(6000);
console.log('bars requests:', [...new Set(barsUrls)].join('\n  '));
for (const x of [1120, 1200, 1290, 1350, 1400]) {
  await page.evaluate(() => { window.__rec.texts = []; });
  await page.mouse.move(x, 400);
  await page.waitForTimeout(350);
  const texts = await page.evaluate(() => window.__rec.texts);
  const near = texts.filter((t) => t.y > 850).map((t) => t.t);
  const head = texts.filter((t) => /UTC/.test(t.t) || /\d{4}-\d{2}-\d{2}/.test(t.t)).map((t) => t.t);
  console.log(`x=${x} axisTag=${JSON.stringify([...new Set(near)].slice(-4))} head=${JSON.stringify([...new Set(head)].slice(0, 2))}`);
}
const rec = await page.evaluate(() => window.__rec);
await browser.close();
