/* WHAT A PHONE WAITS FOR. Cold load, no cache, and the byte count that goes with it - measured
   against the production host, because the dev server serves from a local disk and never tells
   you the truth about a first visit. */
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
const THROTTLE = process.env.THROTTLE === '1';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
if (THROTTLE) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  /* Regular 4G, the numbers Chrome's own preset uses: 9 Mbit down, 170ms round trip. */
  await cdp.send('Network.emulateNetworkConditions', { offline: false, downloadThroughput: 9000 * 1024 / 8, uploadThroughput: 9000 * 1024 / 8, latency: 170 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}
const seen = [];
page.on('response', async (r) => {
  const u = r.url();
  if (!u.startsWith(BASE)) return;
  let len = Number(r.headers()['content-length'] || 0);
  if (!len) { try { len = (await r.body()).length; } catch { len = 0; } }
  seen.push({ u: u.replace(BASE, ''), len, type: r.request().resourceType(), status: r.status() });
});
const t0 = Date.now();
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
const tDom = Date.now() - t0;
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
const tReady = Date.now() - t0;
await page.waitForTimeout(1500);
const total = seen.reduce((a, r) => a + r.len, 0);
const byType = {};
for (const r of seen) byType[r.type] = (byType[r.type] || 0) + r.len;
console.log(THROTTLE ? '--- throttled: regular 4G, 4x CPU ---' : '--- unthrottled ---');
console.log('requests', seen.length, ' total', (total / 1024).toFixed(0) + ' KB');
console.log('domcontentloaded', tDom + 'ms', ' chart-ready', tReady + 'ms');
for (const [k, v] of Object.entries(byType).sort((a, b) => b[1] - a[1])) console.log('  ', k.padEnd(10), (v / 1024).toFixed(0) + ' KB');
console.log('the ten heaviest:');
for (const r of seen.sort((a, b) => b.len - a.len).slice(0, 10)) console.log('  ', String((r.len / 1024).toFixed(0) + ' KB').padStart(8), r.u.slice(0, 70));
await b.close();
