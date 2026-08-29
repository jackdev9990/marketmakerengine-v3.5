/* What a fresh install actually gets: which marker periods and levels are on. */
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
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const out = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  const LV = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
  const rows = [];
  let lines = 0;
  for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
    const o = s[g] || {};
    const on = LV.filter((k) => o[k]);
    if (o.enable) lines += on.length;
    rows.push(`${g.padEnd(13)} enable=${String(!!o.enable).padEnd(5)} extendLeft=${String(!!o.extendLeft).padEnd(5)} ${on.join(',')}`);
  }
  return { show: s.markers && s.markers.show, rows, lines };
});
console.log('markers.show =', out.show);
console.log(out.rows.join('\n'));
console.log('lines drawn when the master switch is on:', out.lines);
await browser.close();
