/* Do the marker levels follow the tape, or only the bar boundary?
 *
 * Watches window.__mrkDiag on a 1m chart and reports how often the levels are recomputed and
 * whether any of them actually MOVED while the tape ran. */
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
const SECONDS = Number(process.argv[2] || 75);
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
await page.addInitScript(() => {
  try {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (p, v) => { const a = p.split('.'); let o = s; for (const k of a.slice(0, -1)) o = (o[k] = o[k] || {}); o[a[a.length - 1]] = v; };
    set('markers.show', true);
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
    const tabs = { tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '1m', tick: 10, followNow: true }], active: 0 };
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify(tabs));
  } catch { /* first load */ }
});
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(11000);

const seen = new Map();          // levels string -> first seen at
let samples = 0;
let edges = new Set();
const start = Date.now();
while (Date.now() - start < SECONDS * 1000) {
  const d = await page.evaluate(() => window.__mrkDiag || null);
  if (d) {
    samples++;
    edges.add(d.liveEdge);
    if (!seen.has(d.levels)) seen.set(d.levels, Date.now() - start);
  }
  await page.waitForTimeout(1000);
}
console.log(`samples ${samples} over ${SECONDS}s`);
console.log(`distinct forming-bar states seen: ${edges.size}`);
console.log(`distinct level sets seen:         ${seen.size}`);
for (const [levels, at] of [...seen].slice(0, 6)) {
  const day = levels.split(',').filter((s) => /^d(high|low|poc|vah|val)=/.test(s)).join(' ');
  console.log(`  +${String(Math.round(at / 1000)).padStart(3)}s  ${day || levels.slice(0, 90)}`);
}
await browser.close();
