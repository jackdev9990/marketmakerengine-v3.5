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
}, ['orderflow.tabs.v2', 'orderflow.layout.v1']);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
/* Let the first panel finish loading before anything is measured. A navigation still in flight
   when an operation starts is counted against THAT operation, which reads as a split that
   reloaded a panel it never touched. */
await settle();

const cells = () => page.evaluate(() => document.querySelectorAll('.sh-cell').length);
/* Identity, not count: a cell that kept its element is a panel that kept its document. */
const ids = () => page.evaluate(() => [...document.querySelectorAll('.sh-cell')].map((c) => c.dataset.id));

/* WHERE EVERY CELL IS, as a fraction of the grid. The shape is the claim - "the chart tall down
   the right side" is a rectangle, and only a measurement can tell it from a chart that is merely
   on the right. */
const rects = () => page.evaluate(() => {
  const host = document.getElementById('grid').getBoundingClientRect();
  return [...document.querySelectorAll('.sh-cell')].map((c) => {
    const r = c.getBoundingClientRect();
    return {
      id: c.dataset.id,
      x: (r.left - host.left) / host.width,
      y: (r.top - host.top) / host.height,
      w: r.width / host.width,
      h: r.height / host.height,
    };
  });
});

/* WAIT FOR THE LOADING TO STOP, rather than for a number of seconds.
 *
 * A fixed sleep is a guess about a machine, and this one runs beside a dev server, a live tape and
 * whatever else is open: a four-up whose two new frames had not navigated yet came back as "0
 * documents loaded", which reads as the engine being free when it is only slow. Settle returns
 * once nothing new has loaded for a quiet stretch, so the count is the count. */
async function settle(quiet = 2500, max = 25_000) {
  const started = Date.now();
  let last = loads;
  let since = Date.now();
  while (Date.now() - started < max) {
    await page.waitForTimeout(250);
    if (loads !== last) { last = loads; since = Date.now(); }
    else if (Date.now() - since >= quiet) return;
  }
}

/*
 * PUT A STATE ON DISK WITH NOTHING RUNNING THAT COULD WRITE OVER IT.
 *
 * A panel saves its tabs on `pagehide`, so seeding localStorage and then reloading hands the OLD
 * document the last word: the seed was silently lost and the phase went on to test something
 * else - a two-tab source that was really a one-tab source, dragging the strip's add button.
 * Parking on a static file first lets every panel unload and write whatever it wants, and only
 * then is the state written, by which point nobody else is holding a pen.
 */
async function seedAndOpen(state) {
  /* Generous, and retried once: the machine running this is also running a dev server, a live
     tape and whatever else is open, and a navigation that took longer than a default timeout is
     not a defect in the grid. */
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(`${ORIGIN}/hl-mark.png`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      break;
    } catch (e) {
      if (attempt) throw e;
    }
  }
  await page.evaluate((s) => {
    for (const [k, v] of Object.entries(s)) {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    }
  }, state);
  await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.locator('.sh-cell').first().waitFor({ timeout: 60_000 });
}

/*
 * WAIT FOR WHAT IS ABOUT TO BE DRAGGED, rather than for a number of seconds.
 *
 * These phases slept six or seven seconds after opening the grid, which held on a quiet machine
 * and did not under a full `npm run check`: the panel had not finished booting, so the drag went
 * for a header that did not exist yet and the failure read as a broken handle. The wait is now on
 * the element itself.
 */
async function waitInPanel(id, sel) {
  await page.waitForFunction(([pid, s2]) => !!document.querySelector(`.sh-cell[data-id="${pid}"] iframe`)
    ?.contentDocument?.querySelector(s2), [id, sel], { timeout: 90_000 })
    .catch(() => { /* the assertion below says what was actually there */ });
}

/** Wait until a panel's strip carries `n` real tabs - the add button has the same class and no
    label, so a raw count is not the answer. */
async function waitForTabs(id, n) {
  await page.waitForFunction(([pid, want]) => [...(document.querySelector(`.sh-cell[data-id="${pid}"] iframe`)
    ?.contentDocument?.querySelectorAll('.tabstrip .tab') || [])]
    .map((t) => t.textContent.trim()).filter(Boolean).length >= want, [id, n], { timeout: 90_000 })
    .catch(() => { /* the assertion below says what was actually there */ });
}

