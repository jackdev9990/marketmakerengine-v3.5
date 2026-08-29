/* HOW LONG A ROW WEARS ITS INITIALS. Measured, not assumed.
 *
 *   node tools/verify-logospeed.mjs [url]
 *
 * "The logos load in slow." The pictures never were: they are on this origin under a week of
 * cache-control, so the second time a browser draws BTC's mark there is no network at all. What
 * was slow was the QUESTION - which of these assets does this install hold art for - because every
 * mount asked it from scratch, behind a coalescing timer, before a single mark could be drawn.
 *
 * So this times the gap that a reader actually sees: from the first ROW appearing in the feed to
 * that row wearing its ART. Twice - once on a browser that has never seen the site, and once on a
 * reload, which is the case that happens every day and the one the remembered answer is for.
 *
 * The warm number is the gate. A returning reader must not wait on a round trip for a picture the
 * browser already has on disk: art in the same frame as the row, or within one frame of it.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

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

const BASE = process.argv[2] || 'http://localhost:8080';
/* A returning reader's marks must be there with the rows. One frame of slack, not a round trip. */
const WARM_MS = 120;
/* A browser that has never seen this site pays for one question. It must still be a blink. */
const COLD_MS = 1500;

const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();

/* The clock starts inside the page: the row and its mark are DOM, and only the page can see the
   moment each one lands. A mutation observer over the feed's own list, so nothing here depends on
   polling luck. */
const WATCH = `(() => {
  window.__art = { row: 0, art: 0 };
  const t = () => performance.now();
  const seen = () => {
    if (!window.__art.row && document.querySelector('.fl-mark')) window.__art.row = t();
    if (!window.__art.art && document.querySelector('.fl-mark.art img')) window.__art.art = t();
  };
  /* An init script runs at document START, where documentElement can still be null - observing it
     then throws and the whole measurement silently reads zero. Wait for a root, then watch. */
  const start = () => {
    if (!document.documentElement) return void setTimeout(start, 0);
    new MutationObserver(seen).observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['class'],
    });
    seen();
  };
  start();
})()`;

async function openFeed(page) {
  await page.evaluate(() => document.querySelector('.tab-add')?.click());
  await page.waitForSelector('.newtab-menu', { timeout: 15000 });
  await page.click('.newtab-mrow:has(.newtab-mlabel:text-is("Liquidations feed"))');
}

async function run(label, reload) {
  await p.addInitScript(WATCH);
  if (reload) {
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  } else {
    await p.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  }
  await p.waitForTimeout(9000);
  if (!reload) await openFeed(p);
  await p.waitForSelector('.fl-mark.art img', { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({
    ...window.__art,
    rows: document.querySelectorAll('.fl-mark').length,
    art: window.__art.art,
    marked: document.querySelectorAll('.fl-mark.art img').length,
  }));
  const gap = r.art && r.row ? Math.round(r.art - r.row) : Infinity;
  console.log(`  ${label.padEnd(6)} rows ${String(r.rows).padStart(4)}   with art ${String(r.marked).padStart(4)}   row -> mark ${gap === Infinity ? 'never' : `${gap}ms`}`);
  return { gap, ...r };
}

console.log('\n  the gap a reader sees between a row and its mark\n');
const cold = await run('cold', false);
const warm = await run('warm', true);
await b.close();

const fails = [];
if (!cold.marked) fails.push('cold: no row ever got its art');
if (!warm.marked) fails.push('warm: no row ever got its art');
if (cold.gap > COLD_MS) fails.push(`cold: ${cold.gap}ms from row to mark, over ${COLD_MS}ms`);
if (warm.gap > WARM_MS) fails.push(`warm: ${warm.gap}ms from row to mark, over ${WARM_MS}ms - a reload is asking again for an answer it already had`);

if (fails.length) {
  for (const f of fails) console.error(`\n  FAIL  ${f}`);
  console.error('');
  process.exit(1);
}
console.log(`\n  marks arrive with the rows: warm ${warm.gap}ms, cold ${cold.gap}ms\n`);
