/* Drive the phone chrome and screenshot named surfaces. One argument: a comma list of steps. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const OUT = process.env.OUT || '_mob';
const BASE = process.env.URL || 'http://localhost:8080';
const STEPS = (process.argv[2] || 'chart').split(',');
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
const hub = async () => { await page.locator('.mobilebar button[data-act="more"]').click(); await page.waitForTimeout(500); };
const tile = async (label) => {
  const t = page.locator('.hub-tile', { hasText: label }).first();
  await t.click(); await page.waitForTimeout(1400);
};
for (const step of STEPS) {
  try {
    if (step === 'chart') { /* as loaded */ }
    else if (step === 'hub') await hub();
    else if (step === 'indicators') { await page.locator('.mobilebar button[data-act="indicators"]').click(); await page.waitForTimeout(900); }
    else if (step === 'draw') { await page.locator('.mobilebar button[data-act="draw"]').click(); await page.waitForTimeout(500); }
    else if (step.startsWith('tile:')) { await hub(); await tile(step.slice(5)); }
    else if (step.startsWith('click:')) { await page.locator(step.slice(6)).first().click(); await page.waitForTimeout(900); }
    else if (step.startsWith('hash:')) { await page.evaluate((h) => { location.hash = h; }, step.slice(5)); await page.waitForTimeout(1200); }
    else if (step.startsWith('wait:')) await page.waitForTimeout(Number(step.slice(5)));
    await page.screenshot({ path: join(OUT, `${step.replace(/[^\w]+/g, '-')}.png`) });
    console.log('ok', step);
  } catch (e) { console.log('FAIL', step, String(e).split('\n')[0]); }
}
console.log('ERRORS:', errs.slice(0, 6).join(' | ') || 'none');
await browser.close();
