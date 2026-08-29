/* Scratch: open the phone hub and prove every Views tile lands on its view. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const URL = process.argv[2] || 'http://localhost:8099/';
const b = await chromium.launch({ executablePath: findChromium() });
const want = [
  ['News', '.nw-root'],
  ['Liquidations', '.fl-root'],
  ['Order book', '.newtab, .book-root'],
  ['Watchlist', '.wl-root, .newtab'],
  ['Liq Map', '.lv-root, .newtab'],
];
for (const [label, sel] of want) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(URL, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(4500);
  await p.locator('.mobilebar button[data-act="more"]').click();
  await p.waitForSelector('.hub-tile', { timeout: 8000 });
  const tile = p.locator('.hub-tile', { hasText: label }).first();
  if (!(await tile.count())) { console.log(label.padEnd(14), 'NO TILE'); await ctx.close(); continue; }
  await tile.click();
  let ok = false;
  try { await p.waitForSelector(sel, { timeout: 15000 }); ok = true; } catch {}
  const tabName = await p.evaluate(() => document.querySelector('.tab.active, .tab[aria-selected="true"]')?.textContent?.trim().slice(0, 20) || '');
  console.log(label.padEnd(14), ok ? 'opened' : 'DID NOT OPEN', '| tab says:', tabName, errs.length ? '| ERR ' + errs[0].slice(0, 60) : '');
  await p.screenshot({ path: `_mobile/view-${label.toLowerCase().replace(/\W+/g, '')}.png` });
  await ctx.close();
}
await b.close();
