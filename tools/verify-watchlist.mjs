/* THE WATCHLIST, driven the way a hand drives it.
 *
 * Four of the five things this checks are things that were WRONG and looked like sloppiness rather
 * than like bugs, which is why they are gates now:
 *
 *   - COLUMN ALIGNMENT. The header sat over nothing: the web directory owns `.wl-row` too, later
 *     in the same stylesheet, and its flex rule beat the table's. Nothing throws, nothing logs -
 *     the numbers simply do not line up under their own headings. So the right edge of every
 *     heading is measured against the right edge of the cell under it.
 *   - THE ROWS SURVIVE A POLL. The old list rebuilt itself from scratch every five seconds, which
 *     is what killed hover, focus and any flash mid-flight. The identity of a row node is stamped
 *     before a poll and read back after one.
 *   - PRICES ARRIVE. A row that prints a dash forever is the failure the dash was invented to make
 *     visible, and it must not be the resting state.
 *   - THE LINE IS DRAWN. An empty canvas is indistinguishable from a missing column in a
 *     screenshot, so the pixels are counted.
 *
 * Then sorting and filtering are exercised through the real controls.
 *
 *   node tools/verify-watchlist.mjs            # against http://localhost:8080/
 *   URL=http://localhost:8090/ node tools/verify-watchlist.mjs
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.env.URL ?? 'http://localhost:8080/';
const TABS_KEY = 'orderflow.tabs.v2';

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
const ok = (pass, label, detail = '') => {
  if (!pass) bad++;
  console.log(`  ${pass ? ' ok ' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
};

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await (await browser.newContext({ viewport: { width: 1200, height: 820 } })).newPage();
page.on('pageerror', (e) => { bad++; console.log(`  FAIL  pageerror: ${e.message.slice(0, 120)}`); });
page.on('response', (r) => { if (r.status() >= 400) console.log(`  note  ${r.status()} ${r.url().slice(0, 120)}`); });
page.on('console', (m) => {
  if (m.type() === 'error') { bad++; console.log(`  FAIL  console: ${m.text().slice(0, 200)}`); }
});

await page.goto(URL, { waitUntil: 'domcontentloaded' });
/* Seed the tab record so the panel boots standing on the watchlist, and clear any list a previous
   run left behind - a gate that depends on the machine's stored state is not a gate. */
await page.evaluate(([key]) => {
  localStorage.removeItem('orderflow.watchlist.v1');
  localStorage.removeItem('orderflow.watchlists.v1');
  localStorage.removeItem('orderflow.watchlistPrefs.v1');
  localStorage.setItem(key, JSON.stringify({
    tabs: [{
      fresh: true, name: 'View', view: 'watchlist',
      venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null,
    }],
    active: 0,
  }));
}, [TABS_KEY]);
await page.reload({ waitUntil: 'domcontentloaded' });

/* The panel is a document of its own: every view renders inside the chart frame, so a probe that
   drives the shell's page finds nothing and reports a working list as missing. */
let fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(600);
}
if (!fr) { console.log('FAIL: no chart frame'); await browser.close(); process.exit(1); }
await fr.waitForSelector('.wl-row:not(.wl-colhead)', { timeout: 20_000 });
await fr.waitForTimeout(2500);

/* ---- 1. the header sits over its own numbers ---- */
const align = await fr.evaluate(() => {
  const head = document.querySelector('.wl-colhead');
  const row = document.querySelector('.wl-row:not(.wl-colhead)');
  const out = [];
  for (const cls of ['wl-last', 'wl-chg', 'wl-vol']) {
    const h = head.querySelector('.' + cls);
    const c = row.querySelector('.' + cls);
    if (!h || !c) { out.push([cls, null]); continue; }
    out.push([cls, Math.round(h.getBoundingClientRect().right - c.getBoundingClientRect().right)]);
  }
  return out;
});
for (const [cls, delta] of align) {
  ok(delta !== null && Math.abs(delta) <= 1, `${cls} sits under its heading`, `Δ${delta}px`);
}

/* ---- 2. prices arrived, and are not all dashes ---- */
const priced = await fr.evaluate(() => {
  const cells = [...document.querySelectorAll('.wl-row:not(.wl-colhead) .wl-last')];
  return { n: cells.length, dashed: cells.filter((c) => c.textContent.trim() === '–').length };
});
ok(priced.n > 0 && priced.dashed < priced.n, 'rows carry a price', `${priced.n - priced.dashed}/${priced.n} priced`);

/* ---- 3. the 24-hour line is actually drawn ---- */
const inked = await fr.evaluate(() => {
  const cvs = [...document.querySelectorAll('.wl-row:not(.wl-colhead) .wl-spark canvas')];
  let drawn = 0;
  for (const cv of cvs) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 8) { drawn++; break; }
  }
  return { n: cvs.length, drawn };
});
ok(inked.drawn >= Math.ceil(inked.n / 2), 'the 24h line is drawn', `${inked.drawn}/${inked.n} rows`);

