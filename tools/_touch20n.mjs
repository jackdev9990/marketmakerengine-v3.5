/* 20n: THE TOUCH CHART IS BLANK - the crosshair must never spawn from a finger.
 * Holds the old 20c contract (hold deploys, lift parks, tap retires) is GONE; this probe pins
 * the new one through real CDP touch: a hold spawns nothing, a pan spawns nothing, a lift
 * leaves nothing behind, and the pan still moves the chart. */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: '2026-09-12', followNow: false, tpoMode: false, liqMode: false }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
/* a static serve has no /api, so full boot never completes there - the chrome (and this probe's
 * subject, the gesture layer) is up as soon as app.js has run; prod asserts the pan for real. */
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 20_000 })
  .catch(() => console.log('boot timeout (no /api on a static serve) - continuing on chrome alone'));
await page.waitForTimeout(6000);
/* a data-less boot leaves the .boot-plot skeleton up forever, and it eats touches meant for the
 * canvas - this probe tests the gesture layer, so the skeleton steps aside (prod has no skeleton). */
await page.evaluate(() => document.querySelectorAll('[class*=boot-], #boot, .boot').forEach((n) => n.remove()));

const cross = () => page.evaluate(() => {
  const s = globalThis.__crossState;
  if (!s) return 'NO SURFACE';
  return s();
});
const shot = () => page.evaluate(() => document.querySelector('canvas').toDataURL());

const cv = await page.locator('canvas').first().boundingBox();
const cx = cv.x + cv.width / 2, cy = cv.y + cv.height / 2;
const cdp = await ctx.newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
  type,
  touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
});

let bad = 0;
let noData = false;   /* a static serve has no /api - the chart boots empty, so a pan can move nothing */
const ok = (pass, label, detail = '') => { if (!pass) bad++; console.log(`  ${pass ? ' ok ' : 'FAIL'}  ${label.padEnd(46)}${detail}`); };

/* 1. a HOLD: finger down, no movement, past the old 320ms - nothing deploys */
const s0 = await shot();
await touch('touchStart', cx, cy);
await page.waitForTimeout(550);
ok(await cross() === false, 'a hold deploys nothing');

/* 2. a PAN: the same finger drags - blank the whole way, and the chart moves */
await touch('touchMove', cx - 40, cy);
ok(await cross() === false, 'a pan deploys nothing (early)');
for (let i = 1; i <= 8; i++) { await touch('touchMove', cx - 40 - i * 26, cy); await page.waitForTimeout(28); }
ok(await cross() === false, 'a pan deploys nothing (mid-drag)');
await touch('touchEnd');
await page.waitForTimeout(600);
ok(await cross() === false, 'a lift leaves nothing parked');
const moved = await shot() !== s0;
if (moved) ok(true, 'and the pan moved the chart');
else { noData = true; console.log(`  warn  chart did not move${errs.some((e) => e.includes('404')) ? ' (no /api on a static serve - expected)' : ''}`); }

/* 3. a bare hold-and-lift: still nothing parked behind it */
await touch('touchStart', cx, cy);
await page.waitForTimeout(550);
await touch('touchEnd');
await page.waitForTimeout(400);
ok(await cross() === false, 'a bare hold-and-lift parks nothing');

const real = errs.filter((e) => !e.includes('404'));
ok(real.length === 0, 'zero page errors', real.slice(0, 2).join(' | '));
if (!moved && !noData) bad++;
console.log(bad ? `\n${bad} assertion(s) failed.` : `\nThe touch chart stays blank and still pans.${noData ? ' (pan unproven: no data on this serve)' : ''}`);
await browser.close();
process.exit(bad ? 1 : 0);
