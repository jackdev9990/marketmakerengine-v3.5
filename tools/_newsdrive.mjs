/* Scratch: drive the news view the way a user does and report what happened.
 *
 *   node tools/_newsdrive.mjs [port]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PORT = process.argv[2] ?? '8080';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
const say = (...a) => console.log(...a);

await page.goto(`http://localhost:${PORT}/chart.html?panel=drive&view=news`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.nw-row');
const rows = () => page.locator('.nw-row').count();
say('opened          rows', await rows());

/* category chips */
await page.locator('.nw-chip', { hasText: 'Crypto' }).click();
await page.waitForTimeout(300);
say('crypto only     rows', await rows());
const cryptoOnly = await page.locator('.nw-row').count();
await page.locator('.nw-chip', { hasText: 'All' }).click();
await page.waitForTimeout(300);
say('all again       rows', await rows(), cryptoOnly < (await rows()) ? '(filter narrowed as expected)' : '(FILTER DID NOTHING)');

/* search */
await page.locator('.nw-search').fill('bitcoin');
await page.waitForTimeout(500);
say('search bitcoin  rows', await rows(), 'highlights', await page.locator('.nw-hit').count());
await page.locator('.nw-search').fill('');
await page.waitForTimeout(400);

/* a pill filters by its market, and the bar says so */
const pill = page.locator('.nw-pill').first();
const sym = (await pill.locator('.nw-pill-sym').textContent()) ?? '';
await pill.click();
await page.waitForTimeout(600);
say('pill click      symbol bar:', (await page.locator('.nw-symbar').isVisible()) ? `on ${sym}` : 'MISSING', 'rows', await rows());
await page.locator('.nw-symx').click();
await page.waitForTimeout(300);

/* the panels */
await page.locator('.nw-tool').first().click();
await page.waitForSelector('.nw-srcbtn');
say('sources panel   sources', await page.locator('.nw-srcbtn').count(), 'muted-capable', await page.locator('.nw-srcbtn.on').count());
await page.locator('.nw-tool').nth(1).click();
await page.waitForTimeout(200);
say('settings panel  segments', await page.locator('.nw-seg').count(), 'switch', await page.locator('.nw-switch').count());
/* compact density really changes the row height */
const hBefore = (await page.locator('.nw-row').first().boundingBox())?.height;
await page.locator('.nw-segbtn', { hasText: 'Compact' }).click();
await page.waitForTimeout(200);
const hAfter = (await page.locator('.nw-row').first().boundingBox())?.height;
say('density         comfortable', hBefore, '-> compact', hAfter, hAfter < hBefore ? 'ok' : 'NO CHANGE');
await page.locator('.nw-segbtn', { hasText: 'Comfortable' }).click();
/* the clock switch */
await page.locator('.nw-segbtn', { hasText: 'Clock' }).click();
await page.waitForTimeout(200);
say('time            first age reads', await page.locator('.nw-age').first().textContent());
await page.locator('.nw-segbtn', { hasText: 'Age' }).click();
await page.keyboard.press('Escape');
await page.mouse.click(700, 600);

/* keyboard */
await page.keyboard.press('j');
await page.keyboard.press('j');
await page.waitForTimeout(200);
say('keyboard        selected rows', await page.locator('.nw-row.sel').count());

/* scrollback */
const before = await rows();
await page.locator('.nw-list').evaluate((n) => { n.scrollTop = n.scrollHeight; });
await page.waitForTimeout(2500);
await page.locator('.nw-list').evaluate((n) => { n.scrollTop = n.scrollHeight; });
await page.waitForTimeout(2500);
say('scrollback      rows', before, '->', await rows());

await page.screenshot({ path: '_news/drive.png' });
await browser.close();
say(errors.length ? `CONSOLE ERRORS:\n  ${errors.join('\n  ')}` : 'no console errors');
