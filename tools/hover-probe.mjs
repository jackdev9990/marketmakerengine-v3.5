/* Verify the hover law on the live page: hover a ghost control and read its computed style. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) { const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  }
  throw new Error('no chromium');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
/* The root page is the shell; the chart chrome lives inside its frame. */
const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();

const probe = async (sel, label) => {
  const el = frame.locator(sel).first();
  if (!(await el.count())) { console.log(`${label}: NOT FOUND (${sel})`); return; }
  const before = await el.evaluate((n) => { const c = getComputedStyle(n); return { bg: c.backgroundColor, ink: c.color }; });
  await el.hover();
  await page.waitForTimeout(250);
  const after = await el.evaluate((n) => { const c = getComputedStyle(n); return { bg: c.backgroundColor, ink: c.color }; });
  const bgChanged = before.bg !== after.bg;
  const inkChanged = before.ink !== after.ink;
  console.log(`${label}: bg ${before.bg} -> ${after.bg} ${bgChanged ? '(CHANGED)' : '(still)'} | ink ${before.ink} -> ${after.ink} ${inkChanged ? '(lit)' : '(same)'}`);
};

await probe('.stepper .ctl.tiny', 'tick stepper +');
await probe('.tfq', 'timeframe 1m');
await probe('.ctl:not(.strong):not(.tiny)', 'toolbar verb');
await probe('.rail button.tool', 'rail tool');
await probe('.navbtn', 'nav strip button');
await probe('.tab', 'chart tab');

// context menu items
await page.mouse.click(800, 500, { button: 'right' });
await page.waitForTimeout(400);
await probe('.ctx-item', 'ctx menu item');
await page.keyboard.press('Escape');

const S = String.raw`C:\Users\elias\AppData\Local\Temp\claude\C--Users-elias\9acabe1f-25bf-4117-a0d2-101fd4c5c0db\scratchpad`;
// screenshot with pointer resting on the tick + so the lit state is in the frame
await frame.locator('.stepper .ctl.tiny').first().hover();
await page.waitForTimeout(200);
await page.screenshot({ path: join(S, 'hover.png'), clip: { x: 0, y: 0, width: 900, height: 60 } });
console.log('shot saved');
await browser.close();
