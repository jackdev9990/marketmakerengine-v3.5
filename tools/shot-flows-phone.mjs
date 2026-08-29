/* The liquidation feed on a phone.
 *
 * The row is a grid and the narrow layout names its tracks explicitly, so any change to the wide
 * template is a change the narrow one has to be checked against - a template with one track too
 * many shifts every cell after it and the defect is invisible on a desktop.
 *
 *   node tools/shot-flows-phone.mjs out.png [width] [height]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'flows-phone.png';
const W = Number(process.argv[3] ?? 390);
const H = Number(process.argv[4] ?? 844);

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({
  viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => {
  localStorage.setItem(key, JSON.stringify({ tabs: [{
    fresh: true, name: 'Flows', view: 'flows',
    venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null,
  }], active: 0 }));
}, 'orderflow.tabs.v2');
await page.reload({ waitUntil: 'domcontentloaded' });
/* The shell hosts the chart in an iframe on a desktop and mounts it directly on a phone, so the
   feed is looked for in both places rather than in whichever one this machine happened to show. */
const inFrame = await page.locator('iframe[src*="chart.html"]').count() > 0;
const scope = inFrame ? page.frameLocator('iframe[src*="chart.html"]') : page;
await scope.locator('.fl-row').first().waitFor({ timeout: 40_000 });
await page.waitForTimeout(3500);

/* THE CHECK, not just the picture: every cell of a row must sit inside the row's own box. A grid
   item that paints outside its track is the exact failure a changed template causes, and it is
   perfectly invisible in a screenshot when the thing overflowing is an address. */
const bad = await scope.locator('.fl-stack').first().evaluate((stack) => {
  const out = [];
  for (const row of [...stack.querySelectorAll('.fl-row')].slice(-24)) {
    const rb = row.getBoundingClientRect();
    for (const cell of row.children) {
      if (cell.classList.contains('fl-media')) continue;
      const cb = cell.getBoundingClientRect();
      if (cb.width === 0 && cb.height === 0) continue;
      if (cb.right > rb.right + 0.5 || cb.left < rb.left - 0.5) {
        out.push(`${cell.className || cell.tagName} overflows: ${Math.round(cb.left)}..${Math.round(cb.right)} outside ${Math.round(rb.left)}..${Math.round(rb.right)}`);
      }
      if (cb.bottom > rb.bottom + 0.5) out.push(`${cell.className} wrapped below its row`);
    }
  }
  return [...new Set(out)];
});
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H}`);
console.log(bad.length ? 'CELLS OUTSIDE THEIR ROW:\n  ' + bad.join('\n  ') : 'every cell sits inside its row');
if (errors.length) for (const e of [...new Set(errors)].slice(0, 6)) console.log('  ' + e);
await browser.close();
process.exitCode = bad.length ? 1 : 0;
