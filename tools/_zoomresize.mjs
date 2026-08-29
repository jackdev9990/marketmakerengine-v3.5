/* WHAT A ZOOM AND A RESIZE ACTUALLY DO TO THE PICTURE.
 *
 *   node tools/_zoomresize.mjs            # PORT / HOST as usual
 *
 * "A little bit glitchy when I zoom, and when I change the width and length of the chart."
 *
 * Frame cost is not the question here - a drag already measures p50 3.6ms with nothing over 16ms.
 * The question is whether the picture stays FAITHFUL through the gesture, and there are three
 * ways it does not, none of which a frame timer can see:
 *
 *   - the row ladder re-buckets mid-gesture. Every re-bucket redraws every profile at a new row
 *     height, which is a visible JUMP rather than a slow frame, and doing it repeatedly through
 *     one wheel gesture is the whole of "glitchy when I zoom".
 *   - the bar COUNT changes on a resize. Making the window wider should show more of the market
 *     at the same scale; if the count is held instead, every bar stretches and the chart appears
 *     to zoom when nothing asked it to.
 *   - the right EDGE moves. Whatever the gesture, the bar under the pointer should stay under the
 *     pointer; an edge that drifts is the chart pulling away from the hand.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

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
  throw new Error('no chromium');
}

const PORT = process.env.PORT ?? '8080';
const ORIGIN = process.env.HOST ?? `http://localhost:${PORT}`;
const TPO = process.env.TPO === '0' ? '' : '&set=tpo.chartMode:true';

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.goto(`${ORIGIN}/chart.html?panel=p1&tf=30${TPO}`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60_000 });
await page.waitForTimeout(5000);

/** The camera and the ladder, as the chart itself reports them. */
const state = () => page.evaluate(() => ({
  right: typeof window.__vp === 'function' ? window.__vp().right : null,
  count: typeof window.__vp === 'function' ? window.__vp().count : null,
  rung: typeof window.__tpoRung === 'function' ? window.__tpoRung() : null,
  w: window.innerWidth,
  h: window.innerHeight,
}));

const box = await page.locator('#chart').boundingBox();
const cx = box.x + box.width * 0.6;
const cy = box.y + box.height * 0.5;

console.log(`\nzoom and resize, ${ORIGIN}${TPO ? ' (TPO chart)' : ' (candles)'}\n`);

/* ------------------------------------------------------------------ zoom */
{
  await page.mouse.move(cx, cy);
  const seen = [];
  const before = await state();
  for (let i = 0; i < 24; i++) {
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(45);
    seen.push(await state());
  }
  const after = await state();
  const rungs = [...new Set(seen.map((s) => s.rung).filter((r) => r != null))];
  /* Monotonic means the view only ever tightened; a count that goes back up mid-gesture is the
     camera undoing part of what the wheel just did. */
  let backwards = 0;
  for (let i = 1; i < seen.length; i++) if (seen[i].count > seen[i - 1].count + 0.5) backwards++;
  console.log(`  zoom in    count ${before.count} -> ${after.count}`);
  console.log(`             the row ladder took ${rungs.length} value(s) through the gesture: ${rungs.join(', ')}`);
  console.log(`             frames where the view widened again: ${backwards}`);
  /* And where it LANDS. Holding a rung through the motion is only right if letting go puts it
     somewhere readable: a ladder that rides out the gesture and then stays wrong has traded a
     visible jump for a permanently bad row height. */
  await page.waitForTimeout(1600);
  const settled = await state();
  const rowPx = await page.evaluate(() => {
    const vp = window.__vp ? window.__vp() : null;
    return vp && window.__tpoRung ? { rung: window.__tpoRung() } : null;
  });
  console.log(`             settled at rung ${settled.rung}${rowPx ? '' : ''} after the hand stopped`);
}

/* ------------------------------------------------------------- resize wide */
{
  const before = await state();
  await page.setViewportSize({ width: 1900, height: 950 });
  await page.waitForTimeout(1400);
  const after = await state();
  const widthRatio = after.w / before.w;
  const countRatio = after.count / before.count;
  console.log(`\n  wider      ${before.w} -> ${after.w}px (x${widthRatio.toFixed(2)})`);
  console.log(`             bars on screen ${before.count} -> ${after.count} (x${countRatio.toFixed(2)})`);
  console.log(`             right edge ${before.right} -> ${after.right}`
    + (before.right === after.right ? '  (held)' : '  (MOVED)'));
}

/* ------------------------------------------------------------ resize tall */
{
  const before = await state();
  await page.setViewportSize({ width: 1900, height: 600 });
  await page.waitForTimeout(1400);
  const after = await state();
  console.log(`\n  shorter    ${before.h} -> ${after.h}px`);
  console.log(`             bars on screen ${before.count} -> ${after.count}`
    + (before.count === after.count ? '  (held, correct)' : '  (CHANGED - height must not move the count)'));
  console.log(`             right edge ${before.right} -> ${after.right}`
    + (before.right === after.right ? '  (held)' : '  (MOVED)'));
}

/* --------------------------------------------------------- back to square */
{
  const before = await state();
  await page.setViewportSize({ width: 1500, height: 950 });
  await page.waitForTimeout(1400);
  const after = await state();
  console.log(`\n  back       bars ${before.count} -> ${after.count}, right ${before.right} -> ${after.right}`);
}

if (errs.length) {
  console.log(`\n  page errors: ${errs.length}`);
  for (const e of errs.slice(0, 4)) console.log(`    ${e}`);
}
console.log('');
await browser.close();
