/* DRAG A TAB INTO A SPLIT, for real, and say what the grid became.
 *
 * The shell's drop half and the panel's drag half live in different documents and talk over
 * postMessage and a drag payload, so neither side can be checked alone - and the failure this was
 * written for was silent in exactly that gap: a view tab dropped onto the grid opened a CHART,
 * because `view` was missing from the payload and the shell decides what a cell is from that
 * field alone. A screenshot of the result looks like a split either way.
 *
 * HTML5 drag-and-drop cannot be driven by synthetic pointer events, so the drag is performed the
 * way the browser would: a real DataTransfer, dragstart on the tab, dragover and drop on the
 * cell. The handlers under test are the shipping ones.
 *
 *   node tools/shot-split.mjs out.png [view] [zone] [width] [height]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'split.png';
const VIEW = process.argv[3] ?? 'flows';
const ZONE = process.argv[4] ?? 'right';
const W = Number(process.argv[5] ?? 1600);
const H = Number(process.argv[6] ?? 900);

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

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
/* HOW MANY TIMES A PANEL DOCUMENT LOADED. The shell reuses its iframes precisely so a split does
   not throw away a running chart's data and live connection, so the count is the claim: splitting
   a single pane in two should load exactly ONE new document. */
let loads = 0;
page.on('framenavigated', (f) => { if (f.url().includes('chart.html')) loads++; });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
/* One pane, THREE tabs: a chart to drop onto, the view under test to carry, and a third that must
   still be there afterwards. Two was not enough to catch a double-removal - the source strip's own
   "never empty me" guard hid it, because after one removal there was only one tab left and the
   second attempt refused on that ground rather than on being a duplicate. */
