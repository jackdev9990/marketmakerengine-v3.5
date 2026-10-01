/* 21z.50b: prove on PROD that the FPBS table's heat ramps from WHITE at the quiet end to the
   deep row colour (owner: "white meaning lowest - white green mix at 10k, middle-ish green at
   100k, darker green at 1.2 million"). Buckets (cells paint at alpha 0.85 over bg #141414):
   - WHITECELL  ~rgb(220,220,220): the new quiet end (was the pale row colour before).
   - OLDPALEBLUE/OLDPALERED/OLDPALEGREEN: the OLD quiet ends (light row colour @0.85) - must be ~0.
   - DEEPGREEN: the delta+ deep end deepen(#7ed3a0, 0.6) @0.85 - must stay present. */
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
  const near = (v, lo, hi) => v >= lo && v <= hi;
  let white = 0, oldB = 0, oldG = 0, oldR = 0, deepG = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const r = img[i], gr = img[i + 1], b = img[i + 2];
      /* white @0.85 over #141414: equal channels around 219; axis ink #d4d4d4 (212) sits below */
      if (near(r, 213, 231) && near(gr, 213, 231) && near(b, 213, 231) && Math.max(r, gr, b) - Math.min(r, gr, b) <= 6) white++;
      /* old quiet ends: the light row colours composited the same way */
      else if (near(r, 91, 127) && near(gr, 117, 153) && near(b, 189, 225)) oldB++;   /* #7d9bf0 */
      else if (near(r, 92, 128) && near(gr, 164, 200) && near(b, 121, 157)) oldG++;   /* #7ed3a0 */
      else if (near(r, 184, 220) && near(gr, 116, 152) && near(b, 111, 147)) oldR++;  /* #eb9a94 */
      /* new deep end: deepen(#7ed3a0, 0.6) = rgb(50,84,64) @0.85 over dark ~ (45,74,57) */
      else if (near(r, 30, 100) && near(gr, 62, 132) && near(b, 38, 108) && gr > r + 12 && gr > b + 8) deepG++;
    }
  }
  return { white, oldB, oldG, oldR, deepG };
});

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
console.log('REL:', await page.evaluate(() => window.__REL));

/* enable FPBS via the Indicators menu (the UI path is the one that sticks) */
const cv = await page.locator('#chart').boundingBox();
const ind = page.locator('button, [role=button], .tb-item, [class*=tb]').filter({ hasText: 'Indicators' }).first();
await ind.click({ timeout: 10000 });
await page.waitForTimeout(500);
await page.locator('div,li,button,[role=menuitem]').filter({ hasText: /Footprint Bar Statistics/ }).last().click({ timeout: 8000 }).catch(() => console.log('FPBS row not clicked'));
await page.waitForTimeout(2500);

/* zoom in so the cells are wide enough to read as cells */
await page.mouse.move(cv.x + cv.width * 0.5, cv.y + cv.height * 0.4);
for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 260); await page.waitForTimeout(60); }
await page.waitForTimeout(1500);
console.log('fpbs:', JSON.stringify(await counts()));
await page.screenshot({ path: join(P, 'r21z50b-fpbs.png') });
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();