/** The real tabs in a panel's strip. The add button carries the same class and no label, so a
    raw count says two when there is one tab and one button. */
const stripOf = (id) => page.evaluate((pid) => [...(document.querySelector(`.sh-cell[data-id="${pid}"] iframe`)
  ?.contentDocument?.querySelectorAll('.tabstrip .tab') || [])]
  .map((t) => t.textContent.trim()).filter(Boolean), id);

/** Wait for the grid to hold `n` cells, then for the loading to stop. */
async function settleAt(n, wantCost = 0, before = loads) {
  await page.waitForFunction((want) => document.querySelectorAll('.sh-cell').length === want, n, { timeout: 25_000 })
    .catch(() => { /* the assertion below reports what it actually is */ });
  /* An operation that MUST load documents is waited for by that count, not only by quiet: a new
     cell exists the moment it is placed, and its frame can take longer than the quiet window to
     report its first navigation. Waiting on silence alone counts it as free, which is the mistake
     this whole file exists to catch, only in reverse. */
  const deadline = Date.now() + 25_000;
  while (loads - before < wantCost && Date.now() < deadline) await page.waitForTimeout(200);
  await settle();
}

/** Run a shell action and report what it cost in freshly loaded panel documents. */
async function act(name, label, wantCost, wantCells) {
  const before = loads;
  await page.evaluate((n) => window.postMessage({ t: 'shell-action', name: n }, '*'), name);
  await settleAt(wantCells, wantCost, before);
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
    await settle();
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
  await settleAt(had.length - 1);
  const cost = loads - before;
  const now = await ids();
  if (cost !== 0) fail(`close panel: loaded ${cost} panel document(s), should load none`);
  else if (now.length !== had.length - 1) fail(`close panel: ${now.length} cells, expected ${had.length - 1}`);
  else pass(`close panel: ${now.length} cells, 0 new documents`);
}

/* THE FOUR-UP PRESET rearranges panes across the whole grid, and now costs NOTHING but the seats
   it has to create. It used to reload every pane that changed row - the hole left by an engine
   that nested cells inside row elements - and closing it is the reason the cells are placed
   absolutely. Exact, not a ceiling: a single reload here is the defect coming back. */
{
  const before = loads;
  const had = (await ids()).length;
  const fresh = 4 - had;              // seats the preset had to create
  await page.evaluate(() => window.postMessage({ t: 'shell-action', name: 'grid2x2' }, '*'));
  await settleAt(4, fresh, before);
  const cost = loads - before;
  const n = await cells();
  if (n !== 4) fail(`four-up: ${n} cells, expected 4`);
  else if (cost !== fresh) fail(`four-up: loaded ${cost} panel document(s) for ${fresh} new seat(s) - ${cost - fresh} pane(s) already open were thrown away`);
  else pass(`four-up: 4 cells, ${cost} new document(s), every pane already open kept`);
}

/* THE SHAPE THE OLD ENGINE COULD NOT SAY.
 *
 * "The feed small on the left, the news under it, the chart tall down the whole right side" is an
 * L, and rows-of-columns cannot express it: a top or bottom split had to become a full-width row,
 * so the thing across the top was always the full width and the chart could never be the tall
 * one. This is that shape, built the way a user builds it, and checked by MEASURING the cells -
 * a screenshot of a wrong layout looks like a layout.
 */
async function shape(label, want) {
  const got = await rects();
  const near = (a, b) => Math.abs(a - b) < 0.035;
  const problems = [];
  for (const [id, w] of Object.entries(want)) {
    const c = got.find((g) => g.id === id);
    if (!c) { problems.push(`${id} is not in the grid`); continue; }
    for (const k of ['x', 'y', 'w', 'h']) {
      if (!near(c[k], w[k])) problems.push(`${id}.${k} is ${c[k].toFixed(3)}, wanted ${w[k]}`);
    }
  }
  if (problems.length) fail(`${label}: ${problems.join('; ')}`);
  else pass(`${label}: ${Object.keys(want).join(', ')} placed as asked`);
}

console.log('the L - a column of two beside one full-height pane:');
await page.evaluate((k) => localStorage.removeItem(k), 'orderflow.layout.v1');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
await settle();
loads = 0;

await act('splitRight', 'split right', 1, 2);
/* Back to the LEFT pane, and split it downwards. On the old engine this inserted a row across
   the whole window and the right-hand pane lost its full height; here it divides that cell. */
