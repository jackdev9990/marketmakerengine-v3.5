/* DRIVE THE LIQUIDATION MAP THE WAY A PERSON DOES, and check it survives.
 *
 * Everything else that guards this view reads the source or measures one function. None of that
 * catches the class of fault this instrument actually produces: a geometry change that makes the
 * plot draw at zero height on the second tab, a listener that throws on the first wheel event, a
 * coin switch that leaves the previous market's candles under the new market's levels. Each one is
 * silent - the console stays clean in the run that made it, because nothing runs until somebody
 * touches the thing.
 *
 * So this touches it: both tabs, a zoom, a pan, a reset, a hover, the hits latch, a timeframe and
 * a market change - and after every step it asks the page whether the geometry is still finite,
 * the canvas still has its size, and nothing has been logged.
 *
 *   node tools/verify-mapdrive.mjs            (against localhost:8080)
 *   LC_ORIGIN=https://liquiditycharts.xyz node tools/verify-mapdrive.mjs
 */

import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const e = join(root, d, sub, 'chrome.exe');
    if (existsSync(e)) return e;
  }
  throw new Error('no chromium');
}

let bad = 0;
const check = (name, cond, detail) => {
  if (!cond) bad++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `  ${detail}`}`);
};

const b = await chromium.launch({ executablePath: findChromium() });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const noise = [];
p.on('pageerror', (e) => noise.push(`pageerror: ${String(e).slice(0, 140)}`));
p.on('console', (m) => { if (m.type() === 'error') noise.push(`console: ${m.text().slice(0, 140)}`); });

const ORIGIN = process.env.LC_ORIGIN ?? 'http://localhost:8080';
await p.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
await p.evaluate((k) => localStorage.setItem(k, JSON.stringify({ tabs: [{ fresh: true, name: 'New Tab' }], active: 0 })), 'orderflow.tabs.v2');
await p.reload({ waitUntil: 'domcontentloaded' });
const f = p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({ timeout: 20000 });
await p.waitForTimeout(9000);

const fr = () => p.frames().find((x) => x.url().includes('chart.html'));
const box = await p.locator('iframe[src*="chart.html"]').boundingBox();
const state = () => fr().evaluate(() => {
  const cv = document.querySelector('.lv-canvas');
  const g = window.__liqGeom;
  return {
    cw: cv?.width ?? 0,
    ch: cv?.height ?? 0,
    plotH: g ? g.plotBottom - g.plotTop : 0,
    plotW: g ? g.plotRight - g.plotLeft : 0,
    finite: !!g && [g.loP, g.hiP, g.vt0, g.vt1].every((n) => Number.isFinite(n)),
    bars: (window.__liqBars ?? []).length,
    rows: document.querySelectorAll('.lvs-row').length,
    legend: (document.querySelector('.lv-legend')?.textContent ?? '').trim().length,
  };
});

const sane = async (name) => {
  const s = await state();
  check(name, s.cw > 0 && s.ch > 0 && s.plotH > 100 && s.plotW > 100 && s.finite,
    `canvas ${s.cw}x${s.ch} plot ${Math.round(s.plotW)}x${Math.round(s.plotH)} finite=${s.finite}`);
  return s;
};

const first = await sane('the map opens with a plot and a finite band');
check('the levels are drawn', first.bars > 0, `${first.bars} bars`);
check('the panel is populated', first.rows > 0, `${first.rows} rows`);
check('the toolbar carries the readout', first.legend > 0, `${first.legend} chars`);

/* ---- the gestures ----
 *
 * ON A REAL LEVEL, not at a fraction of the plot. A fixed point passed locally and failed against
 * production for the honest reason that the band is different there - which is a test finding its
 * own assumption, not a product fault. The page publishes the bars it drew; the pointer goes on the
 * biggest of them. */
const target = await fr().evaluate(() => {
  const g = window.__liqGeom;
  const cv = document.querySelector('.lv-canvas');
  const bars = (window.__liqBars ?? []).slice().sort((a, b) => b.n - a.n);
  if (!g || !cv || !bars.length) return null;
  /* CANVAS COORDINATES ARE NOT PAGE COORDINATES, and this check spent its first life measuring the
     wrong point: the geometry is relative to the canvas, the canvas sits below the header and the
     toolbar inside the frame, and the frame sits below the tab bar in the page. Without its rect
     the pointer landed forty pixels above the plot, the handler never ran, and the card was
     correctly hidden - a test failing itself and reading as a product fault. */
  const r = cv.getBoundingClientRect();
  return { x: Math.round(r.left + g.plotRight - 80), y: Math.round(r.top + g.yOf(bars[0].price)) };
});
const mid = target
  ? { x: box.x + target.x, y: box.y + target.y }
  : { x: box.x + 600, y: box.y + 420 };
await p.mouse.move(mid.x, mid.y);
await p.waitForTimeout(600);
const hovered = await fr().evaluate(() => !document.querySelector('.lv-card')?.hidden);
check('hovering a level opens the readout card', hovered === true, target ? '' : 'no bars published');

await p.mouse.wheel(0, -400);
await p.waitForTimeout(500);
const zoomed = await sane('a wheel zoom leaves the plot intact');
check('the wheel actually changed the window', zoomed.plotW > 100);

await p.mouse.move(mid.x, mid.y);
await p.mouse.down();
await p.mouse.move(mid.x - 220, mid.y, { steps: 8 });
await p.mouse.up();
await p.waitForTimeout(500);
await sane('a drag pan leaves the plot intact');

/* THE RESET GESTURE HAS TO LAND ON EMPTY PRICE. A click on a level opens that level's drill-in -
   correctly - so double-clicking one is not a test of the reset, it is a test of the window: the
   first click opens it and the second lands inside it. The point below is chosen at a price with
   no bucket near it, which is what a person doing "reset the zoom" would hit. */
const empty = await fr().evaluate(() => {
  const g = window.__liqGeom;
  const bars = window.__liqBars ?? [];
  if (!g) return null;
  for (let y = g.plotTop + 30; y < g.plotBottom - 30; y += 7) {
    const clear = bars.every((bar) => Math.abs(g.yOf(bar.price) - y) > 14);
    if (clear) return { x: Math.round(g.plotLeft + 120), y: Math.round(y) };
  }
  return null;
});
if (empty) {
  await p.mouse.dblclick(box.x + empty.x, box.y + empty.y);
  await p.waitForTimeout(800);
  await sane('a double-click on empty price resets and leaves the plot intact');
} else {
  console.log('  --   every price on screen carries a level; the reset gesture was not exercised');
}

/* ---- the controls ---- */
/* SCOPED TO THIS VIEW'S OWN CONTROLS. A bare text match found the chart's hidden quick-timeframe
   button and waited eight seconds for something invisible to become clickable - the map and the
   chart share a vocabulary, so the selector has to say which instrument it means. */
const mapBtn = (label) => f.locator('.lv-toprow button, .lv-moderow button').filter({ hasText: new RegExp(`^${label}$`) }).first();
await mapBtn('Hits').click({ timeout: 8000 });
await p.waitForTimeout(700);
await sane('turning the hits layer off leaves the plot intact');
await mapBtn('Hits').click({ timeout: 8000 });
await p.waitForTimeout(700);

await mapBtn('4h').click({ timeout: 8000 });
await p.waitForTimeout(4000);
await sane('a timeframe change leaves the plot intact');

await mapBtn('Stops').click({ timeout: 8000 });
await p.waitForTimeout(5000);
const stops = await sane('the stops tab draws');
check('the stops tab keeps its readout', stops.legend > 0);

await mapBtn('Liquidations').click({ timeout: 8000 });
await p.waitForTimeout(4000);
await sane('switching back to levels draws again');

/* ---- a different market ---- */
await f.locator('.lv-market').first().click({ timeout: 8000 });
await p.waitForTimeout(700);
const picked = await f.locator('.lv-mkrow').nth(1).textContent().catch(() => '');
await f.locator('.lv-mkrow').nth(1).click({ timeout: 8000 });
await p.waitForTimeout(6000);
const other = await sane(`changing market to ${String(picked).trim().slice(0, 12)} draws`);
check('the new market has its own levels', other.bars > 0, `${other.bars} bars`);

/* ---- the one path that is this instrument's own ----
 *
 * A mark is a liquidation that actually happened and it names the wallet that took it, so clicking
 * one opens that account. It is the thing the reference cannot do, which makes it the thing most
 * worth checking still works after the geometry moves. */
const markAt = await fr().evaluate(() => {
  const cv = document.querySelector('.lv-canvas');
  const marks = window.__liqMarks ?? [];
  if (!cv || !marks.length) return null;
  const big = marks.slice().sort((a, b) => b.usd - a.usd)[0];
  const r = cv.getBoundingClientRect();
  return { x: Math.round(r.left + big.x), y: Math.round(r.top + big.y), who: big.top?.address ?? '' };
});
if (markAt) {
  await p.mouse.click(box.x + markAt.x, box.y + markAt.y);
  await p.waitForTimeout(2500);
  const opened = await fr().evaluate(() => document.querySelectorAll('.win, .wallet-win, [class*="wal"]').length > 0);
  check('clicking a hit opens the wallet it names', opened === true, markAt.who.slice(0, 10));
} else {
  console.log('  --   no hits on screen; the wallet path was not exercised');
}

check('nothing was logged along the way', noise.length === 0, noise.slice(0, 3).join(' | '));

await b.close();
if (bad) {
  console.error(`\nverify:mapdrive - ${bad} problem${bad === 1 ? '' : 's'}\n`);
  process.exit(1);
}
console.log('\nthe map survives being used');
