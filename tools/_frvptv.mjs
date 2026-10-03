/* THE TV-PARITY PROBE (2026-10-03 model): draw a time-anchored profile, work it the way a hand
 * does, and read back what the painter actually did.
 *
 *   1. draw by dragging horizontally at ANY height - anchors snap to candles
 *   2. drag an anchor handle VERTICALLY: nothing may move (price is not an input)
 *   3. drag the same handle HORIZONTALLY: the range follows, candle by candle
 *   4. drag the histogram BODY: both anchors move by the same number of candles
 *   5. read __frvpDiag after each step - anchors, row count, volume check, chrome
 */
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
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto((process.env.FRVP_ORIGIN || 'http://localhost:8080') + '/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready') && document.getElementById('chart'), null, { timeout: 60_000 });
await page.waitForTimeout(3000);

const box = await page.locator('#chart').boundingBox();
const diag = () => page.evaluate(() => JSON.stringify(window.__frvpDiag || null));
const anchors = () => page.evaluate(() => {
  const T = window.__frvpToolsProbe;
  return T ? T.anchors() : null;
});

/* Expose the live drawing's anchors through the same module instance app.js runs. */
await page.evaluate(async () => {
  const T = await import('/lib/tools.js');
  window.__frvpToolsProbe = {
    items: () => T.items().filter((d) => d.type === 'frvp'),
    anchors: () => {
      const d = T.items().find((x) => x.type === 'frvp');
      return d ? d.points.map((p) => p.t) : null;
    },
    hoverId: () => T.hoveredId && T.hoveredId(),
  };
});

// 1. arm the tool and drag horizontally at mid-height
await page.evaluate(async () => { const T = await import('/lib/tools.js'); T.setActive('frvp'); });
await page.waitForTimeout(250);
const x0 = box.x + box.width * 0.35;
const x1 = box.x + box.width * 0.62;
const yMid = box.y + box.height * 0.45;
await page.mouse.move(x0, yMid);
await page.mouse.down();
await page.mouse.move(x1, yMid, { steps: 10 });
await page.mouse.up();
await page.mouse.move(box.x + 60, box.y + 30);
await page.waitForTimeout(900);
const d0 = JSON.parse(await diag());
const a0 = await anchors();
console.log('drawn  :', JSON.stringify({ rows: d0.rows, bars: d0.bars, i0: d0.i0, i1: d0.i1, candleVol: d0.candleVolume, rowVol: d0.rowVolume }));

// 2. grab the right anchor's handle; drag it STRAIGHT DOWN - nothing may change
const grip = { x: d0.vx1, y: (d0.y0 + d0.y1) / 2 };
await page.mouse.move(grip.x, grip.y);
await page.waitForTimeout(250);
await page.mouse.down();
await page.mouse.move(grip.x, grip.y + 140, { steps: 8 });
await page.mouse.up();
await page.mouse.move(box.x + 60, box.y + 30);
await page.waitForTimeout(700);
const a1 = await anchors();
console.log('vert   :', JSON.stringify({ changed: JSON.stringify(a1) !== JSON.stringify(a0), anchors: a1 }));

// 3. the same handle dragged HORIZONTALLY moves the range end, candle by candle
await page.mouse.move(grip.x, (JSON.parse(await diag()).y0 + JSON.parse(await diag()).y1) / 2);
await page.waitForTimeout(250);
await page.mouse.down();
await page.mouse.move(grip.x + 150, grip.y, { steps: 8 });
await page.mouse.up();
await page.mouse.move(box.x + 60, box.y + 30);
await page.waitForTimeout(700);
const d2 = JSON.parse(await diag());
const a2 = await anchors();
console.log('horiz  :', JSON.stringify({ moved: a2[1] !== a1[1], bars: d2.bars, i1: d2.i1, rowVol: d2.rowVolume }));

// 4. the histogram BODY moves both anchors by the same number of candles
const mid = { x: d2.x0 + (d2.vx1 - d2.x0) * 0.12, y: (d2.y0 + d2.y1) / 2 };
await page.mouse.move(mid.x, mid.y);
await page.waitForTimeout(250);
await page.mouse.down();
await page.mouse.move(mid.x + 130, mid.y, { steps: 8 });
await page.mouse.up();
await page.mouse.move(box.x + 60, box.y + 30);
await page.waitForTimeout(700);
const a3 = await anchors();
const spanBefore = a2[1] - a2[0];
const spanAfter = a3[1] - a3[0];
console.log('body   :', JSON.stringify({
  moved: a3[0] !== a2[0] && a3[1] !== a2[1],
  spanKept: spanBefore === spanAfter,
}));

// 5. the hover chrome: lines + square handles only under the pointer
await page.mouse.move(d2.x0 + (d2.vx1 - d2.x0) * 0.2, (d2.y0 + d2.y1) / 2);
await page.waitForTimeout(600);
const dH = JSON.parse(await diag());
console.log('hover  :', JSON.stringify({ chrome: dH.chrome, hovered: dH.hovered }));
await page.mouse.move(box.x + 60, box.y + 30);
await page.waitForTimeout(400);

await page.screenshot({ path: '_shots/tv-interact.png' });
console.log(errors.length ? `PAGE ERRORS: ${errors.slice(0, 5).join(' | ')}` : 'no page errors');
await browser.close();
