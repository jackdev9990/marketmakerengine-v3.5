/* Screenshot the news view, at the widths it will actually be read at.
 *
 *   node tools/shot-news.mjs <outdir> [port]
 *
 * Four shots, because the four ways it will be used are four different layouts: a full window, a
 * half-width split cell (the layout the owner asked for by name), a phone, and the settings panel
 * open. Every one asserts the feed actually painted rows rather than waiting on a timer, and every
 * one fails the run if the console logged an error - a view that renders and throws is a view that
 * will stop updating ten minutes later.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '_news';
const PORT = process.argv[3] ?? '8080';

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

if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: findChromium() });
const errors = [];

async function shot(name, { width, height, after }) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: ${String(e)}`));
  /* The panel document directly, on the news view - the same URL the shell gives a cell that is
     the feed, so this shoots the real thing rather than a page assembled for the camera. */
  await page.goto(`http://localhost:${PORT}/chart.html?panel=shot-${name}&view=news`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.nw-row', { timeout: 20_000 });
  /* Wait for the pills to have numbers: a shot taken before the first quote answer shows a feed
     that looks like it cannot price anything, which is exactly the bug this is meant to catch. */
  await page.waitForFunction(() => {
    const p = document.querySelector('.nw-pill-px');
    return p && p.textContent && p.textContent !== '·';
  }, { timeout: 20_000 }).catch(() => errors.push(`${name}: no quote arrived within 20s`));
  if (after) await after(page);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  const rows = await page.locator('.nw-row').count();
  const pills = await page.locator('.nw-pill').count();
  console.log(`${name.padEnd(12)} ${width}x${height}  rows=${rows} pills=${pills}`);
  await page.close();
}

await shot('wide', { width: 1440, height: 900 });
await shot('half', { width: 720, height: 900 });
await shot('phone', { width: 390, height: 780 });
await shot('settings', {
  width: 1000,
  height: 900,
  after: async (page) => {
    await page.locator('.nw-tool').nth(1).click();
    await page.waitForSelector('.nw-panel:not([hidden]) .nw-seg', { timeout: 5000 });
  },
});
await shot('sources', {
  width: 1000,
  height: 900,
  after: async (page) => {
    await page.locator('.nw-tool').first().click();
    await page.waitForSelector('.nw-srcbtn', { timeout: 5000 });
  },
});

await browser.close();
if (errors.length) {
  console.log('\nCONSOLE ERRORS:');
  for (const e of errors) console.log('  ' + e);
  process.exitCode = 1;
} else {
  console.log('\nno console errors');
}
