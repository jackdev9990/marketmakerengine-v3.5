/* Photograph the TPO Flow board, with its own preferences seeded and optional zoom.
 *
 *   node tools/shot-tpoflow.mjs out.png '{"span":"5"}' 0
 *
 * The board's controls live in localStorage rather than in the settings tree - they are what this
 * view is, not how the chart is dressed - so shot-view cannot reach them.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '_tpo/now/flow.png';
const PREFS = JSON.parse(process.argv[3] ?? '{}');
const ZOOMS = Number(process.argv[4] ?? 0);
const W = Number(process.argv[5] ?? 1680);
const H = Number(process.argv[6] ?? 1000);
const WAIT = Number(process.argv[7] ?? 12000);
const URL = process.env.URL ?? 'http://localhost:8080/';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate((prefs) => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    /* `fresh` is what makes a tab a VIEW rather than a chart - tabToState() only opens the
       new-tab page for a fresh tab, so a record with a `view` and no `fresh` silently loads a
       chart with the right name on it. */
    tabs: [{ fresh: true, name: 'TPO Flow', view: 'tpoflow', venue: 'bybit', symbol: 'BTCUSD',
      market: 'inverse', timeframe: '15m', tick: 100, date: null }],
    active: 0,
  }));
  const cur = JSON.parse(localStorage.getItem('orderflow.tpoflow.v1') || '{}');
  localStorage.setItem('orderflow.tpoflow.v1', JSON.stringify({ ...cur, ...prefs }));
}, PREFS);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('.tpf-canvas', { timeout: 25_000 }).catch(() => console.log('  (no board)'));
await page.waitForTimeout(WAIT);
if (ZOOMS) {
  const box = await page.locator('.tpf-canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  for (let i = 0; i < Math.abs(ZOOMS); i++) {
    await page.mouse.wheel(0, ZOOMS < 0 ? -240 : 240);
    await page.waitForTimeout(90);
  }
  await page.waitForTimeout(900);
}
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H} prefs=${JSON.stringify(PREFS)} zooms=${ZOOMS}`);
if (errors.length) { console.log('CONSOLE ERRORS:'); for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ' + e); }
else console.log('no console errors');
await browser.close();
