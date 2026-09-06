import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1700, height: 950 } });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 80, followNow: true, tpoMode: false, liqMode: false }], active: 0 }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
page.on('pageerror', (e) => console.log('PAGE ERR:', String(e).slice(0, 300)));
await page.waitForTimeout(15000);

/* zoom fully out */
await page.mouse.move(700, 400);
for (let i = 0; i < 22; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(80); }
await page.waitForTimeout(1200);

const out = await page.evaluate(() => {
  const cv = document.querySelector('canvas');
  const r = cv.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const ctx = cv.getContext('2d');
  /* price pane: skip top legend (~90px) and stop above the volume pane (~835 css) */
  const y0 = Math.round(100 * dpr), y1 = Math.round(830 * dpr);
  const img = ctx.getImageData(0, y0, Math.round(r.width * dpr), y1 - y0);
  const px = img.data, W = img.width, H = img.height;
  const sat = (i) => { const R = px[i], G = px[i + 1], B = px[i + 2]; const mx = Math.max(R, G, B), mn = Math.min(R, G, B); return mx - mn; };
  const bright = (i) => Math.max(px[i], px[i + 1], px[i + 2]);
  const cols = [];
  for (let x = 0; x < W; x++) {
    let n = 0, mxS = 0;
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      if (sat(i) > 60 && bright(i) > 70) n++;          // saturated candle ink
      if (sat(i) > mxS) mxS = sat(i);
    }
    cols.push(n);
  }
  /* runs of columns with no saturated ink at all */
  const runs = [];
  let s = -1;
  for (let x = 0; x < W; x++) {
    if (cols[x] === 0) { if (s < 0) s = x; }
    else if (s >= 0) { runs.push([s, x - 1]); s = -1; }
  }
  if (s >= 0) runs.push([s, W - 1]);
  const d = window.__clusDiag || {};
  const vp = window.__vp ? window.__vp() : {};
  return { dpr, W, bw: d.bw, count: d.count, vp, runsBig: runs.filter(([a, b]) => b - a >= 2).map(([a, b]) => ({ a, b, w: b - a + 1 })), runCount: runs.length, conn: window.__connDiag ? window.__connDiag() : null };
});
console.log('bw=', out.bw, 'dpr=', out.dpr, 'vp=', JSON.stringify(out.vp));
console.log('empty runs >=3px:', JSON.stringify(out.runsBig));
console.log('total empty cols:', out.runCount);
if (out.conn) console.log('conn:', JSON.stringify(out.conn).slice(0, 600));
writeFileSync('_mrk/holscan.json', JSON.stringify(out, null, 1));
await page.screenshot({ path: '_mrk/holscan-view.png' });
await browser.close();