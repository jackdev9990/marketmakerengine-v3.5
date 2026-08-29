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
mkdirSync('_typo/scales', { recursive: true });
const RUNGS = ['--t-2xs','--t-xs','--t-sm','--t-md','--t-lg','--t-xl','--t-2xl','--t-3xl'];
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 300 }, deviceScaleFactor: 2 });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3500);
for (const scale of ['Compact', 'Default', 'Large', 'Larger']) {
  const out = await page.evaluate(async ({ scale, RUNGS }) => {
    const m = await import('/lib/appearance.js');
    m.applyUiType(scale, 'Plex');
    const cs = getComputedStyle(document.documentElement);
    return RUNGS.map((k) => cs.getPropertyValue(k).trim()).join(' ');
  }, { scale, RUNGS });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `_typo/scales/${scale}.png`, clip: { x: 0, y: 0, width: 900, height: 180 } });
  console.log(scale.padEnd(9), out);
}
await browser.close();
