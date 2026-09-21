/* 21z TEXT RUN probe - drives the LIVE prod chart and photographs the type.
 *
 * Runs at deviceScaleFactor 1.25 on purpose: 125% is the Windows scaling the owner uses, and the
 * exact ratio where canvas text used to land on half device pixels and read as blurry. Shots the
 * whole chart, the toolbar, the legend/axis column and the CPR edge, counts console/page errors,
 * and dumps the computed font of the chrome (family / weight / size) so the text pass can be
 * judged on numbers as well as on pixels.
 *
 *   node tools/_type21z.mjs
 * Shots -> _mrk/21z-probe/
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) return join(root, d, sub, 'chrome.exe');
  }
  throw new Error('no chromium');
}

const OUT = '_mrk/21z-probe';
mkdirSync(OUT, { recursive: true });

const URL = 'https://app.liquiditycharts.xyz/chart.html?static=25';
const errors = [];

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 1.25,   // Windows 125% - the fractional-pixel case
});
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('canvas', { timeout: 30000 });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(9000);   // bars in, first paints settled

/* The chrome audit: every text-bearing control in the toolbar and status strip, with the font it
   actually resolved to. One family, integer sizes, and no synthesized weight = the pass worked. */
const audit = await page.evaluate(() => {
  const rows = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('#bar button, #bar select, #barRight button, #barLeft button, .sb, [class*="sb"], nav, .tabs button')) {
    if (!(el instanceof HTMLElement) || !el.offsetParent) continue;
    const cs = getComputedStyle(el);
    const txt = (el.textContent || '').trim().slice(0, 18);
    const key = [cs.fontFamily.split(',')[0], cs.fontWeight, cs.fontSize].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ txt: txt || el.tagName.toLowerCase(), family: cs.fontFamily.split(',')[0], weight: cs.fontWeight, size: cs.fontSize });
    if (rows.length >= 14) break;
  }
  return rows;
});

await page.screenshot({ path: `${OUT}/1-chart-full.png` });
await page.screenshot({ path: `${OUT}/2-toolbar.png`, clip: { x: 0, y: 0, width: 1600, height: 52 } });
await page.screenshot({ path: `${OUT}/3-legend-axis.png`, clip: { x: 0, y: 40, width: 480, height: 560 } });

console.log('chrome font audit:');
for (const r of audit) console.log(`  ${String(r.weight).padStart(3)}  ${r.size.padEnd(6)} ${r.family.padEnd(14)} "${r.txt}"`);
console.log(`page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);

await browser.close();