/* ---- 4. a poll writes into the rows rather than rebuilding them ---- */
await fr.evaluate(() => {
  document.querySelectorAll('.wl-row:not(.wl-colhead)').forEach((n, i) => { n.__mark = `keep${i}`; });
});
await fr.waitForTimeout(4200);          // longer than one poll
const kept = await fr.evaluate(() => {
  const rows = [...document.querySelectorAll('.wl-row:not(.wl-colhead)')];
  return { n: rows.length, kept: rows.filter((n) => typeof n.__mark === 'string').length };
});
ok(kept.n > 0 && kept.kept === kept.n, 'rows survive a poll', `${kept.kept}/${kept.n} same nodes`);

/* ---- 5. sorting through the real header ---- */
const before = await fr.evaluate(() => [...document.querySelectorAll('.wl-row:not(.wl-colhead)')]
  .filter((n) => !n.hidden).map((n) => n.dataset.key));
await fr.click('.wl-colhead .wl-last');
await fr.waitForTimeout(300);
const after = await fr.evaluate(() => ({
  order: [...document.querySelectorAll('.wl-row:not(.wl-colhead)')].filter((n) => !n.hidden).map((n) => n.dataset.key),
  caret: !!document.querySelector('.wl-colhead .wl-last .wl-caret'),
}));
ok(after.caret, 'the sorted column shows its direction');
ok(after.order.length === before.length, 'sorting keeps every row', `${after.order.length} rows`);
/* Checked against the prices on screen rather than against "the order changed": the seed list
   happens to already be in price order, so a gate that only asked for a difference would have
   failed a correct sort. */
const sorted = await fr.evaluate(() => [...document.querySelectorAll('.wl-row:not(.wl-colhead)')]
  .filter((n) => !n.hidden)
  .map((n) => Number(n.querySelector('.wl-last').textContent.replace(/[^\d.]/g, ''))));
const desc = sorted.every((v, i) => i === 0 || sorted[i - 1] >= v);
ok(desc, 'the list is in price order', sorted.join(' > '));

/* A third click returns the list to the order it is kept in - the state a hand-ordered list needs
   to be able to get back to. */
await fr.click('.wl-colhead .wl-last');
await fr.click('.wl-colhead .wl-last');
await fr.waitForTimeout(300);
const back = await fr.evaluate(() => ({
  order: [...document.querySelectorAll('.wl-row:not(.wl-colhead)')].filter((n) => !n.hidden).map((n) => n.dataset.key),
  caret: !!document.querySelector('.wl-colhead .wl-caret'),
}));
ok(!back.caret && JSON.stringify(back.order) === JSON.stringify(before), 'a third click restores manual order');

/* ---- 6. the filter narrows the list and says how far ---- */
await fr.fill('.wl-search', 'eth');
await fr.waitForTimeout(250);
const filtered = await fr.evaluate(() => ({
  shown: [...document.querySelectorAll('.wl-row:not(.wl-colhead)')].filter((n) => !n.hidden).length,
  count: document.querySelector('.wl-count')?.textContent ?? '',
}));
ok(filtered.shown < before.length && filtered.shown >= 1, 'the filter narrows the list', `${filtered.shown} shown`);
ok(/of/.test(filtered.count), 'the count says how many of how many', filtered.count);
await fr.fill('.wl-search', '');
await fr.waitForTimeout(200);

/* ---- 7. narrow cells fold instead of crushing ---- */
await page.setViewportSize({ width: 380, height: 820 });
await fr.waitForTimeout(400);
const folded = await fr.evaluate(() => {
  const vol = document.querySelector('.wl-row:not(.wl-colhead) .wl-vol');
  const row = document.querySelector('.wl-row:not(.wl-colhead)');
  const name = row.querySelector('.wl-names b');
  return {
    volHidden: !vol || vol.offsetParent === null,
    fits: row.scrollWidth <= row.clientWidth + 1,
    nameShown: !!name && name.getBoundingClientRect().width > 20,
  };
});
ok(folded.volHidden, 'turnover folds away in a narrow cell');
ok(folded.fits, 'the row still fits its cell');
ok(folded.nameShown, 'the instrument keeps its name');

/* ---- 7b. THE MENUS, which is where this lane's one real bug lived ----
 *
 * showMenuAt hands its callback the entry's `action` STRING, not the entry. Every menu written
 * here read `it.act` off it, so the first click threw and the menu did nothing - and no gate
 * noticed, because no gate had ever opened one. Both are opened and used now.
 */
