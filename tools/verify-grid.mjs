/* THE LAYOUT ENGINE, MEASURED BY WHAT IT COSTS.
 *
 * The shell reuses each panel's iframe across renders for one reason: a panel holds loaded bars, a
 * live tape connection, a scroll position and a zoom, and re-parenting an iframe RELOADS it and
 * throws all of that away. For a long time the code said so in a comment and then emptied the grid
 * with innerHTML on every render, which is the same thing it was promising not to do - and nothing
 * caught it, because a reloaded panel looks exactly like a panel.
 *
 * So the assertion here is not "the layout looks right", it is "the layout cost what it should".
 * Every operation names how many panel documents it is allowed to load: one for an operation that
 * creates a pane, none for one that only rearranges or removes. Anything above that is a panel
 * that was already open being thrown away.
 *
 *   node tools/verify-grid.mjs
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ORIGIN = process.env.LC_ORIGIN || 'http://localhost:8080';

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

let bad = 0;
const fail = (m) => { console.log(`  FAIL  ${m}`); bad++; };
const pass = (m) => console.log(`  ok    ${m}`);

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
let loads = 0;
page.on('framenavigated', (f) => { if (f.url().includes('chart.html')) loads++; });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(([t, l]) => {
  localStorage.removeItem(l);
  localStorage.setItem(t, JSON.stringify({ tabs: [
    { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
  ], active: 0 }));
}, ['orderflow.tabs.v2', 'orderflow.shell.layout.v1']);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
await page.waitForTimeout(5000);

const cells = () => page.evaluate(() => document.querySelectorAll('.sh-cell').length);
/* Identity, not count: a cell that kept its element is a panel that kept its document. */
const ids = () => page.evaluate(() => [...document.querySelectorAll('.sh-cell')].map((c) => c.dataset.id));

/** Run a shell action and report what it cost in freshly loaded panel documents. */
async function act(name, label, wantCost, wantCells) {
  const before = loads;
  await page.evaluate((n) => window.postMessage({ t: 'shell-action', name: n }, '*'), name);
  await page.waitForTimeout(3500);
  const cost = loads - before;
  const n = await cells();
  if (cost !== wantCost) fail(`${label}: loaded ${cost} panel document(s), should load ${wantCost}`);
  else if (n !== wantCells) fail(`${label}: ${n} cells, expected ${wantCells}`);
  else pass(`${label}: ${n} cells, ${cost} new document(s)`);
  return n;
}

console.log('layout engine:');
await act('splitRight', 'split right', 1, 2);
await act('splitDown', 'split down', 1, 3);

/* A DIVIDER ONLY TOUCHES STYLE. It has always been the cheap path and it must stay that way -
   this is the operation a user performs dozens of times in a sitting. */
{
  const before = loads;
  const d = page.locator('.sh-div-col').first();
  const box = await d.boundingBox();
  if (!box) fail('divider: no column divider to drag');
  else {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 120, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(2000);
    const cost = loads - before;
    if (cost !== 0) fail(`divider drag: loaded ${cost} panel document(s), should load none`);
    else pass('divider drag: 0 new documents');
  }
}

/* CLOSING TAKES ONE PANEL AWAY AND MUST NOT DISTURB THE OTHERS. */
{
  const before = loads;
  const had = await ids();
  await page.evaluate(() => window.postMessage({ t: 'shell-action', name: 'closePanel' }, '*'));
  await page.waitForTimeout(3000);
  const cost = loads - before;
  const now = await ids();
  if (cost !== 0) fail(`close panel: loaded ${cost} panel document(s), should load none`);
  else if (now.length !== had.length - 1) fail(`close panel: ${now.length} cells, expected ${had.length - 1}`);
  else pass(`close panel: ${now.length} cells, 0 new documents`);
}

/* THE FOUR-UP PRESET rearranges panes ACROSS rows, so the ones that genuinely change row are
   re-parented and do reload - the one operation this engine cannot make free without never
   re-parenting at all. Pinned rather than excused, so a change to it is a decision. */
{
  const before = loads;
  const had = (await ids()).length;
  await page.evaluate(() => window.postMessage({ t: 'shell-action', name: 'grid2x2' }, '*'));
  await page.waitForTimeout(4000);
  const cost = loads - before;
  const n = await cells();
  const fresh = 4 - had;              // seats the preset had to create
  if (n !== 4) fail(`four-up: ${n} cells, expected 4`);
  else if (cost < fresh) fail(`four-up: loaded ${cost}, cannot be fewer than the ${fresh} new seat(s)`);
  else if (cost > 4) fail(`four-up: loaded ${cost} panel documents, more than the whole grid`);
  else pass(`four-up: 4 cells, ${cost} new document(s) (${fresh} new seat(s), ${cost - fresh} moved row)`);
}

const realErrors = [...new Set(errors)];
if (realErrors.length) { for (const e of realErrors.slice(0, 6)) fail(`console: ${e}`); }

console.log(bad ? `grid: ${bad} problem(s)` : 'grid: splits, dividers and closes reuse every open panel');
await browser.close();
process.exitCode = bad ? 1 : 0;
