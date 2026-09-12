/* PROBE 20c: wheel selection tick (1 haptic per rung, iOS Clock style); crosshair deploys on
 * HOLD only (no pin on lift, pans never spawn it); phone tick-merge migration keeps footprint
 * numbers legible zoomed out. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
await page.addInitScript(() => {
  window.__vibes = [];
  try {
    const v = navigator.vibrate ? navigator.vibrate.bind(navigator) : null;
    navigator.vibrate = (p) => { window.__vibes.push(p); return v ? v(p) : true; };
  } catch { /* leave it */ }
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSD', 'bybit:ETHUSD', 'bybit:SOLUSD']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + ' ' + detail); } };
const centreOf = (sel) => page.evaluate((s) => {
  const n = document.querySelector(s);
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, sel);
const flick = async (x, y0, y1, ms = 160) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  const steps = Math.max(3, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * (i / steps) }] });
    await page.waitForTimeout(ms / steps);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const pin = () => page.evaluate(() => (globalThis.__pinState ? globalThis.__pinState() : 'no-hook'));
const vibes = () => page.evaluate(() => window.__vibes.length);

/* ---- 1. the wheel's selection tick ---- */
const tickC = await centreOf('.mobilebar .stepper');
await flick(tickC.x, tickC.y, tickC.y - 110);
await page.waitForTimeout(700);
const wheelUp = await page.evaluate(() => !!document.querySelector('.wp-back'));
ok('tick wheel opens', wheelUp);
const v0 = await vibes();
const v = await centreOf('.wp-view');
await flick(v.x, v.y, v.y - 90);
await page.waitForTimeout(500);
const v1 = await vibes();
ok('spin fires haptic ticks', v1 > v0, `${v0} -> ${v1}`);
await flick(v.x, v.y, v.y - 180);
await page.waitForTimeout(500);
const v2 = await vibes();
ok('more rungs = more ticks (1:1)', v2 > v1, `${v1} -> ${v2}`);
const kinds = await page.evaluate(() => [...new Set(window.__vibes)].join(','));
ok('ticks are the felt 15ms selection kind (20e: 3ms was sub-perceptual)', kinds === '15', kinds);
await page.screenshot({ path: '_mrk/s41-wheel-tick.png' });
await page.touchscreen.tap(20, 200).catch(() => {});
await page.waitForTimeout(600);

/* ---- 2. crosshair: hold-only ---- */
const cvC = await page.evaluate(() => {
  const r = document.querySelector('#chart').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
/* 2a. plain tap deploys nothing */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cvC.x, y: cvC.y }] });
await page.waitForTimeout(60);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(500);
ok('tap deploys no crosshair', (await pin()) === null, JSON.stringify(await pin()));
/* 2b. hold deploys the cross; lift pins it (the alert-seed "+" lives on the pin) */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cvC.x, y: cvC.y }] });
await page.waitForTimeout(550);
const holdFired = await page.evaluate(() => globalThis.__dbgHold === 'fired');
ok('hold deploys the crosshair', holdFired);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(400);
const pinnedAt = await pin();
ok('lift pins the cross (alert + surface)', !!pinnedAt, JSON.stringify(pinnedAt));
/* 2c. a pan never spawns it, never hijacks, and leaves the pin parked */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cvC.x, y: cvC.y }] });
for (let i = 1; i <= 8; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cvC.x - i * 20, y: cvC.y }] });
  await page.waitForTimeout(50);
}
const midPan = await page.evaluate(() => globalThis.__dbgRead === false);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(400);
ok('panning never shows the crosshair', midPan);
const afterPan = await pin();
ok('pan leaves the pin parked where it was', !!afterPan && afterPan.x === pinnedAt.x && afterPan.y === pinnedAt.y, JSON.stringify({ pinnedAt, afterPan }));
/* 2d. a fast tap retires the pin */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cvC.x, y: cvC.y }] });
await page.waitForTimeout(60);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(400);
ok('fast tap retires the pin', (await pin()) === null, JSON.stringify(await pin()));

/* ---- 3. phone tick-merge migration ---- */
const mig = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  const g = (k) => s.chart?.fields?.[k]?.value ?? s.chart?.[k]?.value ?? s.chart?.[k];
  return {
    flag: localStorage.getItem('orderflow.migrated.phoneMergeText'),
    auto: g('clusterAutoMerge'),
    text: g('clusterMergeText'),
  };
});
ok('migration ran on the phone', mig.flag === '1', JSON.stringify(mig));
ok('auto-merge on', mig.auto === true, JSON.stringify(mig));
ok('merge-numbers on', mig.text === true, JSON.stringify(mig));
const diag = await page.evaluate(() => window.__clusDiag || null);
ok('footprint cells drawing numbers', !!diag && (diag.textDrawn > 0 || diag.mergeK > 1), JSON.stringify(diag));
await page.screenshot({ path: '_mrk/s41-phone-ticks.png' });

console.log(`errors: ${errs.length}`, errs.slice(0, 3).join(' | '));
console.log(`RESULT: ${pass} pass, ${fail} fail`);
await browser.close();
console.log('PROBE20C DONE');
