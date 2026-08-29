/* THE TPO QUICK MENU, actually clicked.
 *
 * verify:controls proves each row names a real pick field and a real option of it; verify:menus
 * proves every declared action is answered. Neither of them clicks anything, and the colour rows
 * are a new action shape - one setting with five answers, shown as a group where exactly one is
 * ticked - so this opens the real menu and reads the setting back afterwards.
 *
 * FINDING THE ROW is the interesting part. The legend is drawn on the canvas, so there is nothing
 * to query: instead the mouse is swept and the canvas's own `cursor` read back, because hovering
 * a legend row sets it to `pointer`. That is the app telling us, through the DOM, where its own
 * hit boxes are.
 *
 * The row is a GEAR and then a LABEL and they do different things - the gear opens the settings
 * window unconditionally, the label opens this menu - and the menu is on the PRIMARY button:
 * pointerdown returns immediately on any other, so a right-click falls through to the chart's own
 * context menu. Both of those cost an hour to learn from the outside.
 *
 *   npm run verify:tpomenu
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

mkdirSync('_tpo/menu', { recursive: true });
const URL_BASE = process.env.URL ?? 'http://localhost:8080/';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  const K = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(K) || '{}');
  s.tpo = { ...(s.tpo || {}), show: true };
  s.chart = { ...(s.chart || {}), clusterMode: 'Void', candleMode: 'None', textMode: 'None' };
  localStorage.setItem(K, JSON.stringify(s));
  for (const k of ['clusterDefault', 'tvDefault', 'tvDefault2', 'darkDefault']) {
    localStorage.setItem(`orderflow.migrated.${k}`, '1');
  }
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'TPO', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
      timeframe: '30m', tick: 100, date: null }],
    active: 0,
  }));
});
await page.reload({ waitUntil: 'domcontentloaded' });

let f = null;
for (let i = 0; i < 40 && !f; i++) {
  for (const fr of page.frames()) {
    if (await fr.locator('canvas').count().catch(() => 0)) { f = fr; break; }
  }
  if (!f) await page.waitForTimeout(500);
}
if (!f) { console.log('FAIL: no chart'); await browser.close(); process.exit(1); }
await page.waitForTimeout(9000);

const colourMode = () => f.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return (s.tpoBlocks && s.tpoBlocks.colorMode) ?? '(unset - the shipped default)';
});

const cv = f.locator('canvas').first();
const box = await cv.boundingBox();
console.log('colour mode at start:', await colourMode());

/** Right-click down the legend column until a menu with real rows appears. */
let found = null;
/* WHERE THE LEGEND ROWS ARE, asked of the page rather than guessed at.
 *
 * The legend is drawn on the canvas, so there is no element to click. But hovering a legend row
 * sets the canvas cursor to `pointer` - the app telling us, in the DOM, exactly where its own hit
 * boxes are. Sweep, read the cursor back, right-click the rows that answer. */
/* Narrow first, wide only if that finds nothing: the legend sits just under the OHLC head lines
   and its label column starts around 40px in, so twenty probes usually answer. */
async function legendRows() {
  for (const cols of [[46], [34, 60, 22, 80, 12, 110]]) {
    const rows = [];
    for (const x of cols) {
      let inRow = false;
      for (let y = 50; y <= 200; y += 3) {
        await page.mouse.move(box.x + x, box.y + y);
        const cur = await f.evaluate(() => getComputedStyle(document.querySelector('canvas')).cursor);
        if (cur === 'pointer') { if (!inRow) rows.push({ x, y: y + 5 }); inRow = true; } else inRow = false;
      }
    }
    if (rows.length) return rows;
  }
  return [];
}

async function openMenu() {
  /* RIGHTMOST FIRST. A legend row is a GEAR and then a LABEL, and they do different things: the
     gear opens the settings window unconditionally, the label opens the quick menu. Sweeping left
     to right hits the gear first every time, and a settings window then swallows the next click. */
  const spots = found ? [found] : (await legendRows()).sort((a, b) => b.x - a.x);
  if (!found) console.log('pointer spots:', spots.map((s3) => `${s3.x},${s3.y}`).join(' ') || '(none)');
  for (const s2 of spots) {
    /* LEFT click. The quick menu lives in the pointerdown handler, which returns immediately on
       any button but the primary one; a right-click falls through to the chart's own context
       menu. The gear on the same row opens the settings window, so the LABEL is the target. */
    await page.mouse.click(box.x + s2.x, box.y + s2.y);
    await page.waitForTimeout(300);
    /* The TPO menu specifically - a right-click anywhere else opens the chart's own context menu,
       which also has plenty of `.ctx-item` rows. */
    const mine = await f.locator('.ctxmenu .ctx-item', { hasText: 'Show TPO' }).count().catch(() => 0);
    if (mine) { found = s2; return s2; }

    /* Escape twice: a settings window may have opened instead, and it eats the first one. */
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(120);
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(120);
  }
  return null;
}

const at = await openMenu();
if (!at) {
  console.log('FAIL: the TPO quick menu never opened');
  await page.screenshot({ path: '_tpo/menu/nomenu.png' });
  await browser.close();
  process.exit(1);
}
console.log(`quick menu opens from the legend row at ${JSON.stringify(at)}`);
await page.screenshot({ path: '_tpo/menu/open.png' });

let bad = 0;
const WANT = [['Heat map', 'TPO HeatMap'], ['Delta per price', 'TPO Delta Per Price'], ['Mono', 'TPO Mono Color']];
for (const [label, expect] of WANT) {
  const row = f.locator('.ctxmenu .ctx-item').filter({ hasText: new RegExp(`^\s*${label}\s*$`) }).last();
  if (!(await row.count().catch(() => 0))) { console.log(`  FAIL  no row "${label}"`); bad++; continue; }
  await row.click({ timeout: 4000 }).catch((e) => { console.log(`  click failed: ${e.message}`); bad++; });
  await page.waitForTimeout(900);
  const now = await colourMode();
  if (now === expect) console.log(`  ok    "${label}" -> ${now}`);
  else { console.log(`  FAIL  "${label}" left the colour mode at ${now}, wanted ${expect}`); bad++; }
  if (!(await openMenu())) { console.log('  FAIL  menu would not reopen'); bad++; break; }
}
await page.screenshot({ path: '_tpo/menu/after.png' });
const real = errors.filter((e) => !/favicon|Failed to load resource/.test(e));
if (real.length) { console.log('ERRORS: ' + [...new Set(real)].slice(0, 3).join(' | ')); bad++; }
console.log(bad ? `\n${bad} FAILING` : '\nthe quick menu chooses a colour');
await browser.close();
process.exitCode = bad ? 1 : 0;
