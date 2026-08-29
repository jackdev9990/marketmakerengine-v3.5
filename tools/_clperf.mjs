/* WHAT THE ZOOMED-OUT FOOTPRINT COSTS.
 *
 * Drawing cells at five hundred bars is the thing that used to be refused on cost, so the claim
 * "it is cheap now" has to be a number. Same view, same gestures, twice: cells on, and cells
 * suppressed the way they used to be.
 *
 *   LCPORT=8085 node tools/_clperf.mjs [steps]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PORT = process.env.LCPORT || 8080;
const STEPS = Number(process.argv[2] || 7);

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

const browser = await chromium.launch({ executablePath: findChromium() });

async function run(label, extra) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, deviceScaleFactor: 1.5 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  const sets = ['chart.clusterMode:Delta Cluster', 'chart.textMode:Delta', ...extra]
    .map((s) => 'set=' + encodeURIComponent(s)).join('&');
  await page.goto(`http://localhost:${PORT}/chart.html?${sets}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 60_000 });
  await page.waitForTimeout(3000);
  await page.getByText('1m', { exact: true }).first().click();
  await page.waitForTimeout(3500);
  for (let i = 0; i < STEPS; i++) {
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(450);
  }
  await page.waitForTimeout(1500);

  const start = () => page.evaluate(() => {
    window.__fps = [];
    window.__fpsOn = true;
    let last = performance.now();
    const tick = (t) => {
      if (!window.__fpsOn) return;
      window.__fps.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const stop = () => page.evaluate(() => { window.__fpsOn = false; return window.__fps.slice(2); });

  const out = [];
  const report = (what, ms) => {
    if (!ms.length) { out.push(`${what} no frames`); return; }
    const s = [...ms].sort((a, b) => a - b);
    const q = (f) => s[Math.min(s.length - 1, Math.floor(s.length * f))];
    const over = ms.filter((v) => v > 16.7).length;
    out.push(`${what.padEnd(10)} median ${q(0.5).toFixed(1)}  p95 ${q(0.95).toFixed(1)}`
      + `  worst ${s[s.length - 1].toFixed(1)}ms  >16.7ms ${(over / ms.length * 100).toFixed(0)}%`);
  };

  await start();
  await page.waitForTimeout(2200);
  report('idle', await stop());

  await page.mouse.move(700, 420);
  await start();
  await page.mouse.down();
  for (let i = 1; i <= 45; i++) { await page.mouse.move(700 - i * 6, 420); await page.waitForTimeout(10); }
  await page.mouse.up();
  report('pan', await stop());
  await page.waitForTimeout(500);

  await page.mouse.move(700, 420);
  await start();
  for (let i = 0; i < 18; i++) { await page.mouse.wheel(0, i % 2 ? 120 : -120); await page.waitForTimeout(45); }
  report('wheel', await stop());

  const d = await page.evaluate(() => window.__clusDiag);
  console.log(`\n${label}  bars=${Math.round(d.count)} bw=${d.bw.toFixed(2)} `
    + `cellH=${d.cellH.toFixed(2)} drawn=${d.clusCellH.toFixed(2)} k=${d.mergeK} clusters=${d.showClusters}`);
  console.log(out.map((l) => '  ' + l).join('\n'));
  if (errs.length) console.log('  ERRORS ' + [...new Set(errs)].slice(0, 3).join(' | '));
  await page.close();
}

await run('cells on  (now)', []);
await run('fine tick 0.5', ['chart.tickSize:0.5']);
await run('cells off (before)', ['chart.clusterAutoMerge:0', 'chart.minClusterPx:20']);
await browser.close();
