/* Headless screenshot of the running app, over CDP rather than the browser's own --screenshot.
 *
 * `--screenshot` waits for the load event, and this page never fires a quiet one: the live tape
 * holds server-sent events open, so the flag either times out or hangs. Driving the page instead
 * lets the shot be taken on a condition we choose - the canvas has drawn - and lets a phone be
 * emulated properly rather than by shrinking a desktop window.
 *
 *   node tools/shot.mjs out.png [width] [height] [path] [waitMs]
 *   node tools/shot.mjs phone.png 390 844                      # iPhone-class viewport
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'shot.png';
const W = Number(process.argv[3] ?? 1680);
const H = Number(process.argv[4] ?? 1050);
const PATHNAME = process.argv[5] ?? '/';
const WAIT = Number(process.argv[6] ?? 6000);

/* Playwright's own browsers are already on this machine; playwright-core does not download any, so
   the newest installed build is located rather than assumed. */
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  if (!dirs.length) throw new Error('no playwright chromium found under ' + root);
  /* The layout directory is named for the build's architecture and has changed across releases,
     so it is discovered rather than hard-coded - a wrong guess here reports "executable doesn't
     exist" and looks like a missing install. */
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chrome.exe under ' + join(root, dirs[0]));
}

const browser = await chromium.launch({ executablePath: findChromium() });
const isPhone = W <= 640;
const page = await browser.newPage({
  viewport: { width: W, height: H },
  deviceScaleFactor: 2,
  isMobile: isPhone,
  hasTouch: isPhone,
});
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(`http://localhost:8080${PATHNAME}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(WAIT);
await page.screenshot({ path: OUT });
await browser.close();

console.log(`saved ${OUT} at ${W}x${H}`);
if (errors.length) console.log(`CONSOLE ERRORS (${errors.length}):\n  ${errors.slice(0, 8).join('\n  ')}`);
else console.log('no console errors');
