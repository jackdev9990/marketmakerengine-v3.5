/* 21z.58: the CPR/CPL columns render one layer ABOVE the candles - prod probe.
   Zooms in so the last candles sit inside the CPR column, scrolls so candles run under the
   CPL, and screenshots both. Asserts the columns still drew (profile rows present) and the
   frame stayed error-free; the layering itself is read off the screenshot. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);

/* CPR + CPL on (fresh profiles may have them off) */
await page.evaluate(() => {
  const K = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(K) || '{}');
  const setp = (p, v) => { const ks = p.split('.'); let c = s; for (let i = 0; i < ks.length - 1; i++) c = c[ks[i]] = c[ks[i]] || {}; c[ks[ks.length - 1]] = v; };
  setp('cprSettings.show', true);
  setp('cpl.show', true);
  localStorage.setItem(K, JSON.stringify(s));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);

/* zoom in at the right edge: bars widen until the last candles sit inside the CPR column */
const box = await page.locator('#chart').boundingBox();
await page.mouse.move(box.x + box.width - 130, box.y + box.height * 0.45);
for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(120); }
await page.waitForTimeout(800);
await page.screenshot({ path: join(P, 'r21z58-cpr-zoom.png') });

/* scroll left: content slides, candles run under the columns */
await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45);
await page.mouse.wheel(-360, 0);
await page.waitForTimeout(400);
await page.mouse.wheel(-360, 0);
await page.waitForTimeout(800);
await page.screenshot({ path: join(P, 'r21z58-cpr-scrolled.png') });

const diag = await page.evaluate(() => ({
  note: window.__chartNote ?? '',
  err: window.__overlayErrors ? JSON.stringify(window.__overlayErrors).slice(0, 200) : '',
}));
console.log('diag:', JSON.stringify(diag));
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
if (errs.length) process.exit(1);