await page.evaluate(() => window.postMessage({ t: 'focus-request', panel: 'p1' }, '*'));
await page.waitForTimeout(600);
await act('splitDown', 'split the LEFT pane down', 1, 3);
await shape('the L', {
  p1: { x: 0, y: 0, w: 0.5, h: 0.5 },
  p3: { x: 0, y: 0.5, w: 0.5, h: 0.5 },
  p2: { x: 0.5, y: 0, w: 0.5, h: 1 },   // full height, all the way down the right
});

/* AND IT COMES BACK. What the engine SAVES has to be what it reopens - a desk somebody spent ten
   minutes arranging is the most expensive state this application holds, and the tree goes through
   JSON on every edit. Reload and measure the same shape again. */
{
  const before = await rects();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
  await settle();
  const after = await rects();
  const same = before.length === after.length && before.every((c) => {
    const b2 = after.find((a2) => a2.id === c.id);
    return b2 && ['x', 'y', 'w', 'h'].every((k) => Math.abs(b2[k] - c[k]) < 0.02);
  });
  if (!same) fail(`reopen: the layout came back different - was ${JSON.stringify(before.map((c) => `${c.id} ${c.x.toFixed(2)},${c.y.toFixed(2)}`))}, now ${JSON.stringify(after.map((c) => `${c.id} ${c.x.toFixed(2)},${c.y.toFixed(2)}`))}`);
  else pass('reopen: the same three panes, in the same places, after a reload');
}

/* A DIVIDER MOVES ITS PAIR AND NOTHING ELSE. The nested column's own divider must resize the two
   panes stacked in it and leave the tall one alone - the failure this catches is a divider whose
   maths is written against the whole grid rather than against the split it sits in. */
{
  const before = await rects();
  const tall = before.find((c) => c.id === 'p2');
  const d = page.locator('.sh-div-row').first();
  const box = await d.boundingBox();
  if (!box) fail('nested divider: no row divider inside the column');
  else {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 140, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(1200);
    const after = await rects();
    const now = after.find((c) => c.id === 'p2');
    const top = after.find((c) => c.id === 'p1');
    if (!now || Math.abs(now.h - tall.h) > 0.02) fail('nested divider: it resized the pane beside the column, not the pair');
    else if (!top || top.h > 0.42) fail(`nested divider: the top pane is still ${top ? top.h.toFixed(2) : '?'} of the grid`);
    else pass('nested divider: moved its own pair, left the tall pane alone');

    /* AND DOUBLE-CLICK EVENS THEM. The pair is lopsided by the drag above, so this is a real
       correction rather than a no-op on an already-even pair. */
    const before2 = loads;
    await d.dblclick();
    await settle();
    const evened = await rects();
    const a1 = evened.find((c) => c.id === 'p1');
    const b1 = evened.find((c) => c.id === 'p3');
    const tall2 = evened.find((c) => c.id === 'p2');
    if (loads !== before2) fail('divider double-click: it reloaded a panel');
    else if (!a1 || !b1 || Math.abs(a1.h - b1.h) > 0.02) fail(`divider double-click: ${a1?.h.toFixed(2)} vs ${b1?.h.toFixed(2)}, expected halves`);
    else if (!tall2 || Math.abs(tall2.h - 1) > 0.02) fail('divider double-click: it disturbed the pane beside the column');
    else pass('divider double-click: the pair is even, the tall pane untouched');
  }
}

