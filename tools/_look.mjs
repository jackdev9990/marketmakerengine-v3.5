import { chromium, devices } from 'playwright-core';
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
const OUT = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:8080';
const TAG = process.argv[4] || 'now';
const MOBILE = process.argv[5] === 'mobile';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = MOBILE
  ? await b.newContext({ ...devices['iPhone 13'] })
  : await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'en-US' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
await p.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(9000);
await p.evaluate(() => document.querySelector('.tab-add')?.click());
await p.waitForSelector('.newtab-menu', { timeout: 10000 });
await p.click('.newtab-mrow:has(.newtab-mlabel:text-is("Liquidations feed"))');
await p.waitForTimeout(12000);
await p.screenshot({ path: join(OUT, `${TAG}-feed.png`) });
const box = await p.$eval('.fl-list', (nn) => { const r = nn.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(420, r.height) }; }).catch(() => null);
if (box) await p.screenshot({ path: join(OUT, `${TAG}-rows.png`), clip: box });
const cols = await p.evaluate(() => {
  const xs = {};
  for (const r of document.querySelectorAll('.fl-row:not(.fl-colhead)')) {
    for (const cls of ['fl-size', 'fl-price', 'fl-time']) {
      const nn = r.querySelector('.' + cls);
      if (nn) (xs[cls] ||= new Set()).add(Math.round(nn.getBoundingClientRect().right));
    }
  }
  return Object.fromEntries(Object.entries(xs).map(([k, v]) => [k, [...v]]));
});
console.log('right edges per column:', JSON.stringify(cols));
console.log('ERRORS:', errs.length ? JSON.stringify(errs.slice(0, 5)) : 'none');
await b.close();
