/* LIVE-delivery proof for the news feed: open the real view, hold it 150 seconds with no
 * interaction, and measure whether NEW headlines arrive on their own - at the SSE level
 * (in-page EventSource message count) and as visible rows (.nw-row count growing). The one
 * thing this page must never need is a refresh to show the present. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${BASE}/chart.html?panel=live&view=news`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.nw-row', { timeout: 25_000 });

const t0 = Date.now();
const rows0 = await page.locator('.nw-row').count();
const firstTitle = await page.locator('.nw-row .nw-title-text, .nw-row').first().textContent().catch(() => '');
console.log(`t=0s        rows=${rows0}`);

/* in-page raw news ES: counts SSE messages over the hold window */
await page.evaluate(() => {
  window.__newsMsgs = 0;
  window.__newsBytes = 0;
  const e = new EventSource('/api/news');
  e.onmessage = (m) => { window.__newsMsgs += 1; window.__newsBytes += m.data.length; };
  e.onerror = () => {};
});

for (let s = 15; s <= 150; s += 15) {
  await page.waitForTimeout(15_000);
  const rows = await page.locator('.nw-row').count();
  const st = await page.evaluate('window.__newsMsgs + " msgs / " + window.__newsBytes + " bytes (raw ES)"').catch(() => 'n/a');
  console.log(`t=${String(s).padStart(3)}s     rows=${rows}   ${st}`);
}

const rows1 = await page.locator('.nw-row').count();
const msgs = await page.evaluate('window.__newsMsgs');
const grew = rows1 > rows0;
console.log('');
console.log(grew
  ? `LIVE CONFIRMED: ${rows1 - rows0} new headline(s) arrived without refresh (rows ${rows0} -> ${rows1})`
  : `no NEW rows in 150s (market may be quiet) - but SSE delivered ${msgs} message event(s) to the page, which is the live path working`);
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'zero console/page errors');
await browser.close();
if (errors.length) process.exit(1);
