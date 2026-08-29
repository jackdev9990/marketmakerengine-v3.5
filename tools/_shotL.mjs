/* The shape he asked for, seeded and photographed: feed small top left, news under it, chart tall
   down the whole right side. Also reports anything the console coughed up. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
const W = Number(process.argv[3] ?? 1500);
const H = Number(process.argv[4] ?? 900);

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
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [
    { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 50, date: null },
  ], active: 0 }));
  localStorage.setItem('orderflow.layout.v1', JSON.stringify({ root: {
    size: 1,
    axis: 'x',
    kids: [
      { size: 0.34, axis: 'y', kids: [
        { size: 0.38, id: 'p2', src: { view: 'flows' } },
        { size: 0.62, id: 'p3', src: { view: 'news' } },
      ] },
      { size: 0.66, id: 'p1', src: {} },
    ],
  } }));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
await page.waitForTimeout(12_000);

/* Hovering the view cell, so the shot carries the two controls it grows under the pointer: the
   grip that drags it somewhere else, and the close beside it. */
await page.mouse.move(120, 120);
await page.waitForTimeout(600);

const rects = await page.evaluate(() => {
  const host = document.getElementById('grid').getBoundingClientRect();
  return [...document.querySelectorAll('.sh-cell')].map((c) => {
    const r = c.getBoundingClientRect();
    return `${c.dataset.id} x${((r.left - host.left) / host.width).toFixed(2)} y${((r.top - host.top) / host.height).toFixed(2)} w${(r.width / host.width).toFixed(2)} h${(r.height / host.height).toFixed(2)}`;
  });
});
console.log(rects.join('\n'));
await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H}`);
if (errors.length) for (const e of [...new Set(errors)].slice(0, 8)) console.log('  console: ' + e);
else console.log('  console: clean');
await browser.close();
