/* Do the marker levels agree with the day the server serves - and do they roll at UTC midnight?
 *
 * Compares the chart's own d* and pd* levels against /api/bars tf=1440 for today and yesterday.
 * The chart may be AHEAD (it carries prints the archive has not folded yet), so today's high may
 * exceed the served high and today's low may undercut it; yesterday is closed and must match. */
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
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const today = day(0);
const yest = day(-1);

const r = await (await fetch(`${BASE}/api/bars?${new URLSearchParams({
  symbol: 'BTCUSD', venue: 'bybit', tf: '1440', tick: '1', from: yest, to: today })}`)).json();
const served = {};
for (const b of r.bars || []) served[new Date(b.timeStart).toISOString().slice(0, 10)] = b;

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
await page.addInitScript(() => {
  try {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (p, v) => { const a = p.split('.'); let o = s; for (const k of a.slice(0, -1)) o = (o[k] = o[k] || {}); o[a[a.length - 1]] = v; };
    set('markers.show', true);
    for (const g of ['mrkDay', 'mrkPrevDay']) for (const k of ['open', 'high', 'low', 'close']) set(`${g}.${k}`, true);
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m', tick: 10, followNow: true }], active: 0 }));
  } catch { /* first load */ }
});
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
const diag = await page.evaluate(() => window.__mrkDiag || null);
await browser.close();

if (!diag) { console.log('no __mrkDiag - is this build deployed?'); process.exit(1); }
const lv = Object.fromEntries(diag.levels.split(',').map((s) => s.split('=')).map(([k, v]) => [k, Number(v)]));

let bad = 0;
const near = (a, b, tol = 0.6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const say = (ok, what, detail) => { if (!ok) bad++; console.log(`${ok ? '  ok  ' : ' FAIL '}${what}${detail ? `\n        ${detail}` : ''}`); };

console.log(`UTC ${new Date().toISOString().slice(0, 16)}   today ${today}  yesterday ${yest}`);
const t = served[today];
const y = served[yest];
if (t) {
  say(near(lv.dopen, t.open), 'dOpen is the open of the current UTC day', `chart ${lv.dopen} vs served ${t.open}`);
  say(lv.dhigh >= t.high - 0.6, 'dHigh is at least the served day high', `chart ${lv.dhigh} vs served ${t.high}`);
  say(lv.dlow <= t.low + 0.6, 'dLow is at most the served day low', `chart ${lv.dlow} vs served ${t.low}`);
} else console.log('  --  the server has no bar for today yet');
if (y) {
  say(near(lv.pdopen, y.open), 'pdOpen is yesterday, closed and exact', `chart ${lv.pdopen} vs served ${y.open}`);
  say(near(lv.pdhigh, y.high), 'pdHigh is yesterday, closed and exact', `chart ${lv.pdhigh} vs served ${y.high}`);
  say(near(lv.pdlow, y.low), 'pdLow is yesterday, closed and exact', `chart ${lv.pdlow} vs served ${y.low}`);
} else console.log('  --  the server has no bar for yesterday');
console.log(bad ? `\n${bad} disagreement(s)` : '\nthe chart and the archive agree');
process.exitCode = bad ? 1 : 0;
