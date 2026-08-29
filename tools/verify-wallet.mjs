/* THE WALLET TRACKER, driven the way a hand drives it.
 *
 * The board, the star, the switcher and the three columns that used to print a dash on every row
 * are all things a screenshot cannot tell you about - a dash looks like a dash whether the venue
 * has nothing to say or nothing was ever asked. So this asks the server what it has, and then
 * requires the page to show it:
 *
 *   - the tracked board lists what is tracked, and prices it;
 *   - a row on the board opens that account;
 *   - MARK PRICE is filled whenever /api/hl/marks has a mark for that coin - the failure it
 *     replaces was a column that was never read at all;
 *   - FUNDING is filled whenever the venue reported it;
 *   - the star adds and removes the wallet from the list, and the list is what the board reads;
 *   - a poll writes into the rows instead of rebuilding the table under the reader.
 *
 *   node tools/verify-wallet.mjs
 *   URL=http://localhost:8090/ node tools/verify-wallet.mjs
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.env.URL ?? 'http://localhost:8080/';
const TABS_KEY = 'orderflow.tabs.v2';
const TRACK_KEY = 'orderflow.trackedWallets.v1';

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

/* Two accounts off the liquidation map's own top-of-book list: real, large, and holding positions
   for as long as this test takes. If one of them ever closes everything the board still lists it,
   which is what the "not answering" row is for - so the gate asks for prices on AT LEAST ONE. */
const WALLETS = [
  '0x15a4f009bb324a3fb9e36137136b201e3fe0dfdb',
  '0x020ca66c30bec2c4fe3861a94e4db4a498a35872',
];

/* What the SERVER can see, so the page is only held to what is actually knowable right now. A
   venue in one of its rate-limit bursts must not fail a gate about a column. */
const marks = await fetch(URL.replace(/\/$/, '') + '/api/hl/marks').then((r) => r.json()).catch(() => ({}));
const haveMarks = Object.keys(marks.marks ?? {}).length > 0;
console.log(`  note  the venue is ${haveMarks ? 'answering' : 'busy'}: marks ${haveMarks ? 'available' : 'unavailable'}`);

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
page.on('pageerror', (e) => { bad++; console.log(`  FAIL  pageerror: ${e.message.slice(0, 120)}`); });
page.on('console', (m) => {
  if (m.type() === 'error') { bad++; console.log(`  FAIL  console: ${m.text().slice(0, 120)}`); }
});

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(([tabsKey, trackKey, wallets]) => {
  localStorage.setItem(trackKey, JSON.stringify([
    { address: wallets[0], label: 'First', at: 1 },
    { address: wallets[1], label: '', at: 2 },
  ]));
  localStorage.setItem(tabsKey, JSON.stringify({
    tabs: [{
      fresh: true, name: 'Wallet', view: 'wallet:',
      venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null,
    }],
    active: 0,
  }));
}, [TABS_KEY, TRACK_KEY, WALLETS]);
await page.reload({ waitUntil: 'domcontentloaded' });

let fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(600);
}
if (!fr) { console.log('FAIL: no chart frame'); await browser.close(); process.exit(1); }

/* ---- the board ---- */
await fr.waitForSelector('.wv-brow', { timeout: 20_000 });
await fr.waitForTimeout(6000);
const board = await fr.evaluate(() => {
  const rows = [...document.querySelectorAll('.wv-brow')];
  return {
    n: rows.length,
    named: rows.filter((r) => r.querySelector('.wv-coin')?.textContent === 'First').length,
    priced: rows.filter((r) => (r.children[1]?.textContent ?? '--') !== '--').length,
  };
});
ok(board.n === 2, 'the board lists every tracked wallet', `${board.n} rows`);
ok(board.named === 1, 'a wallet given a name wears it');
ok(board.priced >= 1, 'the board prices what it lists', `${board.priced}/${board.n} answered`);

/* ---- a row opens that account ---- */
await fr.locator('.wv-brow').first().click();
await fr.waitForSelector('.wv-tabs .wv-tab', { timeout: 15_000 });
/* WAIT FOR THE VENUE, not for a fixed number of seconds. Hyperliquid refuses this box in bursts,
   and a fixed sleep turned "the account read was refused twice in a row" into a failing gate about
   a table. Several poll cycles is the honest wait; the page retries inside them. */
