/* Auto-marker screenshots. Settings are seeded with addInitScript so the patch lands BEFORE the
   app boots and can't be raced by the app's own save. */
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
const OUT = process.argv[2] ?? '_mk9/shot.png';
const DPR = Number(process.argv[3] ?? 1);
const PATCH = JSON.parse(process.argv[4] ?? '{}');
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: DPR });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript((patch) => {
  try {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (path, val) => {
      const parts = path.split('.');
      let o = s;
      for (const p of parts.slice(0, -1)) o = (o[p] = o[p] || {});
      o[parts[parts.length - 1]] = val;
    };
    set('markers.show', true);
    /* A wide enough view that a day's own high and low are on screen - the markers are the point
       of these shots and a fifteen-minute window rarely contains them. */
    const tf = patch.__tf;
    if (tf) {
      const tabs = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || 'null')
        || { tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', tick: 10, followNow: true }], active: 0 };
      for (const t of tabs.tabs) t.timeframe = tf;
      localStorage.setItem('orderflow.tabs.v2', JSON.stringify(tabs));
      set('chart.timeframe', tf);
      delete patch.__tf;
    }
    for (const k of Object.keys(patch)) set(k, patch[k]);
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
  } catch { /* first load: nothing stored yet */ }
}, PATCH);
await page.goto((process.env.URL || 'http://localhost:8080') + '/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(11000);
await page.screenshot({ path: OUT });
await page.screenshot({ path: OUT.replace(/\.png$/, '-crop.png'), clip: { x: 40, y: 70, width: 480, height: 420 } });
await page.screenshot({ path: OUT.replace(/\.png$/, '-axis.png'), clip: { x: 1020, y: 70, width: 480, height: 420 } });
console.log('ERRORS', errs.slice(0, 8).join(' | ') || 'none');
await browser.close();
