/* HIS LAYOUT, BUILT THE WAY HE WOULD BUILD IT - no seeded localStorage, only the doors the
   interface actually offers: the Add Widget drawer, then two drags. It ends by printing where
   every pane landed and how many panel documents the whole session cost.

     node tools/_probeflow.mjs out.png */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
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
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
let loads = 0;
page.on('framenavigated', (f) => { if (f.url().includes('chart.html')) loads++; });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  localStorage.removeItem('orderflow.layout.v1');
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [
    { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
  ], active: 0 }));
});
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
await page.waitForTimeout(9000);

/** Add a widget through the drawer, the way the interface offers it. */
async function addWidget(title) {
  await page.evaluate(() => window.postMessage({ t: 'shell-action', name: 'addWidget' }, '*'));
  await page.locator('.aw').waitFor({ timeout: 10_000 });
  await page.locator('.aw-card', { hasText: title }).first().click();
  await page.waitForTimeout(6000);
  await page.evaluate(() => document.querySelector('.aw-x')?.click());
  await page.waitForTimeout(400);
}

/** Drag a view cell by its own header onto a zone - the real drag, in the real handlers. */
async function dragHeader(from, target, fx, fy) {
  return page.evaluate(async ([src, dst, ax, ay]) => {
    const dt = new DataTransfer();
    const doc = document.querySelector(`.sh-cell[data-id="${src}"] iframe`)?.contentDocument;
    const head = doc?.querySelector('.panel-head.panel-handle');
    if (!head) return `no handle on ${src}`;
    head.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 300));
    const host = document.getElementById('grid').getBoundingClientRect();
    const r = dst === 'edge' ? host : document.querySelector(`.sh-cell[data-id="${dst}"]`).getBoundingClientRect();
    const x = r.left + r.width * ax;
    const y = r.top + r.height * ay;
    const at = document.elementFromPoint(x, y) || document.body;
    for (const type of ['dragover', 'drop']) {
      at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
      await new Promise((rr) => setTimeout(rr, 200));
    }
    head.dispatchEvent(new doc.defaultView.DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return true;
  }, [from, target, fx, fy]);
}

const rects = () => page.evaluate(() => {
  const host = document.getElementById('grid').getBoundingClientRect();
  return [...document.querySelectorAll('.sh-cell')].map((c) => {
    const r = c.getBoundingClientRect();
    const u = c.querySelector('iframe') ? new URL(c.querySelector('iframe').src) : null;
    return `${c.dataset.id} ${u?.searchParams.get('view') || 'chart'} x${((r.left - host.left) / host.width).toFixed(2)} y${((r.top - host.top) / host.height).toFixed(2)} w${(r.width / host.width).toFixed(2)} h${(r.height / host.height).toFixed(2)}`;
  });
});

console.log('start:      ' + JSON.stringify(await rects()));
await addWidget('Liquidation Feed');
console.log('feed added: ' + JSON.stringify(await rects()));
/* The feed to the LEFT edge of the window: that whole side, full height. */
console.log('to the edge: ' + await dragHeader('p2', 'edge', 0.004, 0.5));
await page.waitForTimeout(2500);
console.log('            ' + JSON.stringify(await rects()));
await addWidget('News');
console.log('news added: ' + JSON.stringify(await rects()));
/* The wire under the feed: the BOTTOM zone of the feed's own cell. */
console.log('under it:   ' + await dragHeader('p3', 'p2', 0.5, 0.9));
await page.waitForTimeout(2500);
const final = await rects();
console.log('final:      ' + JSON.stringify(final, null, 1));
console.log(`panel documents loaded in the whole session: ${loads}`);
if (OUT) {
  await page.mouse.move(800, 500);
  await page.waitForTimeout(600);
  await page.screenshot({ path: OUT });
  console.log(OUT);
}
for (const e of [...new Set(errors)].slice(0, 6)) console.log('  console: ' + e);
await browser.close();
