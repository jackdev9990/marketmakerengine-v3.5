/* 21z.58b: (1) tick 1 - what turns yellow and where; (2) the owner's exact future drag:
   hold left click, drag left hard, sample the camera during and after. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const shot = (name, clip) => page.screenshot({ path: join(P, name), ...(clip ? { clip } : {}) });
const vp = () => page.evaluate(() => window.__vp?.() ?? null);
const trace = () => page.evaluate(() => window.__vpTrace ?? null);

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m',
      name: '', tpoMode: false, liqMode: false, followNow: true, tick: 1, userTick: true,
      shown: { 'fpbs.show': false, 'tape.show': false, 'dbars.show': false, 'vol.show': false,
        'tc.show': false, 'domWin.show': false, 'dbook.show': false, 'oi.show': false,
        'nl.show': false, 'ns.show': false, 'vwap.show': false } }],
    active: 0,
  }));
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  s.chart = s.chart || {}; s.chart.tickSize = 1;   // HIS repro: tick size one
  s.chart = Object.assign(s.chart, { textMode: 'Delta' });
  localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
});

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
console.log('REL:', await page.evaluate(() => window.__REL));
const tickNow = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return s.chart && s.chart.tickSize;
});
console.log('stored tickSize after boot:', tickNow);
/* the tick box must NOT wear the yellow clamped warning at the fine rungs */
const tickCls = await page.evaluate(() => document.getElementById('tickVal')?.className || '');
console.log('tickVal class:', JSON.stringify(tickCls));
if (/clamped/.test(tickCls)) fail('the tick box still paints the clamped warning');
const tickClr = await page.evaluate(() => {
  const el = document.getElementById('tickVal');
  return el ? getComputedStyle(el).color + ' / ' + getComputedStyle(el).borderColor : '';
});
console.log('tickVal colours:', tickClr);

/* the toolbar strip, so the yellow has nowhere to hide */
await shot('r21z58b-toolbar.png', { x: 0, y: 0, width: 1600, height: 120 });
await shot('r21z58b-chart.png');

/* HIS GESTURE: hold left click at 0.6W, drag left hard, sampling the camera */
const cv = await page.locator('#chart').boundingBox();
const y = cv.y + cv.height * 0.4;
await page.mouse.move(cv.x + cv.width * 0.6, y);
await page.mouse.down();
const samples = [];
for (let i = 1; i <= 20; i++) {
  await page.mouse.move(cv.x + cv.width * 0.6 - i * 55, y);
  if (i % 4 === 0) {
    const v = await vp();
    samples.push({ step: i, right: v.right == null ? 'LIVE' : Math.round(v.right), total: v.total, count: Math.round(v.count) });
  }
  await page.waitForTimeout(45);
}
console.log('during drag:', JSON.stringify(samples));
const during = await vp();
/* keep dragging - free roam must continue PAST the last-candle-at-the-left-edge position */
for (let i = 21; i <= 40; i++) {
  await page.mouse.move(cv.x + cv.width * 0.6 - i * 55, y);
  if (i % 5 === 0) {
    const v = await vp();
    samples.push({ step: i, right: v.right == null ? 'LIVE' : Math.round(v.right), total: v.total });
  }
  await page.waitForTimeout(45);
}
console.log('during drag (full):', JSON.stringify(samples));
await page.mouse.up();
await page.waitForTimeout(300);
const after1 = await vp();
await page.waitForTimeout(1200);
const after2 = await vp();
console.log('held:', JSON.stringify(during));
console.log('after release 300ms:', JSON.stringify(after1));
console.log('after release 1500ms:', JSON.stringify(after2));
console.log('trace:', JSON.stringify(await trace()));
const walkedHome = Math.abs((after2.right ?? -1) - (after1.right ?? -2)) > 0.5;
if (walkedHome) { console.log('FAIL: the view drifted after release - the pull-back is real'); process.exitCode = 1; }
else console.log('park holds after release: ' + (after2.right ?? 'null').toString().slice(0, 12));
const stopped = during.right != null && during.right < during.total - 1 + during.count - 1 - 2;
if (stopped) { console.log('FAIL: the drag stopped before free-roam range (right ' + Math.round(during.right) + ' < ' + Math.round(during.total - 1 + during.count - 1) + ')'); process.exitCode = 1; }
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
