/* Ground truth: bar geometry from the canvas vs bar timestamps from the API vs bubble x. */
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
let barsInfo = null;
page.on('response', async (r) => {
  if (!r.url().includes('/api/bars')) return;
  try {
    const j = await r.json();
    const b = j.bars || [];
    barsInfo = { n: b.length, first: b[0]?.timeStart, last: b[b.length - 1]?.timeStart, url: r.url() };
  } catch {}
});
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSDT', market: 'linear', timeframe: '5m', tick: 10, date: '2026-08-23',
}], active: 0 })), 'orderflow.tabs.v2');
await page.addInitScript(() => {
  window.__rec = { arcs: [], rects: [], texts: [] };
  const P = CanvasRenderingContext2D.prototype;
  const arc = P.arc; P.arc = function (x, y, r, ...a) { window.__rec.arcs.push({ x, y, r }); return arc.call(this, x, y, r, ...a); };
  const fr = P.fillRect; P.fillRect = function (x, y, w, h, ...a) { window.__rec.rects.push({ x, y, w, h }); return fr.call(this, x, y, w, h, ...a); };
  const ft = P.fillText; P.fillText = function (t, x, y, ...a) { window.__rec.texts.push({ t: String(t), x, y }); return ft.call(this, t, x, y, ...a); };
});
const sets = ['btMarket.show:1', 'chart.clusterMode:Void', 'chart.candleMode:Color Candle'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto('http://localhost:8080/chart.html?' + sets, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(6000);
await page.evaluate(() => { window.__rec = { arcs: [], rects: [], texts: [] }; });
await page.evaluate(() => new Promise((r) => { window.dispatchEvent(new Event('resize')); setTimeout(r, 500); }));
const rec = await page.evaluate(() => window.__rec);
console.log('bars api:', JSON.stringify(barsInfo), barsInfo && new Date(barsInfo.first).toISOString(), '->', barsInfo && new Date(barsInfo.last).toISOString());
// candle bodies: narrow rects inside the price pane
const bodies = rec.rects.filter((r) => r.w > 0.5 && r.w < 30 && r.h >= 0 && r.y > 40 && r.y < 800);
const bx = bodies.map((r) => r.x + r.w / 2).sort((a, b) => a - b);
console.log('candle centres x:', bx.length, Math.round(bx[0]), '..', Math.round(bx[bx.length - 1]));
const arcs = rec.arcs.filter((a) => a.r >= 2 && a.r < 80);
const ax = arcs.map((a) => a.x).sort((a, b) => a - b);
console.log('bubble x:', arcs.length, Math.round(ax[0]), '..', Math.round(ax[ax.length - 1]));
const axis = rec.texts.filter((t) => /^\d{2}:\d{2}$/.test(t.t) && Math.abs(t.y - 873) < 8);
console.log('axis:', [...new Set(axis.map((t) => `${t.t}@${Math.round(t.x)}`))].join(' '));
await browser.close();
