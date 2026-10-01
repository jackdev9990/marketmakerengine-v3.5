/* 21z.54: Exo-parity checks on prod - (1) the price axis spells the venue tick's decimals
   (84,600.0 style), (2) Delta Cluster rows print the PAIR: dominant volume centred, the other
   side a gap right of it on the same baseline. Hooks fillText before boot and reads the calls. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

await page.addInitScript(() => {
  const ops = { texts: [] };
  window.__ops54 = ops;
  const ft = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...r) {
    ops.texts.push({ t: String(t), x, y });
    return ft.apply(this, [t, x, y, ...r]);
  };
});

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);

const r = await page.evaluate(() => {
  const c = document.querySelector('#chart');
  const cw = c ? c.clientWidth : 1600;
  const texts = window.__ops54.texts;
  /* axis decimals: grouped whole part + a decimal, sitting in the axis column */
  const axis = texts.filter((o) => /^\d{1,3}(,\d{3})*\.\d$/.test(o.t) && o.x > cw * 0.9);
  /* the delta pair: two COMPACT VOLUME texts ("221.4k" / "7.6k" - short()'s own format) on one
     baseline (within 2px), the second starting a small gap right of the first's centre. Legend
     OHLC values are full grouped numbers and the axis tags sit past cw*0.95 - neither matches. */
  const num = texts.filter((o) => /^[+-]?\d+(\.\d+)?[kM]$/.test(o.t) && o.x < cw * 0.95);
  const byY = new Map();
  for (const o of num) {
    const k = Math.round(o.y / 2);
    if (!byY.has(k)) byY.set(k, []);
    byY.get(k).push(o);
  }
  const pairs = [];
  for (const [, row] of byY) {
    row.sort((a, b) => a.x - b.x);
    for (let i = 0; i + 1 < row.length; i++) {
      const a = row[i], b = row[i + 1];
      const gap = b.x - (a.x + a.t.length * 3.2);
      if (gap >= 3 && gap <= 40) pairs.push({ a: a.t, b: b.t, x: a.x, y: a.y });
    }
  }
  /* dedupe identical pairs across frames */
  const seen = new Set();
  const uniq = pairs.filter((p) => { const k = `${p.a}|${p.b}|${Math.round(p.x / 4)}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return { axisSamples: axis.slice(0, 5).map((o) => o.t), axisCount: axis.length, pairs: uniq.slice(0, 8), pairCount: uniq.length };
});

await page.screenshot({ path: join(P, 'r21z54-delta.png') });
let bad = 0;
const ok = (m) => console.log('  ok  ' + m);
const no = (m, d) => { bad++; console.log('  FAIL ' + m + ' - ' + d); };
if (r.axisCount > 0) ok(`the price axis spells decimals (${r.axisCount} labels, e.g. ${r.axisSamples.join(' ')})`);
else no('the price axis spells decimals', 'no grouped-decimal label found in the axis column');
if (r.pairCount >= 3) ok(`delta cluster rows print the pair (${r.pairCount} rows, e.g. ${JSON.stringify(r.pairs.slice(0, 3))})`);
else no('delta cluster rows print the pair', `got ${r.pairCount}: ${JSON.stringify(r.pairs)}`);
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
if (bad || errs.length) process.exit(1);
