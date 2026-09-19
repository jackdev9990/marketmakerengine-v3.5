/* 21m probe: is there still a wall at the last candle? Drag the plot into the FUTURE, then
 * sample __vp() for ~10s - if right snaps back toward total-1 we also print __vpTrace, which
 * names the mover ('time-anchor', 'clamp:...', a glide). Also crops the dash field so the
 * extend/peel look can be judged from the same run. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
// zoom out to a sane count first (boot may auto-fit to a handful of bars)
const rect0 = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; });
await page.mouse.move(rect0.left + rect0.w * 0.5, rect0.top + rect0.h * 0.5);
for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(60); }
await page.waitForTimeout(600);
console.log('vp zoomed:', await page.evaluate(() => JSON.stringify(window.__vp?.() ?? null)));
const vp0 = await page.evaluate(() => JSON.stringify(window.__vp?.() ?? null));
console.log('vp before:', vp0);
const rect = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; });
// drag LEFT in the middle of the price pane = pan into the future
const y = rect.top + rect.h * 0.5;
await page.mouse.move(rect.left + rect.w * 0.5, y);
await page.mouse.down();
for (let i = 1; i <= 35; i++) { await page.mouse.move(rect.left + rect.w * 0.5 - i * 40, y, { steps: 2 }); await page.waitForTimeout(20); }
await page.mouse.up();
for (const ms of [400, 2000, 5000, 10000]) {
  await page.waitForTimeout(ms === 400 ? 400 : ms - (ms === 2000 ? 400 : ms === 5000 ? 2000 : 5000));
  const v = await page.evaluate(() => window.__vp?.() ?? null);
  const tr = await page.evaluate(() => JSON.stringify(window.__vpTrace ?? null));
  const over = v && v.right != null ? (v.right - (v.total - 1)).toFixed(1) : 'n/a';
  console.log(`t+${ms}ms right=${v.right} total=${v.total} overshoot=${over} barsPast=${over} trace=${tr}`);
}
// visual: the future field with the dashes (right half of the plot)
await page.screenshot({ path: join('_mrk', 'r21m-future.png'), clip: { x: rect.left + rect.w * 0.35, y: rect.top + 40, width: rect.w * 0.65, height: rect.h * 0.6 } });
console.log('page errors:', errs.length, errs.slice(0, 2));
await browser.close();
