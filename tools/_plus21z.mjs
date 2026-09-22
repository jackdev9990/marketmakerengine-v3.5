/* 21z ALERT-PLUS probe - the + on the crosshair's price tag must survive the walk to the axis.
 *
 * Repro of the owner's report: hover a candle (the readout tag with the + shows at the axis),
 * then walk the mouse RIGHT onto the axis - it used to vanish at the candles' edge (the crosshair
 * block was gated x <= barsW), so the + could never be clicked. Now: tag persists across the
 * whole strip; clicking it drops an alert silently.
 *
 *   node tools/_plus21z.mjs
 * Shots -> _mrk/21z-plus/
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) return join(root, d, sub, 'chrome.exe');
  }
  throw new Error('no chromium');
}

const OUT = '_mrk/21z-plus';
mkdirSync(OUT, { recursive: true });
const errors = [];

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.25 });
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto('https://app.liquiditycharts.xyz/chart.html?static=25', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('canvas', { timeout: 30000 });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(9000);

const alertsCount = () => page.evaluate(() => {
  let n = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('orderflow.alerts.')) n += JSON.parse(localStorage.getItem(k) || '[]').length;
  }
  return n;
});

const before = await alertsCount();

/* 1. hover a candle mid-plot: the readout tag with the + appears on the axis */
await page.mouse.move(900, 400);
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/1-hover-candle.png`, clip: { x: 1380, y: 300, width: 220, height: 200 } });

/* 2. walk RIGHT onto the axis strip at the same height - the moment that used to erase it */
await page.mouse.move(1560, 400, { steps: 8 });
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/2-on-axis-tag-there.png`, clip: { x: 1380, y: 300, width: 220, height: 200 } });

/* 3. click the + : a silent alert at that price. The + centre sits at plotW+13 (measured
   1536 on this layout); the hit box tolerates +-4/+-6 around it. */
await page.mouse.move(1536, 400);
await page.waitForTimeout(200);
await page.mouse.down(); await page.mouse.up();
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/3-after-click.png`, clip: { x: 1380, y: 300, width: 220, height: 200 } });
const after = await alertsCount();

console.log(`alerts before: ${before}  after: ${after}`);
console.log(after > before ? 'PASS: the + was there and the click placed an alert' : 'FAIL: no alert added');
console.log(`page errors: ${errors.length}`);
for (const e of errors.slice(0, 6)) console.log('  ' + e);

await browser.close();
