/* 21z.49: prove on PROD that (1) the soft pair is what renders - candles, volume - and no
   old #22c55e/#ef4444 pixels remain, (2) the FPBS strip prints SHORT numbers by default, (3) no
   "Clusters hidden" note appears at any zoom, (4) no page errors. Pixel buckets are disjoint by
   channel (old/new green split by RED, old/new red split by GREEN) and tolerate the 0.7-0.8
   alpha blends the histogram panes paint with. */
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
const counts = () => page.evaluate(() => {
  const c = document.querySelector('canvas');
  const g = c.getContext('2d');
  const { width: W, height: H } = c;
  const img = g.getImageData(0, 0, W, H).data;
  const hit = (r, gr, b, w) => r >= w[0] && r <= w[1] && gr >= w[2] && gr <= w[3] && b >= w[4] && b <= w[5];
  const NEWG = [58, 105, 140, 215, 100, 160];   /* #4fc08d and its blends */
  const NEWR = [170, 245, 95, 155, 90, 145];    /* #e2857f and its blends */
  const OLDG = [15, 50, 180, 215, 78, 110];     /* #22c55e */
  const OLDR = [225, 255, 50, 90, 50, 90];      /* #ef4444 */
  let ng = 0, nr = 0, og = 0, or_ = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const r = img[i], gr = img[i + 1], b = img[i + 2];
      if (hit(r, gr, b, NEWG)) ng++;
      else if (hit(r, gr, b, NEWR)) nr++;
      else if (hit(r, gr, b, OLDG)) og++;
      else if (hit(r, gr, b, OLDR)) or_++;
    }
  }
  return { newGreen: ng, newRed: nr, oldGreen: og, oldRed: or_ };
});
const note = () => page.evaluate(() => String(window.__chartNote ?? ''));

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
console.log('REL:', await page.evaluate(() => window.__REL));
console.log('rest:', JSON.stringify(await counts()));

/* zoom the time axis in a little so FPBS cells clear the 14px text floor */
const cv = await page.locator('#chart').boundingBox();
await page.mouse.move(cv.x + cv.width * 0.5, cv.y + cv.height * 0.4);
for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 260); await page.waitForTimeout(60); }
await page.waitForTimeout(1500);

/* enable FPBS via the Indicators menu (the UI path is the one that sticks) */
const ind = page.locator('button, [role=button], .tb-item, [class*=tb]').filter({ hasText: 'Indicators' }).first();
const rowByLabel = (re) => page.locator('div,li,button,[role=menuitem]').filter({ hasText: re }).last();
await ind.click({ timeout: 10000 });
await page.waitForTimeout(500);
await rowByLabel(/Footprint Bar Statistics/).click({ timeout: 8000 }).catch(() => console.log('FPBS row not clicked'));
await page.waitForTimeout(2500);
console.log('fpbs rest:', JSON.stringify(await counts()));
await page.screenshot({ path: join(P, 'r21z49-fpbs.png') });

/* the short-numbers assert: the hook records the widest string each row would print */
await page.evaluate(() => { globalThis.__fpbsOn = true; });
await page.waitForTimeout(700);
const dbg = await page.evaluate(() => (globalThis.__fpbsDbg ?? []).map((r) => ({ name: r.name, rowPrints: r.rowPrints, s: r.s })));
console.log('fpbsDbg:', JSON.stringify(dbg));
const prints = dbg.filter((r) => r.rowPrints && (r.s[0] || '').length);
const fullFmt = prints.filter((r) => /\d,\d{3}/.test(r.s[0]) || /^\d{7,}$/.test(r.s[0]));
console.log('SHORT-NUMBERS:', prints.length ? (fullFmt.length === 0 ? 'PASS (short, none full)' : `FAIL full: ${JSON.stringify(fullFmt)}`) : 'no rows printing text at this zoom');

/* no "Clusters hidden" note through aggressive zoom-outs on both axes */
let sawNote = '';
await page.mouse.move(cv.x + cv.width - 40, cv.y + cv.height * 0.5);
for (let i = 0; i < 12; i++) {
  await page.mouse.wheel(0, -320);
  await page.waitForTimeout(120);
  const n = await note();
  if (/clusters hidden/i.test(n)) sawNote = n;
}
await page.mouse.move(cv.x + cv.width * 0.5, cv.y + cv.height * 0.4);
for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, -320); await page.waitForTimeout(60); }
{
  const n = await note();
  if (/clusters hidden/i.test(n)) sawNote = n;
}
console.log('CLUSTERS-HIDDEN-NOTE:', sawNote ? `FAIL: ${sawNote}` : 'PASS (never shown)');
await page.waitForTimeout(1200);
console.log('final:', JSON.stringify(await counts()));
await page.screenshot({ path: join(P, 'r21z49-colors.png') });
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
