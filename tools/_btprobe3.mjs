/* Expose the chart's own geometry and compare xOfTime against barX for the same instant. */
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
await page.route(/app\.js/, async (route) => {
  const res = await route.fetch();
  let body = await res.text();
  const anchor = "S.plot = { left: cplW, width: barsW };";
  if (!body.includes(anchor)) console.log('ANCHOR MISSING');
  body = body.replace(anchor, anchor + `
  window.__geom = { xOfTime, barX, bw, cplW, panOff, barsW, times: bars.map((b) => b.timeStart), vp: { ...S.vp } };`);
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
const out = await page.evaluate(() => {
  const g = window.__geom;
  const probe = [Date.UTC(2026, 7, 23, 20, 54), Date.UTC(2026, 7, 23, 21, 37), Date.UTC(2026, 7, 23, 23, 0)];
  const rows = probe.map((ms) => {
    let lo = 0, hi = g.times.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.times[m] <= ms) lo = m; else hi = m - 1; }
    return { iso: new Date(ms).toISOString(), idx: lo, barTime: new Date(g.times[lo]).toISOString(), barX: g.barX(lo), xOfTime: g.xOfTime(ms) };
  });
  return {
    n: g.times.length, bw: g.bw, cplW: g.cplW, panOff: g.panOff, barsW: g.barsW,
    first: new Date(g.times[0]).toISOString(), last: new Date(g.times[g.times.length - 1]).toISOString(),
    firstX: g.barX(0), lastX: g.barX(g.times.length - 1), rows, vp: g.vp,
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
