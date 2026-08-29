/* Hold a bar in the middle of the chart, then start a replay: it must begin THERE. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const b = await chromium.launch({ executablePath: findChromium() });
async function run(hold) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('THROW', String(e).slice(0, 120)));
  await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(2200);
  if (hold) {
    await page.evaluate(async () => {
      const cv = document.getElementById('chart');
      const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, buttons: t === 'pointerup' ? 0 : 1 }));
      ev('pointerdown', 90, 420);
      await new Promise((r) => setTimeout(r, 460));
      for (let i = 0; i < 3; i++) { ev('pointermove', 90 + i, 420 + i); await new Promise((r) => setTimeout(r, 40)); }
      ev('pointerup', 92, 422);
    });
    await page.waitForTimeout(500);
  }
  await page.locator('.mobilebar [data-act="more"]').click();
  await page.waitForTimeout(450);
  await page.locator('.msheet-row', { hasText: 'Bar replay' }).click();
  await page.waitForTimeout(2200);
  const pos = await page.locator('.rb-pos').textContent().catch(() => 'n/a');
  await ctx.close();
  return (pos || '').trim();
}
const plain = await run(false);
const held = await run(true);
console.log('replay from the hub, no hold :', plain);
console.log('replay after holding a bar   :', held);
console.log(plain !== held ? 'OK: the replay starts where the finger was' : 'FAIL: both start at the same bar');
await b.close();
