/* 21z.18 cleanup audit: CPR/CPL columns before/after - candles, labels, seams. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'before';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
const edges = await page.evaluate(() => JSON.stringify(window.__colEdges || null));
console.log('colEdges:', edges);
const e = JSON.parse(edges || '{}');
const cv = await page.locator('canvas').first().boundingBox();
const full = `_mrk/r21z18-${tag}-full.png`;
await page.screenshot({ path: new URL('../' + full, import.meta.url).pathname.replace(/^\/(\w:)/, '$1') });
if (e.cpl != null) {
  await page.screenshot({ path: new URL(`../_mrk/r21z18-${tag}-cpl.png`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'),
    clip: { x: cv.x, y: cv.y, width: Math.min(e.cpl + 80, 300), height: 600 } });
}
if (e.cpr != null && e.plotW != null) {
  await page.screenshot({ path: new URL(`../_mrk/r21z18-${tag}-cpr.png`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'),
    clip: { x: cv.x + e.cpr - 80, y: cv.y, width: e.plotW - e.cpr + 80, height: 600 } });
}
console.log('shots:', full, '+ crops; errors:', errs.length, errs.slice(0, 3));
await browser.close();