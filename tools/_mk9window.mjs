/* Does the chart's loaded window cover the whole of today? mergeMarkerSeries drops today's daily
 * bar in favour of the chart's own bars, so if the window starts mid-day the day levels are the
 * levels of a fragment. */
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
for (const tf of ['1m', '5m', '15m', '1h', '4h']) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  await page.addInitScript((t) => {
    try {
      const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
      const set = (p, v) => { const a = p.split('.'); let o = s; for (const k of a.slice(0, -1)) o = (o[k] = o[k] || {}); o[a[a.length - 1]] = v; };
      set('markers.show', true);
      localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
      localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: t, tick: 10, followNow: true }], active: 0 }));
    } catch { /* first load */ }
  }, tf);
  await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(10000);
  const r = await page.evaluate(() => {
    const d = window.__mrkDiag;
    const s = window.__connDiag ? window.__connDiag() : null;
    return { levels: d ? d.levels : null, conn: s };
  });
  const first = await page.evaluate(() => {
    /* the legend prints the first loaded bar's date only indirectly; ask the app's own state */
    return window.__barsSpan || null;
  });
  const day = (r.levels || '').split(',').filter((x) => /^d(open|high|low)=/.test(x)).join(' ');
  console.log(`${tf.padEnd(4)} ${day}${first ? '  span ' + first : ''}`);
  await page.close();
}
await browser.close();