/* THE OUTER EDGE. Dragging a tab to the window's border acts on the WHOLE layout, which is the
   only gesture that can hand a pane a full-height side when the grid already has rows in it.
   The tab dragged here is its panel's ONLY one, so the panel MOVES - no document is loaded and
   none is thrown away. Performed as a real HTML5 drag: a shared DataTransfer, dragstart in the
   panel document, dragover and drop on the shell, because the two halves live in different
   documents and neither can be checked alone. */
{
  /* The reopen phase above reloaded the page, so this panel has just booted: wait for the strip
     to carry its tab rather than assuming a document that has been up for a while. */
  await waitForTabs('p1', 1);
  await settle();
  const before = loads;
  const had = new Set(await ids());
  const ok = await page.evaluate(async () => {
    const dt = new DataTransfer();
    const cell = document.querySelector('.sh-cell[data-id="p1"]');
    const doc = cell.querySelector('iframe').contentDocument;
    const tab = doc.querySelector('.tabstrip .tab');
    if (!tab) return 'no tab to drag';
    tab.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 250));
    const host = document.getElementById('grid').getBoundingClientRect();
    const x = host.right - 8;                 // hugging the right border
    const y = host.top + host.height / 2;
    const at = document.elementFromPoint(x, y) || document.body;
    for (const type of ['dragover', 'drop']) {
      at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
      await new Promise((r) => setTimeout(r, 150));
    }
    return true;
  });
  await settle();
  const cost = loads - before;
  const got = await rects();
  /* The pane that was carried: half the width, the full height, hard against the right border -
     and still the same pane, with the same id and the same document behind it. */
  const moved = got.find((c) => c.id === 'p1');
  const shows = JSON.stringify(got.map((c) => `${c.id} x${c.x.toFixed(2)} w${c.w.toFixed(2)} h${c.h.toFixed(2)}`));
  if (ok !== true) fail(`edge drop: ${ok}`);
  else if (cost !== 0) fail(`edge drop: loaded ${cost} panel document(s) - the panel MOVED, so it should load none`);
  else if (got.length !== had.size) fail(`edge drop: ${got.length} cells, expected the same ${had.size} - ${shows}`);
  else if (!moved || moved.h < 0.96 || moved.x + moved.w < 0.98 || moved.w < 0.45) fail(`edge drop: p1 did not take the whole right side - ${shows}`);
  else pass('edge drop: p1 moved to the full-height right half, 0 new documents');
}

/* MOVING A PANE THAT IS ALREADY OPEN, which is the other half of the drag system and the half
 * that has to be free. A liquidation feed that has been collecting all afternoon holds rows the
 * server will not send again; rearranging the grid must not cost them. The old shell had no
 * gesture for this at all - a bare view has no tab strip - so the only way to move one was to
 * close it and add it again, which is the same as throwing it away. The handle is the view's OWN
 * header, inside the panel document, so this exercises both halves: the panel starting the drag
 * and the shell moving the pane rather than opening a second copy of it.
 */
console.log('moving a pane, not reopening it:');
await seedAndOpen({
  'orderflow.layout.v1': JSON.stringify({ root: {
    size: 1,
    axis: 'x',
    kids: [
      { size: 0.35, axis: 'y', kids: [
        { size: 0.5, id: 'p2', src: { view: 'flows' } },
        { size: 0.5, id: 'p3', src: { view: 'news' } },
      ] },
      { size: 0.65, id: 'p1', src: {} },
    ],
  } }),
});
await waitInPanel('p2', '.panel-head.panel-handle');
await settle();
loads = 0;
{
  const had = await ids();
  const ok = await page.evaluate(async () => {
    const dt = new DataTransfer();
    /* By its own HEADER, from inside the panel document - the handle a bare view actually has.
       There is no tab strip in that cell, so this is the whole gesture under test. */
    const doc = document.querySelector('.sh-cell[data-id="p2"] iframe').contentDocument;
    const grab = doc.querySelector('.panel-head.panel-handle');
    if (!grab) return 'the view has no draggable header';
    if (!grab.draggable) return 'the view header was not armed as a handle';
    grab.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 250));
    const host = document.getElementById('grid').getBoundingClientRect();
    const x = host.right - 8;                    // the outer edge: take the whole right side
    const y = host.top + host.height / 2;
    const at = document.elementFromPoint(x, y) || document.body;
    for (const type of ['dragover', 'drop']) {
      at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
      await new Promise((r) => setTimeout(r, 150));
    }
    const end = new doc.defaultView.DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt });
    try { Object.defineProperty(end.dataTransfer, 'dropEffect', { value: 'move' }); } catch { /* already set */ }
    grab.dispatchEvent(end);
    return true;
  });
  await settle();
  const now = await ids();
  const got = await rects();
  const moved = got.find((c) => c.id === 'p2');
  const shows = JSON.stringify(got.map((c) => `${c.id} x${c.x.toFixed(2)} w${c.w.toFixed(2)} h${c.h.toFixed(2)}`));
  if (ok !== true) fail(`move a view: ${ok}`);
  else if (loads !== 0) fail(`move a view: loaded ${loads} panel document(s) - a pane that MOVES must load none`);
  else if (now.length !== had.length) fail(`move a view: ${now.length} cells, expected ${had.length} - ${shows}`);
  else if (!moved || moved.h < 0.96 || moved.x + moved.w < 0.98) fail(`move a view: p2 did not take the right side - ${shows}`);
  else pass('move a view: the feed took the whole right side, 0 new documents');
}

