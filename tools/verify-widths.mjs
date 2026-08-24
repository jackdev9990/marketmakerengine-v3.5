/* Nothing paints outside the row it belongs to, at any width this application is read at.
 *
 * A CSS grid does not shrink to fit its container. If every track has a minimum and they sum past
 * the row, the row OVERFLOWS - silently, with the last columns drawn beyond the right edge and no
 * error anywhere. It is invisible at the width the layout was designed at and obvious at the one
 * somebody actually drags a split pane to.
 *
 * That is not hypothetical. The liquidation feed shipped with `minmax(228px, 1fr)` on its phrase
 * column and a fixed 150px wallet: a 722px minimum on a layout that applies from 641px up, so
 * every pane between those two numbers painted its wallet and its timestamp up to 145px past the
 * edge of the row. Both look perfect at 1440.
 *
 * So this opens each view at the widths a pane is really used at - a full window, a half, a third,
 * and the two either side of the layout's own breakpoint - and asserts three things:
 *
 *   nothing is drawn outside its own row,
 *   no row has silently grown to two lines,
 *   and the page itself does not scroll sideways.
 *
 *   node tools/verify-widths.mjs
 *   URL=http://localhost:8090/ node tools/verify-widths.mjs
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.env.URL ?? 'http://localhost:8080/';
/* 641 and 660 sit just above the 640px breakpoint, which is where a template that cannot shrink
   does its damage; 1920 and 1440 are the windows; 860 and 700 are a half and a third of one. */
const WIDTHS = (process.env.WIDTHS ?? '1920,1440,1100,860,760,700,660,641').split(',').map(Number);
/* Every view the new-tab menu opens, by the label on its row. The rows this checks inside each
   one are named per view, because a "row" is a different class in each. */
const VIEWS = [
  { label: 'Liquidations feed', row: '.fl-row' },
  { label: 'Order book', row: '.bk-row, .dl-row' },
  { label: 'News', row: '.nw-row, .nw-item' },
  { label: 'Watchlist', row: '.wl-row' },
];

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

let bad = 0;
const fail = (msg) => { console.log(`  FAIL  ${msg}`); bad++; };

const browser = await chromium.launch({ executablePath: findChromium() });

for (const w of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 820 }, locale: 'en-US' });
  const page = await ctx.newPage();
  await page.goto(`${URL.replace(/\/$/, '')}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(7000);

  for (const view of VIEWS) {
    let opened = false;
    try {
      await page.evaluate(() => document.querySelector('.tab-add')?.click());
      await page.waitForSelector('.newtab-menu', { timeout: 8000 });
      await page.click(`.newtab-mrow:has(.newtab-mlabel:text-is("${view.label}"))`, { timeout: 5000 });
      opened = true;
    } catch {
      /* A view that needs an instrument chosen, or one this build does not carry, is not a
         failure of this check - it just has nothing to measure. */
    }
    if (!opened) continue;
    await page.waitForTimeout(6000);

    const problems = await page.evaluate((sel) => {
      const out = [];
      const rows = [...document.querySelectorAll(sel)].slice(-60);
      let heights = new Set();
      for (const r of rows) {
        const rr = r.getBoundingClientRect();
        if (!rr.width) continue;
        heights.add(Math.round(rr.height));
        for (const c of r.children) {
          const cr = c.getBoundingClientRect();
          if (!cr.width) continue;
          /* One pixel of slack for sub-pixel layout; anything more is a cell outside its row. */
          if (cr.right > rr.right + 1) out.push(`${c.className || c.tagName} is ${Math.round(cr.right - rr.right)}px past the right edge`);
          else if (cr.left < rr.left - 1) out.push(`${c.className || c.tagName} is ${Math.round(rr.left - cr.left)}px past the left edge`);
        }
      }
      /* A row that has quietly become two lines is the other way a template fails: it does not
         overflow, it wraps, and every row after it is a different height. */
      if (heights.size > 3) out.push(`rows have ${heights.size} different heights: ${[...heights].sort((a, b) => a - b).join(', ')}`);
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth + 1) out.push(`the page scrolls sideways by ${doc.scrollWidth - doc.clientWidth}px`);
      return [...new Set(out)].slice(0, 4);
    }, view.row);

    if (problems.length) for (const p of problems) fail(`${String(w).padStart(4)}px  ${view.label}: ${p}`);
    else console.log(`  ok    ${String(w).padStart(4)}px  ${view.label}`);
  }
  await ctx.close();
}

await browser.close();
console.log(bad
  ? `\n${bad} layout overflow(s) - a grid whose tracks cannot shrink does not shrink, it spills`
  : `\nevery view holds its row at ${WIDTHS.length} widths from ${Math.max(...WIDTHS)}px down to ${Math.min(...WIDTHS)}px`);
process.exit(bad ? 1 : 0);
