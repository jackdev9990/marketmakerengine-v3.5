/* Every face of the fixed-range profile, in one pass.
 *
 * The tool has three bar types, two placements, two row layouts and a gradient triple, and a
 * setting that is only ever looked at in the default combination is a setting nobody has checked.
 * This draws one profile, then rewrites its stored options and reloads for each variant, so what
 * is shot is what a reload of a saved chart actually paints - not a live patch that only happens
 * to look right in this session.
 *
 *   node tools/shot-frvp-modes.mjs [outDir]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2] ?? '.';
const W = 1680;
const H = 1050;
const F0 = 0.42;
const F1 = 0.72;

const VARIANTS = [
  ['volume', { frvpBarType: 'Volume' }],
  ['delta', { frvpBarType: 'Delta' }],
  ['right-flat', { frvpPlacement: 'Right', frvpGradient: false }],
  ['tips', { frvpTipGradient: true, frvpWidthPct: 55 }],
  ['ticks', { frvpRowsLayout: 'Ticks per row', frvpTicksPerRow: 4, frvpVaLine: true }],
  ['ohlc', { frvpShowOhlc: true, frvpBarType: 'Volume', frvpPocFullSpan: true }],
  ['bare', { frvpShowStats: false, frvpShowVa: false, frvpShowPoc: false }],
];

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
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

/* The shell occasionally comes back from a reload without booting its chart panel. One reload and
   a second wait is the difference between a flaky driver and a run that finishes. */
const chartFrame = async () => {
  try { return await frameOnce(); } catch { /* one more time */ }
  await page.reload({ waitUntil: 'domcontentloaded' });
  return frameOnce();
};

const frameOnce = async () => {
  const fh = await page.waitForFunction(() => {
    for (const f of document.querySelectorAll('iframe')) {
      const d = f.contentDocument;
      if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
    }
    return null;
  }, null, { timeout: 45_000 });
  return (fh.asElement()).contentFrame();
};

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
let frame = await chartFrame();
await page.waitForTimeout(3000);

/* The button is CLICKED IN THE PAGE rather than through the pointer: the toolbar scrolls its
   overflow, so whether #frvpBtn is on screen at a given width is a race this shot has no reason
   to run, and Alt+R lands on the shell rather than the chart frame. */
const box = await frame.locator('#chart').boundingBox();
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(400);
const y = box.y + box.height * 0.45;
await page.mouse.move(box.x + box.width * F0, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * F1, y, { steps: 12 });
await page.mouse.up();
await page.mouse.move(box.x + box.width * 0.04, box.y + 10);
await page.waitForTimeout(1200);

const clip = {
  x: box.x + box.width * (F0 - 0.08),
  y: box.y,
  width: box.width * (F1 - F0 + 0.2),
  height: box.height,
};
await page.screenshot({ path: join(DIR, 'frvp-default.png'), clip });
console.log('frvp-default.png   ' + JSON.stringify(await frame.evaluate(() => window.__frvpDiag)));

for (const [name, patch] of VARIANTS) {
  await frame.evaluate((p) => {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('orderflow.drawings.')) continue;
      const items = JSON.parse(localStorage.getItem(k) || '[]');
      let touched = false;
      for (const d of items) if (d.type === 'frvp') { Object.assign(d, p); touched = true; }
      if (touched) localStorage.setItem(k, JSON.stringify(items));
    }
  }, patch);
  await page.reload({ waitUntil: 'domcontentloaded' });
  frame = await chartFrame();
  await page.waitForTimeout(3200);
  await page.screenshot({ path: join(DIR, `frvp-${name}.png`), clip });
  console.log(`frvp-${name}.png   ` + JSON.stringify(await frame.evaluate(() => window.__frvpDiag)));
}

if (errors.length) {
  console.log('CONSOLE ERRORS:');
  for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ' + e);
} else console.log('no console errors');
await browser.close();
