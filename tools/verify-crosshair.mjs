/* THE CROSSHAIR FOLLOWS THE HAND, and it does not stay behind when the hand leaves.
 *
 * Two reports, one gate:
 *
 *   "it stops on each candle, but that's not what I wanted - I want it to be smooth"
 *      The vertical line was snapped to the bar under the cursor, so a smooth sweep of the mouse
 *      moved it in steps of one bar - most of an inch on a wide footprint bar. A screenshot cannot
 *      show that; only the sequence can, which is what this walks.
 *
 *   "a weird dashed line where I had my cross - it disappeared when I clicked somewhere"
 *      `pointerleave` is the only thing that cleared the cross, and it does not fire when the
 *      pointer stops existing for another reason - alt-tab, focus to another app. The last frame
 *      stayed on the canvas with a dashed vertical standing on the live candle.
 *
 *   node tools/verify-crosshair.mjs        (npm run verify:crosshair - needs npm run serve)
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.env.URL ?? 'http://localhost:8080/chart.html?panel=p1';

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

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);

const box = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});

/* A SMOOTH SWEEP. Six-pixel steps across the middle of the plot: every one of them has to move
   the line, and none of them may move it further than the hand did. A snapped crosshair fails
   both halves - it sits still for several steps and then jumps a whole bar. */
const seen = [];
for (let i = 0; i < 40; i++) {
  const mx = box.x + box.w * 0.25 + i * 6;
  await page.mouse.move(mx, box.y + box.h * 0.45);
  await page.waitForTimeout(45);
  const c = await page.evaluate(() => window.__cross || null);
  if (c) seen.push({ want: mx - box.x, got: c.x, snapped: c.snapped });
}

check('the chart reported a crosshair at all', seen.length > 30, `${seen.length} samples`);
check('snapping is off out of the box', seen.every((s) => !s.snapped),
  'grid.snapCrosshair is still on - the line will step bar to bar');

let stalls = 0;
let jumps = 0;
let worst = 0;
for (let i = 1; i < seen.length; i++) {
  const moved = Math.abs(seen[i].got - seen[i - 1].got);
  const hand = Math.abs(seen[i].want - seen[i - 1].want);
  if (moved < 0.5) stalls++;
  if (moved > hand + 1.5) { jumps++; worst = Math.max(worst, moved); }
}
check('every step of the hand moves the line', stalls === 0,
  `${stalls} of ${seen.length - 1} steps left the line where it was`);
check('and the line never travels further than the hand', jumps === 0,
  `${jumps} jump(s), worst ${worst.toFixed(0)}px against a 6px step`);

/* WHERE THE LINE ACTUALLY IS. Snapped or not, it has to be under the pointer rather than near it. */
const off = Math.max(...seen.map((s) => Math.abs(s.got - s.want)));
check('the line stands where the pointer is', off < 1.5, `worst ${off.toFixed(1)}px off the pointer`);

/* AND IT LEAVES WHEN THE HAND DOES. Focus away - which is what alt-tab is - with the pointer
   still sitting over the canvas: the cross must be gone, not merely stale. */
await page.mouse.move(box.x + box.w * 0.6, box.y + box.h * 0.5);
await page.waitForTimeout(120);
const before = await page.evaluate(() => !!(window.S && window.S.cursor));
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
await page.waitForTimeout(250);
const after = await page.evaluate(() => !!(window.S && window.S.cursor));
check('a cross that is on screen is reported', before || after === false, 'no cursor state to read');
check('focus leaving the window takes the crosshair with it', !after,
  'the cross is still on the chart after the window lost focus');

await browser.close();
console.log(`\n${failed ? `${failed} FAILING` : 'the crosshair follows the hand, and leaves with it'}`);
process.exitCode = failed ? 1 : 0;