await page.evaluate(([tabsKey, layoutKey, view]) => {
  localStorage.removeItem(layoutKey);
  localStorage.setItem(tabsKey, JSON.stringify({ tabs: [
    { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
    /* view === 'chart' carries a second CHART instead, which is the control: it proves whether a
       failure belongs to views or to the drag itself. */
    view === 'chart'
      ? { venue: 'bybit', symbol: 'ETHUSDT', market: 'linear', timeframe: '1h', tick: 1, date: null }
      : { fresh: true, name: view === 'liqmap' ? 'Liq Map' : 'Liquidations', view,
        venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
    { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear', timeframe: '5m', tick: 1, date: null },
  ], active: 1 }));
}, ['orderflow.tabs.v2', 'orderflow.shell.layout.v1', VIEW]);
await page.reload({ waitUntil: 'domcontentloaded' });

const frame = page.frameLocator('iframe[src*="chart.html"]');
await frame.locator('.tabstrip .tab').nth(1).waitFor({ timeout: 40_000 });
await page.waitForTimeout(6000);

/* The drag. dragstart inside the panel document, dragover/drop on the shell's cell, one shared
   DataTransfer - which is what the browser hands between them for a real drag. */
const loadsBeforeDrag = loads;
const zoneXY = { left: [0.1, 0.5], right: [0.9, 0.5], top: [0.5, 0.1], bottom: [0.5, 0.9] }[ZONE];
await page.evaluate(async ([zone, fx, fy]) => {
  const dt = new DataTransfer();
  const iframe = document.querySelector('iframe[src*="chart.html"]');
  const doc = iframe.contentDocument;
  const tab = doc.querySelectorAll('.tabstrip .tab')[1];
  tab.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
  await new Promise((r) => setTimeout(r, 250));
  const cell = document.querySelector('.sh-cell');
  const r = cell.getBoundingClientRect();
  const x = r.left + r.width * fx;
  const y = r.top + r.height * fy;
  const at = document.elementFromPoint(x, y) || cell;
  for (const type of ['dragover', 'drop']) {
    at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    await new Promise((rr) => setTimeout(rr, 120));
  }
  /* dragend, on the SOURCE, the way the browser ends a real drag - and carrying the dropEffect a
     target that accepted the drop would have set. This is what tells the source strip its tab
     moved house, so a run that skipped it would report a handover failure that does not exist. */
  await new Promise((r) => setTimeout(r, 1500));
  /* RE-QUERY THE SOURCE. The panel's document is reloaded out from under us by the drop - that is
     the layout-engine defect this harness also measures - so the node captured before the drag is
     detached and its defaultView is null by now. */
  const doc2 = document.querySelector('iframe[src*="chart.html"]')?.contentDocument;
  const tab2 = doc2 && doc2.querySelectorAll('.tabstrip .tab')[1];
  if (tab2 && doc2.defaultView) {
    const end = new doc2.defaultView.DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt });
    try { Object.defineProperty(end.dataTransfer, 'dropEffect', { value: 'move' }); } catch { /* already set */ }
    tab2.dispatchEvent(end);
  }
}, [ZONE, zoneXY[0], zoneXY[1]]);

const loadsAtDrop = loads;

await page.waitForTimeout(7000);

/* WHAT THE GRID ACTUALLY BECAME. Cell count proves the split happened; each cell's frame URL
   proves what it opened as, which is the half a picture cannot testify to. */
/* THE COST OF THE SPLIT, in documents. One new pane is one new document; anything more means the
   grid re-parented a frame that was already open and reloaded it, taking that panel's bars, its
   live tape and its scroll position with it. This is the only way that defect is visible - the
   screenshot afterwards looks identical either way. */
const splitCost = loads - loadsBeforeDrag;
console.log(`panel documents loaded by the split: ${splitCost} (must be 1)`);

/* THE MOVE HALF. A drop is a move, not a copy - "it shouldn't clone when I drag it" - so the
   source strip has to have given the tab up. Checked separately from the split itself, because a
   grid that split correctly while the tab stayed behind leaves the same view open twice and looks
   like the drag duplicated it. */
const sourceTabs = await page.evaluate(() => {
  /* THE SOURCE CELL BY ID, not the first iframe on the page. A left or top drop puts the NEW cell
     first, so "the first iframe" was the panel that had just been created - and its empty strip
     read as the source having given up every tab it had. */
  const f = document.querySelector('.sh-cell[data-id="p1"] iframe');
  /* Labels only. The strip's add-tab button carries the same class and no text, so counting raw
     matches reported one tab too many and a clean handover looked like a failure. */
  return [...(f?.contentDocument?.querySelectorAll('.tabstrip .tab') || [])]
    .map((t) => t.textContent.trim()).filter(Boolean);
});
console.log(`source strip now: ${JSON.stringify(sourceTabs)}`);

const cells = await page.evaluate(() => [...document.querySelectorAll('.sh-cell')].map((c) => {
  const f = c.querySelector('iframe');
  const u = f ? new URL(f.src) : null;
  return { id: c.dataset.id, view: u?.searchParams.get('view') || '(chart)', coin: u?.searchParams.get('coin') || '' };
}));
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H}  dragged ${VIEW} -> ${ZONE}`);
console.log(`cells: ${cells.length}`);
for (const c of cells) console.log(`  ${c.id}  ${c.view}${c.coin ? ' coin=' + c.coin : ''}`);
const split = cells.length === 2 && (VIEW === 'chart' || cells.some((c) => c.view === VIEW));
/* Exactly one tab left the strip. Fewer is a double-removal - both the shell's `tab-taken` and
   the source's own dragend acting on the same drag - and that costs a chart nobody dragged. */
const moved = sourceTabs.length === 2;
console.log(split ? `PASS split  - the ${VIEW} view opened in its own cell`
  : `FAIL split  - expected two cells with one of them ${VIEW}`);
console.log(moved ? 'PASS move   - the source strip gave up exactly the dragged tab'
  : `FAIL move   - expected 2 tabs left, got ${sourceTabs.length}: ${JSON.stringify(sourceTabs)}`);
const cheap = splitCost === 1;
console.log(cheap ? 'PASS reuse  - no existing panel was reloaded'
  : `FAIL reuse  - the split reloaded ${splitCost - 1} panel(s) that were already open`);
const ok = split && moved && cheap;
if (errors.length) for (const e of [...new Set(errors)].slice(0, 6)) console.log('  ' + e);
await browser.close();
process.exitCode = ok ? 0 : 1;
