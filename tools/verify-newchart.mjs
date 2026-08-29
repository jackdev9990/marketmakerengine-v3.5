/* A NEW CHART OPENS ON ITS OWN DEFAULTS, not on the last one's dress.
 *
 * Every indicator used to be one flag in a settings tree the whole panel shares, so a chart was
 * a view onto whatever the previous chart had been set to. The owner's report, twice: open BTCUSD
 * with open interest, CVD and the liquidation heatmap on, open a second chart, and it arrives
 * wearing all three - "it should be default settings in that one" - and again, "it's falling on
 * one hour and a hundred and fifty tick and the liquidation heat map is on for some reason.
 * Couldn't be on when I launch a new chart."
 *
 * So this seeds exactly that state - a tab dressed up, and the panel's shared settings dressed up
 * with it - then opens a NEW tab through the app's own door and asks what it is wearing.
 *
 *   node tools/verify-newchart.mjs [origin]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ORIGIN = process.argv[2] ?? 'https://liquiditycharts.xyz';
/* What a new chart must be wearing, in the owner's words: 15m, tick x8 against the instrument's
   own step, CPL and CPR on, volume under it - and nothing he did not ask for. */
const WANT_ON = ['cpl.show', 'cprSettings.show', 'vol.show'];
const WANT_OFF = ['oi.show', 'liqmap.show', 'liq.show', 'fpbs.show', 'rsi.show'];

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
    for (const sub of readdirSync(join(root, d))) {
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return null;
}

let failed = 0;
const check = (name, cond, detail) => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  - ${detail}` : ''}`);
  if (!cond) failed++;
};

const browser = await chromium.launch({ executablePath: findChromium() ?? undefined });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(`${ORIGIN}/chart.html`, { waitUntil: 'domcontentloaded' });
/* THE DRESSED-UP CHART he was looking at when he opened the next one. */
await page.evaluate(() => {
  const K = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(K) || '{}');
  for (const [group, field] of [['oi', 'show'], ['liqmap', 'show'], ['liq', 'show'], ['fpbs', 'show']]) {
    s[group] = { ...(s[group] || {}), [field]: true };
  }
  s.chart = { ...(s.chart || {}), timeframe: '1h', tickSize: 150 };
  localStorage.setItem(K, JSON.stringify(s));
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{
      venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '1h', tick: 150, name: '',
      shown: { 'oi.show': true, 'liqmap.show': true, 'liq.show': true, 'fpbs.show': true },
    }],
    active: 0,
  }));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);

const dressed = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return { oi: s?.oi?.show, liqmap: s?.liqmap?.show, tf: s?.chart?.timeframe };
});
check('the first chart is wearing what it was given', dressed.oi === true && dressed.liqmap === true,
  JSON.stringify(dressed));

/* The strip's own "+", which is the door he uses. It opens a BLANK tab - the reference flow -
   and the tab becomes a chart only once an instrument is chosen, so the check has to follow all
   the way through rather than reading the settings while the chooser is still up. */
await page.evaluate(() => document.querySelector('.tab-add')?.click());
await page.waitForTimeout(2500);
const chooser = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button, .nt-tile, .newtab-view')]
    .find((b) => /chart/i.test(b.textContent || '') && b.offsetParent);
  if (btn) { btn.click(); return btn.textContent.trim().slice(0, 30); }
  return null;
});
await page.waitForSelector('.ip-root', { timeout: 20000 });
await page.waitForTimeout(2000);
await page.evaluate(() => document.querySelector('.ip-row')?.click());
await page.waitForTimeout(7000);
console.log('  (new tab opened through', chooser ? `"${chooser}"` : 'the picker', 'and an instrument picked)');

const fresh = await page.evaluate((paths) => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  const at = (p) => p.split('.').reduce((o, k) => (o == null ? o : o[k]), s);
  const out = { tf: s?.chart?.timeframe, tick: s?.chart?.tickSize };
  for (const p of paths) out[p] = at(p) === true;
  return out;
}, [...paths()]);
function paths() { return [...WANT_ON, ...WANT_OFF]; }

console.log('\na new chart wears the defaults');
check('15m timeframe', fresh.tf === '15m', `got ${fresh.tf}`);
for (const p of WANT_ON) check(`${p} on`, fresh[p] === true, `got ${fresh[p]}`);
for (const p of WANT_OFF) check(`${p} off`, fresh[p] === false, `got ${fresh[p]}`);

await browser.close();
if (errors.length) console.log('page errors:', errors.slice(0, 4).join(' | '));
console.log(failed ? `\n${failed} check(s) failed` : '\na new chart opens on its own defaults');
process.exit(failed ? 1 : 0);
