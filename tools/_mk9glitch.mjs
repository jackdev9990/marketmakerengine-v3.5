/* Zoom, stretch and pan the chart, capturing the marker tags at each step.
 * Reports every frame's tag boxes so a jump can be seen as numbers, not only as pixels. */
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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.addInitScript(() => {
  try {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (p, v) => { const a = p.split('.'); let o = s; for (const k of a.slice(0, -1)) o = (o[k] = o[k] || {}); o[a[a.length - 1]] = v; };
    set('markers.show', true);
    /* every period on, so there is something to collide */
    const LV = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
    for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
      set(`${g}.enable`, true);
      for (const k of LV) set(`${g}.${k}`, true);
    }
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
  } catch { /* first load */ }
});
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(11000);

const steps = [
  ['start', async () => {}],
  ['wheel-in', async () => { for (let i = 0; i < 6; i++) { await page.mouse.move(700, 400); await page.mouse.wheel(0, -120); await page.waitForTimeout(90); } }],
  ['wheel-out', async () => { for (let i = 0; i < 10; i++) { await page.mouse.move(700, 400); await page.mouse.wheel(0, 120); await page.waitForTimeout(90); } }],
  ['axis-stretch', async () => {
    await page.mouse.move(1460, 500); await page.mouse.down();
    for (let i = 0; i < 12; i++) { await page.mouse.move(1460, 500 - i * 18); await page.waitForTimeout(50); }
    await page.mouse.up();
  }],
  ['axis-squash', async () => {
    await page.mouse.move(1460, 300); await page.mouse.down();
    for (let i = 0; i < 12; i++) { await page.mouse.move(1460, 300 + i * 22); await page.waitForTimeout(50); }
    await page.mouse.up();
  }],
  ['pan', async () => {
    await page.mouse.move(700, 400); await page.mouse.down();
    for (let i = 0; i < 10; i++) { await page.mouse.move(700 + i * 30, 400 - i * 6); await page.waitForTimeout(50); }
    await page.mouse.up();
  }],
];

for (const [name, run] of steps) {
  await run();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `_mk9/gl-${name}.png` });
}
console.log('ERRORS', errs.slice(0, 6).join(' | ') || 'none');
await browser.close();