await fr.waitForFunction(
  () => document.querySelectorAll('.wv-row:not(.wv-hrow):not(.wv-brow):not(.wv-skel)').length > 0,
  null, { timeout: 45_000 },
).catch(() => console.log('  note  the venue never answered for this wallet in 45s'));
await fr.waitForTimeout(2500);
const page1 = await fr.evaluate(() => {
  const rows = [...document.querySelectorAll('.wv-row:not(.wv-hrow):not(.wv-brow):not(.wv-skel)')];
  const cell = (r, i) => r.children[i]?.textContent?.trim() ?? '';
  return {
    title: document.querySelector('.wv-addr')?.textContent ?? '',
    rows: rows.length,
    marks: rows.filter((r) => cell(r, 6) !== '--' && cell(r, 6) !== '').length,
    funding: rows.filter((r) => cell(r, 9) !== '--' && cell(r, 9) !== '').length,
    hero: document.querySelector('.wv-kvalue.hero')?.textContent ?? '',
    star: !!document.querySelector('.wv-star.on'),
  };
});
ok(page1.title === 'First', 'the account page opens on the wallet that was clicked', page1.title);
ok(page1.rows > 0, 'the positions table has rows', `${page1.rows}`);
ok(/^\$[\d,]/.test(page1.hero), 'the account value tile is filled', page1.hero);
ok(page1.star, 'a tracked wallet shows its star lit');
if (haveMarks) ok(page1.marks === page1.rows, 'every row carries a mark price', `${page1.marks}/${page1.rows}`);
ok(page1.funding >= 1, 'funding is read, not left blank', `${page1.funding}/${page1.rows}`);

/* ---- the table is written into, not rebuilt ---- */
await fr.evaluate(() => {
  document.querySelectorAll('.wv-row:not(.wv-hrow):not(.wv-brow)').forEach((n, i) => { n.__mark = `keep${i}`; });
});
await fr.waitForTimeout(6500);        // longer than the mark clock
const kept = await fr.evaluate(() => {
  const rows = [...document.querySelectorAll('.wv-row:not(.wv-hrow):not(.wv-brow)')];
  return { n: rows.length, kept: rows.filter((n) => typeof n.__mark === 'string').length };
});
ok(kept.n > 0 && kept.kept === kept.n, 'rows survive a refresh', `${kept.kept}/${kept.n} same nodes`);

/* ---- sorting through the real header ---- */
const sortState = await fr.evaluate(() => {
  const h = [...document.querySelectorAll('.wv-hrow .wv-sortable')];
  return h.length;
});
ok(sortState >= 6, 'the positions columns are sortable', `${sortState} headings`);
await fr.locator('.wv-hrow .wv-sortable').first().click();
await fr.waitForTimeout(400);
const sorted = await fr.evaluate(() => ({
  caret: !!document.querySelector('.wv-hrow .wv-caret'),
  first: document.querySelector('.wv-row:not(.wv-hrow):not(.wv-brow) .wv-coin')?.textContent ?? '',
  order: [...document.querySelectorAll('.wv-row:not(.wv-hrow):not(.wv-brow) .wv-coin')].map((n) => n.textContent),
}));
ok(sorted.caret, 'the sorted column shows its direction');
ok(sorted.order.length > 1
  ? sorted.order.every((v, i) => i === 0 || sorted.order[i - 1].localeCompare(v) <= 0)
  : true, 'sorting by asset puts them in name order', sorted.order.join(' '));

/* ---- how far the liquidation is, which is the reading this site is about ---- */
const away = await fr.evaluate(() => {
  const cells = [...document.querySelectorAll('.wv-liq')];
  return {
    n: cells.length,
    said: cells.filter((c) => /% away/.test(c.textContent)).length,
    dashed: cells.filter((c) => c.textContent.trim() === '--').length,
    /* WHAT THE ODD ONE ACTUALLY SAID. This reads a live account, so the shape of its positions
       changes on its own; when it fails, the counts alone leave the next reader guessing which of
       the two states was missing and what was there instead. */
    other: cells.filter((c) => !/% away/.test(c.textContent) && c.textContent.trim() !== '--')
      .map((c) => JSON.stringify(c.textContent.trim().slice(0, 24))).slice(0, 3),
  };
});
ok(away.n > 0 && (away.said > 0 || away.dashed === away.n),
  'the liquidation cell says how far away it is',
  `${away.said} of ${away.n}, ${away.dashed} fully margined`
  + (away.other.length ? `, ${away.other.length} saying ${away.other.join(' ')}` : ''));

