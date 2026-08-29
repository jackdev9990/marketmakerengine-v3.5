/* Does scrolling the feed drop frames? Measured, not assumed.
 *
 *   node tools/feed-perf.mjs [url] [reduce]
 *
 * Loads the liquidation feed, pulls a deep scrollback in, then times frames twice: once with
 * nothing happening at all, and once while dragging the list through its whole height. The second
 * argument turns prefers-reduced-motion on, which is the A/B for anything that animates.
 *
 * It is how the whale backdrop was caught: 114 blurred, soft-light-blended gradients crossing
 * forever in a list nobody was looking at cost 34.7ms a frame AT IDLE against 6.9ms with them
 * stopped, and halved the frame rate while scrolling. Nothing about that is visible in a
 * screenshot, and it is the most visceral kind of cheap there is. */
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
const BASE = process.argv[2] || 'https://liquiditycharts.xyz';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: process.argv[3] === 'reduce' ? 'reduce' : 'no-preference' });
const p = await ctx.newPage();
await p.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(13000);
await p.evaluate(() => document.querySelector('.tab-add')?.click());
await p.waitForSelector('.newtab-menu', { timeout: 9000 });
await p.click('.newtab-mrow:has(.newtab-mlabel:text-is("Liquidations feed"))');
await p.waitForTimeout(12000);
/* Pull a deep scrollback in, so the measurement is over the list people actually complain about. */
for (let i = 0; i < 12; i++) {
  await p.evaluate(() => { const s = document.querySelector('.fl-list'); if (s) s.scrollTop = 0; });
  await p.waitForTimeout(800);
}
const counts = await p.evaluate(() => ({
  rows: document.querySelectorAll('.fl-row').length,
  mega: document.querySelectorAll('.fl-row.mega').length,
  media: document.querySelectorAll('.fl-media').length,
}));
console.log('list:', JSON.stringify(counts));

/* Idle cost first: no scrolling at all, just the animations running. */
const idle = await p.evaluate(() => new Promise((res) => {
  const t = [];
  let last = performance.now();
  let n = 0;
  const tick = (now) => {
    t.push(now - last); last = now;
    if (++n < 120) requestAnimationFrame(tick); else res(t.slice(1));
  };
  requestAnimationFrame(tick);
}));
const long = (a, ms) => a.filter((x) => x > ms).length;
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
console.log(`idle    frames ${idle.length}  median ${med(idle).toFixed(1)}ms  over 20ms: ${long(idle, 20)}  over 50ms: ${long(idle, 50)}`);

/* Then the same measurement while dragging the list through its whole height. */
const scroll = await p.evaluate(() => new Promise((res) => {
  const s = document.querySelector('.fl-list');
  const t = [];
  let last = performance.now();
  let n = 0;
  s.scrollTop = s.scrollHeight;
  const tick = (now) => {
    t.push(now - last); last = now;
    s.scrollTop -= Math.max(20, s.scrollHeight / 160);
    if (++n < 160) requestAnimationFrame(tick); else res(t.slice(1));
  };
  requestAnimationFrame(tick);
}));
console.log(`scroll  frames ${scroll.length}  median ${med(scroll).toFixed(1)}ms  over 20ms: ${long(scroll, 20)}  over 50ms: ${long(scroll, 50)}`);
await b.close();
