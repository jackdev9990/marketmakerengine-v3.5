/* PROBE 20s: the DOM door asks.
 * Owner: "why isnt there an instruments menu before so i can choose either bybit or hl or other
 * exchange to view the dom on a specific pair?"
 * 1. phone: + -> DOM row -> the INSTRUMENT PICKER appears (venue pills: Bybit / Hyperliquid /
 *    ...) -> tap Hyperliquid -> pick BTC -> the ladder mounts as "BTC hyperliquid".
 * 2. the reach pill still flips combine on the HL book.
 * 3. regression: a SAVED DOM tab (fresh:true + view/symbol/venue) reloads straight - no ask.
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';

const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
let shotN = 0;
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/s45-20s-${name}.png`, Buffer.from(cap.data, 'base64'));
  shotN++;
};
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const combineStored = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return s?.domWin?.combine;
});

/* the ?view= query makes the phone chrome build the tab strip on a fresh boot */
await page.goto(BASE + '/chart.html?view=book&symbol=BTCUSD&venue=bybit', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);

let plus = null;
for (let k = 0; k < 12 && !plus; k++) {
  plus = await page.evaluate(() => {
    const b = document.querySelector('.mtabs-add');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return r.width > 4 && r.top >= 0 && r.bottom <= innerHeight ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });
  if (!plus) { await tap(195, 836); await page.waitForTimeout(1000); }
}
console.log('+ button:', JSON.stringify(plus));
if (!plus) throw new Error('no + button');
await tap(plus.x, plus.y);
await page.waitForSelector('.msheet', { timeout: 10000 });
await page.waitForTimeout(900);
const domRow = await page.evaluate(() => {
  const leaves = [...document.querySelectorAll('.msheet *')].filter((r) => r.textContent.trim() === 'DOM');
  if (!leaves.length) return null;
  let n = leaves[leaves.length - 1];
  for (let k = 0; k < 5 && n.parentElement; k++) {
    n = n.parentElement;
    if (n.getBoundingClientRect().height >= 34) break;
  }
  const r = n.getBoundingClientRect();
  return r.height > 20 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
});
console.log('DOM row:', JSON.stringify(domRow));
if (!domRow) throw new Error('no DOM row');
await tap(domRow.x, domRow.y);

/* THE FIX: the picker must appear now, not the ladder - on the phone it is the .ipp-root sheet */
await page.waitForSelector('.ipp-root', { state: 'visible', timeout: 15000 });
/* the catalogue arrives over the wire - wait for the list to actually have rows */
await page.waitForFunction(() => document.querySelectorAll('.ipp-root .iprow').length > 0, null, { timeout: 20000 });
await page.fill('.ipp-input', 'BTC');
await page.waitForTimeout(1200);
const venues = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ipp-root .iprow')].map((r) => r.textContent);
  return {
    bybit: rows.some((t) => /bybit/i.test(t)),
    hl: rows.some((t) => /hyperliquid/i.test(t)),
    sample: rows.slice(0, 3).map((t) => t.slice(0, 40)),
  };
});
console.log('1 picker up. rows name venues:', JSON.stringify(venues));
console.log('   ' + (venues.bybit && venues.hl ? 'OK' : 'FAIL'));
await shot('picker');

/* pick the Hyperliquid BTC row - the venue is part of the row, exactly the chooser he asked for */
const row = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ipp-root .iprow')]
    .filter((r) => /hyperliquid/i.test(r.textContent) && /BTC(?!USD|USDT)/i.test(r.textContent));
  const r = (rows[0] ?? document.querySelector('.ipp-root .iprow'))?.getBoundingClientRect();
  return r ? { x: r.left + Math.min(80, r.width / 2), y: r.top + r.height / 2 } : null;
});
console.log('HL BTC row:', JSON.stringify(row));
if (!row) throw new Error('no hyperliquid BTC row');
await tap(row.x, row.y);

/* the ladder mounts as BTC hyperliquid */
await page.waitForSelector('.bookview canvas', { state: 'attached', timeout: 20000 });
await page.waitForTimeout(5000);
const head = await page.evaluate(() => document.querySelector('.bookview-sym')?.textContent ?? '');
const cv = await page.evaluate(() => {
  const c = document.querySelector('.bookview canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { left: r.left, top: r.top, w: r.width, h: r.height };
});
console.log('2 ladder head:', JSON.stringify(head), '| canvas:', JSON.stringify(cv));
console.log('   ' + (/hyperliquid/i.test(head) ? 'OK' : 'FAIL'));
await shot('hl-ladder');

/* the reach pill still flips combine on the HL book */
const before = await combineStored();
let flippedAt = null;
for (const off of [20, 32, 46, 58, 70]) {
  await tap(cv.left + cv.w - off, cv.top + 13);
  await page.waitForTimeout(700);
  if (await combineStored() !== before) { flippedAt = off; break; }
}
const after = await combineStored();
console.log('3 pill on HL ladder: combine', JSON.stringify(before), '->', JSON.stringify(after),
  '| flipped at', flippedAt, before !== after ? 'OK' : 'FAIL');
await shot('hl-combined');

/* 20t: the combined book reads in USD - wait for it, then shoot FOLLOW (no pan: the whole
   +-5% book fits the column, 80k sits in frame), then a small pan for the far rows */
if (before !== after) {
  await page.waitForTimeout(4000);
  await shot('hl-usd-follow');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cv.left + 120, y: cv.top + 300 }] });
  for (let s = 1; s <= 5; s++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cv.left + 120, y: cv.top + 300 + s * 40 }] });
    await page.waitForTimeout(40);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1200);
  await shot('hl-usd-near');
}

/* REGRESSION: a SAVED DOM tab reloads straight - no picker in the way */
const page2 = await context.newPage();
await page2.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ fresh: true, view: 'book', symbol: 'BTCUSD', venue: 'bybit', market: 'inverse perp',
      timeframe: '15m', tick: 10, followNow: true, name: 'BTCUSD Bybit' }],
    active: 0,
  }));
});
await page2.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page2.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page2.waitForTimeout(6000);
const restore = await page2.evaluate(() => ({
  bv: !!document.querySelector('.bookview'),
  picker: !!document.querySelector('.ip-root'),
  sym: document.querySelector('.bookview-sym')?.textContent ?? null,
}));
console.log('4 saved DOM tab reload: mounts', restore.bv, '| picker in the way:', restore.picker, '|', JSON.stringify(restore.sym));
console.log('   ' + (restore.bv && !restore.picker ? 'OK' : 'FAIL'));

console.log('errors:', errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
console.log('PROBE20S DONE (screenshots:', shotN + ')');
