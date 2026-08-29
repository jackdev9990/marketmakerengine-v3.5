/* The wallet tracker, on a real account, with its curve.
 *
 * The chart is fetched per address and drawn on a canvas, so neither the module graph nor the CSS
 * gate can say whether it actually produced a line. This opens the page on a wallet that has
 * history, waits for the fetch, reads back what the headline says, and photographs it.
 *
 *   node tools/shot-wallet.mjs out.png [address] [width] [height] [range] [metric]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'wallet.png';
/* `??` is not enough here: an empty positional argument is a string, not nullish, so passing ""
   to reach a later argument silently opened the page on no wallet at all. */
const ADDR = process.argv[3] || '0x4e55f58ca9ad5d5794e15f4e20c9499c4fa5c127';
const W = Number(process.argv[4] ?? 1500);
const H = Number(process.argv[5] ?? 950);
const RANGE = process.argv[6] || '';
const METRIC = process.argv[7] || '';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

/* LC_ORIGIN= points this at production, which is how the 404 retirement path gets exercised: the
   route ships separately from the module that reads it. */
const ORIGIN = process.env.LC_ORIGIN || 'http://localhost:8080';
await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });
await page.evaluate(([key, addr]) => {
  localStorage.setItem(key, JSON.stringify({ tabs: [{
    fresh: true, name: 'Wallet', view: `wallet:${addr}`,
    timeframe: '15m', tick: 10, followNow: true,
  }], active: 0 }));
}, ['orderflow.tabs.v2', ADDR]);
await page.reload({ waitUntil: 'domcontentloaded' });

const frame = page.frameLocator('iframe[src*="chart.html"]');
await frame.locator('.wc-canvas').waitFor({ timeout: 25_000 }).catch(() => {
  console.log('CANVAS NEVER MOUNTED. errors:', [...new Set(errors)].slice(0, 6));
});
if (RANGE) await frame.locator('.wc-pill', { hasText: RANGE }).first().click();
if (METRIC) await frame.locator('.wc-mode', { hasText: METRIC }).first().click();
/* WAIT FOR THE ANSWER, NOT FOR A CLOCK. The portfolio read goes out to Hyperliquid and can take
   seconds on a cold cache, plus a retry - a fixed pause passed on a warm one and failed on a cold
   one, which is a flaky test reporting a working chart as broken. The headline is empty until
   there is either a series or a reason there is not. */
await frame.locator('.wc-hvalue').first().waitFor({ timeout: 30_000 }).catch(() => {});
await page.waitForFunction(() => {
  const f = document.querySelector('iframe[src*="chart.html"]');
  const d = f?.contentDocument;
  const v = d?.querySelector('.wc-hvalue');
  const cv = d?.querySelector('.wc-canvas');
  return !!v && (v.textContent.trim().length > 0 || (cv && cv.width > 0 && !d.querySelector('.wc-root').hidden));
}, null, { timeout: 30_000 }).catch(() => {});
await page.waitForTimeout(1500);

const read = await frame.locator('.wc-root').first().evaluate((root) => {
  if (root.hidden) return { label: '', value: '', tone: '', range: '', metric: '', paintedSamples: -1 };
  const cv = root.querySelector('.wc-canvas');
  const ctx = cv.getContext('2d');
  const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
  /* DID IT DRAW ANYTHING? A canvas that fetched nothing and a canvas that drew a curve are the
     same element with the same size; only the pixels tell them apart. */
  let painted = 0;
  for (let i = 3; i < data.length; i += 4 * 97) if (data[i] > 8) painted++;
  return {
    label: root.querySelector('.wc-hlabel')?.textContent ?? '',
    value: root.querySelector('.wc-hvalue')?.textContent ?? '',
    tone: root.querySelector('.wc-hvalue')?.className ?? '',
    range: root.querySelector('.wc-pill.on')?.textContent ?? '',
    metric: root.querySelector('.wc-mode.on')?.textContent ?? '',
    paintedSamples: painted,
  };
});
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H}  ${ADDR.slice(0, 10)}…`);
console.log(`  ${read.range} / ${read.metric}  ->  ${read.label}: ${read.value}  (${read.tone.replace('wc-hvalue', '').trim() || 'neutral'})`);
console.log(read.paintedSamples === -1
  ? '  the chart is retired - this server has no /api/hl/portfolio route'
  : read.paintedSamples > 20
    ? `  the canvas drew something (${read.paintedSamples} sampled pixels have ink)`
    : `  FAIL - the canvas is effectively blank (${read.paintedSamples} sampled pixels)`);
if (errors.length) for (const e of [...new Set(errors)].slice(0, 6)) console.log('  ' + e);
await browser.close();
process.exitCode = read.paintedSamples === -1 || read.paintedSamples > 20 ? 0 : 1;
