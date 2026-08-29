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
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
const bad = new Set();
page.on('response', (r) => { if (r.status() >= 400) bad.add(r.status() + ' ' + r.url().replace('http://localhost:8080', '')); });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2200);
console.log('--- chart ---'); for (const u of bad) console.log(' ', u); bad.clear();
await page.locator('.mobilebar [data-act="more"]').click(); await page.waitForTimeout(400);
await page.locator('.msheet-row', { hasText: 'Watchlist' }).click(); await page.waitForTimeout(5000);
console.log('--- watchlist ---'); for (const u of bad) console.log(' ', u); bad.clear();
console.log('badges', await page.evaluate(() => [...document.querySelectorAll('.wl-row')].slice(0, 4).map((r) => {
  const ic = r.querySelector('img, .wl-logo, .wl-sym-icon, [class*=icon], [class*=logo]');
  if (!ic) return 'no icon node';
  const b2 = ic.getBoundingClientRect();
  return `${ic.tagName}.${ic.className} "${(ic.textContent || '').trim()}" ${Math.round(b2.width)}x${Math.round(b2.height)} scroll=${ic.scrollWidth} src=${(ic.getAttribute && ic.getAttribute('src')) || ''}`;
})));
await b.close();
