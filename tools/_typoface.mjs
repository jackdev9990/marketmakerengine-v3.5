import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3500);
const RUNGS = ['--t-2xs','--t-xs','--t-sm','--t-md','--t-lg','--t-xl','--t-2xl','--t-3xl'];
for (const look of ['', 'tv', 'familiar']) {
  const out = await page.evaluate(({ look, RUNGS }) => {
    const r = document.documentElement;
    /* the interface-scale write sits inline on the element and would mask the theme's own rungs */
    for (const k of RUNGS) r.style.removeProperty(k);
    r.style.removeProperty('--ui'); r.style.removeProperty('--ui-display'); r.style.removeProperty('--mono');
    if (look) r.dataset.appearance = look; else delete r.dataset.appearance;
    const cs = getComputedStyle(r);
    return {
      look: look || '(base)',
      ui: cs.getPropertyValue('--ui').trim().split(',')[0],
      mono: cs.getPropertyValue('--mono').trim().split(',')[0],
      scale: RUNGS.map((k) => cs.getPropertyValue(k).trim()).join(' '),
    };
  }, { look, RUNGS });
  console.log(`${out.look.padEnd(10)} ui=${out.ui.padEnd(14)} mono=${out.mono.padEnd(14)} ${out.scale}`);
}
await browser.close();
