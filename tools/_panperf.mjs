/* Frame cost during a pan, before and after a change. Drives a real drag and records rAF deltas. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root,d))) { if (!sub.startsWith('chrome-')) continue; const exe=join(root,d,sub,'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
const MODE = process.argv[2] ?? 'Delta Cluster';
const TICK = process.argv[3] ?? '10';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
await page.goto(`http://localhost:8080/chart.html?panel=p1&tick=${TICK}&set=chart.clusterMode:${encodeURIComponent(MODE)}&set=chart.textMode:Bid-Ask`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60_000 });
await page.waitForTimeout(4000);
await page.evaluate(() => { window.__f = []; const t = (p) => { window.__f.push(p); requestAnimationFrame(t); }; requestAnimationFrame(t); });
const box = await page.locator('#chart').boundingBox();
await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
await page.mouse.down();
for (let i = 0; i < 60; i++) { await page.mouse.move(box.x + box.width * 0.7 - i * 6, box.y + box.height * 0.5 + Math.sin(i / 5) * 20); }
await page.mouse.up();
await page.waitForTimeout(300);
const d = await page.evaluate(() => { const f = window.__f; const g = []; for (let i = 1; i < f.length; i++) g.push(f[i] - f[i-1]); g.sort((a,b)=>a-b); return { n: g.length, p50: g[Math.floor(g.length*0.5)], p95: g[Math.floor(g.length*0.95)], max: g[g.length-1] }; });
console.log(`${MODE} tick x${TICK}  frames=${d.n}  p50=${d.p50?.toFixed(1)}ms  p95=${d.p95?.toFixed(1)}ms  max=${d.max?.toFixed(1)}ms`);
await browser.close();
