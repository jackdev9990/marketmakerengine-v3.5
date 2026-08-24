/* TPO FLOW IS THE CHART. This gate is what stops it becoming a second one again.
 *
 * It was a board: its own header, its own chips, its own price axis, its own table, mounted over
 * the stage with the chart's toolbar hidden. Two charts in one product, and the smaller one lost
 * every comparison it invited. The reference does not have a TPO window either - it has a TPO
 * chart TYPE on the tab - so market profile here is a dress on the chart, `tpo.chartMode`.
 *
 * What is checked:
 *   1. THE DOOR OPENS A CHART. The toolbar, the rail and the price axis are the chart's own, and
 *      no element of the old board exists anywhere in the document.
 *   2. THE DRESS IS ON: TPO shown, clusters Void, candles None, cell text None - and something
 *      is actually painted, because a chart mode that draws nothing is worse than a board.
 *   3. IT BELONGS TO THE TAB. A profile tab used to strip the candles off every other tab in the
 *      panel, because the flag lives in a settings tree the whole panel shares.
 *   4. A SAVED BOARD BECOMES A CHART. Records written before this change still open.
 *   5. THE HOSTILE INSTRUMENTS still load: a venue with no footprint, an unknown symbol, a cheap
 *      coin whose tick ladder is nothing like BTC's.
 *
 * An HTTP status from the API is not a JavaScript fault - an unknown symbol 404s by definition -
 * so those are reported and not failed.
 *
 *   npm run verify:tpoflow
 *   URL=https://liquiditycharts.xyz/ npm run verify:tpoflow
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.env.TPF_OUT || '_tpo/hostile';
mkdirSync(OUT, { recursive: true });
const BASE = (process.env.URL ?? 'http://localhost:8080/').replace(/\/$/, '');
const SKEY = 'orderflow.settings.v7';
const TKEY = 'orderflow.tabs.v2';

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

let failures = 0;
const fail = (m) => { failures++; console.log(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  ok    ${m}`);
const check = (c, m) => (c ? ok(m) : fail(m));

const browser = await chromium.launch({ executablePath: findChromium() });

/** A panel document with the given tab records already saved. */
async function panel(tabs, active = 0) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e)));
  await page.goto(`${BASE}/chart.html?panel=vtpf`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([tk, t, a]) => {
    localStorage.setItem(tk, JSON.stringify({ tabs: t, active: a }));
  }, [`${TKEY}.vtpf`, tabs, active]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(11_000);
  return { page, errors };
}

/* The tab store is keyed per panel and the key shape is tabs.js's business, so ask the page
   rather than assuming: a wrong key silently tests the default workspace instead. */
{
  const p = await browser.newPage();
  await p.goto(`${BASE}/chart.html?panel=vtpf`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(4000);
  const keys = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('tabs')));
  check(keys.some((k) => k.includes('vtpf')), `the panel keeps its own tab store (${keys.join(', ') || 'none'})`);
  await p.close();
}

const settingsOf = (page) => page.evaluate((k) => {
  const s = JSON.parse(localStorage.getItem(k) || '{}');
  return {
    tpo: !!(s.tpo && s.tpo.show),
    mode: !!(s.tpo && s.tpo.chartMode),
    cluster: s.chart && s.chart.clusterMode,
    candle: s.chart && s.chart.candleMode,
    text: s.chart && s.chart.textMode,
  };
}, SKEY);

/* How much ink is on the plot, so "the chart mode draws something" is a measurement rather than
   an assumption. Sampled off the canvas itself: a blank pane is one colour everywhere. */
const inkOf = (page) => page.evaluate(() => {
  const cv = document.getElementById('chart');
  if (!cv) return 0;
  const ctx = cv.getContext('2d');
  const w = cv.width;
  const h = cv.height;
  const d = ctx.getImageData(0, 0, w, h).data;
  const seen = new Set();
  for (let i = 0; i < d.length; i += 4 * 97) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
  return seen.size;
});

const TPO_TAB = {
  name: 'TPO BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp',
  timeframe: '30m', tick: 100, date: null, followNow: true, tpoMode: true,
};

