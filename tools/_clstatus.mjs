/* Does the status bar SAY what the chart is doing? Drives the shell, zooms out, reads #sbSource. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PORT = process.env.LCPORT || 8080;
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
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
const fh = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const d = f.contentDocument;
    if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frame = await fh.asElement().contentFrame();
await page.waitForTimeout(4000);
await frame.getByText('1m', { exact: true }).first().click();
await page.waitForTimeout(3000);

const box = await frame.locator('#chart').boundingBox();
for (let step = 0; step <= 12; step++) {
  if (step) {
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(600);
  }
  const d = await frame.evaluate(() => window.__clusDiag);
  const say = await frame.evaluate(() => window.__chartNote || '');
  console.log(`${String(step).padStart(2)}  bars=${String(Math.round(d.count)).padStart(4)}`
    + `  bw=${d.bw.toFixed(2).padStart(6)}  drawn=${d.clusCellH.toFixed(2).padStart(5)}  k=${String(d.mergeK).padStart(3)}`
    + `  cells=${d.showClusters ? 'yes' : 'no '}   "${say}"`);
}
if (errs.length) console.log('ERRORS ' + [...new Set(errs)].slice(0, 3).join(' | '));
await browser.close();
