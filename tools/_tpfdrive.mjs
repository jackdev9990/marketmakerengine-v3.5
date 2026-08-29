/* Drive the TPO Flow board through its controls and photograph each state. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = '_tpo/drive';
mkdirSync(OUT, { recursive: true });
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
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ fresh: true, name: 'TPO Flow', view: 'tpoflow', venue: 'bybit', symbol: 'BTCUSD',
      market: 'inverse', timeframe: '15m', tick: 100, date: null }],
    active: 0,
  }));
  localStorage.removeItem('orderflow.tpoflow.v1');
  /* Merges are remembered per instrument and survive a reload by design, so a run has to clear
     them or the "default" shot carries whatever the previous run merged. */
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith('orderflow.tpoflow.merges')) localStorage.removeItem(k);
  }
});
await page.reload({ waitUntil: 'domcontentloaded' });
/* The chart and its views run in the shell's PANEL IFRAME, not in the top document, so every
   locator here has to be resolved against that frame - a top-level waitForSelector just times
   out while the board is on screen. */
let view = null;
for (let i = 0; i < 60 && !view; i++) {
  for (const f of page.frames()) {
    if (await f.locator('.tpf-canvas').count().catch(() => 0)) { view = f; break; }
  }
  if (!view) await page.waitForTimeout(500);
}
if (!view) throw new Error('the TPO Flow board never appeared in any frame');
await page.waitForTimeout(9000);

const chip = (label) => view.getByRole('button', { name: label, exact: true }).first();
const shot = async (name, wait = 2200) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}`);
};

await shot('01-default');
for (const s of ['5', '20']) { await chip(s).click(); await shot(`02-show-${s}`, 6000); }
await chip('10').click(); await page.waitForTimeout(6000);
for (const s of ['Week', 'Month', 'UTC+00', 'Session']) {
  await chip(s).click();
  await shot(`03-split-${s.replace('+', 'p')}`, 3000);
}
await chip('Letters').click(); await shot('04-no-letters');
await chip('Letters').click();
await chip('Naked POC').click(); await shot('05-no-naked');
await chip('Naked POC').click();
await chip('Table').click(); await shot('06-no-table');
await chip('Table').click(); await page.waitForTimeout(1200);

// click a session on the board
{
  const box = await view.locator('.tpf-canvas').boundingBox();
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.5);
  await shot('07-selected');
  // and a zoom
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(80); }
  await shot('08-zoomed');
}

// merge a range: click one session, shift-click another
{
  const box = await view.locator('.tpf-canvas').boundingBox();
  await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.5);
  await page.waitForTimeout(600);
  await page.keyboard.down('Shift');
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.5);
  await page.keyboard.up('Shift');
  await shot('11-merged', 2500);
  await view.getByRole('button', { name: 'Reset merges', exact: true }).first().click();
  await shot('12-unmerged', 2000);
}

// narrow, then phone
await page.setViewportSize({ width: 980, height: 900 });
await shot('09-narrow', 2500);
await page.setViewportSize({ width: 390, height: 844 });
await shot('10-phone', 2500);

console.log(errors.length ? `CONSOLE ERRORS:\n  ${[...new Set(errors)].slice(0, 10).join('\n  ')}` : 'no console errors');
await browser.close();
