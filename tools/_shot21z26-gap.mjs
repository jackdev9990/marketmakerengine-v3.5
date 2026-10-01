/* 21z.26: the automarker dashes stop a 12px stand-off short of the newest candle. Opens PROD
   (post-deploy), hooks the canvas to dump long horizontal dashed runs by dash pattern, and
   screenshots the full pane. usage: node tools/_shot21z26-gap.mjs [tag] [base] */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'after';
const BASE = process.argv[3] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 950 } });
await ctx.addInitScript(() => {
  const P = CanvasRenderingContext2D.prototype;
  const rec = []; window.__runs = rec;
  let dash = []; let pen = null;
  const oDash = P.setLineDash; P.setLineDash = function (d) { dash = d || []; return oDash.call(this, d); };
  const oMove = P.moveTo; P.moveTo = function (x, y) { pen = [x, y]; return oMove.call(this, x, y); };
  const oLine = P.lineTo; P.lineTo = function (x, y) {
    if (pen && Math.abs(pen[1] - y) < 0.01 && Math.abs(pen[0] - x) > 4 && dash.length) {
      rec.push({ p: dash.join(','), y: +y.toFixed(1), x0: +Math.min(pen[0], x).toFixed(1), x1: +Math.max(pen[0], x).toFixed(1) });
    }
    pen = [x, y]; return oLine.call(this, x, y);
  };
  setInterval(() => { if (rec.length > 4000) rec.splice(0, rec.length - 2000); }, 1000);
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
await page.screenshot({ path: join(P, `r21z26-gap-${tag}.png`) });
const runs = await page.evaluate(() => {
  const by = new Map();
  for (const r of window.__runs ?? []) {
    if (r.x1 - r.x0 < 100) continue;
    const k = `${r.p}@${Math.round(r.y / 8) * 8}`;
    const v = by.get(k) || { p: r.p, y: r.y, x0: 1e9, x1: -1e9, n: 0 };
    v.x0 = Math.min(v.x0, r.x0); v.x1 = Math.max(v.x1, r.x1); v.n++;
    by.set(k, v);
  }
  return [...by.values()].sort((a, b) => b.x1 - a.x1).slice(0, 14);
});
for (const r of runs) console.log(`pattern [${r.p}]  y=${r.y}  x ${r.x0} .. ${r.x1}  (${r.n} segs)`);
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
