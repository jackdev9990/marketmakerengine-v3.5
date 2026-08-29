/* Two closes in one corner? A bare view cell gets the shell's own x, and the view page draws its
   own close as well. This says whether both are on screen and where. */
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
  throw new Error('no playwright chromium found');
}

const OUT = process.argv[2];
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  localStorage.setItem('orderflow.layout.v1', JSON.stringify({ root: { size: 1, axis: 'x', kids: [
    { size: 0.45, id: 'p2', src: { view: 'flows' } },
    { size: 0.55, id: 'p1', src: {} },
  ] } }));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
await page.waitForTimeout(9000);

const report = await page.evaluate(() => {
  const cell = document.querySelector('.sh-cell[data-id="p2"]');
  const doc = cell.querySelector('iframe').contentDocument;
  const box = (n) => {
    if (!n) return null;
    const r = n.getBoundingClientRect();
    const cs = n.ownerDocument.defaultView.getComputedStyle(n);
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), display: cs.display, visible: cs.visibility };
  };
  return {
    shellX: box(cell.querySelector('.sh-viewx')),
    pageClose: box(doc.querySelector('.newtab-close')),
    head: box(doc.querySelector('.panel-head')),
    handle: !!doc.querySelector('.panel-head.panel-handle')?.draggable,
  };
});
console.log(JSON.stringify(report, null, 1));
if (OUT) {
  await page.mouse.move(200, 200);
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT });
  console.log(OUT);
}
await browser.close();
