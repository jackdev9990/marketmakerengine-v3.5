import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const pg = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
pg.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 100)));
await pg.goto('https://app.liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(3500);
for (const pt of [[700, 430], [400, 300], [900, 500]]) {
  const under = await pg.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return el ? el.tagName + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : '') : 'none';
  }, pt);
  await pg.mouse.click(pt[0], pt[1], { button: 'right' });
  await pg.waitForTimeout(500);
  const n = await pg.locator('.ctxmenu').count();
  console.log(`right-click @${pt}: under=${under} ctxmenus=${n}`);
  if (n > 0) break;
}
await browser.close();
