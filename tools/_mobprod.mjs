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
const URL = process.argv[2] || 'https://liquiditycharts.xyz/chart.html';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('THROW', String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
console.log('build', await page.evaluate(() => document.querySelector('meta[name="build"]')?.content || 'n/a'));
const hub = page.locator('.mobilebar [data-act="more"]');
console.log('hub count/visible', await hub.count(), await hub.isVisible());
console.log('hub box', JSON.stringify(await hub.boundingBox()));
console.log('what is at that point:', await page.evaluate(() => {
  const n = document.querySelector('.mobilebar [data-act="more"]');
  const r = n.getBoundingClientRect();
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return hit ? hit.tagName + '.' + hit.className : 'nothing';
}));
await hub.click({ timeout: 5000 }).catch((e) => console.log('click failed', String(e).split('\n')[0]));
await page.waitForTimeout(900);
console.log('sheets after click:', await page.locator('.msheet').count(), await page.locator('.ctxmenu.sheet').count());
await page.screenshot({ path: '_mob/prod-hub.png' });
await b.close();
