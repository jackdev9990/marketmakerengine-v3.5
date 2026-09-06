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
mkdirSync('_mrk', { recursive: true });

const scan = () => page.evaluate(() => {
  const cv = document.querySelector('canvas');
  const dpr = window.devicePixelRatio || 1;
  const ctx = cv.getContext('2d');
  const y0 = Math.round(100 * dpr), y1 = Math.round(830 * dpr);
  const img = ctx.getImageData(0, y0, Math.round(cv.clientWidth * dpr), y1 - y0);
  const px = img.data, W = img.width, H = img.height;
  const sat = (i) => { const R = px[i], G = px[i + 1], B = px[i + 2]; return Math.max(R, G, B) - Math.min(R, G, B); };
  const bright = (i) => Math.max(px[i], px[i + 1], px[i + 2]);
  const cols = [];
  for (let x = 0; x < W; x++) {
    let n = 0;
    for (let y = 0; y < H; y++) { const i = (y * W + x) * 4; if (sat(i) > 60 && bright(i) > 70) n++; }
    cols.push(n);
  }
  const runs = []; let s = -1;
  for (let x = 0; x < W; x++) {
    if (cols[x] === 0) { if (s < 0) s = x; }
    else if (s >= 0) { runs.push(x - s); s = -1; }
  }
  if (s >= 0) runs.push(W - s);
  const big = runs.filter((w) => w >= 2);
  const d = window.__clusDiag || {};
  return { bw: +d.bw.toFixed(2), showClusters: d.showClusters, emptyCols: runs.length, runs2plus: big.length, widest: big.length ? Math.max(...big) : 0 };
});

await page.mouse.move(700, 400);
const log = [];
for (let i = 1; i <= 18; i++) {
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(250);
  if (i >= 10) {
    const r = await scan();
    log.push({ step: i, ...r });
    console.log(JSON.stringify(r));
  }
}
writeFileSync('_mrk/holsteps.json', JSON.stringify(log, null, 1));
await page.screenshot({ path: '_mrk/holsteps-last.png' });
await browser.close();