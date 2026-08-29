/* What the heatmap actually ASKS FOR, in a real browser.
 *
 *   node tools/_obheatnet.mjs [origin]
 *
 * The map came back empty on production while both server routes answered correctly to curl, so
 * the question is not what the server serves - it is whether the browser ever asks.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const e = join(root, d, sub, 'chrome.exe');
    if (existsSync(e)) return e;
  }
  throw new Error('no chromium');
}

const origin = process.argv[2] ?? 'https://liquiditycharts.xyz';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 1500, height: 940 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ symbol: 'BTCUSD', venue: 'bybit', timeframe: '1m', tick: 20, name: 'OB Heat' }],
      active: 0,
    }));
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}'); } catch (e) { saved = {}; }
    saved.liq = { ...(saved.liq || {}), show: true };
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(saved));
  } catch (e) { /* private mode */ }
});
const p = await ctx.newPage();
const asked = [];
p.on('request', (r) => { if (r.url().includes('/api/liquidity')) asked.push(r.url()); });
p.on('response', (r) => {
  if (!r.url().includes('/api/liquidity/history')) return;
  asked.push(`  <- ${r.status()} ${r.headers()['content-length'] ?? '?'} bytes`);
});
p.on('console', (m) => { if (m.type() === 'error') console.log('console: ' + m.text().slice(0, 160)); });

await p.goto(origin, { waitUntil: 'domcontentloaded' });
const f = p.frameLocator('iframe[src*="chart.html"]');
await f.locator('canvas').first().waitFor({ timeout: 25000 }).catch(() => {});
await p.waitForTimeout(14000);

console.log(`requests to /api/liquidity*: ${asked.length}`);
for (const a of asked.slice(0, 12)) console.log('  ' + a.replace(origin, ''));
await b.close();
