import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
/* Every request the page makes, so an EventSource that is never opened is visible as an absence. */
page.on('request', (r) => { if (r.url().includes('/api/live') || r.url().includes('/api/bars')) console.log('REQ', r.url().replace(/^http:\/\/localhost:8080/, '')); });

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ fresh: true, name: 'TPO Flow', view: 'tpoflow', venue: 'bybit', symbol: 'BTCUSD',
      market: 'inverse', timeframe: '15m', tick: 100, date: null }], active: 0,
  }));
  localStorage.setItem('orderflow.tpoflow.v1', JSON.stringify({ span: '5', period: 30 }));
});
await page.reload({ waitUntil: 'domcontentloaded' });
let f = null;
for (let i = 0; i < 60 && !f; i++) {
  for (const fr of page.frames()) if (await fr.locator('.tpf-canvas').count().catch(() => 0)) { f = fr; break; }
  if (!f) await page.waitForTimeout(500);
}
await page.waitForTimeout(12_000);

/* Open the same stream by hand and see whether the server is sending anything at all. */
const raw = await f.evaluate(() => new Promise((res) => {
  const q = new URLSearchParams({ symbol: 'BTCUSD', venue: 'bybit', tf: '30', tick: '10' });
  const es = new EventSource(`/api/live?${q}`);
  const seen = [];
  es.onmessage = (e) => {
    try {
      const d = JSON.parse(e.data);
      const arr = Array.isArray(d) ? d : [d];
      for (const b of arr) seen.push({ t: b.timeStart, vol: Math.round(b.volume || 0), cells: (b.cells || []).length });
    } catch { seen.push('unparsable'); }
    if (seen.length >= 40) { es.close(); res(seen.slice(-3)); }
  };
  es.onerror = () => { es.close(); res(['ERROR', ...seen]); };
  setTimeout(() => { es.close(); res(seen.length ? seen.slice(-3) : ['TIMEOUT']); }, 25_000);
}));
console.log('raw stream said:', JSON.stringify(raw));
/* What the ARCHIVE says about the same bar, which is what the guard compares against. */
const arch = await f.evaluate(async () => {
  const q = new URLSearchParams({ symbol: 'BTCUSD', venue: 'bybit', tf: '30', tick: '50',
    from: new Date().toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) });
  const j = await fetch(`/api/bars?${q}`).then((r) => r.json());
  const b = (j.bars || []).slice(-1)[0];
  return b ? { t: b.timeStart, vol: Math.round(b.volume) } : null;
});
console.log('archive last bar:', JSON.stringify(arch));
console.log('badge live?', await f.evaluate(() => !document.querySelector('.tpf-live')?.hidden));
await browser.close();
