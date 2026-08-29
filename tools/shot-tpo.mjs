/* Photograph the TPO, on a view chosen for it.
 *
 * The plain indicator shot lands on a 15m intraday window, where the running session started
 * hours off-screen and the whole profile is clamped to the left edge - a picture of the clamp,
 * not of the TPO. This seeds a tab AND a settings patch, then zooms out to the requested number
 * of bars so several complete sessions are in frame, which is how the reference is read.
 *
 *   node tools/shot-tpo.mjs out.png '{"tpo":{"show":true}}' 30m 100 12
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '_tpo/now/tpo.png';
const PATCH = JSON.parse(process.argv[3] ?? '{}');
const TF = process.argv[4] ?? '30m';
const TICK = Number(process.argv[5] ?? 100);
const ZOOMS = Number(process.argv[6] ?? 10);
const W = Number(process.argv[7] ?? 1680);
const H = Number(process.argv[8] ?? 1000);
const SKEY = 'orderflow.settings.v7';
const TKEY = 'orderflow.tabs.v2';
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
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(([sk, tk, patch, tf, tick]) => {
  const saved = JSON.parse(localStorage.getItem(sk) || '{}');
  for (const [g, f] of Object.entries(patch)) saved[g] = { ...(saved[g] || {}), ...f };
  localStorage.setItem(sk, JSON.stringify(saved));
  /* A headless profile is always first-run, so every one-shot migration fires - and one of them
     pulls a Void cluster back to Delta Cluster, which silently undid the patch that asked for a
     bare TPO chart. Stamping them spent is what a returning user's profile looks like. */
  for (const k of Object.keys(localStorage)) if (k.startsWith('orderflow.migrated.')) localStorage.removeItem(k);
  for (const k of ['clusterDefault', 'clusterInfo', 'darkDefault', 'tvDefault', 'tvDefault2',
    'vaPoc', 'tpocRay', 'oiPalette2', 'oiScale', 'oiVenue', 'nlSplit', 'divergenceOff',
    'favCplCprVol', 'favDomw', 'favTcCs', 'keepOnce', 'flowsLiqOnly', 'fpbsRowSpec',
    'alertLook', 'btRektLook2', 'domChartScale2', 'exoLadder', 'mrkBorders', 'mrkBoxesBack',
    'mrkColumn', 'mrkExact', 'mrkExoLook', 'mrkGrid', 'mrkMatch', 'mrkStarter']) {
    localStorage.setItem(`orderflow.migrated.${k}`, '1');
  }
  localStorage.setItem(tk, JSON.stringify({
    tabs: [{ name: 'TPO', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
      timeframe: tf, tick, date: null }],
    active: 0,
  }));
}, [SKEY, TKEY, PATCH, TF, TICK]);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 40_000 }).catch(() => console.log('  (not ready)'));
await page.waitForTimeout(3500);
/* Negative means the other way: PageUp zooms IN, which is the only way to photograph a control
   that is supposed to appear only at wide bars. */
/* THE WHEEL, not the keyboard. PageUp/PageDown are real shortcuts in the app but they are routed
   through a handler that a headless page - which has never been clicked into - does not satisfy,
   so a run that pressed them photographed the same view every time and quietly reported a zoom
   that never happened. The wheel is what a person uses anyway. */
await page.mouse.move(Math.round(W * 0.5), Math.round(H * 0.4));
for (let i = 0; i < Math.abs(ZOOMS); i++) {
  await page.mouse.wheel(0, ZOOMS < 0 ? -240 : 240);
  await page.waitForTimeout(80);
}
await page.waitForTimeout(2500);
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H} tf=${TF} tick=${TICK} zooms=${ZOOMS} ${JSON.stringify(PATCH)}`);
if (errors.length) { console.log('CONSOLE ERRORS:'); for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ' + e); }
else console.log('no console errors');
await browser.close();
