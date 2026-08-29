/* The liquidation feed's SIZE STATES, in one picture.
 *
 * A whale print is a million dollars forced out of one account, which happens a handful of times a
 * day - so the row that got the most design attention is the row you cannot count on the live feed
 * to show you while you are looking at it. This drives the real page and then promotes a handful
 * of its real rows through the ladder, so the states are compared as they actually render: same
 * markup, same stylesheet, same grid.
 *
 *   node tools/shot-flows-states.mjs out.png [width] [height]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'flows-states.png';
const W = Number(process.argv[3] ?? 1500);
const H = Number(process.argv[4] ?? 700);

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
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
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

const frame = page.frameLocator('iframe[src*="chart.html"]');
await frame.locator('.fl-row').first().waitFor({ timeout: 40_000 });
await page.waitForTimeout(3500);

/* The ladder, walked over the LAST rows so the promoted ones are on screen at the bottom where
   the feed lives. Heat is set the same way the view sets it, and the backdrop element is the same
   one rowEl() builds - this promotes real rows rather than drawing a mock of them. */
const shown = await frame.locator('.fl-canvas, .fl-scroll, .fl-stack').first().evaluate((stack) => {
  const rows = [...stack.querySelectorAll('.fl-row')].slice(-8);
  const ladder = [0.08, 0.22, 0.4, 0.55, 0.7, 0.85, 1, 1];
  rows.forEach((r, i) => {
    const h = ladder[i] ?? 0;
    r.classList.remove('hot', 'whale', 'close');
    r.style.setProperty('--fl-heat', String(h));
    if (h >= 1) {
      r.classList.add('whale');
      if (!r.querySelector('.fl-media')) {
        const m = document.createElement('div');
        m.className = 'fl-media';
        m.setAttribute('aria-hidden', 'true');
        r.prepend(m);
      }
    } else if (h >= 0.55) r.classList.add('hot');
  });
  /* Last two are whales, one each way, so both borders and both grounds are in the frame. */
  rows.at(-1)?.classList.remove('down');
  rows.at(-1)?.classList.add('up');
  rows.at(-2)?.classList.remove('up');
  rows.at(-2)?.classList.add('down');
  return rows.length;
});
await page.waitForTimeout(1200);
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H} - ${shown} rows walked up the size ladder`);
if (errors.length) for (const e of [...new Set(errors)].slice(0, 6)) console.log('  ' + e);
await browser.close();
