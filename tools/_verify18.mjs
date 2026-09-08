/* VERIFY session 18: instant picker (cached catalogue), popular-first + capped list + hint,
   haptic-armed close icons (label + hidden switch), tap-highlight transparent, commodity logos. */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
const cdp = await context.newCDPSession(page);
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

/* 1. FIRST picker open (cold cache) - this also writes the localStorage catalogue cache */
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(600);
const addHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => b.textContent.trim().includes('New chart'));
  if (!r) return null;
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (addHit) await tap(addHit.x, addHit.y);
await page.waitForSelector('.newtab', { timeout: 15000 });
await page.waitForTimeout(400);
const chartRow = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.newtab-mrow')].find((b) => /chart/i.test(b.textContent));
  if (!r) return null;
  const g = r.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 120), y: g.y + g.height / 2 };
});
if (chartRow) await tap(chartRow.x, chartRow.y);
await page.waitForSelector('.ipp-root', { timeout: 30000 });
const firstOpenMs = Date.now() - (chartRow ? 0 : 0);
await page.waitForTimeout(400);
const pk1 = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.iprow .iprow-sym')].slice(0, 6).map((n) => n.textContent.trim());
  const syms = [...document.querySelectorAll('.iprow .iprow-venue')].slice(0, 6).map((n) => n.textContent.trim());
  return { rows, syms, hint: !!document.querySelector('.iprow-hint'), count: document.querySelectorAll('.iprow').length };
});
console.log('FIRST-OPEN:', JSON.stringify(pk1), 'ms~' + firstOpenMs);
/* close picker + tab, so the second open measures the WARM cache */
const xHit = await page.evaluate(() => {
  const x = document.querySelector('.mtab.on .mtab-x');
  if (!x) return null;
  const g = x.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (xHit) await tap(xHit.x, xHit.y);
await page.waitForTimeout(800);

/* 2. SECOND open: catalogue cached -> rows appear fast */
const t0 = Date.now();
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(600);
const addHit2 = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => b.textContent.trim().includes('New chart'));
  if (!r) return null;
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (addHit2) await tap(addHit2.x, addHit2.y);
await page.waitForSelector('.newtab', { timeout: 15000 });
await page.waitForTimeout(300);
const chartRow2 = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.newtab-mrow')].find((b) => /chart/i.test(b.textContent));
  if (!r) return null;
  const g = r.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 120), y: g.y + g.height / 2 };
});
if (chartRow2) await tap(chartRow2.x, chartRow2.y);
await page.waitForSelector('.ipp-root', { timeout: 30000 });
await page.waitForSelector('.iprow', { timeout: 20000 });
const warmMs = Date.now() - t0;
console.log('WARM-OPEN ms:', warmMs);
ok('picker: warm open under 1.5s', warmMs < 1500);
const pk2 = await page.evaluate(() => {
  const first = document.querySelector('.iprow .iprow-sym')?.textContent?.trim();
  const th = getComputedStyle(document.querySelector('button') || document.body).webkitTapHighlightColor;
  const x = document.querySelector('.mtab.on .mtab-x');
  return {
    firstRow: first,
    highlight: th,
    tabXIsLabel: x ? x.tagName : 'none',
    switchArmed: x ? !!x.querySelector('.haptic-switch') : false,
    hint: !!document.querySelector('.iprow-hint'),
    rows: document.querySelectorAll('.iprow').length,
  };
});
console.log('PICKER2:', JSON.stringify(pk2));
ok('picker: BTC first on All', /BTC/i.test(pk2.firstRow || ''));
ok('picker: list capped with hint', pk2.hint && pk2.rows <= 401);
ok('close icons: no tap round', pk2.highlight === 'rgba(0, 0, 0, 0)' || pk2.highlight === 'transparent');
ok('close icons: haptic switch armed (label)', pk2.tabXIsLabel === 'LABEL' && pk2.switchArmed);
/* 3. commodity logos: ask, wait for the queue, then check bytes */
const logos = await page.evaluate(async () => {
  await fetch('/api/logos?syms=COPPER,NATGAS,GOLD').then((x) => x.json()).catch(() => null);
  const out = {};
  for (const s of ['COPPER', 'NATGAS', 'GOLD']) {
    for (let i = 0; i < 30; i++) {
      const r = await fetch('/api/logo/' + s, { method: 'HEAD' }).catch(() => null);
      if (r && r.ok) { out[s] = true; break; }
      await new Promise((res) => setTimeout(res, 1000));
    }
    if (!(s in out)) out[s] = false;
  }
  return out;
});
console.log('LOGOS:', JSON.stringify(logos));
ok('logos: copper has art', logos.COPPER === true);
ok('logos: natgas has art', logos.NATGAS === true);
ok('logos: gold has art', logos.GOLD === true);

ok('0 page errors', errs.length === 0);
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await browser.close();
console.log('VERIFY18 DONE');
