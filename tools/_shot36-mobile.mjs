/* 21z.35c: the phone pass - iPhone-sized viewport with touch, the wake path exercised by a real
   visibilitychange dispatch, the OI verdict chip + CVD weight eyeballed on the shot. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

/* the wake path, for real: hide then show fires the same listeners a phone unlocking fires */
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  document.dispatchEvent(new Event('visibilitychange'));
});
await page.waitForTimeout(2500);
const state = await page.evaluate(() => ({
  ready: document.body.classList.contains('chart-ready'),
  dpr: window.devicePixelRatio,
}));
await page.screenshot({ path: join(P, 'r21z35c-phone-full.png') });
console.log('ok phone-full', JSON.stringify(state));
/* direct harness: draw the panes in isolation. The app's pane stack needs a workspace, but the
   draw functions are pure - exercise the verdict chip and the CVD weight with real-ish data:
   OI rising into rising price at the tail -> the chip must read LONGS IN. */
const har = await page.evaluate(async () => {
  const src = await (await fetch('/app.js')).text();
  const v = (src.match(/panes\.js\?v=([\w-]+)/) || [])[1];
  const P = await import('/lib/panes.js?v=' + v);
  const cv = document.createElement('canvas');
  cv.width = 380 * 3; cv.height = 300 * 3;
  cv.style.cssText = 'position:fixed;left:0;top:0;width:380px;height:300px;z-index:99999;background:#101013';
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  ctx.scale(3, 3);
  const n = 40, t0 = Date.now() - n * 15 * 60_000;
  const bars = [], oiBars = [];
  let px = 83800, oi = 500_000_000;
  for (let i = 0; i < n; i++) {
    px += (i % 5 - 2) * 40 + (i > n - 6 ? 60 : 0);
    oi += i > n - 6 ? 3e6 : (i % 3 - 1) * 2e6;
    const o = px, c = px + 30, h = Math.max(o, c) + 25, l = Math.min(o, c) - 25;
    const delta = (i % 2 ? 1 : -1) * (200 + i * 5);
    const prev = bars[i - 1];
    bars.push({ timeStart: t0 + i * 15 * 60_000, open: o, high: h, low: l, close: c,
      volume: 1000 + i * 10, delta, cvdClose: (prev ? prev.cvdClose : 0) + delta });
    oiBars.push(i % 3 ? { ts: t0 + i * 15 * 60_000, open: oi - 1e6, high: oi + 1e6,
      low: oi - 2e6, close: oi, carried: false } : null);
  }
  const geom = { plotW: 340, fullW: 380, dpr: 3, barW: 6, barX: (i) => 8 + i * 8, hoverIndex: -1, labelFont: 12 };
  const errs = [];
  try {
    P.drawOi(ctx, { id: 't1', x: 0, y: 0, w: 380, h: 140 }, bars, geom,
      { show: true, candles: true, fillSession: false, histogram: false, lineType: 'Visible range', session: 'UTC' },
      oiBars, oiBars);
  } catch (e) { errs.push('drawOi: ' + (e && e.message)); }
  try {
    P.drawDBars(ctx, { id: 't2', x: 0, y: 150, w: 380, h: 140 }, bars, geom,
      { mode: 'CVD', showCvdLine: true, cvdType: 'Visible range', showHistogram: false },
      bars.map((b) => b.cvdClose));
  } catch (e) { errs.push('drawDBars: ' + (e && e.message)); }
  return errs;
});
console.log('harness errors:', JSON.stringify(har));
await page.screenshot({ path: join(P, 'r21z35c-phone-panes.png'),
  clip: { x: 0, y: 0, width: 390, height: 320 } });
console.log('ok phone-panes');
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
