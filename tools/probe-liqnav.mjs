/* Can you move around it like a chart?
 *
 * This exists because "it will not even scroll to the right" was reported against a map whose pan
 * and zoom both demonstrably worked - they just could not put the newest data anywhere except hard
 * against the right axis, so every gesture ran and the thing still felt locked. A probe that only
 * checks "did the view change" would have passed the whole time. So this asserts the SHAPE of the
 * window after each gesture: that dragging left pushes the right edge past the newest point, that
 * a wheel zoom keeps what is under the cursor under the cursor, and that the keyboard moves it.
 *
 *   node tools/probe-liqnav.mjs [Map|Heatmap] [outDir]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const TAB = process.argv[2] ?? 'Map';
const OUT = process.argv[3] ?? '_liqshots';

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

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(process.env.LC_ORIGIN ?? 'http://localhost:8080', { waitUntil: 'domcontentloaded' });
await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ tabs: [{
  fresh: true, name: 'Liq Map', view: 'liqmap',
  venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null,
}], active: 0 })), 'orderflow.tabs.v2');
await page.reload({ waitUntil: 'domcontentloaded' });

const frame = page.frameLocator('iframe[src*="chart.html"]');
await frame.locator('.lv-canvas').waitFor({ timeout: 40_000 });
await page.waitForTimeout(6000);
if (TAB !== 'Map') {
  await frame.locator('.lv-moderow button', { hasText: new RegExp(`^${TAB}$`) }).first().click();
  await page.waitForTimeout(9000);
}

const fr = page.frames().find((x) => x.url().includes('chart.html'));
const geom = () => fr.evaluate(() => {
  const g = window.__liqGeom;
  return g ? { vt0: g.vt0, vt1: g.vt1, t0f: g.t0f, t1f: g.t1f, plotW: g.plotW, plotLeft: g.plotLeft } : null;
});

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const box = await frame.locator('.lv-canvas').boundingBox();
const mid = { x: box.x + box.width * 0.45, y: box.y + box.height * 0.5 };

const before = await geom();
check('the view publishes a window', !!before, JSON.stringify(before));
if (!before) { console.log('\ncannot continue without geometry'); await browser.close(); process.exit(1); }

/* THE REPORTED BUG. Drag the plot leftwards: the newest point has to move left, off the right
   edge, leaving empty space behind it. */
await page.mouse.move(mid.x, mid.y);
await page.mouse.down();
await page.mouse.move(mid.x - 420, mid.y, { steps: 18 });
await page.mouse.up();
await page.waitForTimeout(600);
const dragged = await geom();
check('dragging left scrolls PAST the newest data',
  dragged.vt1 > dragged.t1f + (dragged.vt1 - dragged.vt0) * 0.05,
  `right edge ${Math.round((dragged.vt1 - dragged.t1f) / 60000)} min past the last point`);
check('the span is unchanged by a pan',
  Math.abs((dragged.vt1 - dragged.vt0) - (before.vt1 - before.vt0)) < (before.vt1 - before.vt0) * 0.02,
  `${Math.round((dragged.vt1 - dragged.vt0) / 60000)} vs ${Math.round((before.vt1 - before.vt0) / 60000)} min`);
await page.screenshot({ path: join(OUT, `nav-${TAB}-scrolled-right.png`) });

/* And it must come back. */
await page.mouse.move(mid.x, mid.y);
await page.mouse.down();
await page.mouse.move(mid.x + 900, mid.y, { steps: 20 });
await page.mouse.up();
await page.waitForTimeout(600);
const backLeft = await geom();
check('dragging right walks back into history', backLeft.vt0 < dragged.vt0,
  `${new Date(backLeft.vt0).toISOString()} < ${new Date(dragged.vt0).toISOString()}`);
check('history has a floor - it cannot be dragged into nothing', backLeft.vt0 >= backLeft.t0f - 1,
  `${new Date(backLeft.vt0).toISOString()} vs ${new Date(backLeft.t0f).toISOString()}`);

/* Wheel zoom, anchored: the timestamp under the cursor stays under the cursor. */
const anchorFrac = 0.7;
await page.mouse.move(box.x + box.width * anchorFrac, mid.y);
const g0 = await geom();
const atCursor0 = g0.vt0 + (g0.vt1 - g0.vt0) * anchorFrac;
for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(120); }
const g1 = await geom();
const atCursor1 = g1.vt0 + (g1.vt1 - g1.vt0) * anchorFrac;
check('a wheel zoom narrows the window', (g1.vt1 - g1.vt0) < (g0.vt1 - g0.vt0) * 0.85,
  `${Math.round((g1.vt1 - g1.vt0) / 60000)} < ${Math.round((g0.vt1 - g0.vt0) / 60000)} min`);
check('what is under the cursor stays under the cursor',
  Math.abs(atCursor1 - atCursor0) < (g1.vt1 - g1.vt0) * 0.06,
  `drifted ${Math.round(Math.abs(atCursor1 - atCursor0) / 60000)} min`);
await page.screenshot({ path: join(OUT, `nav-${TAB}-zoomed.png`) });

/* Shift-wheel pans rather than zooming. */
const g2 = await geom();
await page.keyboard.down('Shift');
await page.mouse.wheel(0, 240);
await page.keyboard.up('Shift');
await page.waitForTimeout(400);
const g3 = await geom();
check('shift+wheel pans instead of zooming',
  Math.abs((g3.vt1 - g3.vt0) - (g2.vt1 - g2.vt0)) < (g2.vt1 - g2.vt0) * 0.02 && g3.vt0 !== g2.vt0,
  `span ${Math.round((g3.vt1 - g3.vt0) / 60000)} vs ${Math.round((g2.vt1 - g2.vt0) / 60000)} min`);

/* Keyboard. */
const g4 = await geom();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(300);
const g5 = await geom();
check('the right arrow moves it forward', g5.vt0 > g4.vt0,
  `${Math.round((g5.vt0 - g4.vt0) / 60000)} min`);
await page.keyboard.press('Home');
await page.waitForTimeout(300);
const g6 = await geom();
check('Home goes to the oldest data', Math.abs(g6.vt0 - g6.t0f) < 60_000,
  `${new Date(g6.vt0).toISOString()} vs ${new Date(g6.t0f).toISOString()}`);
await page.keyboard.press('End');
await page.waitForTimeout(300);
const g7 = await geom();
check('End comes back to the live edge', Math.abs(g7.vt1 - g7.t1f) < (g7.vt1 - g7.vt0) * 0.05,
  `${Math.round((g7.vt1 - g7.t1f) / 60000)} min past`);

/* Double-clicking the TIME AXIS resets the window - the plot cannot carry this gesture, because a
   single click there opens the level drill-in and would put a window under the second click. */
await page.mouse.dblclick(mid.x, box.y + box.height - 10);
await page.waitForTimeout(400);
const g8 = await geom();
check('double-clicking the time axis restores the whole range',
  Math.abs(g8.vt0 - g8.t0f) < 60_000 && Math.abs(g8.vt1 - g8.t1f) < 60_000,
  `view ${new Date(g8.vt0).toISOString()} .. ${new Date(g8.vt1).toISOString()}`
  + ` | data ${new Date(g8.t0f).toISOString()} .. ${new Date(g8.t1f).toISOString()}`);

check('nothing threw', errors.length === 0, errors[0]);
console.log(`\n${failed ? failed + ' FAILING' : 'it moves like a chart'}`);
await browser.close();
process.exitCode = failed ? 1 : 0;
