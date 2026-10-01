/* 21z.52: hline/hray must be the PLAIN line - full span, flat ends, no price chip unless a
   drawing asks (priceLabel: true). Hooks the canvas before boot and reads the draw calls:
   magenta seeded hline + hray + one priceLabel:true hline, then asserts on the recorded ops. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

await page.addInitScript(() => {
  const ops = { runs: [], boxes: [] };
  window.__ops51 = ops;
  let cur = null;
  const proto = CanvasRenderingContext2D.prototype;
  const moveTo = proto.moveTo;
  const lineTo = proto.lineTo;
  const beginPath = proto.beginPath;
  const stroke = proto.stroke;
  proto.beginPath = function (...a) { cur = []; ops.runs.push({ style: this.strokeStyle, pts: (cur = []) }); return beginPath.apply(this, a); };
  proto.moveTo = function (x, y) { if (cur) cur.push([x, y]); return moveTo.apply(this, [x, y]); };
  proto.lineTo = function (x, y) { if (cur) cur.push([x, y]); return lineTo.apply(this, [x, y]); };
  proto.roundRect = function (x, y, w, h, ...r) { ops.boxes.push({ x, y, w, h, fill: this.fillStyle }); return proto.rect ? this.rect(x, y, w, h) : undefined; };
  // record fillStyle at box time: pill sets fillStyle BEFORE beginPath, so piggyback on rect
  const rect = proto.rect;
  proto.rect = function (x, y, w, h) { ops.boxes.push({ x, y, w, h, fill: this.fillStyle }); return rect.apply(this, [x, y, w, h]); };
  void stroke;
});

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.evaluate(() => {
  const now = Date.now(), M = 60_000;
  const mk = (id, type, mins, price, extra = {}) => ({
    id, type, color: '#ff00ff', points: [{ t: now - mins * M, price }], ...extra,
  });
  const ds = [
    mk('probeH', 'hline', 40, 84520),
    mk('probeR', 'hray', 30, 84500),
    mk('probeHL', 'hline', 25, 84480, { priceLabel: true }),
  ];
  localStorage.setItem('orderflow.drawings.bybit:BTCUSD', JSON.stringify(ds));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);

const r = await page.evaluate(() => {
  const c = document.querySelector('#chart');
  const cw = c ? c.clientWidth : 0;
  const raw = window.__ops51.runs
    .filter((rn) => /#ff00ff/i.test(String(rn.style)))
    .map((rn) => {
      let max = -1, min = Infinity, flatY = null, ok = true;
      for (const [x, y] of rn.pts) {
        if (flatY === null) flatY = y;
        else if (Math.abs(y - flatY) > 0.5) ok = false;
        if (x > max) max = x;
        if (x < min) min = x;
      }
      return { max, min, y: flatY, horizontal: ok, span: max - min };
    })
    .filter((rn) => rn.horizontal && rn.span > cw * 0.3);
  /* ops accumulate across frames - one entry per distinct line */
  const seen = new Set();
  const runs = [];
  for (const rn of raw) {
    const k = `${Math.round(rn.y)}|${Math.round(rn.max)}`;
    if (!seen.has(k)) { seen.add(k); runs.push(rn); }
  }
  const bseen = new Set();
  const boxes = [];
  for (const b of window.__ops51.boxes) {
    if (!/#ff00ff/i.test(String(b.fill)) || b.w >= cw * 0.3) continue;
    const k = `${Math.round(b.x)}|${Math.round(b.y)}|${Math.round(b.w)}`;
    if (!bseen.has(k)) { bseen.add(k); boxes.push(b); }
  }
  return { cw, runs, boxes };
});

await page.screenshot({ path: join(P, 'r21z52-hline.png') });

let bad = 0;
const ok = (m) => console.log('  ok  ' + m);
const no = (m, d) => { bad++; console.log('  FAIL ' + m + ' - ' + d); };
if (r.runs.length >= 3) ok(`${r.runs.length} magenta full-span horizontal lines (hline + hray + labelled)`);
else no('three magenta full-span lines', `got ${r.runs.length}`);
for (const rn of r.runs) {
  if (rn.max >= r.cw * 0.85) ok(`line at y=${Math.round(rn.y)} reaches the right edge (${Math.round(rn.max)}/${r.cw})`);
  else no('line reaches the right edge', `y=${Math.round(rn.y)} stops at ${Math.round(rn.max)}/${r.cw}`);
}
/* sub-pixel redraws put the same visual line 1-2px apart and the same pill in two records -
   bucket both by 8px before matching, then the counts are drawings, not frames */
const bucket = (y) => Math.round(y / 8);
const lineBuckets = [...new Set(r.runs.map((rn) => bucket(rn.y)))];
const chipBuckets = [...new Set(r.boxes.map((b) => bucket(b.y + b.h / 2)))];
const labelledBuckets = chipBuckets.filter((cb) => lineBuckets.includes(cb));
if (lineBuckets.length >= 3) ok(`${lineBuckets.length} distinct levels drawn`);
else no('three distinct levels', `got ${lineBuckets.length}`);
if (labelledBuckets.length === 1) ok('exactly one price chip - the priceLabel:true drawing');
else no('exactly one price chip', `got ${labelledBuckets.length} (boxes: ${JSON.stringify(r.boxes)})`);
if (lineBuckets.length - labelledBuckets.length === lineBuckets.length - 1 && labelledBuckets.length === 1) {
  ok(`${lineBuckets.length - 1} of ${lineBuckets.length} levels are plain - no chip`);
} else no('the unlabelled levels are plain', `${lineBuckets.length - labelledBuckets.length} carry a chip`);

console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
if (bad || errs.length) process.exit(1);
