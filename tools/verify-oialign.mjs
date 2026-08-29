/* verify:oialign - the open interest candle stands on the SAME vertical as the price candle.
 *
 * The owner's report, twice: "so it aligns underneath with the indicator... on the same linear
 * vertical axis line". It did not. Once a footprint bar is wide enough, the candle moves into its
 * own LEFT gutter and the cells take the rest of the slot - but every pane below went on measuring
 * from the slot's CENTRE, so on a 328px bar the OI candle sat 151px to the right of the candle it
 * describes. Off a footprint the two coincide, which is why it stayed invisible until he zoomed in.
 *
 * This measures PIXELS rather than trusting the geometry that drew them. The candle's own column
 * in the price pane is found first; the OI blocks below must then TILE the slots centred on those
 * candles - every block edge on a slot boundary, to within a pixel. Edges rather than centres,
 * because consecutive carried readings deliberately fuse into one run with no seam, so one run is
 * not always one bar.
 *
 * Two regimes, because only one of them was ever broken:
 *   - a footprint-wide bar, where the candle stands in its gutter
 *   - a narrow bar, where the candle IS the slot centre and nothing should have moved
 *
 *   node tools/verify-oialign.mjs          (needs a server: npm run serve)
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const KEY = 'orderflow.settings.v7';
const BASE = process.env.SHOT_BASE || 'http://localhost:8080';
/* Two device pixels and a half: a directional block is inset by one on each side so it stands
   apart from its neighbour, and both its edge and the candle's centre are snapped to the grid.
   On a 328px bar that is under a percent of phase, which is still a real assertion. */
const TOL = 2.5;

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium found');
}

/* Runs in the page: the candle columns above, the open interest block edges below, both read off
   the canvas itself rather than off the code that drew it. */
