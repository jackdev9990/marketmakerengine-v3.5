/* Does the live cell TRAVEL between prints, and how many frames does it get to do it in?
   Counts the tape's prints and the chart's frames on the running page - a print with one frame
   after it is a jump, whatever the easing code says. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
const BASE = process.env.LCBASE || `http://localhost:${process.env.LCPORT || 8080}`;
const SECS = Number(process.env.SECS || 12);
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, deviceScaleFactor: 1.5 });
await page.addInitScript(() => {
  window.__live = { msgs: [], frames: [] };
  const ES = window.EventSource;
  window.EventSource = function (url, opts) {
    const es = new ES(url, opts);
    if (String(url).includes('/api/live')) { window.__live.url = String(url); es.addEventListener('message', (e) => window.__live.msgs.push([performance.now(), (e.data || '').length])); }
    return es;
  };
  window.EventSource.prototype = ES.prototype;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => raf((t) => { window.__live.frames.push(t); return fn(t); });
});
await page.goto(`${BASE}/chart.html?set=fpbs.show:1`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 });
await page.getByText('1m', { exact: true }).first().click();
await page.waitForTimeout(3000);
await page.evaluate(() => { window.__live.msgs = []; window.__live.frames = []; });
await page.waitForTimeout(SECS * 1000);
const r = await page.evaluate(() => window.__live);
const gaps = (a) => a.slice(1).map((t, i) => t - a[i]).sort((x, y) => x - y);
const med = (a) => (a.length ? a[Math.floor(a.length / 2)].toFixed(1) : 'n/a');
const mg = gaps(r.msgs.map((m) => m[0])), fg = gaps(r.frames);
console.log(`over ${SECS}s   ${r.url || 'NO /api/live SUBSCRIPTION'}`);
console.log(`  tape prints : ${r.msgs.length}  (median ${med(mg)}ms apart)`);
console.log(`  frames drawn: ${r.frames.length}  (median ${med(fg)}ms apart)`);
console.log(`  frames per print: ${(r.frames.length / Math.max(1, r.msgs.length)).toFixed(1)}  <- 1.0 is a jump; several is travel`);
await browser.close();