await page.setViewportSize({ width: 1200, height: 820 });
await fr.waitForTimeout(400);
const firstKey = await fr.evaluate(() =>
  [...document.querySelectorAll('.wl-row:not(.wl-colhead)')].filter((n) => !n.hidden).map((n) => n.dataset.key)[1] ?? '');
const box = await fr.locator('.wl-row:not(.wl-colhead)').nth(1).boundingBox();
await page.mouse.click(box.x + 120, box.y + box.height / 2, { button: 'right' });
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: 'Move to top' }).first().click();
await fr.waitForTimeout(500);
const moved = await fr.evaluate(() =>
  [...document.querySelectorAll('.wl-row:not(.wl-colhead)')].filter((n) => !n.hidden).map((n) => n.dataset.key)[0] ?? '');
ok(moved === firstKey && !!firstKey, 'the row menu moves a row to the top', `${firstKey} -> ${moved}`);

await fr.click('.wl-more');
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: 'Turnover' }).first().click();
await fr.waitForTimeout(400);
const putAway = await fr.evaluate(() => {
  const cell = document.querySelector('.wl-row:not(.wl-colhead) .wl-vol');
  return { hidden: !cell || cell.offsetParent === null, stored: localStorage.getItem('orderflow.watchlistPrefs.v1') ?? '' };
});
ok(putAway.hidden, 'the column menu puts turnover away');
ok(/"turnover":false/.test(putAway.stored), 'and remembers it');
/* put it back, so the next section measures the list this file describes */
await fr.click('.wl-more');
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: 'Turnover' }).first().click();
await fr.waitForTimeout(300);

/* ---- 8. named lists: switching one changes the rows and nothing else ---- */
await page.setViewportSize({ width: 1200, height: 820 });
await fr.waitForTimeout(400);
const named = await fr.evaluate(() => document.querySelector('.wl-listname span')?.textContent ?? '');
ok(named === 'Main', 'the list wears its name', named);

/* A second list, seeded through storage rather than through three dialog boxes - the dialogs are
   the chrome's own and are covered where they live; what matters here is that switching works. */
await page.evaluate(() => {
  const rec = JSON.parse(localStorage.getItem('orderflow.watchlists.v1') || 'null')
    || { active: 0, lists: [{ name: 'Main', rows: [] }] };
  rec.lists.push({ name: 'Alts', rows: [{ venue: 'bybit', symbol: 'DOGEUSDT', market: 'linear' }] });
  localStorage.setItem('orderflow.watchlists.v1', JSON.stringify(rec));
});
await page.reload({ waitUntil: 'domcontentloaded' });
fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(600);
}
await fr.waitForSelector('.wl-listname', { timeout: 20_000 });
await fr.waitForTimeout(1500);
await fr.click('.wl-listname');
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: /^Alts/ }).first().click();
await fr.waitForTimeout(1200);
const switched = await fr.evaluate(() => ({
  name: document.querySelector('.wl-listname span')?.textContent ?? '',
  rows: [...document.querySelectorAll('.wl-row:not(.wl-colhead)')].filter((n) => !n.hidden).map((n) => n.dataset.key),
  stored: JSON.parse(localStorage.getItem('orderflow.watchlists.v1') || '{}').active,
}));
ok(switched.name === 'Alts', 'the menu switches list', switched.name);
ok(switched.rows.length === 1 && switched.rows[0].includes('DOGE'), 'the rows are that list\'s rows', switched.rows.join(','));
ok(switched.stored === 1, 'the chosen list is the one that comes back on reload');

/* ---- 9. "Open in a new tab" leaves the list standing ----
 *
 * Back on Main first: the Alts list this file just made holds one instrument with no local
 * archive, and "click a row for a symbol nobody has fetched" is a different question - it belongs
 * to the picker's fetch-on-demand path, not to this one. */
await fr.click('.wl-listname');
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: /^Main/ }).first().click();
await fr.waitForTimeout(1500);

const tabsBefore = await fr.evaluate(() => document.querySelectorAll('.tabstrip .tab, .tabs .tab').length);
const rowBox = await fr.locator('.wl-row:not(.wl-colhead)').first().boundingBox();
await page.mouse.click(rowBox.x + 120, rowBox.y + rowBox.height / 2, { button: 'right' });
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: 'Open in a new tab' }).first().click();
await fr.waitForTimeout(3000);
const opened = await fr.evaluate(() => ({
  tabs: document.querySelectorAll('.tabstrip .tab, .tabs .tab').length,
  onChart: !document.body.classList.contains('view-page'),
}));
ok(opened.tabs === tabsBefore + 1, 'a tab is added rather than taken', `${tabsBefore} -> ${opened.tabs}`);
ok(opened.onChart, 'and it opens on the chart');

console.log(bad ? `\nverify:watchlist FAILED (${bad})` : '\nverify:watchlist ok');
await browser.close();
process.exit(bad ? 1 : 0);
