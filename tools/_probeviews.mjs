/* THE CELLS THAT CARRY AN INSTRUMENT. The order book is per instrument and the liquidation map is
   keyed by coin, so a cell opened for either has to arrive on the market it was opened FOR - the
   failure this guards is old and specific: "a map dragged out of a BTC tab opened on the default
   and looked like the drag had lost it". The panel boot path was refactored into applySrcToTab,
   so this walks every view a cell can be, with an instrument on it, and says what each opened on.

     node tools/_probeviews.mjs */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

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

const CASES = [
  { name: 'book on SOLUSDT linear', src: { view: 'book', venue: 'bybit', symbol: 'SOLUSDT', market: 'linear' }, want: 'SOL' },
  { name: 'book on BTCUSD inverse', src: { view: 'book', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse' }, want: 'BTCUSD' },
  { name: 'map on ETH', src: { view: 'liqmap', coin: 'ETH' }, want: 'ETH' },
  { name: 'chart on SOLUSDT linear', src: { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear', tf: '5m', tick: 1 }, want: 'SOLUSDT' },
];

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
let bad = 0;

for (const c of CASES) {
  await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(([src]) => {
    localStorage.setItem('orderflow.layout.v1', JSON.stringify({ root: {
      size: 1, axis: 'x', kids: [{ size: 0.5, id: 'p1', src: {} }, { size: 0.5, id: 'p2', src }],
    } }));
    localStorage.removeItem('orderflow.tabs.v2.p2');
  }, [c.src]);
  await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
  await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
  await page.waitForTimeout(11_000);
  /* What the cell says it is showing, out of its own chrome - the header for a view, the
     instrument chip for a chart. */
  const shown = await page.evaluate(() => {
    const d = document.querySelector('.sh-cell[data-id="p2"] iframe')?.contentDocument;
    if (!d) return '(no document)';
    const head = d.querySelector('.panel-head');
    const sym = d.getElementById('symBtn');
    return [head?.textContent || '', sym?.textContent || '', d.title || ''].join(' | ');
  });
  const ok = shown.includes(c.want);
  if (!ok) bad++;
  console.log(`${ok ? '  ok  ' : ' FAIL '}${c.name}: expected ${c.want} in ${JSON.stringify(shown.slice(0, 120))}`);
}
for (const e of [...new Set(errors)].slice(0, 6)) console.log('  console: ' + e);
console.log(bad ? `${bad} cell(s) opened on the wrong market` : 'every cell opened on the market it was given');
await browser.close();
process.exitCode = bad ? 1 : 0;