/* MOVING A PANEL THAT HOLDS SEVERAL TABS, by the empty ground of its own strip.
 *
 * Dragging a tab moves that tab. Until this there was no gesture for the panel itself, so a chart
 * with three tabs could only be rebuilt on the other side of the grid one tab at a time - and each
 * of those reloaded. The strip's background is the handle, and the panel arrives with every tab it
 * had and nothing reloaded.
 */
console.log('moving a whole panel by its strip:');
await seedAndOpen({
  'orderflow.tabs.v2': JSON.stringify({ tabs: [
    { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
    { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear', timeframe: '5m', tick: 1, date: null },
  ], active: 0 }),
  'orderflow.tabs.v2.p2': null,
  'orderflow.layout.v1': JSON.stringify({ root: {
    size: 1,
    axis: 'x',
    kids: [
      { size: 0.5, id: 'p1', src: {} },
      { size: 0.5, id: 'p2', src: { view: 'news' } },
    ],
  } }),
});
await waitForTabs('p1', 2);
await settle();
loads = 0;
{
  const carried = await stripOf('p1');
  if (carried.length !== 2) fail(`move a panel: the source opened ${carried.length} tab(s) - ${JSON.stringify(carried)}`);
  const ok = await page.evaluate(async () => {
    const dt = new DataTransfer();
    const doc = document.querySelector('.sh-cell[data-id="p1"] iframe').contentDocument;
    const nav = doc.getElementById('tabs');
    if (!nav) return 'the panel has no tab strip';
    if (!nav.draggable) return 'the strip was not armed as a handle';
    nav.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 250));
    const host = document.getElementById('grid').getBoundingClientRect();
    const x = host.left + host.width / 2;
    const y = host.bottom - 8;                    // the bottom edge: take the whole width, below
    const at = document.elementFromPoint(x, y) || document.body;
    for (const type of ['dragover', 'drop']) {
      at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
      await new Promise((r) => setTimeout(r, 150));
    }
    nav.dispatchEvent(new doc.defaultView.DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return true;
  });
  await settle();
  const got = await rects();
  const moved = got.find((c) => c.id === 'p1');
  const tabs = (await stripOf('p1')).length;
  const shows = JSON.stringify(got.map((c) => `${c.id} x${c.x.toFixed(2)} y${c.y.toFixed(2)} w${c.w.toFixed(2)} h${c.h.toFixed(2)}`));
  if (ok !== true) fail(`move a panel: ${ok}`);
  else if (loads !== 0) fail(`move a panel: loaded ${loads} panel document(s) - a panel that MOVES must load none`);
  else if (got.length !== 2) fail(`move a panel: ${got.length} cells, expected 2 - ${shows}`);
  else if (!moved || moved.w < 0.98 || moved.y < 0.45) fail(`move a panel: p1 did not take the full width below - ${shows}`);
  else if (tabs < 2) fail(`move a panel: it arrived with ${tabs} tab(s), it had 2`);
  else pass('move a panel: it took the full width below, kept both tabs, 0 new documents');
}

/* DROPPING INTO THE MIDDLE: the panel under the pointer takes the tab.
 *
 * Every other drop splits the grid. Without this one a split was a one-way door - two panels could
 * never become one again except by closing something - and the middle of a cell did nothing at
 * all. The grid does not change shape here: one panel gains a tab, the other loses it, and no
 * document is loaded because nothing is created.
 */
console.log('dropping a tab into a panel, not beside it:');
await seedAndOpen({
  'orderflow.tabs.v2': JSON.stringify({ tabs: [
    { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
    { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear', timeframe: '5m', tick: 1, date: null },
  ], active: 0 }),
  'orderflow.tabs.v2.p2': null,
  'orderflow.layout.v1': JSON.stringify({ root: {
    size: 1,
    axis: 'x',
    kids: [
      { size: 0.5, id: 'p1', src: {} },
      { size: 0.5, id: 'p2', src: { view: 'news' } },
    ],
  } }),
});
await waitForTabs('p1', 2);
await settle();
loads = 0;
{
  const source = await stripOf('p1');
  const ok = source.length !== 2 ? `the source opened ${source.length} tab(s) - ${JSON.stringify(source)}`
    : await page.evaluate(async () => {
      const dt = new DataTransfer();
      const doc = document.querySelector('.sh-cell[data-id="p1"] iframe').contentDocument;
      const tab = [...doc.querySelectorAll('.tabstrip .tab')].filter((t) => t.textContent.trim())[1];
      tab.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await new Promise((r) => setTimeout(r, 300));
      /* The MIDDLE of the other cell - dead ground until now. */
      const r = document.querySelector('.sh-cell[data-id="p2"]').getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const at = document.elementFromPoint(x, y) || document.body;
      for (const type of ['dragover', 'drop']) {
        at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
        await new Promise((rr) => setTimeout(rr, 200));
      }
      const end = new doc.defaultView.DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt });
      try { Object.defineProperty(end.dataTransfer, 'dropEffect', { value: 'move' }); } catch { /* set */ }
      tab.dispatchEvent(end);
      return true;
    });
  await settle();
  const shape = await cells();
  const kept = await stripOf('p1');
  const took = await stripOf('p2');
  const state = await page.evaluate(() => {
    const d = document.querySelector('.sh-cell[data-id="p2"] iframe')?.contentDocument;
    return { bare: !!d?.body.classList.contains('bare-chart'), x: !!document.querySelector('.sh-cell[data-id="p2"] .sh-viewx') };
  });
  const shows = JSON.stringify({ cells: shape, p1: kept, p2: took, ...state });
  if (ok !== true) fail(`centre drop: ${ok}`);
  else if (loads !== 0) fail(`centre drop: loaded ${loads} panel document(s) - nothing is created, so it must load none`);
  else if (shape !== 2) fail(`centre drop: ${shape} cells, the grid should not have changed shape - ${shows}`);
  else if (took.length !== 2) fail(`centre drop: the panel took ${took.length} tab(s), expected 2 - ${shows}`);
  else if (kept.length !== 1) fail(`centre drop: the source kept ${kept.length} tab(s), expected 1 - ${shows}`);
  else if (state.bare) fail(`centre drop: the cell is still bare, so the strip is hidden and the tab it took cannot be reached - ${shows}`);
  else if (state.x) fail(`centre drop: the view close is still in the corner of a panel that now has a tab strip - ${shows}`);
  else pass('centre drop: the panel took the tab, the grid kept its shape, 0 new documents');
}

/* AND A TAB DROPPED BACK ON ITS OWN PANEL GOES NOWHERE - which has to mean the drop is REFUSED,
   not accepted and ignored. An accepted drop tells the source its tab has moved house, and a
   source that believes that closes the tab: a drag that changed its mind would have cost one. */
{
  const before = await stripOf('p2');
  const ok = await page.evaluate(async () => {
    const dt = new DataTransfer();
    const doc = document.querySelector('.sh-cell[data-id="p2"] iframe').contentDocument;
    const tab = [...doc.querySelectorAll('.tabstrip .tab')].filter((t) => t.textContent.trim())[0];
    if (!tab) return 'no tab to drag';
    tab.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 300));
    const r = document.querySelector('.sh-cell[data-id="p2"]').getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const at = document.elementFromPoint(x, y) || document.body;
    let accepted = false;
    for (const type of ['dragover', 'drop']) {
      const ev = new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt });
      at.dispatchEvent(ev);
      if (type === 'dragover' && ev.defaultPrevented) accepted = true;
      await new Promise((rr) => setTimeout(rr, 200));
    }
    /* The browser's own ending for an accepted drop, which is what the source acts on. */
    const end = new doc.defaultView.DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt });
    try { Object.defineProperty(end.dataTransfer, 'dropEffect', { value: accepted ? 'move' : 'none' }); } catch { /* set */ }
    tab.dispatchEvent(end);
    return accepted ? 'the drop was accepted' : true;
  });
  await settle();
  const after = await stripOf('p2');
  if (ok !== true) fail(`self drop: ${ok}`);
  else if (after.length !== before.length) fail(`self drop: the panel went from ${before.length} tabs to ${after.length} - ${JSON.stringify(after)}`);
  else pass('self drop: dropping a tab on its own panel is refused, and costs nothing');
}

