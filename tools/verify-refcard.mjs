/* The keyboard reference card holds ONE SCREEN, in the window it opens at.
 *
 * A reference card you scroll is a page. The card's own comment has said so since it was built,
 * and the card still opened with a scrollbar - because its window asked for 1180x900 and a
 * half-width browser window is not 1180 wide. The window got clamped, the third column stopped
 * fitting, fifty-five rows restacked into two, and the thing overflowed on exactly the screens
 * most people read it on. That is not something a screenshot at 1920 can tell you.
 *
 * So this opens the card at the widths a browser window really has - a full screen, a half of
 * one, a third - and asserts the card is not scrolled: its content is no taller and no wider than
 * the box it was given.
 *
 *   node tools/verify-refcard.mjs
 *   URL=http://localhost:8090/ node tools/verify-refcard.mjs
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.env.URL ?? 'http://localhost:8080/';
/* A maximised window on a 1080p and a 1440p screen, both halves of each, and the smallest
   window this application is meaningfully used in. */
const SIZES = (process.env.SIZES ?? '2560x1400,1920x1040,1280x1040,960x1040,1440x900,720x900')
  .split(',').map((s) => { const [w, h] = s.split('x').map(Number); return { width: w, height: h }; });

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

let bad = 0;
const fail = (msg) => { console.log(`  FAIL  ${msg}`); bad++; };

const browser = await chromium.launch({ executablePath: findChromium() });

for (const viewport of SIZES) {
  const tag = `${viewport.width}x${viewport.height}`;
  const ctx = await browser.newContext({ viewport, locale: 'en-US' });
  const page = await ctx.newPage();
  await page.goto(`${URL.replace(/\/$/, '')}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  /* WAIT FOR THE BOOT SCREEN TO GO, not for a number of seconds. A cold load is a fifty-module
     graph and a day of bars, and while it runs the boot overlay covers the toolbar - so a fixed
     six seconds passed on a warm cache and clicked into the overlay on a cold one. */
  await page.waitForSelector('#boot', { state: 'hidden', timeout: 90000 });
  await page.waitForTimeout(600);

  /* Through a door, not through the module: the door being wired is half of what is being
     checked here. A card nobody can open does not fit either.
   *
     The toolbar button is the door at any width that can hold it. Below that the bar's fit-2 step
     trims it deliberately - the card has two other routes, the Settings menu and the Help menu -
     so the narrow sizes are opened by its key instead. Asserting a trimmed button is visible would
     be asserting the trim is broken. */
  const btn = await page.locator('#keysBtn').isVisible();
  if (btn) await page.click('#keysBtn', { timeout: 8000 });
  else await page.keyboard.press('?');
  await page.waitForSelector('.keys-root', { timeout: 8000 });
  await page.waitForTimeout(400);

  const m = await page.evaluate(() => {
    const body = document.querySelector('.win-body');
    const win = body?.closest('.win');
    const root = document.querySelector('.keys-root');
    const r = win.getBoundingClientRect();
    return {
      overY: body.scrollHeight - body.clientHeight,
      overX: body.scrollWidth - body.clientWidth,
      cols: getComputedStyle(root.querySelector('.keys-cols')).columnCount,
      win: { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) },
      groups: root.querySelectorAll('.keys-group').length,
      rows: root.querySelectorAll('.keys-row').length,
    };
  });

  console.log(`${tag}  ${btn ? "button" : "key   "}  window ${m.win.w}x${m.win.h} at ${m.win.x},${m.win.y}  ${m.groups} groups / ${m.rows} rows`);
  if (m.overY > 1) fail(`${tag}: the card is ${m.overY}px taller than its window - it scrolls`);
  if (m.overX > 1) fail(`${tag}: the card is ${m.overX}px wider than its window`);
  /* On screen, entirely. A window clamped to the viewport that still starts off the top is a
     card whose first column head cannot be read. */
  if (m.win.x < 0 || m.win.y < 0) fail(`${tag}: the window opens off-screen at ${m.win.x},${m.win.y}`);
  if (m.win.x + m.win.w > viewport.width + 1 || m.win.y + m.win.h > viewport.height + 1) {
    fail(`${tag}: the window runs past the viewport (${m.win.x + m.win.w} x ${m.win.y + m.win.h})`);
  }

  await ctx.close();
}

await browser.close();
console.log(bad ? `\n${bad} failed` : '\nthe reference card holds one screen at every size');
process.exit(bad ? 1 : 0);
