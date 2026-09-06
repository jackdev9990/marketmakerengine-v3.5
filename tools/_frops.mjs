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
  /* log every fillRect width the chart issues, per paint burst */
  window.__ops = [];
  const fr = CanvasRenderingContext2D.prototype.fillRect;
  CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {
    if (window.__log) window.__ops.push([+x.toFixed(2), +y.toFixed(1), +w.toFixed(2), +h.toFixed(1)]);
    return fr.call(this, x, y, w, h);
  };
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
page.on('pageerror', (e) => console.log('PAGE ERR:', String(e).slice(0, 300)));
await page.waitForTimeout(15000);
mkdirSync('_mrk', { recursive: true });

await page.mouse.move(700, 400);
/* zoom to the bw~1.55 band: 16 notches */
for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(60); }
await page.waitForTimeout(800);
const out = await page.evaluate(() => {
  window.__ops.length = 0;
  window.__log = true;
  return new Promise((res) => {
    /* wait for the next paint burst (live ticks repaint continuously) */
    setTimeout(() => {
      window.__log = false;
      const ops = window.__ops.slice(0, 4000);
      const widths = {};
      for (const o of ops) { const k = o[2]; widths[k] = (widths[k] || 0) + 1; }
      res({ n: ops.length, widthsByCount: widths, sample: ops.slice(0, 60), diag: window.__clusDiag, candleModeSetting: JSON.parse(localStorage.getItem('orderflow.settings.v5') || '{}')?.chart?.candleMode });
    }, 1200);
  });
});
console.log('fillRect width histogram:', JSON.stringify(out.widthsByCount));
console.log('sample ops:', JSON.stringify(out.sample.slice(0, 30)));
console.log('diag:', JSON.stringify(out.diag));
console.log('candleMode setting:', out.candleModeSetting);
writeFileSync('_mrk/frops.json', JSON.stringify(out, null, 1));
await browser.close();