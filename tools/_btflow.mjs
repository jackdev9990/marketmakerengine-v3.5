/* Does the live flow stay in its lane? Count what it draws and where, over a live minute. */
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
const ORIGIN = process.env.URL ?? 'http://localhost:8080';
const REC = "    const y = geom.yOf(t.p);\n    (window.__flow ||= []).push({ x, r, usd: t.usd, lane: [laneLo, laneHi], last: geom.lastBarX });";
const ENTRY = ['export function drawLiveFlow(ctx, trades, geom, cfg, flow, nowMs) {', '  (window.__entry ||= []).push({ n: trades && trades.length, show: cfg.show, last: geom.lastBarX, barsW: geom.barsW });'].join(String.fromCharCode(10));
const patched = readFileSync('web/lib/bigtrades.js', 'utf8')
  .replace('    const y = geom.yOf(t.p);', REC)
  .replace('export function drawLiveFlow(ctx, trades, geom, cfg, flow, nowMs) {', ENTRY);
console.log('patched flow:', patched.includes('window.__flow'), 'entry:', patched.includes('window.__entry'));
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
page.on('request', (r) => { if (/api\/(tape|live)/.test(r.url())) console.log('req', r.url()); });
await page.route(/lib.bigtrades\.js/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: patched }));
await page.route(/app\.js/, async (route) => {
  const res = await route.fetch();
  let body = await res.text();
  const ok = body.includes('let liveTrades = [];');
  body = body.replace('let liveTrades = [];', 'let liveTrades = []; window.__lt = () => liveTrades;');
  console.log('app patch:', ok);
  route.fulfill({ status: 200, contentType: 'text/javascript', body });
});
await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '5m', tick: 10, date: null,
}], active: 0 })), 'orderflow.tabs.v2');
const q = ['btLive.show:1', 'chart.clusterMode:Void'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto(ORIGIN + '/chart.html?' + q, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(20000);
const rows = await page.evaluate(() => window.__flow || []);
const stat = await page.evaluate(() => (window.__entry || []).slice(-2));
console.log('liveTrades buffered:', await page.evaluate(() => (window.__lt ? window.__lt().length : 'no hook')));
console.log('last drawLiveFlow call:', JSON.stringify(stat));
if (!rows.length) console.log('the flow drew nothing in 20s (a quiet tape, or it is broken)');
else {
  const xs = rows.map((r) => r.x);
  const outside = rows.filter((r) => r.x < r.lane[0] || r.x > r.lane[1]).length;
  const rs = rows.map((r) => r.r);
  console.log(`radii ${Math.min(...rs).toFixed(1)}..${Math.max(...rs).toFixed(1)}, usd ${Math.round(Math.min(...rows.map((r) => r.usd)))}..${Math.round(Math.max(...rows.map((r) => r.usd)))}`);
  console.log(`flow prints drawn: ${rows.length}, x ${Math.round(Math.min(...xs))}..${Math.round(Math.max(...xs))}`,
    `lane ${Math.round(rows[0].lane[0])}..${Math.round(rows[0].lane[1])} lastBar ${Math.round(rows[0].last)}`,
    outside ? `OUTSIDE THE LANE: ${outside}` : 'all inside the lane');
}
await browser.close();
