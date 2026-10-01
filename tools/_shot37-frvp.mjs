/* 21z.36: the volume-profile pass - inject a fixed-range profile the way an OLD one would have
   been stored (no level keys, no sentinel) plus one fresh sentinel drawing, reload, and require:
   the migration turns VAH/VAL/Extend-Right on for the old drawing, the fresh one reads the new
   defaults, and the shot shows three right-running lines with their names over empty space. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });

/* seed BOTH drawings, then reload so loadFor() reads them cold */
await page.evaluate(() => {
  const now = Date.now(), M = 60_000;
  const old = { id: 'probeOld', type: 'frvp', points: [
    { t: now - 45 * M, price: 0 }, { t: now - 20 * M, price: 0 }] };         // pre-sentinel: no frvp* keys
  const fresh = { id: 'probeNew', type: 'frvp', frvpLvlUp: 1, points: [
    { t: now - 18 * M, price: 0 }, { t: now - 3 * M, price: 0 }] };          // sentinel: reads DEFAULTS
  localStorage.setItem('orderflow.drawings.bybit:BTCUSD', JSON.stringify([old, fresh]));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
const out = await page.evaluate(() => {
  const items = JSON.parse(localStorage.getItem('orderflow.drawings.bybit:BTCUSD') || '[]');
  return items.map((d) => ({ id: d.id, up: d.frvpLvlUp, vah: d.frvpShowVah, val: d.frvpShowVal, ext: d.frvpExtendRight }));
});
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
await page.screenshot({ path: join(P, 'r21z36-frvp.png') });
console.log('stored:', JSON.stringify(out));
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
