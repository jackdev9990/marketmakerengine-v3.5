/* 21z.65: the new-tab chooser goes one-line (owner: "it says chart and then a description
   under - candles, footprint, clusters. TPO flow, the chart in market profile dress. If you
   could remove those underlines or descriptions") + the close confirm (owner: "when I click
   the close icon on, for example, BTC/USD chart, and I did some settings changes, then it
   should do a warning pop-up in the middle of the screen... on new tab they shouldn't be one
   of those warnings"). Drives prod:
     1. + opens the chooser: nine rows, ZERO .newtab-msub descriptions
     2. closing the FRESH chooser tab asks nothing (no window)
     3. closing the REAL chart tab asks: centred window, "Close ...?", Cancel/Close
     4. Cancel keeps the tab; Close closes it back to the chooser
   Run: node tools/_shot64-newtab.mjs [before|after] */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'after';
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
let bad = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) bad = 1; };
const winBox = () => page.evaluate(() => { const w = document.querySelector('.win'); if (!w) return null; const r = w.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), title: (w.textContent || '').slice(0, 60) }; });

/* ---- boot on a REAL chart tab ---- */
await page.addInitScript(() => localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
  tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m', name: '', tpoMode: false, liqMode: false, followNow: true, tick: 8, shown: {} }],
  active: 0,
})));
await page.goto('https://app.liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3500);
console.log('REL:', await page.evaluate(() => window.__REL));

/* 1. + opens the chooser on a fresh tab: one line per row */
await page.click('.tab-add');
await page.waitForSelector('.newtab-mrow', { timeout: 8000 });
await page.waitForTimeout(300);
const ch = await page.evaluate(() => ({
  rows: document.querySelectorAll('.newtab-mrow').length,
  subs: document.querySelectorAll('.newtab-msub').length,
  texts: document.querySelectorAll('.newtab-mtext').length,
}));
console.log('CHOOSER:', JSON.stringify(ch));
ok('1a. nine chooser rows', ch.rows === 9);
ok('1b. zero description lines', ch.subs === 0 && ch.texts === 0);
/* __PART2__ */
/* 2. closing the FRESH chooser tab asks nothing */
await page.click('.tab.on .tab-x');
await page.waitForTimeout(500);
ok('2. the fresh chooser tab closes with no confirm', (await winBox()) === null);

/* 3. closing the REAL chart tab asks, centred */
const tabCount = await page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.tabs.v2')).tabs.length);
ok('2b. the real chart tab survived the fresh close', tabCount === 1);
await page.click('.tab.on .tab-x');
await page.waitForSelector('.win', { timeout: 8000 });
const wb = await winBox();
console.log('CONFIRM WIN:', JSON.stringify(wb));
ok('3a. the close confirm opens on a real chart', !!wb && /Close /.test(wb.title));
ok('3b. it sits mid-screen', !!wb && Math.abs(wb.x - Math.round((1680 - wb.w) / 2)) <= 10);

/* 4. Cancel keeps the tab */
await page.click('.win .set-foot .btn.ghost');
await page.waitForTimeout(400);
const kept = await page.evaluate(() => { const v = JSON.parse(localStorage.getItem('orderflow.tabs.v2')); return { n: v.tabs.length, fresh: !!v.tabs[0].fresh }; });
ok('4. Cancel keeps the chart tab', !kept.fresh && kept.n === 1 && (await winBox()) === null);

/* 5. Close takes it back to the chooser */
await page.click('.tab.on .tab-x');
await page.waitForSelector('.win', { timeout: 8000 });
await page.click('.win .set-foot .btn.primary');
await page.waitForTimeout(600);
const gone = await page.evaluate(() => { const v = JSON.parse(localStorage.getItem('orderflow.tabs.v2')); return { fresh: !!v.tabs[0].fresh, n: v.tabs.length }; });
ok('5. Close returns the strip to the fresh chooser tab', gone.fresh && gone.n === 1 && (await winBox()) === null);

await page.screenshot({ path: join(P, `r21z65-nt-${tag}.png`), clip: { x: 0, y: 0, width: 760, height: 620 } });
writeFileSync(join(P, `r21z65-nt-${tag}.json`), JSON.stringify({ tag, bad, errs }, null, 1));
console.log('errors:', errs.length);
await browser.close();
process.exitCode = bad;
console.log('done', tag);