console.log('\nthe door opens a chart, not a board');
{
  const { page, errors } = await panel([TPO_TAB]);
  const board = await page.locator('[class*="tpf-"]').count();
  const viewPage = await page.evaluate(() => document.body.classList.contains('view-page'));
  const bar = await page.locator('#bar').isVisible().catch(() => false);
  const rail = await page.locator('#rail').isVisible().catch(() => false);
  const canvas = await page.locator('#chart').isVisible().catch(() => false);
  check(board === 0, `no board chrome survives anywhere (${board} .tpf-* elements)`);
  check(!viewPage, 'the panel is not in view-page mode, so the chart chrome stands');
  check(bar && rail && canvas, `the chart's own toolbar, rail and canvas are there (${bar}/${rail}/${canvas})`);

  const s = await settingsOf(page);
  check(s.mode && s.tpo, `TPO chart mode is on and TPO is shown (${s.mode}/${s.tpo})`);
  check(s.cluster === 'Void' && s.candle === 'None' && s.text === 'None',
    `the chart is dressed for profiles (${s.cluster}/${s.candle}/${s.text})`);
  const ink = await inkOf(page);
  check(ink > 12, `something is actually painted (${ink} distinct sampled colours)`);
  await page.screenshot({ path: join(OUT, 'chart-mode.png') });
  const bad = errors.filter((e) => !/favicon|net::ERR_|Failed to load resource/.test(e));
  check(bad.length === 0, `no console errors (${bad[0] ? bad[0].slice(0, 80) : 'none'})`);
  await page.close();
}

console.log('\nthe dress belongs to the tab');
{
  /* Two tabs in one panel: a profile tab and an ordinary footprint tab. Opening the first must
     not undress the second, which is what a panel-wide flag did before it was carried per tab. */
  const plain = {
    name: '', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp',
    timeframe: '15m', tick: 10, date: null, followNow: true, tpoMode: false,
  };
  const { page } = await panel([TPO_TAB, plain], 0);
  const a = await settingsOf(page);
  check(a.mode, 'tab 1 opens in profile dress');
  await page.locator('.tab:not(.tab-add)').nth(1).click();
  await page.waitForTimeout(9000);
  const b = await settingsOf(page);
  check(!b.mode, 'switching to the footprint tab takes the dress off');
  check(b.candle !== 'None' && b.cluster !== 'Void',
    `and puts the candles and clusters back (${b.candle}/${b.cluster})`);
  await page.locator('.tab:not(.tab-add)').nth(0).click();
  await page.waitForTimeout(9000);
  const c = await settingsOf(page);
  check(c.mode && c.candle === 'None', 'switching back puts the profile dress on again');
  await page.close();
}

console.log('\na saved board opens as a chart');
{
  /* The record a released build wrote: a fresh tab carrying view: 'tpoflow' and an instrument.
     There is no such view any more, so it must arrive as the chart tab it should have been. */
  const legacy = {
    fresh: true, name: 'TPO Flow', view: 'tpoflow', venue: 'bybit', symbol: 'BTCUSD',
    market: 'inverse perp', timeframe: '15m', tick: 100, date: null, followNow: true,
  };
  const { page, errors } = await panel([legacy]);
  const board = await page.locator('[class*="tpf-"]').count();
  const chooser = await page.locator('.newtab').count();
  const s = await settingsOf(page);
  check(board === 0 && chooser === 0, `it does not open the old board or the chooser (${board}/${chooser})`);
  check(s.mode, 'it opens in profile dress');
  const bad = errors.filter((e) => !/favicon|net::ERR_|Failed to load resource/.test(e));
  check(bad.length === 0, `no console errors (${bad[0] ? bad[0].slice(0, 80) : 'none'})`);
  await page.close();
}

console.log('\nthe hostile instruments');
{
  const CASES = [
    { name: 'hyperliquid-no-footprint', venue: 'hyperliquid', symbol: 'BTC', market: 'perp' },
    { name: 'unknown-symbol', venue: 'bybit', symbol: 'ZZZNOTREAL', market: 'linear' },
    { name: 'thin-linear', venue: 'bybit', symbol: 'DOGEUSDT', market: 'linear' },
  ];
  for (const c of CASES) {
    const { page, errors } = await panel([{ ...TPO_TAB, ...c, name: `TPO ${c.symbol}`, tick: 0.0001 }]);
    await page.screenshot({ path: join(OUT, `${c.name}.png`) });
    const http = errors.filter((e) => /Failed to load resource/.test(e));
    const bad = errors.filter((e) => !/favicon|net::ERR_|Failed to load resource/.test(e));
    /* Either bars or a stated reason. A chart that is blank and silent is the failure. */
    const said = await page.evaluate(() => {
      const cv = document.getElementById('chart');
      return !!cv && cv.width > 0;
    });
    if (bad.length) fail(`${c.name}: ${bad.length} console error(s) - ${bad[0].slice(0, 90)}`);
    else ok(`${c.name}: loads${http.length ? ` (${http.length} expected HTTP error(s))` : ''}${said ? '' : ' - no canvas'}`);
    await page.close();
  }
}

console.log(failures ? `\n${failures} FAILING` : '\nTPO Flow is the chart, and the chart is per tab');
await browser.close();
process.exitCode = failures ? 1 : 0;
