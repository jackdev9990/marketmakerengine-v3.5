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
const BASE = process.argv[2] || 'http://127.0.0.1:8080';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
const p = await ctx.newPage();
await p.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(9000);
await p.evaluate(() => document.querySelector('.tab-add')?.click());
await p.waitForSelector('.newtab-menu', { timeout: 10000 });
await p.click('.newtab-mrow:has(.newtab-mlabel:text-is("Liquidations feed"))');
await p.waitForTimeout(12000);
const out = await p.evaluate(() => {
  const rows = [...document.querySelectorAll('.fl-row:not(.fl-colhead)')].slice(0, 14);
  return rows.map((r) => {
    const cs = getComputedStyle(r);
    return {
      cls: r.className,
      bg: cs.backgroundColor,
      heat: r.style.getPropertyValue('--fl-heat'),
      text: (r.querySelector('.fl-coin')?.textContent || '') + ' ' + (r.querySelector('.fl-size')?.textContent || ''),
    };
  });
});
for (const r of out) console.log(`${r.text.padEnd(20)} heat=${r.heat.padEnd(5)} bg=${r.bg.padEnd(26)} ${r.cls}`);
await b.close();
