/* Screenshot the book column with a chosen set of DOM settings already applied.
 *
 * The ladder is only visible once its indicator is on, and the settings live in localStorage - so
 * a plain shot of the page never shows it. This seeds the stored settings, reloads, waits for the
 * book to have actually painted rows rather than for a timer, and shoots.
 *
 *   node tools/shot-dom.mjs out.png [width] [height] [group] [dock]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'dom.png';
const W = Number(process.argv[3] ?? 1680);
const H = Number(process.argv[4] ?? 1050);
const GROUP = process.argv[5] ?? 'Auto';
const DOCK = process.argv[6] ?? 'Right panel';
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
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(([key, group, dock]) => {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  saved.domWin = {
    ...(saved.domWin || {}),
    show: true, dock, group, rowHeight: 18, showTape: true,
    cumulative: false, flash: true, shortNumbers: true, width: 400,
  };
  localStorage.setItem(key, JSON.stringify(saved));
}, [KEY, GROUP, DOCK]);
await page.reload({ waitUntil: 'domcontentloaded' });

/* Wait for the book, not for a clock: the ladder is only meaningful once the stream has landed
   and the canvas has non-empty pixels in it. */
await page.waitForSelector('body.chart-ready', { timeout: 40_000 }).catch(() => console.log('  (chart never became ready)'));
await page.waitForSelector('#dompanel, .win', { timeout: 20_000 }).catch(() => {});
/* Wait for the book, not for a clock: the ladder is only meaningful once the stream has landed
   and the ladder has drawn a price into its header. */
await page.waitForFunction(() => {
  const cv = document.querySelector('.ladder-cv');
  if (!cv || !cv.width) return false;
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let lit = 0;
  for (let i = 0; i < d.length; i += 160) if (d[i] > 60 || d[i + 1] > 60) lit++;
  return lit > 400;
}, null, { timeout: 30_000 }).catch(() => console.log('  (book did not fill in time)'));

await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H} group=${GROUP} dock=${DOCK}`);
if (errors.length) {
  console.log('CONSOLE ERRORS:');
  for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ' + e);
} else console.log('no console errors');
await browser.close();