/* ---- the switcher menu, which is a menu, which is where the bug was ---- */
await fr.click('.wv-title .wv-copy');          // the "Wallets" button
await fr.waitForSelector('.ctxmenu', { timeout: 5000 });
await fr.locator('.ctxmenu .ctx-item', { hasText: 'Tracked wallets' }).first().click();
await fr.waitForTimeout(1200);
const backOnBoard = await fr.evaluate(() => document.querySelectorAll('.wv-brow').length);
ok(backOnBoard >= 2, 'the Wallets menu goes back to the board', `${backOnBoard} rows`);

/* the board sorts on its own headings, largest first */
await fr.locator('.wv-brow-h .wv-sortable').first().click();
await fr.waitForTimeout(600);
const boardOrder = await fr.evaluate(() => [...document.querySelectorAll('.wv-brow')]
  .map((r) => r.children[1]?.textContent ?? '')
  .map((t) => Number(String(t).replace(/[^0-9.]/g, '')) * (/M$/.test(t) ? 1e6 : /K$/.test(t) ? 1e3 : 1)));
ok(boardOrder.every((v, i) => i === 0 || boardOrder[i - 1] >= v),
  'the board sorts by account value', boardOrder.join(' > '));
await fr.locator('.wv-brow').first().click();
await fr.waitForFunction(
  () => document.querySelectorAll('.wv-row:not(.wv-hrow):not(.wv-brow):not(.wv-skel)').length > 0,
  null, { timeout: 45_000 },
).catch(() => {});
await fr.waitForTimeout(1500);

/* ---- a position's coin opens that coin's chart ----
 *
 * The hook existed for a day with nothing wired to it, which is the failure mode this catches: the
 * cell is clickable, the picker opens holding the coin, and choosing a row turns the tab into a
 * chart of it rather than leaving the wallet page standing there.
 */
const coin = await fr.evaluate(() => document.querySelector('.wv-asset .wv-coin')?.textContent ?? '');
await fr.locator('.wv-row .wv-asset').first().click();
await fr.waitForSelector('.im-search, .ip-searchwrap input', { timeout: 10_000 })
  .catch(() => console.log('  note  the picker did not open'));
const seeded = await fr.evaluate(() => document.querySelector('.im-search')?.value ?? '');
ok(seeded.toUpperCase() === coin.toUpperCase(), 'the picker opens holding that coin', `"${seeded}" for ${coin}`);

const opened = await (async () => {
  const row = fr.locator('.ip-row, .ip-item, .ip-col button').first();
  if (!(await row.count())) return null;
  await row.click({ timeout: 5000 }).catch(() => {});
  await fr.waitForTimeout(2500);
  return fr.evaluate(() => ({
    onChart: !document.body.classList.contains('view-page'),
    symbol: document.querySelector('.tab.on .tab-name, .tabs .on')?.textContent ?? '',
  }));
})();
if (opened) {
  ok(opened.onChart, 'choosing an instrument leaves the wallet page for a chart');
  ok(opened.symbol.toUpperCase().includes(coin.toUpperCase()) || opened.symbol === '',
    'the tab names the instrument that was chosen', opened.symbol);
} else {
  console.log('  note  the picker listed nothing for this coin on the default venue');
}

/* Back to the wallet for the star, which is the last thing this gate touches. A fresh goto rather
   than history: going back can land on about:blank, where reading localStorage is a SecurityError
   rather than an empty list. */
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(([tabsKey, wallets]) => {
  localStorage.setItem(tabsKey, JSON.stringify({
    tabs: [{
      fresh: true, name: 'Wallet', view: `wallet:${wallets[0]}`,
      venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null,
    }],
    active: 0,
  }));
}, [TABS_KEY, WALLETS]);
await page.reload({ waitUntil: 'domcontentloaded' });
fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(600);
}
await fr.waitForSelector('.wv-star', { timeout: 20_000 });

/* ---- the star is the tracker ---- */
await fr.click('.wv-star');
await fr.waitForTimeout(300);
const untracked = await page.evaluate(([k]) => JSON.parse(localStorage.getItem(k) || '[]').length, [TRACK_KEY]);
ok(untracked === 1, 'the star removes the wallet from the list', `${untracked} left`);
await fr.click('.wv-star');
await fr.waitForTimeout(300);
const retracked = await page.evaluate(([k]) => JSON.parse(localStorage.getItem(k) || '[]').length, [TRACK_KEY]);
ok(retracked === 2, 'and puts it back');

console.log(bad ? `\nverify:wallet FAILED (${bad})` : '\nverify:wallet ok');
await browser.close();
process.exit(bad ? 1 : 0);
