/* 21z.44 AUDIT: surface-by-surface screenshots so detail bugs get found with EYES, not guesses.
   Full chart + close-ups (right axis at the last-price tag, status bar, toolbar/legend), then the
   alerts manager, settings, instrument picker, and the hub page. No assertions - this one is a
   magnifying glass. usage: node tools/_shot45-audit.mjs [base] */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
mkdirSync('_mrk', { recursive: true });

const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 860 }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.addInitScript(() => {
  try {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ symbol: 'BTCUSD', venue: 'bybit', market: 'futures', timeframe: '15m', tick: 10, followNow: true }],
      active: 0,
    }));
  } catch { /* private mode */ }
});
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('iframe').length > 0, null, { timeout: 60000 });
let panel = null;
for (let i = 0; i < 40 && !panel; i++) {
  const f = page.frames().find((fr) => fr.url().includes('chart.html'));
  if (f && await f.evaluate(() => !!document.getElementById('chart')).catch(() => false)) panel = f;
  else await page.waitForTimeout(1500);
}
if (!panel) { console.log('NO PANEL FRAME'); process.exit(1); }
await panel.waitForFunction(() => (globalThis.__vp ? globalThis.__vp().total : 0) > 60, null, { timeout: 60000 }).catch(() => false);
await page.waitForTimeout(2500);

const chartRect = await panel.evaluate(() => {
  const r = document.getElementById('chart').getBoundingClientRect();
  const f = document.querySelector('iframe')?.getBoundingClientRect() ?? { left: 0, top: 0 };
  return { left: r.left + f.left, top: r.top + f.top, width: r.width, height: r.height };
});
const W = chartRect.width, H = chartRect.height, L = chartRect.left, T = chartRect.top;

// 1. full chart
await page.screenshot({ path: '_mrk/r21z44-full.png' });
// 2. right axis close-up around the last price (dpr 2 doubles the pixels)
await page.screenshot({ path: '_mrk/r21z44-axis.png', clip: { x: L + W - 220, y: T + H * 0.25, width: 220, height: 240 } });
// 3. status bar close-up
await page.screenshot({ path: '_mrk/r21z44-status.png', clip: { x: L, y: T + H - 30, width: W, height: 30 } });
// 4. toolbar + legend close-up
await page.screenshot({ path: '_mrk/r21z44-legend.png', clip: { x: L, y: T, width: W, height: 130 } });
console.log('chart shots done');

// 5. alerts manager
await panel.evaluate(() => document.getElementById('alertBtn')?.click());
await page.waitForTimeout(1200);
await page.screenshot({ path: '_mrk/r21z44-alerts.png' });
await panel.evaluate(() => document.querySelector('.win-head .x, [data-close], .win-x')?.click());
await page.waitForTimeout(500);

// 6. settings (gear) - find the button the way the toolbar does
const gearSel = await panel.evaluate(() => {
  const b = [...document.querySelectorAll('button, .ctl')].find((x) => /settings|gear/i.test(x.id + ' ' + x.className + ' ' + (x.textContent || '')));
  if (b) b.click();
  return b ? (b.id || b.className) : null;
});
console.log('gear:', gearSel);
await page.waitForTimeout(1500);
await page.screenshot({ path: '_mrk/r21z44-settings.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

console.log('errors:', errs.length ? errs : 'none');
await browser.close();
console.log('21z.44 audit shots done');
