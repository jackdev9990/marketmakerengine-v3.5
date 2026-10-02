/* 21z.70: the marker column RIDES THE LAST CANDLE (owner: "they should stay at last candle -
   they're moving with me too much"). The dash's start used to be a place on the SCREEN (0.55 of
   the plot, COLUMN_AT) - panning slid the tape under a start that never moved, so the mark
   followed the HAND. Now x0 = lastX - span, locked one-to-one to the newest candle.
   Metric: canvas draw-call hooks - horizontal [4,4] dashed runs >= 120px wide are marker
   dashes; their leftmost start is tracked across real mouse pans.
     1. live              -> leftmost start X1
     2. drag LEFT  250px  -> X2 ~ X1 - 250   (rides the candle into the future)
     3. drag back  250px  -> X3 ~ X1         (returns with the tape)
     4. drag RIGHT 650px  -> history: the fold holds (no long dashed run floating mid-plot)
   Run: node tools/_shot70-ride.mjs [baseURL]   */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m',
      name: '', tpoMode: false, liqMode: false, followNow: true, tick: 8, shown: {} }],
    active: 0,
  }));
  window.__segs = [];
  window.__plates = [];
  const NAMES = /^(d|pd)(open|high|low|close|vwap|eq|poc|vah|val)/i;
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...r) {
    try { const s = String(t); if (NAMES.test(s) && window.__plates.length < 600) window.__plates.push([s.slice(0, 10), Math.round(x), Math.round(y)]); } catch {}
    return orig.call(this, t, x, y, ...r);
  };
  const oSLD = CanvasRenderingContext2D.prototype.setLineDash;
  CanvasRenderingContext2D.prototype.setLineDash = function (p) { this.__dash = !!(p && p.length); return oSLD.call(this, p); };
  const oMT = CanvasRenderingContext2D.prototype.moveTo;
  CanvasRenderingContext2D.prototype.moveTo = function (x, y) { this.__m = [x, y]; return oMT.call(this, x, y); };
  const oLT = CanvasRenderingContext2D.prototype.lineTo;
  CanvasRenderingContext2D.prototype.lineTo = function (x, y) {
    const m = this.__m;
    try { if (m && this.__dash && window.__segs.length < 4000) { window.__segs.push([m[0], y]); window.__segs.push([x, y]); } } catch {}
    return oLT.call(this, x, y);
  };
});
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4500);
console.log('REL:', await page.evaluate(() => window.__REL));
const box = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const at = (dx, dy) => ({ x: box.x + dx, y: box.y + dy });
let bad = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) bad = 1; };
/* A dashed line is many 4px segments: group every dashed endpoint by row and take the row's
   span (debug only). THE RIDE WITNESS is the marker name plates (fillText dVAH/pdPOC/...):
   their x IS the column the owner sees move. */
const park = () => page.mouse.move(box.x + box.w / 2, Math.max(0, box.y - 30));
const plateX = () => page.evaluate(() => window.__plates.length ? Math.min(...window.__plates.map((p) => p[1])) : null);
const clear = () => page.evaluate(() => { window.__segs.length = 0; window.__plates.length = 0; });
const measure = async () => { await park(); await clear(); await page.waitForTimeout(600); return plateX(); };
const drag = async (dx) => {
  const c = at(box.w * 0.45, box.h * 0.45);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(c.x + (dx * i) / 10, c.y);
  await page.mouse.up();
  await page.waitForTimeout(500);
};

/* 1. live */
await park(); await clear(); await page.waitForTimeout(800);
const X1 = await plateX();
console.log('X1 (live leftmost marker-plate x):', X1);
ok('1. marker dashes visible at live', X1 != null);

/* 2. drag LEFT 250 = into the future: the candle slides left, the dash rides it */
await drag(-250);
let X2 = await measure();
if (X2 == null) {
  const rows = await page.evaluate(() => {
    const byY = new Map();
    for (const [x, y] of window.__segs) {
      const k = Math.round(y);
      const e = byY.get(k) || [Infinity, -Infinity];
      if (x < e[0]) e[0] = x;
      if (x > e[1]) e[1] = x;
      byY.set(k, e);
    }
    return [...byY.entries()].map(([y, [a, b]]) => ({ y, a: Math.round(a), b: Math.round(b), w: Math.round(b - a) })).sort((p, q) => q.w - p.w).slice(0, 10);
  });
  const diag = await page.evaluate(() => ({ mrk: window.__mrkDiag ?? null, vp: (window.__vp && window.__vp()) || null, segs: window.__segs.length }));
  console.log('DEBUG rows after future pan:', JSON.stringify(rows));
  console.log('DEBUG diag:', JSON.stringify(diag).slice(0, 400));
}
console.log('X2 (after 250px left drag):', X2);
ok('2. the plate rides the candle left (was screen-pinned before)', X2 != null && X1 != null && Math.abs((X2 - X1) + 250) <= 45);

/* 3. drag back: it returns */
await drag(250);
const X3 = await measure();
ok('3. the plate returns with the tape', X3 != null && X1 != null && Math.abs(X3 - X1) <= 45);

/* 4. into history: the fold holds - nothing floats mid-plot */
await drag(650);
await park(); await clear(); await page.waitForTimeout(800);
const hist = await page.evaluate(() => {
  const byY = new Map();
  for (const [x, y] of window.__segs) {
    const k = Math.round(y);
    const e = byY.get(k) || [Infinity, -Infinity];
    if (x < e[0]) e[0] = x;
    if (x > e[1]) e[1] = x;
    byY.set(k, e);
  }
  let n = 0;
  for (const [y, [a, b]] of byY) if (b - a >= 300 && a >= 300) n++;
  return n;
});
ok('4. into history the fold holds - no long dashed run floating mid-plot', hist === 0);

await page.screenshot({ path: join(P, 'r21z70-ride.png') });
writeFileSync(join(P, 'r21z70-ride.json'), JSON.stringify({ X1, X2, X3, hist, bad, errs }, null, 1));
console.log('errors:', errs.length);
await browser.close();
process.exitCode = bad;
console.log('done');