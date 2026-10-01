/* 21z.34: the alert MARKER mode, rebuilt - arrow + always-on automarker-style price plate at
   the right edge, no line (the line returns on hover for that one alert). Seeds two alerts
   around the reference through the app's own alerts module, flips alerts.mode in the settings
   store, reloads, then clips the plot's right edge at full height. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });

const seed = await page.evaluate(async () => {
  try {
    const src = await (await fetch('/app.js')).text();
    const v = (src.match(/alerts\.js\?v=([\w-]+)/) || [])[1];
    if (!v) return 'no stamp';
    const A = await import('/lib/alerts.js?v=' + v);
    A.add(104850, 101000, { note: 'marker plate above' });
    A.add(98500, 101000, { note: 'marker plate below' });
    const KEY = 'orderflow.settings.v7';
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* fresh */ }
    s.alerts = { ...(s.alerts || {}), mode: 'Marker only' };
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch (e) { return String(e).slice(0, 80); }
});
console.log('seed:', seed);
if (seed !== true) { console.log('FAIL seed'); await browser.close(); process.exit(1); }

await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4500);
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
/* full plot height at the right edge, so both arrows are caught wherever the scale put them */
const clip = { x: 1680 - 300, y: 40, width: 300, height: 950 - 90 };
await page.screenshot({ path: join(P, 'r21z34-marker-edge.png'), clip });
console.log('ok marker-edge');
await page.screenshot({ path: join(P, 'r21z34-marker-full.png') });
console.log('ok marker-full');
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
