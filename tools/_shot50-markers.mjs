/* 21z.50 pre-fix probe: prove on PROD that panning back in time DRAGS the auto-marker
   dashes and their name plates rightward (the 20x history peel, markers.js overshoot>0
   branch: s.x0 = s.x0 + overshoot, plates "ride the retracting tip"). Metric: per canvas
   row, the span [x0,x1] of dense straight ink - a dashed level line plus its plate. The
   owner's bug: x0 grows by ~the pan distance; the wanted behaviour: x0 stays put. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

const spans = () => page.evaluate(() => {
  const c = document.querySelector('canvas');
  const g = c.getContext('2d');
  const { width: W, height: H } = c;
  const img = g.getImageData(0, 0, W, H).data;
  const bgR = img[0], bgG = img[1], bgB = img[2];
  const ink = (i) => Math.abs(img[i] - bgR) + Math.abs(img[i + 1] - bgG) + Math.abs(img[i + 2] - bgB) > 90;
  const RIGHT = W - 140;              /* keep the price axis and its chips out */
  const rows = [];
  for (let y = 0; y < H; y++) {
    const xs = [];
    for (let x = 0; x < RIGHT; x++) if (ink((y * W + x) * 4)) xs.push(x);
    if (xs.length < 60) continue;
    const x0 = xs[0], x1 = xs[xs.length - 1];
    if (x1 - x0 < 300) continue;
    /* density inside the span: dashes+plate pack it, waves and text do not */
    let dense = 0;
    for (const x of xs) if (x >= x0 && x <= x1) dense++;
    if (dense / (x1 - x0) < 0.30) continue;
    rows.push({ y, x0, x1, n: xs.length });
  }
  /* collapse adjacent rows (a 2px line spans 2-3 rows): keep the median x0 per band */
  const bands = [];
  for (const r of rows) {
    const b = bands.find((q) => Math.abs(q.y - r.y) <= 3);
    if (b) { b.rows.push(r); b.y = (b.rows[0].y + r.y) / 2; }
    else bands.push({ y: r.y, rows: [r] });
  }
  return bands.map((b) => {
    const x0s = b.rows.map((r) => r.x0).sort((a, z) => a - z);
    const x1s = b.rows.map((r) => r.x1).sort((a, z) => a - z);
    return { y: Math.round(b.y), x0: x0s[x0s.length >> 1], x1: x1s[x1s.length >> 1] };
  });
});

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
console.log('REL:', await page.evaluate(() => window.__REL));

/* zoom OUT until the period levels (dHi/dPOC/...) and their plates are in view.
   Nav buttons carry no id - class .navbtn, tooltip in the title attribute. */
const navBtn = async (re) => {
  const byTitle = page.locator(`button.navbtn[title*="${re}"]`);
  if (await byTitle.count()) return byTitle.first();
  return page.locator('button.navbtn').first();
};
const zo = await navBtn('Zoom out');
for (let i = 0; i < 9; i++) { await zo.click({ timeout: 5000 }); await page.waitForTimeout(250); }
await page.waitForTimeout(1500);

const cv = await page.locator('#chart').boundingBox();

const shot = async (name) => {
  await page.mouse.move(cv.x + 8, cv.y + 8);   /* park the crosshair away from the plot */
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${P}${name}.png`, clip: { x: cv.x, y: cv.y, width: cv.width, height: cv.height } });
};
await shot('live-before');
const before = await spans();
console.log('BEFORE pan:', JSON.stringify(before));

/* scroll BACK in time with the nav button - deterministic, no drag heuristics */
const sLeft = await navBtn('Scroll back');
for (let i = 0; i < 4; i++) { await sLeft.click({ timeout: 5000 }); await page.waitForTimeout(200); }
await page.waitForTimeout(1200);
await shot('live-after');
const after = await spans();
console.log('AFTER  pan:', JSON.stringify(after));

/* match bands by y and report the slide */
for (const a of after) {
  const b = before.reduce((q, r) => (Math.abs(q.y - a.y) < Math.abs(r.y - a.y) ? q : r), before[0]);
  if (b && Math.abs(b.y - a.y) < 8) console.log(`band y=${b.y} -> ${a.y}  x0 ${b.x0} -> ${a.x0} (dx0=${a.x0 - b.x0})  x1 ${b.x1} -> ${a.x1} (dx1=${a.x1 - b.x1})`);
}
console.log('pageerrors:', errs.length ? errs : 'none');
await browser.close();
