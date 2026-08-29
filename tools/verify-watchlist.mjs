/* THE WATCHLIST, driven the way a hand drives it.
 *
 * Most of what this checks is something that was WRONG and looked like sloppiness rather than like
 * a bug, which is why they are gates:
 *
 *   - COLUMN ALIGNMENT. The header sat over nothing: the web directory owns `.wl-row` too, later
 *     in the same stylesheet, and its flex rule beat the table's. Nothing throws, nothing logs -
 *     the numbers simply do not line up under their own headings. So the right edge of every
 *     heading is measured against the right edge of the cell under it, with every column on.
 *   - THE ROWS SURVIVE A POLL. The old list rebuilt itself from scratch every five seconds, which
 *     is what killed hover, focus and any tint mid-flight. The identity of a row node is stamped
 *     before a poll and read back after one.
 *   - PRICES ARRIVE, AT THE VENUE'S OWN PRECISION. A row that prints a dash forever is the failure
 *     the dash was invented to make visible; a row that prints two decimals on an instrument that
 *     steps in thousandths is the quieter one. The decimals on screen are measured against the
 *     `dp` the server published for that instrument.
 *   - THE DIGITS THAT MOVED ARE MARKED. The one thing a price column does that a table of numbers
 *     does not, and it is invisible in a screenshot taken a second late - so it is driven here.
 *   - THE MARK IS THE ASSET'S OWN. A first column of initials is the state before the art arrives,
 *     not the finished one.
 *   - THE LINE IS DRAWN. An empty canvas is indistinguishable from a missing column in a
 *     screenshot, so the pixels are counted.
 *
 * Then sections, sorting and filtering are exercised through the real controls.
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
page.on('response', (r) => {
  /* A 404 on a logo is a NORMAL answer everywhere else in this app; here it would mean the client
     asked for art the server never said it had, which is the one thing that route's two-step
     contract exists to prevent. */
  if (r.status() >= 400) {
    const u = r.url();
    if (u.includes('/api/logo/')) { bad++; console.log(`  FAIL  asked for art that is not there: ${u}`); }
    else console.log(`  note  ${r.status()} ${u.slice(0, 120)}`);
  }
});
page.on('console', (m) => {
  if (m.type() === 'error') { bad++; console.log(`  FAIL  console: ${m.text().slice(0, 200)}`); }
});

await page.goto(URL, { waitUntil: 'domcontentloaded' });
/* Seed the tab record so the panel boots standing on the watchlist, and seed a list with a SECTION
   in it - a gate that depends on the machine's stored state is not a gate. */
