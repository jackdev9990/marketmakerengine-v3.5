/* Press the TPO width stepper on the real chart and check the setting and the pixels both move. */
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

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  const K = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(K) || '{}');
  s.tpo = { ...(s.tpo || {}), show: true };
  s.chart = { ...(s.chart || {}), clusterMode: 'Void', candleMode: 'None', textMode: 'None' };
  localStorage.setItem(K, JSON.stringify(s));
  for (const k of ['clusterDefault', 'tvDefault', 'tvDefault2', 'darkDefault']) {
    localStorage.setItem(`orderflow.migrated.${k}`, '1');
  }
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'TPO', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
      timeframe: '30m', tick: 100, date: null }],
    active: 0,
  }));
});
await page.reload({ waitUntil: 'domcontentloaded' });

/* Same iframe story as the board. */
let f = null;
for (let i = 0; i < 60 && !f; i++) {
  for (const fr of page.frames()) {
    if (await fr.locator('canvas').count().catch(() => 0)) { f = fr; break; }
  }
  if (!f) await page.waitForTimeout(500);
}
await page.waitForTimeout(9000);

const read = () => f.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return (s.tpoSet && s.tpoSet.widthMultiplier) ?? 1;
});

const cv = f.locator('canvas').first();
const box = await cv.boundingBox();
console.log('canvas', JSON.stringify(box));
console.log('before', await read());

/* The stepper is centred on the plot, ten pixels above the bottom of the price pane. Its
   position is published by the renderer, so ask the page rather than guessing at it. */
const hits = await f.evaluate(async () => {
  const m = await import('/lib/tpo-render.js');
  return m.tpoControlHits ? m.tpoControlHits() : [];
});
console.log('hits', JSON.stringify(hits));
if (!hits.length) { console.log('NO STEPPER'); await browser.close(); process.exit(1); }

const plus = hits.find((h) => h.act === 'widthUp');
await page.mouse.click(box.x + plus.x + plus.w / 2, box.y + plus.y + plus.h / 2);
await page.waitForTimeout(700);
console.log('after +', await read());
const minus = hits.find((h) => h.act === 'widthDown');
await page.mouse.click(box.x + minus.x + minus.w / 2, box.y + minus.y + minus.h / 2);
await page.mouse.click(box.x + minus.x + minus.w / 2, box.y + minus.y + minus.h / 2);
await page.waitForTimeout(700);
console.log('after - -', await read());
const reset = hits.find((h) => h.act === 'widthReset');
await page.mouse.click(box.x + reset.x + reset.w / 2, box.y + reset.y + reset.h / 2);
await page.waitForTimeout(700);
console.log('after reset', await read());
await page.screenshot({ path: '_tpo/now/stepper.png' });
console.log(errors.length ? 'ERRORS: ' + errors.join('; ') : 'no page errors');
await browser.close();
