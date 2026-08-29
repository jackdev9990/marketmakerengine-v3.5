/* THE PROFILE ON THE REAL CHART, over real cluster boxes, under several option sets.
 *
 * The node bench draws plain candles, so it can settle colour and row density and cannot settle
 * the one question this product has that neither reference does: what a profile looks like over
 * OPAQUE footprint cells. That is only answerable on the shipped chart.
 *
 *   node tools/_frvpreal.mjs out.png cases.json
 *
 * Places one profile by dragging, then rewrites its stored options and reloads for each case, so
 * every shot is the same range on the same bars with one thing changed.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '_frvp/real.png';
const CASES = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const W = 1500, H = 900;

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
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

async function chartFrame() {
  await page.waitForSelector('iframe', { timeout: 30_000 });
  const fh = await page.waitForFunction(() => {
    for (const f of document.querySelectorAll('iframe')) {
      const d = f.contentDocument;
      if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
    }
    return null;
  }, null, { timeout: 60_000 });
  return (await fh.asElement().contentFrame());
}

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
let frame = await chartFrame();
await page.waitForTimeout(3500);

/* Place one, by hand, exactly as a user would. */
const box = await frame.locator('#chart').boundingBox();
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const y = box.y + box.height * 0.45;
await page.mouse.move(box.x + box.width * 0.34, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.62, y, { steps: 12 });
await page.mouse.up();
await page.mouse.move(box.x + box.width * 0.04, box.y + 10);
await page.waitForTimeout(1200);

for (const c of CASES) {
  /* Rewrite the stored drawing, then reload: the paint reads its options off the drawing, so a
     reload is the whole change and nothing else in the chart moves. */
  await frame.evaluate((opts) => {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith('orderflow.drawings.')) continue;
      const arr = JSON.parse(localStorage.getItem(k) || '[]');
      let touched = false;
      for (const d of arr) {
        if (d.type !== 'frvp') continue;
        for (const kk of Object.keys(d)) if (kk.startsWith('frvp')) delete d[kk];
        Object.assign(d, opts);
        touched = true;
      }
      if (touched) localStorage.setItem(k, JSON.stringify(arr));
    }
  }, c.opts || {});
  await page.reload({ waitUntil: 'domcontentloaded' });
  frame = await chartFrame();
  await page.waitForTimeout(3000);
  const b = await frame.locator('#chart').boundingBox();
  await page.screenshot({
    path: OUT.replace(/\.png$/, `-${c.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`),
    clip: { x: b.x + b.width * 0.28, y: b.y + b.height * 0.05, width: b.width * 0.42, height: b.height * 0.72 },
  });
  console.log('shot', c.name);
}
if (errors.length) { console.log('CONSOLE ERRORS:'); for (const e of [...new Set(errors)].slice(0, 8)) console.log('  ' + e); }
else console.log('no console errors');
await browser.close();