const MEASURE = () => {
  const cv = document.querySelector('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const W = cv.width, H = cv.height;
  /* The tolerance is TWELVE, not thirty. A falling candle is #ef5350 and a falling OI block is
     #d8483c - twenty-three apart on the red channel - so a loose match called every red candle an
     OI block, put the "OI band" inside the price pane and measured the wrong pane's edges. */
  const near = (a, b, c, R, G, B, t = 12) => Math.abs(a - R) < t && Math.abs(b - G) < t && Math.abs(c - B) < t;
  const isCandle = (a, b, c) => near(a, b, c, 38, 166, 154) || near(a, b, c, 239, 83, 80);
  const isOi = (a, b, c) => near(a, b, c, 63, 127, 212) || near(a, b, c, 216, 72, 60);
  /* ONE snapshot, then read it. Row-at-a-time getImageData walks the canvas over several hundred
     calls, and on a LIVE chart the frame underneath repaints while that is happening - so edges
     from two different views of the tape end up in one measurement and the pane looks as if its
     columns disagree with each other. It cost an hour of chasing a "production-only" failure that
     was the harness, not the chart. */
  const FRAME = ctx.getImageData(0, 0, W, H).data;
  const runs = (y, test) => {
    const row = y * W * 4;
    const out = [];
    let s = -1;
    for (let x = 0; x < W; x++) {
      const i = row + x * 4;
      const on = test(FRAME[i], FRAME[i + 1], FRAME[i + 2]);
      if (on && s < 0) s = x;
      if (!on && s >= 0) { out.push([s, x - 1]); s = -1; }
    }
    if (s >= 0) out.push([s, W - 1]);
    return out;
  };

  /* The OI band, found by colour rather than by layout. Every row in it is read: one row holds
     only the columns that happen to cross it, which is a sample of the pane and not a picture. */
  /* A BLOCK is nearly as wide as its bar. Anything much narrower is not a column: a wick is one
     pixel, and the pane prints its reading ON the block it belongs to, so the label's glyphs punch
     the run into six-pixel fragments whose edges are wherever a digit happened to fall. Measuring
     those was a "production-only" failure for an hour - production simply had a zoom where the
     labels fit. */
  const barW = window.__clusDiag?.bw ?? 0;
  const isBlock = (a, b) => b - a + 1 >= Math.max(4, barW * 0.6);
  let top = -1;
  let bot = -1;
  for (let y = Math.floor(H * 0.55); y < H; y++) {
    if (runs(y, isOi).some((q) => isBlock(q[0], q[1]))) { if (top < 0) top = y; bot = y; }
  }
  if (top < 0) return { error: 'no open interest columns on the canvas' };
  const edges = new Set();
  for (let y = top; y <= bot; y++) {
    for (const [a, b] of runs(y, isOi)) {
      if (!isBlock(a, b)) continue;
      /* The run's own bounds ARE the slot boundaries, give or take the one-device-pixel inset a
         directional block is drawn with; a run clipped by the plot edge has no honest boundary. */
      if (a > 1) edges.add(a);
      if (b < W - 2) edges.add(b + 1);
    }
  }

  /* A candle is a NARROW mark repeated down many rows. Level lines, value-area shading and the
     last-price rule are wide, so a width cap alone separates them. */
  const votes = new Map();
  for (let y = 70; y < top - 60; y++) {
    for (const [a, b] of runs(y, isCandle)) {
      if (b - a + 1 > 16) continue;
      const c = Math.round((a + b) / 2);
      votes.set(c, (votes.get(c) || 0) + 1);
    }
  }
  /* A wick is one pixel and its body twelve, so one candle votes for two or three centres a pixel
     or two apart. Merged, tallest vote wins. */
  const cols = [...votes.entries()].filter(([, n]) => n >= 8).sort((a, b) => a[0] - b[0]);
  const candles = [];
  for (const [c, n] of cols) {
    const last = candles[candles.length - 1];
    if (last && c - last.c <= 10) { if (n > last.n) { last.c = c; last.n = n; } continue; }
    candles.push({ c, n });
  }
  return {
    W, H, top, edges: [...edges].sort((a, b) => a - b),
    candles: candles.map((q) => q.c), bw: barW,
  };
};

const browser = await chromium.launch({ executablePath: findChromium() });
let bad = 0;

async function run(name, wantW, wantGutter) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([k, p]) => {
    const saved = JSON.parse(localStorage.getItem(k) || '{}');
    const q = JSON.parse(p);
    for (const g of Object.keys(q)) saved[g] = { ...(saved[g] || {}), ...q[g] };
    localStorage.setItem(k, JSON.stringify(saved));
    /* A one-shot migration in app.js flips a stored Void to Delta Cluster on a browser that has
       never run it - which is every fresh context this harness makes, so Void never survived to
       the first frame and the price pane came up full of cluster cells in candle colours. Marking
       the migration as already run is what makes the setting mean what it says here. */
    localStorage.setItem('orderflow.migrated.clusterDefault', '1');
  }, [KEY, JSON.stringify({
    oi: { show: true, candles: true, histogram: false, fillSession: false, textType: 'None', zigZag: false },
    /* Void draws no cells, so the only candle-coloured marks left in the price pane are the
       candles - and the gutter split still applies, which is the whole point of the wide case. */
    chart: { clusterMode: 'Void', textMode: 'None', showMainChart: true },
    grid: { showCrosshair: false },
    data: { enableOiData: true, live: false, lookBackDays: 3 },
  })]);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(10000);
  /* THE WHEEL, driven to a TARGET bar width rather than a fixed number of notches.
   *
   * Where the chart opens is data-dependent - it auto-fits so a cluster row stays readable, and
   * that lands anywhere between four bars and four hundred depending on the day's range. A fixed
   * count of notches therefore tested whatever it happened to land on: one run measured a
   * 328px bar and the next a 3px one, where the blocks are thinner than their own inset and there
   * is nothing left to measure. */
  await page.mouse.move(500, 400);
  const bwNow = () => page.evaluate(() => window.__clusDiag?.bw ?? 0);
  for (let i = 0; i < 24; i++) {
    const w = await bwNow();
    if (w >= wantW[0] && w <= wantW[1]) break;
    await page.mouse.wheel(0, w < wantW[0] ? -400 : 400);
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(2500);
  const m = await page.evaluate(MEASURE);
  if (process.env.OIALIGN_SHOT) await page.screenshot({ path: `${process.env.OIALIGN_SHOT}/${name.replace(/[^a-z]+/gi, '-')}.png` });
  await page.close();
  if (m.error) { console.log(`FAIL ${name}: ${m.error}`); bad++; return; }

  /* The regime is asserted, not assumed - two cases either side of the gutter threshold only mean
     something if they actually land either side of it. */
  const gutter = m.bw >= 90;
  if (gutter !== wantGutter) {
    console.log(`FAIL ${name}: wanted ${wantGutter ? 'a footprint-wide' : 'a narrow'} bar, got bw=${m.bw.toFixed(1)}`);
    bad++;
    return;
  }
  if (m.candles.length < 2 || m.edges.length < 2) {
    console.log(`FAIL ${name}: nothing to measure (candles=${m.candles.length} edges=${m.edges.length})`);
    bad++;
    return;
  }
  /* Every block edge belongs on a slot boundary, and the slots are centred on the candles.
   *
   * Only the edges INSIDE the span of candles actually found: the outermost bar can be a doji with
   * a two-pixel body and no wick worth the name, which the column vote misses, and its block then
   * has no candle to be measured against. That is a hole in the measurement, not a misalignment,
   * and left in it failed a correct frame about one run in three. */
  const half = m.bw / 2;
  const lo = m.candles[0] - half - TOL;
  const hi = m.candles[m.candles.length - 1] + half + TOL;
  let worst = 0;
  let worstAt = 0;
  for (const e of m.edges) {
    if (e < lo || e > hi) continue;
    let best = Infinity;
    for (const c of m.candles) best = Math.min(best, Math.abs(Math.abs(e - c) - half));
    if (best > worst) { worst = best; worstAt = e; }
  }
  const ok = worst <= TOL;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: bw=${m.bw.toFixed(1)} candles=[${m.candles.join(', ')}] blockEdges=${m.edges.length} worst ${worst.toFixed(1)}px (at x=${worstAt})`);
  if (errs.length) console.log('  page errors:', errs.slice(0, 3));
  if (!ok) bad++;
}

/* THE READOUT, which is what makes the alignment CHECKABLE rather than merely true.
 *
 * "So I can check with my coordinates that it aligns" - and the pane's header was pinned to the
 * newest bar, so the one number that could confirm which OI candle belongs to the candle under the
 * cursor never moved as the cursor did. Hovered across the plot it must change, and coming back to
 * where it started it must read the same thing again - a header that merely flickers is not
 * tracking anything. */
async function hoverReadout() {
  const name = 'pane header follows the crosshair';
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([k, p]) => {
    const saved = JSON.parse(localStorage.getItem(k) || '{}');
    const q = JSON.parse(p);
    for (const g of Object.keys(q)) saved[g] = { ...(saved[g] || {}), ...q[g] };
    localStorage.setItem(k, JSON.stringify(saved));
    localStorage.setItem('orderflow.migrated.clusterDefault', '1');
  }, [KEY, JSON.stringify({
    oi: { show: true, candles: true, textType: 'None', zigZag: false },
    chart: { clusterMode: 'Void', textMode: 'None', showMainChart: true },
    grid: { showCrosshair: true, snapCrosshair: true, showMouseCoordinate: true },
    data: { enableOiData: true, live: false, lookBackDays: 3 },
  })]);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(10000);
  const m = await page.evaluate(MEASURE);
  if (m.error) { console.log(`FAIL ${name}: ${m.error}`); bad++; await page.close(); return; }
  const rect = await page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  /* The pane's header sits just above its first block, and its value is set in mono to the right
     of the name - a strip 520 wide holds all of it at every label font size this ships with. */
  const clip = { x: rect.x, y: rect.y + m.top - 26, width: 520, height: 20 };
  const shot = async () => (await page.screenshot({ clip })).toString('base64');
  const xs = [200, 500, 800, 1100];
  const seen = [];
  for (const x of xs) {
    await page.mouse.move(x, rect.y + 300);
    await page.waitForTimeout(700);
    seen.push(await shot());
  }
  await page.mouse.move(xs[0], rect.y + 300);
  await page.waitForTimeout(700);
  const back = await shot();
  await page.close();
  const distinct = new Set(seen).size;
  const stable = back === seen[0];
  const ok = distinct >= 2 && stable;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${distinct} distinct readouts over ${xs.length} bars, returns to the first: ${stable}`);
  if (!ok) bad++;
}
/* Either side of the 90px gutter threshold, and both wide enough that a block is still a block. */
await run('footprint bar - candle in its own gutter', [130, 400], true);
await run('narrow bar - candle at the slot centre', [22, 70], false);
await hoverReadout();
await browser.close();
console.log(bad ? `\n${bad} case(s) misaligned` : '\nOI candles tile the slots their price candles stand in');
process.exit(bad ? 1 : 0);
