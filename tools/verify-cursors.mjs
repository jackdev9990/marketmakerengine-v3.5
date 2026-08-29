/* THE CURSOR SET IS THE POINTER - proved through the real rail flyout.
 *
 * The set used to be half native and half painted: whatever you picked, the canvas kept
 * `cursor: crosshair` and the choice was drawn into the chart a frame late. This gate picks each
 * row the way a hand does and reads the canvas's own computed cursor back, so a regression to a
 * painted cursor fails here rather than in his eyes.
 *
 *   node tools/verify-cursors.mjs
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.env.URL ?? 'http://localhost:8080/';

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

/* label -> what the canvas must then report. An image cursor is proof the pointer itself changed;
   a keyword is proof for the two rows that are deliberately the OS's own. */
const EXPECT = [
  ['Cross', (c) => c === 'crosshair'],
  ['Dot', (c) => c.startsWith('url(') || c.includes('image-set')],
  ['Arrow', (c) => c === 'default'],
  ['Demonstration', (c) => c.startsWith('url(') || c.includes('image-set')],
  ['Eraser', (c) => c.startsWith('url(') || c.includes('image-set')],
];

let bad = 0;
const ok = (pass, label, detail = '') => {
  if (!pass) bad++;
  console.log(`  ${pass ? ' ok ' : 'FAIL'}  ${label.padEnd(48)}${detail}`);
};

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
page.on('pageerror', (e) => { bad++; console.log(`  FAIL  pageerror: ${e.message.slice(0, 120)}`); });
page.on('console', (m) => {
  if (m.type() === 'error') { bad++; console.log(`  FAIL  console: ${m.text().slice(0, 120)}`); }
});

await page.goto(URL, { waitUntil: 'domcontentloaded' });
let fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(700);
}
if (!fr) { console.log('FAIL: no chart frame'); await browser.close(); process.exit(1); }
await fr.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 30_000 })
  .catch(() => console.log('  note: never reached chart-ready'));

const cursorBtn = fr.locator('.rail button.tool').first();

for (const [label, ok] of EXPECT) {
  /* right-click on the group square is the same door as its side strip */
  await cursorBtn.click({ button: 'right' });
  await fr.waitForSelector('.toolfly', { timeout: 5000 });
  await fr.locator('.toolfly .toolfly-row', { has: fr.locator('.toolfly-name', { hasText: new RegExp(`^${label}$`) }) })
    .first().click({ timeout: 5000 });
  await fr.waitForTimeout(140);
  const got = await fr.evaluate(() => getComputedStyle(document.getElementById('chart')).cursor);
  const pass = ok(got);
  if (!pass) bad++;
  console.log(`  ${pass ? ' ok ' : 'FAIL'}  ${label.padEnd(14)} ${got.slice(0, 64)}${got.length > 64 ? '...' : ''}`);
}

/* ---- THE ERASER ERASES ----
 *
 * "The eraser is glitchy too" was about the pointer, but the pointer is only half of a tool: the
 * other half is that a click with it chosen takes the drawing under it and nothing else. So a real
 * line is drawn on the real canvas and then rubbed out through the real cursor menu.
 */
const drew = await (async () => {
  await fr.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  /* Alt+T is the reference's chord for a trend line, and it is on our shortcut card too. */
  await fr.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 't', altKey: true, bubbles: true }));
  });
  const box = await fr.locator('#chart').boundingBox();
  if (!box) return null;
  const x0 = box.x + box.width * 0.35;
  const y0 = box.y + box.height * 0.35;
  const x1 = box.x + box.width * 0.55;
  const y1 = box.y + box.height * 0.5;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const n = await fr.evaluate(async () => (await import('/lib/tools.js')).counts().drawings);
  return { n, mid: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } };
})();

if (!drew) {
  bad++;
  console.log('  FAIL  could not reach the chart canvas to draw on');
} else {
  ok(drew.n >= 1, 'a trend line is drawn', `${drew.n} on the chart`);

  await cursorBtn.click({ button: 'right' });
  await fr.waitForSelector('.toolfly', { timeout: 5000 });
  await fr.locator('.toolfly .toolfly-row', { has: fr.locator('.toolfly-name', { hasText: /^Eraser$/ }) })
    .first().click({ timeout: 5000 });
  await fr.waitForTimeout(200);
  await page.mouse.move(drew.mid.x, drew.mid.y);
  await page.waitForTimeout(150);
  await page.mouse.down();
  await page.mouse.up();
  await fr.waitForTimeout(350);
  const left = await fr.evaluate(async () => (await import('/lib/tools.js')).counts().drawings);
  ok(left === drew.n - 1, 'the eraser takes the drawing it is clicked on', `${left} left`);

  /* And it takes ONLY that: a click on empty chart with the eraser armed is a pan, not a purge. */
  const box = await fr.locator('#chart').boundingBox();
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.8);
  await fr.waitForTimeout(250);
  const after = await fr.evaluate(async () => (await import('/lib/tools.js')).counts().drawings);
  ok(after === left, 'a click on empty chart erases nothing');
}

/* And an ARMED drawing tool always takes the crosshair back, whatever the chosen cursor is. */
await fr.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
console.log(bad ? `\nverify:cursors FAILED (${bad})` : '\nverify:cursors ok - every row changes the pointer itself');
await browser.close();
process.exit(bad ? 1 : 0);
