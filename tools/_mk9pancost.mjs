/* Frame cadence WHILE PANNING on a live chart with every derivation switched on. */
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
const LABEL = process.argv[2] || '';
const THROTTLE = Number(process.argv[3] || 1);
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
await page.addInitScript(() => {
  try {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (p, v) => { const a = p.split('.'); let o = s; for (const k of a.slice(0, -1)) o = (o[k] = o[k] || {}); o[a[a.length - 1]] = v; };
    for (const p of ['markers.show', 'tpo.show', 'profile.show', 'vwap.show', 'ma.show', 'bb.show',
      'rsi.show', 'macd.show', 'dbars.show', 'oi.show', 'va.showNakedPoc']) set(p, true);
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
    const tabs = { tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '1m', tick: 10, followNow: true }], active: 0 };
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify(tabs));
  } catch { /* first load */ }
});
if (THROTTLE > 1) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
}
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => {
  window.__frames = [];
  const raf = window.requestAnimationFrame.bind(window);
  let last = performance.now();
  const tick = () => { const t = performance.now(); window.__frames.push(Math.round(t - last)); last = t; raf(tick); };
  raf(tick);
});
/* pan back and forth for 12 seconds while the tape runs */
await page.mouse.move(700, 400);
await page.mouse.down();
for (let i = 0; i < 120; i++) {
  await page.mouse.move(700 + Math.sin(i / 6) * 260, 400 + Math.cos(i / 9) * 40);
  await page.waitForTimeout(90);
}
await page.mouse.up();
const frames = await page.evaluate(() => window.__frames);
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
console.log(`${LABEL} panning @${THROTTLE}x cpu: p50 ${pct(frames, 0.5)}ms  p95 ${pct(frames, 0.95)}ms  p99 ${pct(frames, 0.99)}ms  max ${Math.max(...frames)}ms`);
await browser.close();
