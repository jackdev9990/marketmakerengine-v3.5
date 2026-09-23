/* 21l: the phone trade sheet + pill on PROD - open from the hub, tab to Positions, close by X,
 * reopen by pill, dismiss by drag; geometry + screenshots at every step.
 *   BASE=https://liquiditycharts.xyz node tools/_mtrade21.mjs [prefix]
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const PREFIX = process.argv[2] ?? 'mt';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 250)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 250)); });

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true, tpoMode: false, liqMode: false }], active: 0 }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout'));
await page.waitForTimeout(4000);
mkdirSync('_mrk', { recursive: true });

const shot = (name) => page.screenshot({ path: `_mrk/${PREFIX}-${name}.png` });
const geom = () => page.evaluate(() => {
  const r = (s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return (b.width && b.height) ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : { hidden: true };
  };
  return {
    viewport: { w: innerWidth, h: innerHeight },
    sheet: r('.tsheet'),
    pill: r('.tpill'),
    tradepanel: r('.tradepanel'),
    exacc: r('.exacc'),
    mobilebar: r('.mobilebar'),
    main: r('.stage main'),
  };
});
const openHubTrade = async () => {
  await page.evaluate(() => {
    const m = [...document.querySelectorAll('#dock button')].find((b) => (b.textContent || '').trim() === 'Menu');
    if (m) m.click();
  });
  await page.waitForTimeout(1100);
  await shot('02-hub');
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.ahub-back button')].find((x) => (x.textContent || '').trim() === 'Trade');
    if (b) b.click();
  });
  await page.waitForTimeout(1600);
};

await shot('01-chart');
console.log('BEFORE:', JSON.stringify(await geom()));

await openHubTrade();
await shot('03-sheet-open');
console.log('OPEN:', JSON.stringify(await geom()));

/* Positions tab: the exacc should live INSIDE the sheet. */
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.tsheet-tab')].find((b) => (b.textContent || '').trim() === 'Positions');
  if (t) t.click();
});
await page.waitForTimeout(700);
await shot('04-positions');
console.log('BOOK:', JSON.stringify(await geom()));

/* Back to Trade, close by the header X, expect pill + intact chart. */
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.tsheet-tab')].find((b) => (b.textContent || '').trim() === 'Trade');
  if (t) t.click();
});
await page.waitForTimeout(400);
await page.evaluate(() => document.querySelector('.tradepanel .tp-x')?.click());
await page.waitForTimeout(900);
await shot('05-closed-pill');
console.log('CLOSED:', JSON.stringify(await geom()));

/* Reopen by the toolbar's middle chip (the Sell/Buy doors are checked separately below). */
await page.evaluate(() => document.querySelector('.tpill-mid')?.click());
await page.waitForTimeout(900);
await shot('06-reopened');
console.log('REOPEN:', JSON.stringify(await geom()));

/* Drag the grabber down 140px: the sheet must finish the close. */
const grab = await page.evaluate(() => {
  const g = document.querySelector('.tsheet-grab');
  const r = g.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
await page.mouse.move(grab.x, grab.y);
await page.mouse.down();
await page.mouse.move(grab.x, grab.y + 70, { steps: 5 });
await page.mouse.move(grab.x, grab.y + 140, { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(900);
await shot('07-drag-dismissed');
console.log('DRAGGED:', JSON.stringify(await geom()));

/* The Sell DOOR preselects the short side: sheet up with the ticket's Short tab lit. */
await page.evaluate(() => document.querySelector('.tpill-side.sell')?.click());
await page.waitForTimeout(900);
const sellSide = await page.evaluate(() => ({
  sheetOpen: !!document.querySelector('.tsheet.open'),
  shortOn: !!document.querySelector('.tradepanel .hdt-side.sell.on'),
  longOn: !!document.querySelector('.tradepanel .hdt-side.buy.on'),
}));
console.log('SELL-SIDE:', JSON.stringify(sellSide));
await shot('08-sell-door');
await page.evaluate(() => document.querySelector('.tradepanel .tp-x')?.click());
await page.waitForTimeout(700);

/* And the Buy door: sheet up again, Long lit. */
await page.evaluate(() => document.querySelector('.tpill-side.buy')?.click());
await page.waitForTimeout(900);
const buySide = await page.evaluate(() => ({
  sheetOpen: !!document.querySelector('.tsheet.open'),
  longOn: !!document.querySelector('.tradepanel .hdt-side.buy.on'),
}));
console.log('BUY-SIDE:', JSON.stringify(buySide));
await shot('09-buy-door');

console.log('PAGE ERRORS:', errs.length);
for (const e of errs.slice(0, 8)) console.log('  ', e);
await browser.close();