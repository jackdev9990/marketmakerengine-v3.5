/* 21z.4: the trade surface's FEEL gate - the sheet's spring curve and the label-armed haptics,
 * and proof the armed labels still DRIVE the real flows (a label that only ticks and never opens
 * would pass a presence check while breaking the phone).
 *   BASE=http://127.0.0.1:8125 node tools/_feel21z4.mjs [prefix]
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const PREFIX = process.argv[2] ?? 'feel';
const BASE = process.env.BASE ?? 'http://127.0.0.1:8125';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 250)));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  const t = m.text();
  if (t.includes('Failed to load resource')) return;   /* static server: no /api behind it */
  errs.push('console: ' + t.slice(0, 250));
});

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true, tpoMode: false, liqMode: false }], active: 0 }));
});
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout'));
await page.waitForTimeout(3000);
mkdirSync('_mrk', { recursive: true });
const shot = (name) => page.screenshot({ path: `_mrk/${PREFIX}-${name}.png` });
let failed = 0;
const check = (name, ok, detail) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${ok || detail == null ? '' : `  <- ${detail}`}`); if (!ok) failed++; };

/* Open the trade sheet from the phone hub. */
await page.evaluate(() => {
  const m = [...document.querySelectorAll('#dock button')].find((b) => (b.textContent || '').trim() === 'Menu');
  if (m) m.click();
});
await page.waitForTimeout(1100);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.ahub-back button')].find((x) => (x.textContent || '').trim() === 'Trade');
  if (b) b.click();
});
await page.waitForTimeout(1600);

const openState = await page.evaluate(() => ({
  sheetOpen: !!document.querySelector('.tsheet.open'),
  ease: getComputedStyle(document.querySelector('.tsheet.open')).transitionTimingFunction,
  dur: getComputedStyle(document.querySelector('.tsheet.open')).transitionDuration,
  armed: Object.fromEntries([
    '.tpill-side.sell', '.tpill-side.buy', '.tpill-mid', '.tsheet-tab', '.tradepanel .tp-x',
  ].map((s) => [s, !!document.querySelector(`${s} .haptic-switch`)])),
  tabCount: document.querySelectorAll('.tsheet-tab .haptic-switch').length,
  submitIsButton: document.querySelector('.hdt-submit')?.tagName === 'BUTTON'
    && !document.querySelector('.hdt-submit .haptic-switch'),
  submitText: document.querySelector('.hdt-submit')?.textContent ?? null,
}));
check('sheet opens', openState.sheetOpen);
check('open transition is the house sheet curve (320ms)', openState.ease.includes('0.32, 0.72') && openState.dur === '0.32s', `${openState.ease} / ${openState.dur}`);
for (const [sel, armed] of Object.entries(openState.armed)) check(`armed label: ${sel}`, armed);
check('both sheet tabs armed', openState.tabCount === 2, String(openState.tabCount));
check('submit stays a real button, unarmed', openState.submitIsButton);
check('submit still speaks its state', !!openState.submitText, openState.submitText);
await shot('01-open');
/* The armed X must still close: a label that only ticks and never acts is a broken close. */
await page.evaluate(() => document.querySelector('.tradepanel .tp-x')?.click());
await page.waitForTimeout(900);
const closed = await page.evaluate(() => ({
  pillShown: !!document.querySelector('.tpill') && document.querySelector('.tpill').hidden === false,
  dur: getComputedStyle(document.querySelector('.tsheet')).transitionDuration,
  midStillArmed: !!document.querySelector('.tpill-mid .haptic-switch'),
}));
check('armed X closes to the pill', closed.pillShown);
check('close transition is the short leg (240ms)', closed.dur === '0.24s', closed.dur);
check('mid chip still armed after its repaint', closed.midStillArmed);
await shot('02-pill');

/* The armed Sell door must still open + preselect. */
await page.evaluate(() => document.querySelector('.tpill-side.sell')?.click());
await page.waitForTimeout(900);
const viaDoor = await page.evaluate(() => ({
  sheetOpen: !!document.querySelector('.tsheet.open'),
  shortOn: !!document.querySelector('.tradepanel .hdt-side.sell.on'),
}));
check('armed Sell door opens the sheet', viaDoor.sheetOpen);
check('door preselects Short', viaDoor.shortOn);
await shot('03-sell-door');

/* The armed mid chip opens without touching the side. */
await page.evaluate(() => document.querySelector('.tradepanel .tp-x')?.click());
await page.waitForTimeout(700);
await page.evaluate(() => document.querySelector('.tpill-mid')?.click());
await page.waitForTimeout(900);
const viaMid = await page.evaluate(() => ({
  sheetOpen: !!document.querySelector('.tsheet.open'),
  shortStillOn: !!document.querySelector('.tradepanel .hdt-side.sell.on'),
}));
check('armed mid chip opens the sheet', viaMid.sheetOpen);
check('mid chip leaves the side alone (still Short)', viaMid.shortStillOn);

/* The dim stays a plain click-away and still closes. */
await page.evaluate(() => document.querySelector('.tsheet-back')?.click());
await page.waitForTimeout(900);
const viaBack = await page.evaluate(() => !!document.querySelector('.tpill') && document.querySelector('.tpill').hidden === false);
check('dim tap still closes', viaBack);

/* Drag-dismiss finishes the close (Android pulses - not assertable here). */
await page.evaluate(() => document.querySelector('.tpill-mid')?.click());
await page.waitForTimeout(900);
const grab = await page.evaluate(() => {
  const g = document.querySelector('.tsheet-grab');
  if (!g) return null;
  const r = g.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
if (grab) {
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x, grab.y + 140, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(900);
}
const dismissed = await page.evaluate(() => !!document.querySelector('.tpill') && document.querySelector('.tpill').hidden === false);
check('drag-dismiss still closes', dismissed);

console.log(`PAGE ERRORS: ${errs.length}`);
for (const e of errs.slice(0, 8)) console.log('  ', e);
console.log(failed === 0 && errs.length === 0 ? 'PASS: the trade surface talks back' : `FAIL: ${failed} checks, ${errs.length} errors`);
await browser.close();
process.exit(failed === 0 && errs.length === 0 ? 0 : 1);
