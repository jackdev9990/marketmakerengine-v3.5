/* Leave the TPO Flow board open on the live tape and watch what it does.
 *
 * A view that holds a stream is a view that can leak one, drift from the archive it was seeded
 * from, or quietly stop. None of those show in a screenshot taken ten seconds after it opens.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const MINUTES = Number(process.argv[2] ?? 3);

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
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ fresh: true, name: 'TPO Flow', view: 'tpoflow', venue: 'bybit', symbol: 'BTCUSD',
      market: 'inverse', timeframe: '15m', tick: 100, date: null }],
    active: 0,
  }));
  localStorage.setItem('orderflow.tpoflow.v1', JSON.stringify({ span: '5', period: 30 }));
});
await page.reload({ waitUntil: 'domcontentloaded' });

let f = null;
for (let i = 0; i < 60 && !f; i++) {
  for (const fr of page.frames()) {
    if (await fr.locator('.tpf-canvas').count().catch(() => 0)) { f = fr; break; }
  }
  if (!f) await page.waitForTimeout(500);
}
if (!f) { console.log('FAIL: no board'); await browser.close(); process.exit(1); }
await page.waitForTimeout(9000);

/* What the newest session's own numbers are, straight off the detail card the board renders. */
const snapshot = async () => f.evaluate(() => {
  const cells = [...document.querySelectorAll('.tpf-dcell')].map((c) => [
    c.querySelector('.tpf-dlabel')?.textContent,
    c.querySelector('.tpf-dvalue')?.textContent,
  ]);
  return {
    live: !document.querySelector('.tpf-live')?.hidden,
    day: document.querySelector('.tpf-dday')?.textContent,
    stat: document.querySelector('.tpf-stat')?.textContent,
    of: Object.fromEntries(cells),
    /* Streams held open by THIS document. A view that opens one per repaint shows up here. */
    listeners: performance.getEntriesByType('resource').filter((r) => r.name.includes('/api/live')).length,
  };
});

let prev = await snapshot();
console.log(`t+0    live=${prev.live}  ${prev.day}  vol=${prev.of.Volume}  periods=${prev.of['TPO periods']}  streams=${prev.listeners}`);
console.log(`       ${prev.stat}`);

let changed = 0;
for (let m = 1; m <= MINUTES; m++) {
  await page.waitForTimeout(60_000);
  const now = await snapshot();
  const moved = now.of.Volume !== prev.of.Volume || now.of.POC !== prev.of.POC
    || now.of.High !== prev.of.High || now.of.Low !== prev.of.Low;
  if (moved) changed++;
  console.log(`t+${m}m   live=${now.live}  vol=${now.of.Volume}  poc=${now.of.POC}`
    + `  range=${now.of.Range}  streams=${now.listeners}  ${moved ? 'MOVED' : 'same'}`);
  prev = now;
}

console.log(`\nminutes where the developing session changed: ${changed}/${MINUTES}`);
console.log(`open /api/live requests from this document: ${prev.listeners} (one is right)`);
console.log(errors.length ? `CONSOLE ERRORS:\n  ${[...new Set(errors)].slice(0, 8).join('\n  ')}` : 'no console errors');
await page.screenshot({ path: '_tpo/now/soak.png' });
await browser.close();
