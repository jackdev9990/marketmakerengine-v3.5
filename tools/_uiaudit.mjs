/* Capture the application in the states a person actually looks at, at 2x, for a design pass.
 *   node tools/_uiaudit.mjs <outdir> [host]
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readdirSync, existsSync } from 'node:fs';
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

const OUT = process.argv[2] ?? '_ui';
const HOST = process.argv[3] ?? 'http://localhost:8080';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: findChromium() });
const errs = [];

async function shot(name, { path = '/chart.html?panel=p1', width = 1600, height = 1000, wait = 12000, act } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`${name}: ${m.text()}`); });
  await page.goto(HOST + path, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(wait);
  if (act) { try { await act(page); } catch (e) { errs.push(`${name} act: ${e.message}`); } }
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  await page.close();
  console.log('  shot', name);
}

await shot('chart');
await shot('hub', { path: '/', wait: 6000 });
await shot('menu', {
  act: async (p) => {
    await p.mouse.click(800, 500, { button: 'right' });
    await p.waitForTimeout(600);
  },
});
await shot('settings', { act: async (p) => { await p.click('#settingsBtn'); await p.waitForTimeout(1500); } });
await shot('picker', { act: async (p) => { await p.click('#symBtn'); await p.waitForTimeout(1500); } });
await shot('indicators', { act: async (p) => { await p.click('#indicatorsBtn'); await p.waitForTimeout(1200); } });
await shot('tfmenu', { act: async (p) => { await p.click('#tfBtn'); await p.waitForTimeout(900); } });
await shot('hover', {
  act: async (p) => { await p.hover('#indicatorsBtn'); await p.waitForTimeout(500); },
});
await shot('phone', { width: 402, height: 874, wait: 12000 });

await browser.close();
console.log(errs.length ? 'ERRORS:\n  ' + [...new Set(errs)].slice(0, 10).join('\n  ') : 'no console errors');
