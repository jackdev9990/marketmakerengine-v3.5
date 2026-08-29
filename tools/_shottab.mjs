/* One wallet room, photographed: open the page, click a tab by name, shoot the body. */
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
  throw new Error('no chromium');
}
const [OUT, ORIGIN, ADDR, TAB] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: findChromium() });
const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
/* Seed the tab record the way shot-wallet.mjs does - the view opens straight onto an address. */
await p.goto(`${ORIGIN}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.evaluate(([key, addr]) => localStorage.setItem(key, JSON.stringify({
  tabs: [{ fresh: true, name: 'Wallet', view: `wallet:${addr}` }], active: 0,
})), ['orderflow.tabs.v2', ADDR]);
await p.goto(`${ORIGIN}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(14000);
await p.evaluate((label) => {
  for (const b2 of document.querySelectorAll('.wv-tab')) {
    if (b2.textContent.startsWith(label)) { b2.click(); return; }
  }
}, TAB);
await p.waitForTimeout(6000);
const txt = await p.evaluate(() => document.querySelector('.wv-body')?.innerText?.slice(0, 700) ?? 'no body');
console.log(txt);
await p.screenshot({ path: OUT });
await b.close();
