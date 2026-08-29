/* Look at the TPO the way the reference is looked at: whole page, then one profile at 1:1.
 *
 *   node tools/_tpolook.mjs _tpo/now2/a 30m 100 12 '{"tpoBlocks":{"profileOpacity":100}}'
 *
 * The crop is the point. At 1680 wide a profile is forty pixels and every complaint about it -
 * clipped columns, gapped rows, a washed fill - is a smudge you cannot argue with.
 *
 * A headless profile is always first-run, so every one-shot migration fires and quietly undoes
 * the patch. They are stamped spent here, which is what a returning user's profile looks like.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

const OUT = process.argv[2] ?? '_tpo/now2/look';
const TF = process.argv[3] ?? '30m';
const TICK = Number(process.argv[4] ?? 100);
const ZOOMS = Number(process.argv[5] ?? 12);
const SET = JSON.parse(process.argv[6] ?? '{}');
const SKEY = 'orderflow.settings.v7';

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

mkdirSync(dirname(OUT), { recursive: true });

const patch = {
  tpo: { show: true },
  chart: { clusterMode: 'Void', textMode: 'None', candleMode: 'None' },
  markers: { show: false },
  ...SET,
};

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.addInitScript(([key, p]) => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    for (const [g, f] of Object.entries(p)) saved[g] = { ...(saved[g] || {}), ...f };
    localStorage.setItem(key, JSON.stringify(saved));
    /* Every migration stamped spent, or the one that pulls a Void cluster back to Delta Cluster
       silently undoes the patch that asked for a bare TPO chart. */
    for (const k of ['clusterDefault', 'clusterInfo', 'darkDefault', 'tvDefault', 'tvDefault2',
      'vaPoc', 'tpocRay', 'tpoCaption', 'tpoMp', 'tpoMp2', 'tpoFit', 'tpoSolid', 'oiPalette2',
      'oiScale', 'oiVenue', 'nlSplit', 'divergenceOff', 'favCplCprVol', 'favDomw', 'favTcCs',
      'keepOnce', 'flowsLiqOnly', 'fpbsRowSpec', 'alertLook', 'btRektLook2', 'domChartScale2',
      'exoLadder', 'mrkBorders', 'mrkBoxesBack', 'mrkColumn', 'mrkExact', 'mrkExoLook',
      'mrkGrid', 'mrkMatch', 'mrkStarter']) {
      localStorage.setItem(`orderflow.migrated.${k}`, '1');
    }
  } catch { /* private mode */ }
}, [SKEY, patch]);

/* The tab record IS the TPO chart type now, so the look is shot the way it is opened rather
   than by driving a normal chart into the same dress. */
await page.addInitScript(([tk, tf, tick]) => {
  localStorage.setItem(tk, JSON.stringify({
    tabs: [{ name: 'TPO BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp',
      timeframe: tf, tick, date: null, followNow: true, tpoMode: true }],
    active: 0,
  }));
}, ['orderflow.tabs.v2.look', TF, TICK]);
await page.goto('http://localhost:8080/chart.html?panel=look', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(16000);

/* Positive zooms out, negative zooms in - the wheel's own sign, so the argument reads the way
   the gesture does. */
if (ZOOMS) {
  await page.mouse.move(840, 500);
  for (let i = 0; i < Math.abs(ZOOMS); i++) {
    await page.mouse.wheel(0, ZOOMS > 0 ? 240 : -240);
    await page.waitForTimeout(90);
  }
}
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}-full.png` });
await page.screenshot({ path: `${OUT}-crop.png`, clip: { x: 1000, y: 90, width: 600, height: 620 } });
console.log(`${OUT}-full.png / -crop.png`, errors.length ? `ERRORS ${errors.slice(0, 4).join(' | ')}` : 'no console errors');
await browser.close();
