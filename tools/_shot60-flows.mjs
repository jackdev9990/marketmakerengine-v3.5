/* 21z.60: liquidation feed probe - stamps on every row, side-coloured hover, white->colour ramp.
   Opens prod, walks to the feed, asserts the clock, photographs the ramp and a hovered row. */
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

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);

/* Open the feed: the tab strip's "+" -> Liquidations feed (the house door the views share). */
const plus = page.locator('.tabs-add, .tab-add, [data-act="add"], .newtab-btn').first();
if (await plus.count()) { await plus.click({ timeout: 5000 }).catch(() => {}); }
await page.waitForTimeout(600);
const feedEntry = page.getByText(/^Liquidations( feed)?$/).first();
await feedEntry.click({ timeout: 8000 }).catch(async () => {
  await page.locator('.newtab-mitem, .newtab-mrow').filter({ hasText: 'Liquidations' }).first().click({ timeout: 5000 });
});
const scope = page;
await scope.locator('.fl-row:not(.fl-colhead)').first().waitFor({ timeout: 40000 });
await page.waitForTimeout(3000);

/* 1 - THE CLOCK: every row states its time, nothing carries the same-min class. */
const clock = await scope.locator('.fl-stack').first().evaluate((stack) => {
  const rows = [...stack.querySelectorAll('.fl-row:not(.fl-colhead)')];
  const noTime = rows.filter((r) => !/^\d{2}:\d{2}$/.test((r.querySelector('.fl-time')?.textContent ?? '').trim())).length;
  return { rows: rows.length, noTime, sameMin: stack.querySelectorAll('.fl-row.same-min:not(.fl-colhead)').length };
});
console.log('clock:', JSON.stringify(clock));

/* 2 - the ramp: photograph the tail of the feed as it renders. */
const stack = scope.locator('.fl-stack').first();
const box = await stack.boundingBox();
await page.screenshot({ path: join(P, 'r21z60-feed-ramp.png'), clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y), width: 1600, height: Math.min(860, box.height) } });

/* 3 - the hover: point at a live row, photograph the wash under the cursor. */
const rows = await scope.locator('.fl-row:not(.fl-colhead)').all();
const target = rows[Math.max(0, rows.length - 4)];
await target.scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(250);
const tb = await target.boundingBox();
await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
await page.waitForTimeout(350);
await page.screenshot({ path: join(P, 'r21z60-feed-hover.png'), clip: { x: Math.max(0, tb.x - 10), y: Math.max(0, tb.y - 140), width: 1600, height: 320 } });

console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
if (errs.length || clock.noTime || clock.sameMin) process.exit(1);
