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
await page.screenshot({ path: '_mrk/zoom-00-rest.png' });

const diag = () => page.evaluate(() => {
  const d = window.__clusDiag || {};
  return { bw: d.bw, cellH: d.cellH, clusCellH: d.clusCellH, mergeK: d.mergeK, count: d.count, dense: d.dense, showClusters: d.showClusters, mode: d.mode };
});

/* zoom OUT around the centre of the plot: wheel deltaY>0 over the canvas */
await page.mouse.move(700, 400);
const steps = Number(process.env.STEPS ?? 14);
const log = [];
for (let i = 1; i <= steps; i++) {
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(350);
  const d = await diag();
  log.push({ step: i, ...d });
  await page.screenshot({ path: `_mrk/zoom-${String(i).padStart(2, '0')}.png` });
}
writeFileSync('_mrk/zoom-diag.json', JSON.stringify(log, null, 1));
for (const l of log) console.log(JSON.stringify(l));
await browser.close();