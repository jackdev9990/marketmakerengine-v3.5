/* WHAT ACTUALLY CROSSES THE WIRE. Playwright's response body is DECOMPRESSED, so counting it
   overstates a gzipped asset by three or four times - app.js is 465 KB of source and 189 KB on
   the wire. PerformanceResourceTiming knows the difference and the browser is the one that paid,
   so this asks the page. */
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
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
const t0 = Date.now();
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 40000 }).catch(() => {});
const ready = Date.now() - t0;
await page.waitForTimeout(8000);
const r = await page.evaluate((ready2) => {
  const rows = performance.getEntriesByType('resource').map((e) => ({
    u: e.name.replace(location.origin, ''),
    wire: e.transferSize || e.encodedBodySize || 0,
    raw: e.decodedBodySize || 0,
    start: Math.round(e.startTime),
    type: e.initiatorType,
  }));
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav) rows.unshift({ u: '/chart.html', wire: nav.transferSize || 0, raw: nav.decodedBodySize || 0, start: 0, type: 'document' });
  const sum = (f) => rows.filter(f).reduce((a, x) => a + x.wire, 0);
  return {
    ready: ready2,
    n: rows.length,
    wire: rows.reduce((a, x) => a + x.wire, 0),
    raw: rows.reduce((a, x) => a + x.raw, 0),
    critical: sum((x) => x.start < ready2),
    api: sum((x) => x.u.startsWith('/api/')),
    top: rows.sort((a, b2) => b2.wire - a.wire).slice(0, 8)
      .map((x) => `${(x.wire / 1024).toFixed(0)} KB  started ${x.start}ms  ${x.u.slice(0, 58)}`),
  };
}, ready);
console.log(`chart-ready ${r.ready}ms   ${r.n} resources`);
console.log(`  on the wire  ${(r.wire / 1024).toFixed(0)} KB   (${(r.raw / 1024).toFixed(0)} KB decompressed)`);
console.log(`  before the chart appeared: ${(r.critical / 1024).toFixed(0)} KB`);
console.log(`  api: ${(r.api / 1024).toFixed(0)} KB`);
for (const t of r.top) console.log('   ', t);
await b.close();
