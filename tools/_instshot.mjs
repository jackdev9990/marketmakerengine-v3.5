/* Open one instrument in a chart tab and shoot it.
 *
 *   node tools/_instshot.mjs out.png hyperliquid xyz:TSLA [tf] [tick] [url] [w] [h]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'inst.png';
const VENUE = process.argv[3] ?? 'hyperliquid';
const SYMBOL = process.argv[4] ?? 'BTC';
const TF = process.argv[5] ?? '5m';
const TICK = Number(process.argv[6] ?? 10);
const URL = process.argv[7] ?? 'https://liquiditycharts.xyz/chart.html';
const W = Number(process.argv[8] ?? 1680);
const H = Number(process.argv[9] ?? 1050);

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return null;
}

const browser = await chromium.launch({ executablePath: findChromium() ?? undefined });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(({ venue, symbol, tf, tick }) => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ venue, symbol, market: 'linear perp', timeframe: tf, tick, date: null, name: '' }],
    active: 0,
  }));
}, { venue: VENUE, symbol: SYMBOL, tf: TF, tick: TICK });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);

const state = await page.evaluate(() => {
  const legend = document.querySelector('.legend, #legend');
  return {
    title: document.getElementById('symBtn')?.textContent,
    legend: legend ? legend.textContent.slice(0, 200) : null,
  };
});
await page.screenshot({ path: OUT });
console.log(OUT, JSON.stringify(state));
if (errors.length) console.log('console errors:', errors.slice(0, 6).join(' | '));
await browser.close();
