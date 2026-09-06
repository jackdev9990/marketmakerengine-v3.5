import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1700, height: 950 } });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 80, followNow: true, tpoMode: false, liqMode: false }], active: 0 }));
  window.__ops = [];
  const fr = CanvasRenderingContext2D.prototype.fillRect;
  const st = CanvasRenderingContext2D.prototype.stroke;
  CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {
    if (window.__log && x < 860 && x + w > 560 && y < 700 && y + h > 460) window.__ops.push(['F', +x.toFixed(2), +y.toFixed(1), +w.toFixed(2), +h.toFixed(1)]);
    return fr.call(this, x, y, w, h);
  };
  CanvasRenderingContext2D.prototype.stroke = function () {
    if (window.__log) { try { const b = this.getBounds ? null : null; } catch {} }
    return st.apply(this, arguments);
  };
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(15000);
await page.mouse.move(700, 400);
for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(60); }
await page.waitForTimeout(800);
const out = await page.evaluate(() => {
  window.__ops.length = 0;
  window.__log = true;
  return new Promise((res) => setTimeout(() => {
    window.__log = false;
    /* reconstruct horizontal coverage per scanline in the window, from FILL ops only */
    const ops = window.__ops;
    const cov = {};
    for (const [, x, y, w, h] of ops) {
      const y0 = Math.max(460, Math.round(y)), y1 = Math.min(699, Math.round(y + h) - 1);
      for (let yy = y0; yy <= y1; yy++) cov[yy] = (cov[yy] || 0) + w;
    }
    res({ n: ops.length, diag: window.__clusDiag, sample: ops.slice(0, 80), covSample: cov });
  }, 1200));
});
console.log('ops in window:', out.n, 'diag:', JSON.stringify(out.diag));
console.log('sample:', JSON.stringify(out.sample.slice(0, 40)));
writeFileSync('_mrk/winops.json', JSON.stringify(out, null, 1));
await browser.close();