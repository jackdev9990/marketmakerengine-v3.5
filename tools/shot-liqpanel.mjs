/* The liquidation map's docked panel, on its own, at device pixels.
 *
 *   node tools/shot-liqpanel.mjs out.png [origin] [coin]
 *
 * The panel is the half of this instrument that is READ rather than looked at, so it is the half
 * that has to survive being looked at closely. This opens a Liquidation map tab, waits for the
 * sweep's answer, and shoots the dock alone - the plot beside it is another gate's job.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'liqpanel.png';
const ORIGIN = process.argv[3] ?? 'http://localhost:8080';
const COIN = process.argv[4] ?? 'BTC';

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

const b = await chromium.launch({ executablePath: findChromium() });
const page = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await page.goto(`${ORIGIN}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
await page.waitForTimeout(11_000);

await page.evaluate(() => document.querySelector('.tab-add')?.click());
await page.waitForSelector('.newtab-menu', { timeout: 15_000 });
await page.click('.newtab-mrow:has(.newtab-mlabel:text-is("Liquidation map"))');
/* The row asks for an instrument - the map is a chart in liquidation dress now, so it needs one. */
const picker = await page.waitForSelector('.ip-root', { timeout: 8000 }).catch(() => null);
if (picker) {
  await page.fill('.ip-root input', COIN).catch(() => {});
  await page.waitForTimeout(1500);
  /* Click the row rather than pressing Enter: the picker's keyboard walk starts with nothing
     selected, so Enter on a fresh search commits nothing and the tab sits on its empty page. */
  await page.evaluate(() => {
    const mark = document.querySelector('.ip-root .ip-mark');
    const row = mark?.closest('button, [role="row"], .ip-row') ?? mark?.parentElement;
    row?.click();
  });
}
await page.waitForTimeout(16_000);

const dock = await page.waitForSelector('.liqpanel', { timeout: 20_000 }).catch(() => null);
if (!dock) {
  await page.screenshot({ path: OUT, fullPage: false });
  console.log(`no .liqpanel found - whole window written to ${OUT}`);
} else {
  await dock.screenshot({ path: OUT });
  const text = await dock.evaluate((n) => n.innerText);
  console.log(`${OUT}\n---\n${text}\n---`);
}
await b.close();
