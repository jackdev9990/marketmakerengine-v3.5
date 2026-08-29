/* Frame cost with the marks on: pan for a few seconds and read the chart's own fps counter. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const ORIGIN = process.env.URL ?? 'http://localhost:8080';
const browser = await chromium.launch({ executablePath: findChromium() });
async function run(label, sets) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ tabs: [{
    name: 'BT', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '5m', tick: 10, date: '2026-08-17',
  }], active: 0 })), 'orderflow.tabs.v2');
  const q = sets.map((s) => 'set=' + encodeURIComponent(s)).join('&');
  await page.goto(ORIGIN + '/chart.html?' + q, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(16000);
  /* Drag the chart for three seconds and time every frame the page actually painted. */
  const box = await page.locator('canvas#chart').boundingBox();
  await page.mouse.move(box.x + 900, box.y + 400);
  await page.mouse.down();
  await page.evaluate(() => {
    window.__f = [];
    const tick = (t) => { window.__f.push(t); if (window.__f.length < 400) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(box.x + 900 - i * 6, box.y + 400);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  const frames = await page.evaluate(() => window.__f || []);
  const gaps = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b);
  const at = (p) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] || 0;
  console.log(`${label}: frames ${gaps.length}, median ${at(0.5).toFixed(1)}ms, p95 ${at(0.95).toFixed(1)}ms, worst ${at(1).toFixed(1)}ms`);
  await page.close();
}
await run('marks off ', ['btMarket.show:0', 'rekt.show:0']);
await run('marks on  ', ['btMarket.show:1', 'btLimit.show:1', 'rekt.show:1']);
await run('no filter ', ['btMarket.show:1', 'btMarket.sensitivity:0', 'btMarket.filterBelow:0']);
await browser.close();
