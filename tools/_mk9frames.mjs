/* Frame cost on a live chart: how long the main thread is busy, over a window of real ticks. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const BASE = process.env.URL || 'http://localhost:8080';
const SECONDS = Number(process.argv[2] || 45);
const LABEL = process.argv[3] || '';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
await page.addInitScript(() => {
  try {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (p, v) => { const a = p.split('.'); let o = s; for (const k of a.slice(0, -1)) o = (o[k] = o[k] || {}); o[a[a.length - 1]] = v; };
    /* everything derived that a live chart can carry, so the measurement is the worst case */
    for (const p of ['markers.show', 'tpo.show', 'profile.show', 'vwap.show', 'ma.show', 'bb.show',
      'rsi.show', 'macd.show', 'dbars.show', 'oi.show', 'va.showNakedPoc']) set(p, true);
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
    const tabs = { tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '1m', tick: 10, followNow: true }], active: 0 };
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify(tabs));
  } catch { /* first load */ }
});
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => {
  window.__tasks = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__tasks.push(Math.round(e.duration));
  }).observe({ entryTypes: ['longtask'] });
  /* and time the paint itself, which longtask only sees when it exceeds 50ms */
  window.__frames = [];
  const raf = window.requestAnimationFrame.bind(window);
  let last = performance.now();
  const tick = () => { const t = performance.now(); window.__frames.push(Math.round(t - last)); last = t; raf(tick); };
  raf(tick);
});
await page.waitForTimeout(SECONDS * 1000);
const out = await page.evaluate(() => ({ tasks: window.__tasks, frames: window.__frames }));
const pct = (a, p) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)] : 0);
console.log(`${LABEL} long tasks >50ms: ${out.tasks.length} in ${SECONDS}s`
  + (out.tasks.length ? `  p50 ${pct(out.tasks, 0.5)}ms  max ${Math.max(...out.tasks)}ms` : ''));
console.log(`${LABEL} frame gaps: p50 ${pct(out.frames, 0.5)}ms  p95 ${pct(out.frames, 0.95)}ms  max ${Math.max(...out.frames)}ms  (${out.frames.length} frames)`);
await browser.close();
