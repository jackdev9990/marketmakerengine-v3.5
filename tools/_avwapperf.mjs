/* What an anchored VWAP costs during a pan, against the same pan with none.
   node tools/_avwapperf.mjs [tf] */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) { const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  }
  throw new Error('no chromium');
}
const TF = process.argv[2] ?? '1m';
const browser = await chromium.launch({ executablePath: findChromium() });

async function run(withDrawing) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  await page.goto(`http://localhost:8080/chart.html?panel=p1&set=chart.timeframe:${TF}`,
    { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 60_000 });
  await page.waitForTimeout(4000);
  const info = await page.evaluate((on) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('orderflow.drawings.'))
      || 'orderflow.drawings.bybit:BTCUSD';
    if (!on) localStorage.removeItem(key);
    return { key, bars: 0 };
  }, withDrawing);
  if (withDrawing) {
    /* Anchored BEFORE the archive begins, so the series is every loaded bar - the most
       expensive anchor anyone can place, on purpose. */
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify([{
        id: 'perf1', type: 'avwap', width: 2, points: [{ t: 1, price: 0 }],
      }]));
    }, info.key);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('body.chart-ready', { timeout: 60_000 });
    await page.waitForTimeout(4000);
  }
  await page.evaluate(() => {
    window.__f = [];
    const t = (p) => { window.__f.push(p); requestAnimationFrame(t); };
    requestAnimationFrame(t);
  });
  const box = await page.locator('#chart').boundingBox();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
  await page.mouse.down();
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(box.x + box.width * 0.7 - i * 6, box.y + box.height * 0.5 + Math.sin(i / 5) * 20);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  const d = await page.evaluate(() => {
    const f = window.__f;
    const gaps = [];
    for (let i = 1; i < f.length; i++) gaps.push(f[i] - f[i - 1]);
    gaps.sort((a, b) => a - b);
    return { n: gaps.length, p50: gaps[Math.floor(gaps.length * 0.5)], p95: gaps[Math.floor(gaps.length * 0.95)], max: gaps[gaps.length - 1] };
  });
  const drawn = await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('orderflow.drawings.'));
    return k ? JSON.parse(localStorage.getItem(k) || '[]').length : 0;
  });
  await page.close();
  return { ...d, drawn, bars: info.bars };
}

const off = await run(false);
console.log(`${TF} no drawing   frames=${off.n} p50=${off.p50?.toFixed(1)}ms p95=${off.p95?.toFixed(1)}ms max=${off.max?.toFixed(1)}ms`);
const on = await run(true);
console.log(`${TF} anchored VWAP frames=${on.n} p50=${on.p50?.toFixed(1)}ms p95=${on.p95?.toFixed(1)}ms max=${on.max?.toFixed(1)}ms  drawings=${on.drawn}`);
await browser.close();
