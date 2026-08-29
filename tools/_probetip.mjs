/* A card that cannot be dismissed. The pointer crossing into a panel is the last thing the shell
   document hears about it - a frame keeps every move and every out - so a tooltip raised on the
   iframe stood over the chart until something else was touched, reading `chart p2`. This walks the
   pointer across two panels and reports whether any card is left standing. */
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

for (const [x, y] of [[300, 400], [900, 400], [300, 400]]) {
  await page.mouse.move(x, y, { steps: 6 });
  await page.waitForTimeout(1200);
}
const cards = await page.evaluate(() => [...document.querySelectorAll('.tipcard')]
  .filter((c) => !c.hasAttribute('hidden')).map((c) => c.textContent));
const titles = await page.evaluate(() => [...document.querySelectorAll('.sh-cell iframe')]
  .map((f) => f.getAttribute('title') || f.getAttribute('data-tip') || ''));
console.log(`frame names: ${JSON.stringify(titles)}`);
console.log(cards.length ? `FAIL - a card is standing over the grid: ${JSON.stringify(cards)}`
  : 'ok - the pointer crossed both panels and left no card behind');
await browser.close();
process.exitCode = cards.length ? 1 : 0;
