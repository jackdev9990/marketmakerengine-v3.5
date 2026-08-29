/* Typography survey: shoot the surfaces where type does the most work, so a change to the face
   can be judged against the same frames before and after. One process, many scenes - a browser
   launch per scene is most of the wall clock. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2] ?? '_typo/before';
const DPR = Number(process.argv[3] ?? 2);
mkdirSync(DIR, { recursive: true });

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const errs = [];

async function scene(name, w, h, fn, { url = 'http://localhost:8080/chart.html', wait = 9000 } = {}) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: DPR });
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(wait);
  try { if (fn) await fn(page); } catch (e) { errs.push(`${name} drive: ${e}`); }
  await page.screenshot({ path: join(DIR, `${name}.png`) });
  await page.close();
  console.log('shot', name);
}

await scene('app', 1680, 1000, null);
await scene('picker', 1680, 1000, async (p) => {
  await p.click('#symBtn');
  await p.waitForTimeout(1500);
});
await scene('period', 1680, 1000, async (p) => {
  await p.click('#tfBtn').catch(() => {});
  await p.waitForTimeout(900);
});
await scene('settings', 1680, 1000, async (p) => {
  await p.click('#settingsBtn');
  await p.waitForTimeout(1800);
});
await scene('indicators', 1680, 1000, async (p) => {
  await p.click('#indicatorsBtn');
  await p.waitForTimeout(1500);
});
await scene('keys', 1680, 1000, async (p) => {
  await p.click('#keysBtn');
  await p.waitForTimeout(1200);
});
await scene('menus', 1680, 1000, async (p) => {
  await p.click('#moreBtn');
  await p.waitForTimeout(900);
});
await scene('alert', 1680, 1000, async (p) => {
  await p.click('#alertBtn');
  await p.waitForTimeout(1200);
});
await scene('news', 1680, 1000, async (p) => {
  await p.evaluate(() => location.hash = '');
  await p.keyboard.press('Escape');
  await p.click('#moreBtn');
  await p.waitForTimeout(600);
  const item = p.locator('.ctx-item', { hasText: 'News' }).first();
  if (await item.count()) { await item.click(); await p.waitForTimeout(3000); }
});
await scene('phone', 414, 896, async (p) => {
  await p.waitForTimeout(1500);
}, { wait: 11000 });


console.log('ERRORS', errs.slice(0, 10).join(' | ') || 'none');
await browser.close();