await page.evaluate(([key]) => {
  localStorage.removeItem('orderflow.watchlist.v1');
  localStorage.removeItem('orderflow.watchlistPrefs.v2');
  localStorage.setItem('orderflow.watchlists.v1', JSON.stringify({
    active: 0,
    lists: [{
      name: 'Main',
      rows: [
        { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse' },
        { venue: 'bybit', symbol: 'ETHUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear' },
        { sec: 'sTest', name: 'Second' },
        { venue: 'hyperliquid', symbol: 'HYPE-USD', market: 'perp' },
        { venue: 'bybit', symbol: 'XRPUSDT', market: 'linear' },
      ],
    }],
  }));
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
const ROW = '.wl-row:not(.wl-colhead):not(.wl-sec)';
await fr.waitForSelector(ROW, { timeout: 20_000 });
await fr.waitForTimeout(2500);

/* ---- 1. prices arrived, at the venue's own precision ---- */
const priced = await fr.evaluate(async (rowSel) => {
  const { tickers } = await fetch('/api/tickers').then((r) => r.json());
  const out = [];
  for (const row of document.querySelectorAll(rowSel)) {
    const cell = row.querySelector('.wl-last');
    const t = tickers[row.dataset.key];
    const shown = cell.textContent.trim();
    const dot = shown.indexOf('.');
    out.push({
      key: row.dataset.key,
      shown,
      dp: dot < 0 ? 0 : shown.length - dot - 1,
      want: t ? t.dp : null,
    });
  }
  return out;
}, ROW);
ok(priced.length > 0 && priced.every((p) => p.shown !== '–'), 'every row carries a price',
  `${priced.filter((p) => p.shown !== '–').length}/${priced.length}`);
const wrongDp = priced.filter((p) => p.want != null && p.dp !== p.want);
ok(!wrongDp.length, 'each price is printed at the venue\'s own precision',
  wrongDp.length ? wrongDp.map((p) => `${p.key} ${p.shown} want ${p.want}dp`).join(', ') : `${priced.length} rows`);

/* ---- 2. the asset's own mark, not a column of initials ---- */
const marks = await fr.evaluate((rowSel) => {
  const rows = [...document.querySelectorAll(rowSel)];
  return {
    n: rows.length,
    marks: rows.filter((r) => r.querySelector('.wl-mark')).length,
    art: rows.filter((r) => r.querySelector('.wl-logo')).length,
    /* An image that resolved to nothing is the failure that looks like a hole in the column. */
    broken: rows.filter((r) => {
      const img = r.querySelector('.wl-logo');
      return img && img.complete && img.naturalWidth === 0;
    }).length,
  };
}, ROW);
ok(marks.marks === marks.n, 'every row has a mark', `${marks.marks}/${marks.n}`);
ok(marks.art >= Math.ceil(marks.n * 0.6), 'the marks are the assets\' own art', `${marks.art}/${marks.n} drawn`);
ok(marks.broken === 0, 'no mark is a broken image', `${marks.broken} broken`);

/* ---- 3. a poll writes into the rows rather than rebuilding them ---- */
await fr.evaluate((rowSel) => {
  document.querySelectorAll(rowSel).forEach((n, i) => { n.__mark = `keep${i}`; });
}, ROW);
await fr.waitForTimeout(4200);          // longer than one poll
const kept = await fr.evaluate((rowSel) => {
  const rows = [...document.querySelectorAll(rowSel)];
  return { n: rows.length, kept: rows.filter((n) => typeof n.__mark === 'string').length };
}, ROW);
ok(kept.n > 0 && kept.kept === kept.n, 'rows survive a poll', `${kept.kept}/${kept.n} same nodes`);

/* ---- 4. THE DIGITS THAT MOVED are split out and tinted ----
 *
 * Driven rather than waited for. A live market ticks within a second, but a gate that depends on
 * one is a gate that fails on a quiet Sunday - so the ticker feed is stubbed for one poll with a
 * price that has moved in a known place, and the split is measured. */
const tinted = await fr.evaluate(async (rowSel) => {
  const row = document.querySelector(rowSel);
  const key = row.dataset.key;
  const real = await fetch('/api/tickers').then((r) => r.json());
  const t = real.tickers[key];
  if (!t) return { skipped: true };
  const bumped = JSON.parse(JSON.stringify(real));
  /* One step up in the instrument's own last place: the tail digit changes and nothing else. */
  bumped.tickers[key].last = t.last + Math.pow(10, -t.dp);
  const orig = window.fetch;
  window.fetch = (u, o) => (String(u).includes('/api/tickers')
    ? Promise.resolve(new Response(JSON.stringify(bumped), { headers: { 'content-type': 'application/json' } }))
    : orig(u, o));
  /* WATCHED, not read afterwards. The tint lasts about a second and the poll it rides on lands
     somewhere inside the next two, so a single reading at the end finds a finished animation and
     calls a working tint broken. */
  const cell = row.querySelector('.wl-last');
  let lit = null;
  let animated = false;
  for (let i = 0; i < 70; i++) {
    const tick = cell.querySelector('.wl-tick');
    if (tick) {
      lit = tick.textContent;
      if (tick.getAnimations && tick.getAnimations().length) animated = true;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  window.fetch = orig;
  return { text: cell.textContent.trim(), lit, animating: animated };
}, ROW);
if (tinted.skipped) ok(false, 'the moved digits are marked', 'no ticker for the first row');
else {
  ok(!!tinted.lit, 'the digits that moved are split out', tinted.lit ? `lit "${tinted.lit}" of ${tinted.text}` : 'nothing lit');
  ok(!!tinted.lit && tinted.text.endsWith(tinted.lit), 'the lit digits are the TAIL of the price');
  ok(tinted.animating, 'the tint is an animation, so it cannot stick');
}

/* ---- 5. the columns line up under their headings, with every column on ---- */
await fr.evaluate(() => {
  const p = JSON.parse(localStorage.getItem('orderflow.watchlistPrefs.v2') || '{}');
  p.cols = { chg: true, pct: true, spark: true, turnover: true };
  localStorage.setItem('orderflow.watchlistPrefs.v2', JSON.stringify(p));
});
await page.reload({ waitUntil: 'domcontentloaded' });
fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(600);
}
if (!fr) { console.log('FAIL: the chart frame did not come back after the reload'); await browser.close(); process.exit(1); }
await fr.waitForSelector(ROW, { timeout: 20_000 });
await fr.waitForTimeout(3000);
const align = await fr.evaluate((rowSel) => {
  const head = document.querySelector('.wl-colhead');
  const row = document.querySelector(rowSel);
  const out = [];
  for (const cls of ['wl-last', 'wl-chg', 'wl-pct', 'wl-vol']) {
    const h = head.querySelector('.' + cls);
    const c = row.querySelector('.' + cls);
    if (!h || !c) { out.push([cls, null]); continue; }
    out.push([cls, Math.round(h.getBoundingClientRect().right - c.getBoundingClientRect().right)]);
  }
  return out;
}, ROW);
for (const [cls, delta] of align) {
  ok(delta !== null && Math.abs(delta) <= 1, `${cls} sits under its heading`, `Δ${delta}px`);
}

/* ---- 6. the 24-hour line is actually drawn ---- */
const inked = await fr.evaluate((rowSel) => {
  const cvs = [...document.querySelectorAll(`${rowSel} .wl-spark canvas`)];
  let drawn = 0;
  for (const cv of cvs) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 8) { drawn++; break; }
  }
  return { n: cvs.length, drawn };
}, ROW);
ok(inked.drawn >= Math.ceil(inked.n / 2), 'the 24h line is drawn', `${inked.drawn}/${inked.n} rows`);

/* ---- 7. sections fold, and folding takes their rows with them ---- */
const openRows = await fr.evaluate((rowSel) =>
  [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).length, ROW);
await fr.click('.wl-sec');
await fr.waitForTimeout(300);
const folded = await fr.evaluate((rowSel) => ({
  shown: [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).length,
  marked: !!document.querySelector('.wl-sec.folded'),
  count: document.querySelector('.wl-seccount')?.textContent ?? '',
}), ROW);
ok(folded.shown < openRows, 'folding a section takes its rows with it', `${openRows} -> ${folded.shown}`);
ok(folded.marked, 'the folded section says so');
ok(folded.count === String(openRows - folded.shown), 'a folded section counts what it is holding', folded.count);
await fr.click('.wl-sec');
await fr.waitForTimeout(300);
const unfolded = await fr.evaluate((rowSel) =>
  [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).length, ROW);
ok(unfolded === openRows, 'unfolding puts them back', `${unfolded}`);

/* ---- 8. sorting through the real header ---- */
const before = await fr.evaluate((rowSel) => [...document.querySelectorAll(rowSel)]
  .filter((n) => !n.hidden).map((n) => n.dataset.key), ROW);
await fr.click('.wl-colhead .wl-last');
await fr.waitForTimeout(300);
const after = await fr.evaluate((rowSel) => ({
  order: [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).map((n) => n.dataset.key),
  caret: !!document.querySelector('.wl-colhead .wl-last .wl-caret'),
  /* A sorted list has no headings standing over rows they no longer own. */
  sections: [...document.querySelectorAll('.wl-sec')].filter((n) => !n.hidden).length,
}), ROW);
ok(after.caret, 'the sorted column shows its direction');
ok(after.order.length === before.length, 'sorting keeps every row', `${after.order.length} rows`);
ok(after.sections === 0, 'a sort stands the sections down');
/* Checked against the prices on screen rather than against "the order changed": the seed list
   happens to already be in price order, so a gate that only asked for a difference would have
   failed a correct sort. */
const sorted = await fr.evaluate((rowSel) => [...document.querySelectorAll(rowSel)]
  .filter((n) => !n.hidden)
  .map((n) => Number(n.querySelector('.wl-last').textContent.replace(/[^\d.]/g, ''))), ROW);
const desc = sorted.every((v, i) => i === 0 || sorted[i - 1] >= v);
ok(desc, 'the list is in price order', sorted.join(' > '));

/* A third click returns the list to the order it is kept in - the state a hand-ordered list needs
   to be able to get back to. */
await fr.click('.wl-colhead .wl-last');
await fr.click('.wl-colhead .wl-last');
await fr.waitForTimeout(300);
const back = await fr.evaluate((rowSel) => ({
  order: [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).map((n) => n.dataset.key),
  caret: !!document.querySelector('.wl-colhead .wl-caret'),
  sections: [...document.querySelectorAll('.wl-sec')].filter((n) => !n.hidden).length,
}), ROW);
ok(!back.caret && JSON.stringify(back.order) === JSON.stringify(before), 'a third click restores manual order');
ok(back.sections === 1, 'and the sections come back with it');

/* ---- 9. the filter is summoned by typing at the list, not by standing there ---- */
const restingHead = await fr.evaluate(() => !!document.querySelector('.wl.finding'));
ok(!restingHead, 'the filter is not standing in the head at rest');
/* NOT by clicking a row: a click on a row opens that instrument, which turns this tab into a
   chart and takes the list with it. A hand gives a list focus by clicking its empty space. */
await fr.evaluate(() => document.querySelector('.wl-body').focus());
await page.keyboard.press('e');
await fr.waitForTimeout(300);
const finding = await fr.evaluate((rowSel) => ({
  open: !!document.querySelector('.wl.finding'),
  value: document.querySelector('.wl-search')?.value ?? '',
  shown: [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).length,
  count: document.querySelector('.wl-count')?.textContent ?? '',
}), ROW);
ok(finding.open, 'a letter typed at the list opens the filter');
ok(finding.value === 'e', 'and the letter that opened it is the first letter of the filter', `"${finding.value}"`);
ok(finding.shown < before.length && finding.shown >= 1, 'the filter narrows the list', `${finding.shown} shown`);
ok(/of/.test(finding.count), 'the count says how many of how many', finding.count);
await page.keyboard.press('Escape');
await fr.waitForTimeout(250);
const cleared = await fr.evaluate((rowSel) => ({
  open: !!document.querySelector('.wl.finding'),
  shown: [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).length,
}), ROW);
ok(!cleared.open && cleared.shown === before.length, 'escape gives the list back', `${cleared.shown} rows`);

/* ---- 10. narrow cells fold instead of crushing ---- */
await page.setViewportSize({ width: 380, height: 820 });
await fr.waitForTimeout(400);
const narrow = await fr.evaluate((rowSel) => {
  const row = document.querySelector(rowSel);
  const vol = row.querySelector('.wl-vol');
  const last = row.querySelector('.wl-last');
  const name = row.querySelector('.wl-name');
  return {
    volHidden: !vol || vol.offsetParent === null,
    lastShown: !!last && last.offsetParent !== null,
    fits: row.scrollWidth <= row.clientWidth + 1,
    nameShown: !!name && name.getBoundingClientRect().width > 20,
  };
}, ROW);
ok(narrow.volHidden, 'turnover folds away in a narrow cell');
ok(narrow.lastShown, 'the price never folds');
ok(narrow.fits, 'the row still fits its cell');
ok(narrow.nameShown, 'the instrument keeps its name');

/* ---- 11. THE MENUS, which is where this lane's one real bug lived ----
 *
 * showMenuAt hands its callback the entry's `action` STRING, not the entry. Every menu written
 * here read `it.act` off it, so the first click threw and the menu did nothing - and no gate
 * noticed, because no gate had ever opened one. All three are opened and used now.
 */
await page.setViewportSize({ width: 1200, height: 820 });
await fr.waitForTimeout(400);
const firstKey = await fr.evaluate((rowSel) =>
  [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).map((n) => n.dataset.key)[1] ?? '', ROW);
const box = await fr.locator(ROW).nth(1).boundingBox();
await page.mouse.click(box.x + 120, box.y + box.height / 2, { button: 'right' });
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: 'Move to top' }).first().click();
await fr.waitForTimeout(500);
const moved = await fr.evaluate((rowSel) =>
  [...document.querySelectorAll(rowSel)].filter((n) => !n.hidden).map((n) => n.dataset.key)[0] ?? '', ROW);
ok(moved === firstKey && !!firstKey, 'the row menu moves a row to the top', `${firstKey} -> ${moved}`);

await fr.locator('.wl-tool').nth(1).click();          // columns
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: 'Turnover' }).first().click();
await fr.waitForTimeout(400);
const putAway = await fr.evaluate((rowSel) => {
  const cell = document.querySelector(`${rowSel} .wl-vol`);
  return { hidden: !cell || cell.offsetParent === null, stored: localStorage.getItem('orderflow.watchlistPrefs.v2') ?? '' };
}, ROW);
ok(putAway.hidden, 'the column menu puts turnover away');
ok(/"turnover":false/.test(putAway.stored), 'and the choice is remembered');

await fr.locator('.wl-tool').nth(2).click();          // the rest
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: 'Find in this list' }).first().click();
await fr.waitForTimeout(300);
ok(await fr.evaluate(() => !!document.querySelector('.wl.finding')), 'the menu can summon the filter too');

console.log(bad ? `\n${bad} failed` : '\nwatchlist: every check passed');
await browser.close();
process.exit(bad ? 1 : 0);
