/* Measure where the big-trade bubbles actually land in x, against the chart's own time axis.
 *   node tools/_btmeasure.mjs
 * Hooks arc() to capture bubble centres and fillText() to capture the axis labels, then reads
 * the axis mapping off the labels and converts each bubble's x back to a clock time.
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
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => {
  localStorage.setItem(key, JSON.stringify({ tabs: [{
    name: 'BT', venue: 'bybit', symbol: 'BTCUSDT', market: 'linear',
    timeframe: '5m', tick: 10, date: '2026-08-23',
  }], active: 0 }));
}, 'orderflow.tabs.v2');

await page.addInitScript(() => {
  window.__rec = { arcs: [], texts: [] };
  const P = CanvasRenderingContext2D.prototype;
  const arc = P.arc;
  P.arc = function (x, y, r, ...rest) {
    window.__rec.arcs.push({ x, y, r });
    return arc.call(this, x, y, r, ...rest);
  };
  const ft = P.fillText;
  P.fillText = function (t, x, y, ...rest) {
    window.__rec.texts.push({ t: String(t), x, y });
    return ft.call(this, t, x, y, ...rest);
  };
});

const sets = ['btMarket.show:1', 'chart.clusterMode:Void', 'chart.candleMode:Color Candle']
  .map((s) => 'set=' + encodeURIComponent(s)).join('&');
await page.goto('http://localhost:8080/chart.html?' + sets, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(6000);

async function sample(label) {
  await page.evaluate(() => { window.__rec = { arcs: [], texts: [] }; });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => { window.dispatchEvent(new Event('resize')); setTimeout(r, 400); })));
  const rec = await page.evaluate(() => window.__rec);
  const axis = rec.texts.filter((t) => /^\d{2}:\d{2}$/.test(t.t));
  const arcs = rec.arcs.filter((a) => a.r >= 2 && a.r < 80 && a.y < 900);
  const xs = arcs.map((a) => a.x).sort((a, b) => a - b);
  console.log(`\n== ${label}`);
  console.log('  axis labels:', axis.slice(0, 14).map((t) => `${t.t}@${Math.round(t.x)},y${Math.round(t.y)}`).join(' '));
  const row = [...new Map(rec.texts.filter((t) => Math.abs(t.y - 873) < 6).map((t) => [t.t + '@' + Math.round(t.x), t])).values()];
  console.log('  axis row:', row.map((t) => `${t.t}@${Math.round(t.x)}`).join(' '));
  console.log(`  bubbles: n=${arcs.length} x ${xs.length ? Math.round(xs[0]) + '..' + Math.round(xs[xs.length - 1]) : '-'}`);
  if (axis.length >= 2) {
    const a = axis[0]; const b = axis[axis.length - 1];
    const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
    let span = mins(b.t) - mins(a.t); if (span <= 0) span += 1440;
    const pxPerMin = (b.x - a.x) / span;
    const timeOf = (x) => {
      const m = mins(a.t) + (x - a.x) / pxPerMin;
      const hh = Math.floor(((m / 60) % 24 + 24) % 24); const mm = Math.round(((m % 60) + 60) % 60);
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    };
    if (xs.length) console.log(`  bubbles read as ${timeOf(xs[0])} -> ${timeOf(xs[xs.length - 1])} (archive says 20:54 -> 23:02 UTC)`);
  }
  return { arcs, axis };
}

await sample('base');
for (const [n, key] of [[4, '+'], [4, '+'], [8, '-']]) {
  for (let i = 0; i < n; i++) { await page.keyboard.press(key); await page.waitForTimeout(100); }
  await page.waitForTimeout(600);
  await sample(`after ${n}${key}`);
}
await browser.close();
