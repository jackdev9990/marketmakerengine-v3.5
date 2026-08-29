/* The panel surfaces, for a type pass. Each one is a view rather than a dialog, so it is reached
   through the tab store the way the app itself restores one - the same route verify-wallet takes.
 *   node tools/shot-panels.mjs [outdir]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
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
const OUT = process.argv[2] ?? '_typo/panels';
mkdirSync(OUT, { recursive: true });
const URL = 'http://localhost:8080/';
const TABS_KEY = 'orderflow.tabs.v2';
const TRACK_KEY = 'orderflow.trackedWallets.v1';
const VIEWS = [
  ['wallet', 'wallet:', '.wv-brow'],
  ['watchlist', 'watchlist', '.wl-row, .wl-title'],
  ['flows', 'flows', '.fl-row, .fl-name'],
  ['liqmap', 'liqmap', '.lm-root, .lp-lrow, .lv-name'],
  ['book', 'book', '.dl-row, .dom-root, .book-root'],
];
const browser = await chromium.launch({ executablePath: findChromium() });
for (const [name, view, ready] of VIEWS) {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 2 })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 100)));
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([tabsKey, trackKey, v]) => {
    localStorage.setItem(trackKey, JSON.stringify([
      { address: '0x15a4f009bb324a3fb9e36137136b201e3fe0dfdb', label: 'First', at: 1 },
      { address: '0x020ca66c30bec2c4fe3861a94e4db4a498a35872', label: '', at: 2 },
    ]));
    localStorage.setItem(tabsKey, JSON.stringify({
      tabs: [{ fresh: true, name: v, view: v, venue: 'bybit', symbol: 'BTCUSD',
        market: 'inverse', timeframe: '15m', tick: 100, date: null }],
      active: 0,
    }));
  }, [TABS_KEY, TRACK_KEY, view]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  let fr = null;
  for (let i = 0; i < 25 && !fr; i += 1) {
    fr = page.frames().find((f) => f.url().includes('chart.html'));
    if (!fr) await page.waitForTimeout(500);
  }
  if (fr) await fr.waitForSelector(ready, { timeout: 25_000 }).catch(() => {});
  await page.waitForTimeout(7000);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log('shot', name, errs.length ? `ERR ${errs[0]}` : '');
  await page.close();
}
await browser.close();
