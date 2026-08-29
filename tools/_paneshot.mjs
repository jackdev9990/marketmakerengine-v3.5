/* The indicator panes, with a real tape behind them, so the sharpening pass can be looked at
   rather than only measured. Turns on the CVD/delta pane and open interest and shoots the lot. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const OUT = process.argv[2] || '_frvp/panes.png';
const DPR = Number(process.argv[3] || 1.5);
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: DPR });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
const fh = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const d = f.contentDocument;
    if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frame = await fh.asElement().contentFrame();
await page.waitForTimeout(3500);
/* Straight into the config the panes live in, rather than hunting menus. */
await frame.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => /orderflow\.(cfg|settings)/.test(x));
  if (!k) return;
  const c = JSON.parse(localStorage.getItem(k) || '{}');
  c['dbars.show'] = true; c['dbars.mode'] = 'Histogram'; c['dbars.showHistogram'] = true;
  c['oi.show'] = true; c['vol.show'] = true;
  localStorage.setItem(k, JSON.stringify(c));
});
await page.reload({ waitUntil: 'domcontentloaded' });
const fh2 = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const d = f.contentDocument;
    if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
void fh2;
await page.waitForTimeout(4000);
await page.screenshot({ path: OUT });
console.log(OUT, errs.length ? 'ERRORS: ' + [...new Set(errs)].slice(0, 4).join(' | ') : 'no page errors');
await browser.close();
