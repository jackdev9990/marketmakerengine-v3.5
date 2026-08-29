/* CAN YOU STILL MOVE IT AND RESIZE IT? The handles moved and the hit test was rewritten; a
   profile you cannot drag is worse than one that looks wrong. Reads the painter's own diagnostic
   before and after each gesture, so what is checked is where the histogram ENDED UP. */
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
  throw new Error('no chromium');
}
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
const fh = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const d = f.contentDocument;
    if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frame = await fh.asElement().contentFrame();
await page.waitForTimeout(3500);
const box = await frame.locator('#chart').boundingBox();
await frame.evaluate(() => document.getElementById('frvpBtn').click());
await page.waitForTimeout(250);
const y = box.y + box.height * 0.45;
await page.mouse.move(box.x + box.width * 0.32, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.58, y, { steps: 12 });
await page.mouse.up();
await page.mouse.move(box.x + 20, box.y + 10);
await page.waitForTimeout(1200);

const diag = () => frame.evaluate(() => {
  const d = window.__frvpDiag || {};
  return { x0: d.x0, w: d.maxW, rows: d.rows, bars: d.bars, lo: d.lo, hi: d.hi };
});
const a = await diag();
console.log('placed :', JSON.stringify(a));

/* 1. MOVE: grab the histogram body and carry it right. */
const yMid = box.y + box.height * 0.45;
await page.mouse.move(box.x + a.x0 + a.w * 0.5, yMid);
await page.mouse.down();
await page.mouse.move(box.x + a.x0 + a.w * 0.5 + 120, yMid, { steps: 14 });
await page.mouse.up();
await page.mouse.move(box.x + 20, box.y + 10);
await page.waitForTimeout(900);
const b = await diag();
console.log('moved  :', JSON.stringify(b));
console.log('  the whole profile travelled:', Math.round(b.x0 - a.x0) > 60 ? 'yes' : 'NO  <-- broken');
console.log('  and it is the same width   :', Math.abs(b.w - a.w) < 3 ? 'yes' : 'no (' + Math.round(a.w) + ' -> ' + Math.round(b.w) + ')');

/* 2. RESIZE: grab the RIGHT BOUNDARY and pull it further right.
   Its position is arithmetic, not a guess: the range was dragged from 0.32 to 0.58 of the plot
   and then carried 120px right, so the boundary is where that drag ended plus the carry. */
const before = await diag();
const rightX = box.x + box.width * 0.58 + 120;
await page.mouse.move(rightX, yMid);
await page.waitForTimeout(250);
await page.mouse.down();
await page.mouse.move(rightX + 180, yMid, { steps: 16 });
await page.mouse.up();
await page.mouse.move(box.x + 20, box.y + 10);
await page.waitForTimeout(900);
const c = await diag();
console.log('resized:', JSON.stringify(c));
console.log('  the range covers more bars:', c.bars > before.bars
  ? 'yes (' + before.bars + ' -> ' + c.bars + ')'
  : 'NO  <-- broken (' + before.bars + ' -> ' + c.bars + ')');
console.log('  and the left edge stayed put:', Math.abs(c.x0 - before.x0) < 3 ? 'yes' : 'no');
await browser.close();
