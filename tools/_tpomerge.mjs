/* Merge two sessions ON THE CHART by shift-clicking their profiles, and check the model folded.
 *
 * The gesture is routed through hit rectangles the renderer publishes, so the check asks the page
 * where the profiles are rather than guessing at pixels.
 */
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
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith('orderflow.tpoflow.merges')) localStorage.removeItem(k);
  }
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'TPO', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
      timeframe: '30m', tick: 100, date: null }],
    active: 0,
  }));
});
await page.reload({ waitUntil: 'domcontentloaded' });

let f = null;
for (let i = 0; i < 60 && !f; i++) {
  for (const fr of page.frames()) {
    if (await fr.locator('canvas').count().catch(() => 0)) { f = fr; break; }
  }
  if (!f) await page.waitForTimeout(500);
}
await page.waitForTimeout(8000);
const cv = f.locator('canvas').first();
await cv.hover();
for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(90); }
await page.waitForTimeout(1500);

const box = await cv.boundingBox();
const sessionsOf = () => f.evaluate(async () => {
  const m = await import('/lib/tpo-render.js');
  return (m.tpoControlHits ? m.tpoControlHits() : []).filter((h) => h.act === 'session');
});

const modOk = await f.evaluate(async () => {
  try {
    const m = await import('/lib/tpo-merge.js');
    return Object.keys(m).sort().join(',');
  } catch (e) { return 'IMPORT FAILED: ' + e.message; }
});
console.log('tpo-merge exports:', modOk);

let hits = await sessionsOf();
console.log('profiles on screen:', hits.length);
if (hits.length < 3) { console.log('FAIL: need at least three'); await browser.close(); process.exit(1); }

/* Dispatched INTO the frame rather than through the page's mouse, so shiftKey and the target are
   exactly what the handler under test will see - and so a miss is a miss in the handler rather
   than a question about how CDP delivered the press. */
const pick = (h) => f.evaluate(({ x, y }) => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  const ev = (type) => c.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, clientX: r.left + x, clientY: r.top + y,
    button: 0, buttons: 1, shiftKey: true, pointerId: 1, pointerType: 'mouse',
  }));
  ev('pointerdown');
  ev('pointerup');
}, { x: h.x + h.w / 2, y: h.y + h.h / 2 });

const a = hits[hits.length - 3];
const b = hits[hits.length - 2];
console.log('playwright canvas box:', JSON.stringify(box));
console.log('page canvas rect:', await f.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, dpr: devicePixelRatio };
}));
console.log('target a:', JSON.stringify(a));
console.log('target b:', JSON.stringify(b));
await pick(a);
await page.waitForTimeout(500);
await page.screenshot({ path: '_tpo/now/merge-pending.png' });
await pick(b);
await page.waitForTimeout(1600);

hits = await sessionsOf();
const composites = hits.filter((h) => h.merged);
console.log('after shift-click pair: profiles', hits.length, 'composites', composites.length);
await page.screenshot({ path: '_tpo/now/merge-chart.png' });

const stored = await f.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('orderflow.tpoflow.merges'));
  return k ? { key: k, value: localStorage.getItem(k) } : null;
});
console.log('stored:', JSON.stringify(stored));

/* And taking it apart again. */
if (composites.length) {
  await pick(composites[0]);
  await page.waitForTimeout(1500);
  const after = (await sessionsOf()).filter((h) => h.merged);
  console.log('after shift-clicking the composite: composites', after.length);
}
console.log(errors.length ? 'ERRORS: ' + [...new Set(errors)].join('; ') : 'no page errors');
await browser.close();
