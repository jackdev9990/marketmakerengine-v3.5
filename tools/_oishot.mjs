/* Screenshot just the OI pane, at a chosen bar density.
 *
 * The pane's whole problem is a density problem - a handful of wide slots reads as blocks, a
 * screenful of narrow ones reads as a silhouette - so an OI shot that cannot zoom is not
 * evidence. `-` is the tool's own zoom-out, pressed N times before the shot. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '_oiwork/oi.png';
const ZOOMS = Number(process.argv[3] ?? 0);
const PATCH = JSON.parse(process.argv[4] ?? '{"oi":{"show":true,"height":140}}');
const TF = process.argv[5] ?? '';
const KEY = 'orderflow.settings.v7';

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
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(([key, patch]) => {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  for (const [group, fields] of Object.entries(patch)) saved[group] = { ...(saved[group] || {}), ...fields };
  localStorage.setItem(key, JSON.stringify(saved));
}, [KEY, PATCH]);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 40_000 }).catch(() => {});
await page.waitForTimeout(6000);
/* Keys and clicks go to the FRAME - the shell has focus on load and swallows them otherwise. */
{
  const f = await (await page.waitForSelector('iframe[src*="chart.html"]', { timeout: 20_000 })).contentFrame();
  if (TF) {
    await f.click(`text="${TF}"`, { timeout: 8000 }).catch(() => console.log(`  (no ${TF} button)`));
    await f.waitForTimeout(6000);
  }
  await f.click('canvas', { position: { x: 400, y: 200 } }).catch(() => {});
  for (let i = 0; i < ZOOMS; i++) { await f.press('canvas', '-'); await f.waitForTimeout(150); }
}
await page.waitForTimeout(1500);
/* The pane, and only the pane: a full-frame shot of a 140px strip is 90% chart. */
/* The chart lives in a same-origin iframe (the shell's split panel), so the canvas box has to be
   read INSIDE the frame and offset by the frame's own position in the top page. */
const frameEl = await page.waitForSelector('iframe[src*="chart.html"]', { timeout: 20_000 });
const fbox = await frameEl.boundingBox();
const frame = await frameEl.contentFrame();
const cbox = await frame.evaluate(() => {
  const c = document.querySelector('canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
if (!cbox) throw new Error('no canvas in the chart frame');
const box = { x: fbox.x + cbox.x, y: fbox.y + cbox.y, w: cbox.w, h: cbox.h };
await page.screenshot({ path: OUT, clip: { x: box.x, y: box.y + box.h - 165, width: box.w, height: 160 } });
console.log(`${OUT} zooms=${ZOOMS}`);
console.log(errors.length ? 'CONSOLE ERRORS:\n  ' + [...new Set(errors)].slice(0, 8).join('\n  ') : 'no console errors');
await browser.close();
