/* 21z.56: the OI verdict chip is gone and the pane titles sit beside the gear - prod probe.
   Seeds OI + CVD panes, hooks fillText, asserts: (1) no LONGS/SHORTS verdict word anywhere,
   (2) the pane titles start beside the gear (x < 60), not a name-width right of it. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

await page.addInitScript(() => {
  const K = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(K) || '{}');
  const setp = (p, v) => { const ks = p.split('.'); let c = s; for (let i = 0; i < ks.length - 1; i++) c = c[ks[i]] = c[ks[i]] || {}; c[ks[ks.length - 1]] = v; };
  for (const p of ['oi.show', 'dbars.show']) setp(p, true);
  setp('dbars.mode', 'CVD');
  /* pane visibility on boot is owned by the tab record's `shown` map, keyed by cfg PATH */
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m',
      name: '', tpoMode: false, liqMode: false, followNow: true, tick: 8,
      shown: {
        'fpbs.show': false, 'tape.show': false, 'dbars.show': true, 'vol.show': true,
        'tc.show': false, 'domWin.show': false, 'dbook.show': false, 'oi.show': true,
        'nl.show': false, 'ns.show': false, 'vwap.show': false, 'va.showImbalanceBoxes': false,
      } }],
    active: 0,
  }));
  localStorage.setItem(K, JSON.stringify(s));
  const ops = { texts: [] };
  window.__ops56 = ops;
  const ft = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...r) {
    ops.texts.push({ t: String(t), x, y });
    return ft.apply(this, [t, x, y, ...r]);
  };
});

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
/* pane visibility on boot is owned by the tab record, not settings - drive the Indicators menu */
await page.click('#indicatorsBtn');
await page.waitForTimeout(900);
const rowOi = page.locator('.im-row', { hasText: 'Open Interest' }).first();
if (await rowOi.count()) await rowOi.click(); else console.log('  ..  no OI row found');
await page.waitForTimeout(400);
const rowDb = page.locator('.im-row', { hasText: 'Delta Bars' }).first();
if (await rowDb.count()) await rowDb.click(); else console.log('  ..  no DBars row found');
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.waitForTimeout(3000);

const r = await page.evaluate(() => {
  const texts = window.__ops56.texts;
  const verdicts = texts.filter((o) => /LONGS (IN|OUT)|SHORTS (IN|OUT)/.test(o.t));
  const title = (t) => {
    const hits = texts.filter((o) => o.t === t);
    return hits.length ? { x: Math.min(...hits.map((o) => o.x)), n: hits.length } : null;
  };
  return {
    verdictSample: verdicts.slice(0, 4).map((o) => `${o.t}@${Math.round(o.x)}`),
    verdictCount: verdicts.length,
    oi: title('Open Interest'),
    cvd: title('CVD'),
  };
});

await page.screenshot({ path: join(P, 'r21z56-panes.png') });
let bad = 0;
const ok = (m) => console.log('  ok  ' + m);
const no = (m, d) => { bad++; console.log('  FAIL ' + m + ' - ' + d); };
if (r.verdictCount === 0) ok('the verdict chip is gone - no LONGS/SHORTS word anywhere');
else no('the verdict chip is gone', `${r.verdictCount} hits: ${r.verdictSample.join(', ')}`);
if (r.oi && r.oi.x < 60) ok(`"Open Interest" sits beside the gear (x=${Math.round(r.oi.x)})`);
else no('"Open Interest" beside the gear', r.oi ? `x=${Math.round(r.oi.x)}` : 'title not drawn');
if (r.cvd && r.cvd.x < 60) ok(`"CVD" sits beside the gear (x=${Math.round(r.cvd.x)})`);
else no('"CVD" beside the gear', r.cvd ? `x=${Math.round(r.cvd.x)}` : 'title not drawn');
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
if (bad || errs.length) process.exit(1);
