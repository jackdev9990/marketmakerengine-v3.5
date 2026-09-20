/* 21v prod probe: THE CHROME SWEEP SHOOT. Captures every surface the detail pass has to make
 * clean - tab strip + toolbar, status bar, nav cluster, the chart's right-click menu, the axis
 * menu, the settings window (landing + colours page), the period picker, the indicators window
 * and the symbol picker. Each step is independent: a door that fails to open still lets the rest
 * shoot. BASE env defaults to prod; OUT env names the shot directory. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) return join(root, d, sub, 'chrome.exe');
  }
  throw new Error('no chromium');
}

const BASE = process.env.BASE || 'https://liquiditycharts.xyz';
const OUT = join(process.cwd(), process.env.OUT || '_mrk/21v');
mkdirSync(OUT, { recursive: true });
const errs = [];
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 45_000 });
await page.waitForTimeout(2500);

const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) });
const crop = async (name, sel, pad = 4) => {
  const box = await page.locator(sel).first().boundingBox().catch(() => null);
  if (!box) return console.log(`  -- ${name}: no box for ${sel}`);
  const vp = page.viewportSize();
  const clip = {
    x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad),
    width: Math.min(vp.width, box.width + pad * 2), height: Math.min(vp.height, box.height + pad * 2),
  };
  await page.screenshot({ path: join(OUT, `${name}.png`), clip });
};
const tryStep = async (label, fn) => {
  try { await fn(); } catch (e) { console.log(`  -- ${label}: ${String(e).slice(0, 120)}`); }
};
const esc = () => page.keyboard.press('Escape').catch(() => {}).then(() => page.waitForTimeout(350));

/* 01 - the standing chrome, full frame + strips */
await shot('01-default');
await tryStep('tabstrip crop', () => crop('01b-tabstrip', '.tabstrip'));
await tryStep('toolbar crop', () => crop('01c-toolbar', '.bar'));
await tryStep('statusbar crop', () => crop('01d-statusbar', '.statusbar'));
await tryStep('nav cluster crop', () => crop('01e-navstrip', '#navStrip'));
await tryStep('stepper crop', () => crop('01f-stepper', '.stepper'));

/* 02 - the chart's right-click menu */
await tryStep('context menu', async () => {
  const cv = await page.locator('canvas').first().boundingBox();
  await page.mouse.click(cv.x + cv.width * 0.5, cv.y + cv.height * 0.45, { button: 'right' });
  await page.waitForTimeout(500);
  await shot('02-context-menu');
  await crop('02b-context-crop', '.ctxmenu');
  await esc();
});

/* 03 - the price axis menu */
await tryStep('axis menu', async () => {
  const cv = await page.locator('canvas').first().boundingBox();
  await page.mouse.click(cv.x + cv.width - 20, cv.y + cv.height * 0.4, { button: 'right' });
  await page.waitForTimeout(500);
  await shot('03-axis-menu');
  await esc();
});

/* 04 - the settings window, landing + a colour page */
await tryStep('settings', async () => {
  await page.click('#settingsBtn');
  await page.waitForTimeout(1600);
  await shot('04-settings');
  await tryStep('colours page', async () => {
    await page.locator('.set-navitem', { hasText: 'Colours' }).first().click();
    await page.waitForTimeout(700);
    await shot('05-settings-colours');
  });
  await esc();
  await page.waitForTimeout(400);
});

/* 06 - period picker */
await tryStep('period picker', async () => {
  await page.click('#tfBtn');
  await page.waitForTimeout(700);
  await shot('06-period');
  await esc();
  await page.waitForTimeout(300);
});

/* 07 - indicators window */
await tryStep('indicators', async () => {
  await page.click('#indicatorsBtn');
  await page.waitForTimeout(1400);
  await shot('07-indicators');
  await esc();
  await page.waitForTimeout(300);
});

/* 08 - symbol picker */
await tryStep('symbols', async () => {
  await page.click('#symBtn');
  await page.waitForTimeout(1400);
  await shot('08-symbols');
  await esc();
});

console.log('shots ->', OUT);
console.log('pageerrors:', errs.length, errs.slice(0, 4));
await browser.close();