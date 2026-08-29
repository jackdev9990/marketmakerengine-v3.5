/* The order book heatmap, photographed as it actually renders.
 *
 *   node tools/_obheatshot.mjs out-prefix [origin] [width] [height]
 *
 * Four shots: the map as it comes out of the box, the same window at a tight pair of cut-offs, at
 * a very tight pair, and with the indicator off as the ground truth. If the tight ones do not
 * strip the map back to its walls, the cut-offs are not reaching the pixels.
 *
 * ONE PAGE PER SHOT, WITH THE SETTINGS WRITTEN BEFORE THE APP RUNS. Writing localStorage and
 * reloading does not work here: the page saves its whole settings tree on the way out, so the
 * unload of the old document lands on top of whatever the test just wrote and every shot comes
 * out at the defaults. An init script runs after that unload and before the new document's
 * scripts, which is the only window where the write survives.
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
const TF = process.env.OBH_TF ?? '1m';

/* The first row names NOTHING but `show`, on purpose: it is what a person who turns the
   indicator on actually gets, and a tool that overrides the defaults can never photograph them.
   The rest exist to be compared against it. */
const SHOTS = [
  ['default', { show: true }],
  ['wide', { show: true, showTopPct: 40, hotTopPct: 2 }],
  ['tight', { show: true, showTopPct: 6, hotTopPct: 0.5 }],
  ['off', { show: false }],
];

const b = await chromium.launch({ executablePath: findChromium() });
const bad = [];

for (const [name, liq] of SHOTS) {
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(([liqCfg, tf]) => {
    try {
      localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
        tabs: [{ symbol: 'BTCUSD', venue: 'bybit', timeframe: tf, tick: 20, name: 'OB Heat' }],
        active: 0,
      }));
      /* The blob is NESTED PER GROUP - a flat `liq.show` key is ignored in silence. */
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}'); } catch (e) { saved = {}; }
      saved.liq = { ...(saved.liq || {}), ...liqCfg };
      localStorage.setItem('orderflow.settings.v7', JSON.stringify(saved));
    } catch (e) { /* private mode */ }
  }, [liq, TF]);

  const p = await ctx.newPage();
  p.on('pageerror', (e) => bad.push('pageerror: ' + String(e).slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error') bad.push('console: ' + m.text().slice(0, 200)); });
  await p.goto(origin, { waitUntil: 'domcontentloaded' });
  /* networkidle never fires here - the tape and the book are open event streams. Wait on the
     canvas, then on the clock. */
  const f = p.frameLocator('iframe[src*="chart.html"]');
  await f.locator('canvas').first().waitFor({ timeout: 25000 }).catch(() => {});
  await p.waitForTimeout(9000);
  await p.screenshot({ path: `${out}-${name}.png` });
  const note = await f.locator('canvas').first().evaluate(() => '').catch(() => '');
  console.log(`  ${name}: shot${note}`);
  await ctx.close();
}

console.log(bad.length ? '  ' + [...new Set(bad)].slice(0, 8).join('\n  ') : '  clean - no console errors');
await b.close();