/* THE LAYOUT HE ALREADY HAS, AND THE ONE DRAG THAT MAKES IT WHAT HE ASKED FOR.
 *
 * What is on his screen today was written by the old engine: a rows-of-columns file with the
 * liquidation feed across the top and the news beside the chart underneath. It has to reopen as
 * the same arrangement - a migration that rearranged somebody's desk would be worse than none -
 * and then ONE drag of the chart to the right edge has to produce the thing he described: the feed
 * small on the left, the wire under it, the chart tall down the whole right side.
 */
console.log('the old layout, migrated, and the drag that finishes it:');
await seedAndOpen({
  'orderflow.tabs.v2': JSON.stringify({ tabs: [
    { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
  ], active: 0 }),
  'orderflow.tabs.v2.p2': null,
  'orderflow.tabs.v2.p3': null,
  /* The OLD shape, exactly as the previous engine wrote it. */
  'orderflow.layout.v1': JSON.stringify({ rows: [
    { size: 0.4, cols: [{ size: 1, id: 'p2', src: { view: 'flows' } }] },
    { size: 0.6, cols: [{ size: 0.5, id: 'p3', src: { view: 'news' } }, { size: 0.5, id: 'p1', src: {} }] },
  ] }),
});
await waitForTabs('p1', 1);
await settle();
loads = 0;
{
  const got = await rects();
  const feed = got.find((c) => c.id === 'p2');
  const wire = got.find((c) => c.id === 'p3');
  const chart = got.find((c) => c.id === 'p1');
  const shows = JSON.stringify(got.map((c) => `${c.id} x${c.x.toFixed(2)} y${c.y.toFixed(2)} w${c.w.toFixed(2)} h${c.h.toFixed(2)}`));
  if (got.length !== 3) fail(`migration: ${got.length} cells, expected the 3 that were saved - ${shows}`);
  else if (!feed || feed.w < 0.98 || feed.y > 0.02) fail(`migration: the feed is not across the top any more - ${shows}`);
  else if (!wire || !chart || Math.abs(wire.y - feed.h) > 0.03 || Math.abs(chart.y - feed.h) > 0.03) fail(`migration: the row under it moved - ${shows}`);
  else pass('migration: an old rows-and-columns file reopens as the same arrangement');
}
{
  const ok = await page.evaluate(async () => {
    const dt = new DataTransfer();
    const doc = document.querySelector('.sh-cell[data-id="p1"] iframe').contentDocument;
    const nav = doc.getElementById('tabs');
    if (!nav) return 'the chart has no strip to drag';
    nav.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 300));
    const host = document.getElementById('grid').getBoundingClientRect();
    const x = host.right - 8;
    const y = host.top + host.height / 2;
    const at = document.elementFromPoint(x, y) || document.body;
    for (const type of ['dragover', 'drop']) {
      at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
      await new Promise((rr) => setTimeout(rr, 200));
    }
    nav.dispatchEvent(new doc.defaultView.DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return true;
  });
  await settle();
  const got = await rects();
  const feed = got.find((c) => c.id === 'p2');
  const wire = got.find((c) => c.id === 'p3');
  const chart = got.find((c) => c.id === 'p1');
  const shows = JSON.stringify(got.map((c) => `${c.id} x${c.x.toFixed(2)} y${c.y.toFixed(2)} w${c.w.toFixed(2)} h${c.h.toFixed(2)}`));
  if (ok !== true) fail(`his layout: ${ok}`);
  else if (loads !== 0) fail(`his layout: loaded ${loads} panel document(s) - the chart MOVED, so it should load none`);
  else if (!chart || chart.h < 0.96 || chart.x + chart.w < 0.98) fail(`his layout: the chart is not tall down the right side - ${shows}`);
  else if (!feed || !wire || feed.x > 0.02 || wire.x > 0.02 || wire.y < feed.y + feed.h - 0.03) fail(`his layout: the feed and the wire are not stacked on the left - ${shows}`);
  else pass('his layout: one drag of the chart to the edge, and it is the shape he asked for');
}

const realErrors = [...new Set(errors)];
if (realErrors.length) { for (const e of realErrors.slice(0, 6)) fail(`console: ${e}`); }

console.log(bad ? `grid: ${bad} problem(s)` : 'grid: every shape the tree can say, and no panel reloaded to get there');
await browser.close();
process.exitCode = bad ? 1 : 0;
