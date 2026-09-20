/* 21t local boot smoke: one load of chart.html off the static server; any module syntax error,
   missing import or boot-time ReferenceError lands in errs. Data-API failures may also land
   here on a cold origin - judge by the error TEXT, not the count. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) return join(root, d, sub, 'chrome.exe');
  }
  throw new Error('no chromium');
}

const errs = [];
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
page.on('response', (r) => { if (r.status() >= 400) errs.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 200)); });
await page.goto((process.env.BASE || 'http://127.0.0.1:8123') + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(15000);
const ready = await page.evaluate(() => document.body.classList.contains('chart-ready')).catch(() => false);
const note = await page.evaluate(() => window.__chartNote ?? null).catch(() => null);
const leg = await page.evaluate(() => ({
  rows: document.querySelectorAll('canvas').length,
})).catch(() => null);
console.log('chart-ready:', ready, '| __chartNote:', JSON.stringify(note), '| canvases:', leg && leg.rows);
console.log('errors:', errs.length);
for (const e of errs.slice(0, 12)) console.log('  ', e);
await browser.close();