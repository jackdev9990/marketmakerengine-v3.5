/* HTTP/1.1 allows six connections per host, and a server-sent stream holds one until the page
   closes. Count what this page opens, and when. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const BASE = process.env.BASE || 'https://liquiditycharts.xyz';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
const open = [];
let t0 = Date.now();
page.on('request', (r) => {
  const u = r.url();
  if (/\/api\/(live|dom|rekt|hlliq|news|tickers|flows)/.test(u)) open.push({ u: u.replace(BASE, '').slice(0, 60), at: Date.now() - t0, done: null });
});
page.on('requestfinished', (r) => { const e = open.find((x) => r.url().includes(x.u.split('?')[0])); if (e && e.done === null) e.done = Date.now() - t0; });
t0 = Date.now();
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 40000 }).catch(() => {});
const ready = Date.now() - t0;
await page.waitForTimeout(8000);
console.log('protocol:', await page.evaluate(() => performance.getEntriesByType('navigation')[0]?.nextHopProtocol || 'unknown'));
console.log('chart-ready', ready + 'ms');
console.log('long-lived streams opened during the load:');
for (const s of open) console.log('  started', String(s.at + 'ms').padStart(8), s.done === null ? '(still open)' : 'finished ' + s.done + 'ms', ' ', s.u);
const proto = await page.evaluate(() => {
  const c = {};
  for (const e of performance.getEntriesByType('resource')) c[e.nextHopProtocol || '?'] = (c[e.nextHopProtocol || '?'] || 0) + 1;
  return c;
});
console.log('resources by protocol:', JSON.stringify(proto));
await b.close();
