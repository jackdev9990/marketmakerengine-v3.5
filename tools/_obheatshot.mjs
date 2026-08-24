/* The order book heatmap, photographed as it actually renders.
 *
 *   node tools/_obheatshot.mjs out-prefix [origin] [width] [height]
 *
 * Three shots: the map as it comes out of the box, the same window with the cut-offs opened right
 * up (so the whole book shows and the ground is a wash), and with them closed down (so only walls
 * survive). If the middle one does not look like a wash and the last one does not look like a few
 * lines, the cut-offs are not reaching the pixels.
 *
 * Console errors are collected and printed - a map that draws by throwing on every frame is not a
 * map that shipped.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const e = join(root, d, sub, 'chrome.exe');
    if (existsSync(e)) return e;
  }
  throw new Error('no chromium');
}

const out = process.argv[2] ?? 'obheat';
const origin = process.argv[3] ?? process.env.LC_ORIGIN ?? 'http://localhost:8085';
const W = Number(process.argv[4] || 1500);
const H = Number(process.argv[5] || 940);

const b = await chromium.launch({ executablePath: findChromium() });
const p = await b.newPage({ viewport: { width: W, height: H } });
const bad = [];
p.on('pageerror', (e) => bad.push('pageerror: ' + String(e).slice(0, 200)));
p.on('console', (m) => { if (m.type() === 'error') bad.push('console: ' + m.text().slice(0, 200)); });

await p.goto(origin, { waitUntil: 'domcontentloaded' });

/* The settings blob is NESTED PER GROUP - a flat `liq.show` key is ignored in silence - and the
   tab carries the instrument, so both go in before the reload that reads them. */
async function set(liq) {
  await p.evaluate(([liqCfg]) => {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ symbol: 'BTCUSD', venue: 'bybit', timeframe: '1m', tick: 20, name: 'OB Heat' }],
      active: 0,
    }));
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}'); } catch (e) { saved = {}; }
    saved.liq = { ...(saved.liq || {}), ...liqCfg };
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(saved));
  }, [liq]);
  await p.reload({ waitUntil: 'domcontentloaded' });
  /* networkidle never fires here - the tape and the book are open event streams. Wait on the
     canvas and then on the clock. */
  const f = p.frameLocator('iframe[src*="chart.html"]');
  await f.locator('canvas').first().waitFor({ timeout: 25000 }).catch(() => {});
  await p.waitForTimeout(7000);
}

const SHOTS = [
  ['default', { show: true, lowerPct: 1, upperPct: 80, opacity: 90, scheme: 'Thermal' }],
  ['his', { show: true, lowerPct: 5, upperPct: 25, opacity: 90, scheme: 'Thermal' }],
  ['walls', { show: true, lowerPct: 25, upperPct: 80, opacity: 90, scheme: 'Thermal' }],
  ['off', { show: false }],
];

for (const [name, liq] of SHOTS) {
  await set(liq);
  await p.screenshot({ path: `${out}-${name}.png` });
  console.log(`  ${name}: shot`);
}

console.log(bad.length ? '  ' + [...new Set(bad)].slice(0, 8).join('\n  ') : '  clean - no console errors');
await b.close();
