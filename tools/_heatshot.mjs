/* The liquidation map's tabs, photographed as they actually render.
 *
 *   node tools/_heatshot.mjs out-prefix [width] [height]
 *
 * Shoots Map, Heatmap and Stops in one pass, against production by default (LC_ORIGIN), because
 * the thing being judged is what the archive looks like rather than what a fixture does.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const e = join(root, d, sub, 'chrome.exe');
    if (existsSync(e)) return e;
  }
  throw new Error('no chromium');
}

const out = process.argv[2] ?? 'liq';
const W = Number(process.argv[3] || 1500);
const H = Number(process.argv[4] || 940);
const b = await chromium.launch({ executablePath: findChromium() });
const p = await b.newPage({ viewport: { width: W, height: H } });
const bad = [];
p.on('pageerror', (e) => bad.push('pageerror: ' + String(e).slice(0, 160)));
p.on('console', (m) => { if (m.type() === 'error') bad.push('console: ' + m.text().slice(0, 160)); });

await p.goto(process.env.LC_ORIGIN ?? 'http://localhost:8080', { waitUntil: 'domcontentloaded' });
await p.evaluate((k) => localStorage.setItem(k, JSON.stringify({ tabs: [{ fresh: true, name: 'New Tab' }], active: 0 })), 'orderflow.tabs.v2');
await p.reload({ waitUntil: 'domcontentloaded' });
const f = p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({ timeout: 20000 });
await f.locator('.lv-page, .lm-page, canvas').first().waitFor({ timeout: 25000 }).catch(() => {});
await p.waitForTimeout(9000);
await p.screenshot({ path: `${out}-map.png` });

for (const tab of ['Stops']) {
  const hit = await f.getByText(new RegExp(`^${tab}$`)).first().click({ timeout: 12000 }).then(() => true).catch(() => false);
  if (!hit) { console.log(`  ${tab}: tab not found`); continue; }
  await p.waitForTimeout(9000);
  await p.screenshot({ path: `${out}-${tab.toLowerCase()}.png` });
  console.log(`  ${tab}: shot`);
}
console.log(bad.length ? '  ' + [...new Set(bad)].slice(0, 6).join('\n  ') : '  clean');
await b.close();
