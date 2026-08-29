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
const BASE = process.argv[2] || 'https://liquiditycharts.xyz';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('THROW', String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 160)); });
const api = [];
page.on('request', (r) => { if (r.url().includes('/api/')) api.push({ u: r.url().split('/api/')[1].slice(0, 60), t0: Date.now() }); });
page.on('response', (r) => { if (r.url().includes('/api/')) { const e = api.find((x) => r.url().includes(x.u.split('?')[0])); if (e && !e.ms) e.ms = Date.now() - e.t0; } });
const t0 = Date.now();
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
for (const ms of [1000, 3000, 6000, 10000, 15000, 22000, 30000, 45000]) {
  await page.waitForTimeout(ms - (Date.now() - t0) > 0 ? ms - (Date.now() - t0) : 0);
  const st = await page.evaluate(() => ({
    cls: document.body.className,
    boot: (() => { const n = document.getElementById('boot'); if (!n) return 'gone'; const s = getComputedStyle(n); return `${s.display}/${s.opacity}`; })(),
    bars: globalThis.__barsLen ?? 'n/a',
  }));
  console.log(String(ms + 'ms').padStart(7), JSON.stringify(st));
  if (st.cls.includes('chart-ready')) break;
}
for (const a of api) console.log('  api', String((a.ms ?? -1) + 'ms').padStart(8), a.u);
await page.screenshot({ path: '_eye/ready.png' });
await b.close();
