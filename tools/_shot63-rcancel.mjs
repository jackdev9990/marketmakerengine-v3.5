/* 21z.63: the drawing tools' right-click CANCEL - the owner: "I hold left click, and then it
   deploys it, and then I drag it out to measure something real quick. And then I right click,
   then it disappears. But if I click left click again, it deploys the thing where I measured
   it... I want so when I click right click while I half deployed to measure something it
   removes it." Drives prod with real mouse gestures:
     1. arm Measure, press-drag-release            -> 1 drawing committed
     2. press-drag, RIGHT-CLICK mid-drag, release  -> still 1 drawing, no chart menu (THE FIX)
     3. left click (arms a draft), right-click,    -> still 1 drawing (the parked anchor died:
        left click elsewhere                          no resurrection from the old anchor)
     4. fresh drag after the cancels               -> 2 drawings, new anchor != the old anchor
     5. Escape still cancels an armed draft        -> still 2 drawings (regression guard)
   Drawings are counted in localStorage orderflow.drawings.* (persist() is the system of record).
   Run: node tools/_shot63-rcancel.mjs [before|after] */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'before';
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
let bad = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) bad = 1; };
const cnt = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('orderflow.drawings.'))
  .reduce((a, k) => { try { const v = JSON.parse(localStorage.getItem(k)); return a + (Array.isArray(v) ? v.length : 0); } catch { return a; } }, 0));
const last = () => page.evaluate(() => { const k = Object.keys(localStorage).find((k) => k.startsWith('orderflow.drawings.'));
  const v = k ? JSON.parse(localStorage.getItem(k)) : []; return v.length ? v[v.length - 1] : null; });
const menuOpen = () => page.evaluate(() => !!document.querySelector('.ctxmenu'));
const R = { x: 0, y: 0 };

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m',
      name: '', tpoMode: false, liqMode: false, followNow: true, tick: 8, shown: {} }],
    active: 0,
  }));
});
await page.goto('https://app.liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
console.log('REL:', await page.evaluate(() => window.__REL));
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y }; });
R.x = rect.x; R.y = rect.y;
const at = (dx, dy) => ({ x: R.x + dx, y: R.y + dy });
const MEASURE = '.rail button.tool[aria-label="Measure tool"]';
/* __PART2__ */
/* 1. press-drag-release commits one measure */
await page.click(MEASURE);
await page.mouse.move(at(300, 300).x, at(300, 300).y);
await page.mouse.down();
for (let i = 1; i <= 6; i++) await page.mouse.move(at(300 + i * 66, 300 + i * 33).x, at(300 + i * 66, 300 + i * 33).y);
await page.mouse.up();
await page.waitForTimeout(300);
ok('1. press-drag-release commits one measure', (await cnt()) === 1);

/* 2. right-click MID-DRAG kills the half-deployed measure */
await page.click(MEASURE);
await page.mouse.move(at(350, 550).x, at(350, 550).y);
await page.mouse.down();
for (let i = 1; i <= 5; i++) await page.mouse.move(at(350 + i * 70, 550 - i * 20).x, at(350 + i * 70, 550 - i * 20).y);
await page.mouse.click(at(700, 450).x, at(700, 450).y, { button: 'right' });
await page.waitForTimeout(250);
const menuMid = await menuOpen();
await page.mouse.up();
await page.waitForTimeout(300);
ok('2a. right-click mid-drag opens no menu', !menuMid);
ok('2b. the half-drawn measure is gone, not committed', (await cnt()) === 1);

/* 3. a parked draft (click with no drag) dies on right-click: no resurrection on the next click */
await page.click(MEASURE);
await page.mouse.click(at(500, 400).x, at(500, 400).y);
await page.waitForTimeout(150);
await page.mouse.click(at(600, 420).x, at(600, 420).y, { button: 'right' });
await page.waitForTimeout(200);
await page.mouse.click(at(950, 450).x, at(950, 450).y);
await page.waitForTimeout(300);
ok('3. right-click kills the parked draft - next click does not deploy the old anchor', (await cnt()) === 1);

/* 4. the tool still works after all that cancelling */
await page.click(MEASURE);
await page.mouse.move(at(1150, 300).x, at(1150, 300).y);
await page.mouse.down();
for (let i = 1; i <= 5; i++) await page.mouse.move(at(1150 + i * 40, 300 + i * 40).x, at(1150 + i * 40, 300 + i * 40).y);
await page.mouse.up();
await page.waitForTimeout(300);
const d1 = await page.evaluate(() => { const k = Object.keys(localStorage).find((k) => k.startsWith('orderflow.drawings.'));
  const v = k ? JSON.parse(localStorage.getItem(k)) : []; return v[0] || null; });
const d2 = await last();
ok('4. a fresh measure commits after the cancels', (await cnt()) === 2 && !!d2);
ok('4b. its anchor is the NEW press, not an old one', !!d1 && !!d2 && !!d2.points?.[0] && !!d1.points?.[0]
  && (d2.points[0].t !== d1.points[0].t || d2.points[0].price !== d1.points[0].price));

/* 5. Escape still cancels an armed draft */
await page.click(MEASURE);
await page.mouse.click(at(400, 250).x, at(400, 250).y);
await page.waitForTimeout(150);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.mouse.click(at(600, 260).x, at(600, 260).y);
await page.waitForTimeout(300);
ok('5. Escape still cancels an armed draft', (await cnt()) === 2);

await page.screenshot({ path: join(P, `r21z63-rc-${tag}.png`), clip: { x: 0, y: 0, width: 1680, height: 950 } });
writeFileSync(join(P, `r21z63-rc-${tag}.json`), JSON.stringify({ tag, rel: await page.evaluate(() => window.__REL), bad, errs }, null, 1));
console.log('errors:', errs.length);
await browser.close();
process.exitCode = bad;
console.log('done', tag);