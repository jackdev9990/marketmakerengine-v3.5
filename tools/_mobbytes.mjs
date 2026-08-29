/* WHAT A COLD LOAD COSTS, by request. Run it against whichever host you are changing. */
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
const BASE = process.env.BASE || 'http://localhost:8080';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
const seen = [];
const started = new Map();
let t0 = Date.now();
page.on('request', (r) => { if (!started.has(r.url())) started.set(r.url(), Date.now()); });
page.on('response', async (r) => {
  if (!r.url().startsWith(BASE)) return;
  let len = Number(r.headers()['content-length'] || 0);
  if (!len) { try { len = (await r.body()).length; } catch { len = 0; } }
  seen.push({ u: r.url().replace(BASE, ''), len, at: (started.get(r.url()) || 0) - t0 });
});

t0 = Date.now();
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 40000 }).catch(() => {});
const ready = Date.now() - t0;
await page.waitForTimeout(6000);
const total = seen.reduce((a, r) => a + r.len, 0);
const api = seen.filter((r) => r.u.startsWith('/api/'));
console.log('chart-ready', ready + 'ms   requests', seen.length, '  total', (total / 1024).toFixed(0) + ' KB',
  '  of which api', (api.reduce((a, r) => a + r.len, 0) / 1024).toFixed(0) + ' KB');
for (const r of api.sort((a, b2) => b2.len - a.len).slice(0, 8)) console.log('  ', String((r.len / 1024).toFixed(0) + ' KB').padStart(9), String('started ' + r.at + 'ms').padStart(16), r.u.slice(0, 58));
await b.close();
