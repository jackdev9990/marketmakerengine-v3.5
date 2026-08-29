/* Screenshot the chart with an arbitrary settings patch applied first.
 *
 * Most indicators are off by default and live in localStorage, so a plain shot never shows them.
 * This seeds the stored settings from a JSON patch, reloads, waits for the chart to be ready,
 * and shoots - and reports console errors, because a silently blank overlay is the failure mode
 * this is meant to catch.
 *
 *   node tools/shot-ind.mjs out.png 1680 1050 '{"dbook":{"show":true}}'
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'ind.png';
const W = Number(process.argv[3] ?? 1680);
const H = Number(process.argv[4] ?? 1050);
const PATCH = JSON.parse(process.argv[5] ?? '{}');
const KEY = 'orderflow.settings.v7';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(([key, patch]) => {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  for (const [group, fields] of Object.entries(patch)) {
    saved[group] = { ...(saved[group] || {}), ...fields };
  }
  localStorage.setItem(key, JSON.stringify(saved));
}, [KEY, PATCH]);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 40_000 })
  .catch(() => console.log('  (chart never became ready)'));
/* The book arrives after the chart does, and this exists to photograph the book. */
await page.waitForTimeout(9000);
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H} ${JSON.stringify(PATCH)}`);
if (errors.length) {
  console.log('CONSOLE ERRORS:');
  for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ' + e);
} else console.log('no console errors');
await browser.close();
