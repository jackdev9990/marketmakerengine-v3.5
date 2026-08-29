/* The same frame in every appearance. A type system that only holds up in the shipping theme is
   not a system - the other looks redefine the scale and the face, and that is exactly where a
   half-declared rung shows. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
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
const DIR = process.argv[2] ?? '_typo/appearances';
mkdirSync(DIR, { recursive: true });
const LOOKS = [
  ['tv', 'TradingView'], ['own', 'Own identity'], ['familiar', 'Familiar'], ['tvlight', 'TradingView Light'],
];
const SCALES = ['Compact', 'Default', 'Large', 'Larger'];
const browser = await chromium.launch({ executablePath: findChromium() });
const errs = [];
for (const [id, label] of LOOKS) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 620 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errs.push(`${id}: ${e}`));
  await page.addInitScript((theme) => {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    s.appearance = { ...(s.appearance || {}), theme };
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
  }, label);
  await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3500);
  await page.click('#symBtn').catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(DIR, `look-${id}.png`) });
  await page.close();
  console.log('shot', id);
}
for (const scale of SCALES) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 420 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errs.push(`${scale}: ${e}`));
  await page.addInitScript((uiScale) => {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    s.appearance = { ...(s.appearance || {}), uiScale };
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
  }, scale);
  await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3500);
  await page.click('#symBtn').catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(DIR, `scale-${scale}.png`) });
  await page.close();
  console.log('shot', scale);
}
console.log('ERRORS', errs.slice(0, 8).join(' | ') || 'none');
await browser.close();
