/* Screenshot the DOM panel and the on-chart book, and assert a clean console. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '_shots';
mkdirSync(OUT, { recursive: true });
const KEY = 'orderflow.settings.v7';
const BASE = process.env.SHOT_BASE || 'http://localhost:8080';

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

const browser = await chromium.launch({ executablePath: findChromium() });
const errors = [];

async function shot(name, patch, viewport, scale, clickTf) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: scale });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([k, p]) => {
    const saved = JSON.parse(localStorage.getItem(k) || '{}');
    const q = JSON.parse(p);
    for (const g of Object.keys(q)) saved[g] = { ...(saved[g] || {}), ...q[g] };
    localStorage.setItem(k, JSON.stringify(saved));
  }, [KEY, JSON.stringify(patch)]);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(8000);
  if (clickTf) {
    try {
      await page.click(`button:has-text("${clickTf}")`, { timeout: 3000 });
      await page.waitForTimeout(7000);
    } catch { console.log('  (tf click failed)'); }
  }
  await page.screenshot({ path: join(OUT, name + '.png') });
  await page.close();
  console.log('shot', name);
}

await shot('dom-panel', {
  domWin: { show: true, dock: 'Right panel', range: 'Fit', showTape: true },
  data: { live: true },
}, { width: 1500, height: 900 }, 1.25);

await shot('book-on-chart', {
  dbook: { show: true },
  data: { live: true },
}, { width: 1500, height: 900 }, 1.25);

await shot('book-deep-zoomout', {
  dbook: { show: true, source: 'Coinbase spot (full reach)' },
  data: { live: true },
}, { width: 1500, height: 900 }, 1.25, '1d');

await browser.close();
if (errors.length) { console.log('CONSOLE ERRORS:'); for (const e of errors) console.log(' ', e); process.exit(1); }
console.log('console clean');
