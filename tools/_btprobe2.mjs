/* Instrument bigtrades.js itself (via route rewrite) and report, per drawn print, its time and x,
 * next to what the chart's own geometry says that x means. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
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
const src = readFileSync('web/lib/bigtrades.js', 'utf8');
/* after the visible[] loop pushes, record; simplest: wrap the exported drawBigTrades */
const patched = src + `
const __orig = drawBigTrades;
export function __probe(ctx, trades, geom, cfg) {
  const rec = { n: 0, rows: [] };
  const g2 = { ...geom, yOf: geom.yOf, xOfTime: (ms) => { const x = geom.xOfTime(ms); rec.rows.push({ t: ms, x }); return x; } };
  __orig(ctx, trades, g2, cfg);
  (window.__btrec ||= []).push(rec);
}
`;
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
await page.route('**/lib/bigtrades.js', (route) => (console.log('route: bigtrades.js'), route.fulfill({ status: 200, contentType: 'text/javascript', body: patched })));
await page.route(/app\.js/, async (route) => {
  const res = await route.fetch();
  let body = await res.text();
  const hit = body.includes('BT.drawBigTrades(ctx, list, geom, c);');
  console.log('route: app.js patch hit =', hit, 'len', body.length);
  body = body.replace('BT.drawBigTrades(ctx, list, geom, c);', 'BT.__probe(ctx, list, geom, c);');
  route.fulfill({ status: 200, contentType: 'text/javascript', body });
});
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSDT', market: 'linear', timeframe: '5m', tick: 10, date: '2026-08-23',
}], active: 0 })), 'orderflow.tabs.v2');
const sets = ['btMarket.show:1', 'chart.clusterMode:Void', 'chart.candleMode:Color Candle'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto('http://localhost:8080/chart.html?' + sets, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(6000);
await page.evaluate(() => { window.__btrec = []; window.dispatchEvent(new Event('resize')); });
await page.waitForTimeout(600);
const recs = await page.evaluate(() => window.__btrec);
const last = recs[recs.length - 1];
if (!last) { console.log('no probe records'); await browser.close(); process.exit(0); }
const ok = last.rows.filter((r) => Number.isFinite(r.x));
console.log('prints asked:', last.rows.length, 'mapped:', ok.length);
ok.sort((a, b) => a.t - b.t);
for (const r of [ok[0], ok[Math.floor(ok.length / 2)], ok[ok.length - 1]]) {
  if (r) console.log('  ', new Date(r.t).toISOString(), '-> x', Math.round(r.x));
}
await browser.close();
