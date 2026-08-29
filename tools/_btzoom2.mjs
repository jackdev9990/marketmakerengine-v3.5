/* Do the bubbles hold their place when you zoom? Track one print across zoom levels. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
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
mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
/* Record what each drawn print was given, and where it ended up. */
const REC = "    const y = t.y;\n    (window.__bt ||= []).push({ t: t.t, p: t.p, usd: t.usd, side: t.side, x, y, r, y0: geom.yOf(t.p) });";
const patched = readFileSync('web/lib/bigtrades.js', 'utf8').replace('    const y = t.y;', REC);
console.log('patched:', patched.includes('window.__bt'));
await page.route(/lib.bigtrades\.js/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: patched }));
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
  name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '5m', tick: 10, date: '2026-08-17',
}], active: 0 })), 'orderflow.tabs.v2');
const sets = ['btMarket.show:1', 'chart.clusterMode:Void', 'chart.candleMode:Color Candle'].map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto('http://localhost:8080/chart.html?' + sets, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(7000);

async function snap(name) {
  await page.evaluate(() => { window.__bt = []; window.dispatchEvent(new Event('resize')); });
  await page.waitForTimeout(500);
  const rows = await page.evaluate(() => window.__bt || []);
  await page.screenshot({ path: join(DIR, name + '.png') });
  const byT = new Map();
  for (const r of rows) byT.set(r.t + ':' + r.p, r);
  console.log(`\n== ${name}: ${byT.size} prints drawn`);
  return byT;
}
const A = await snap('a-base');
for (let i = 0; i < 6; i++) { await page.mouse.move(1100, 400); await page.mouse.wheel(0, -120); await page.waitForTimeout(120); }
await page.waitForTimeout(600);
const B = await snap('b-zoomed-in');
for (let i = 0; i < 6; i++) { await page.mouse.move(1100, 400); await page.mouse.wheel(0, 120); await page.waitForTimeout(120); }
await page.waitForTimeout(600);
const C = await snap('c-back-out');

/* the same print, before and after: how far did it move off its own price? */
let shown = 0;
for (const [k, a] of A) {
  const b = B.get(k); const c = C.get(k);
  if (!b || shown >= 8) continue;
  shown++;
  console.log(`  ${new Date(a.t).toISOString().slice(11, 19)} $${Math.round(a.usd / 1000)}k `
    + `r ${a.r.toFixed(1)}->${b.r.toFixed(1)}->${c ? c.r.toFixed(1) : '-'}  `
    + `dy-from-price ${(a.y - a.y0).toFixed(1)} -> ${(b.y - b.y0).toFixed(1)}`);
}
console.log(`\nsame prints A&B: ${[...A.keys()].filter((k) => B.has(k)).length} of ${A.size}; A&C: ${[...A.keys()].filter((k) => C.has(k)).length}`);
await browser.close();
