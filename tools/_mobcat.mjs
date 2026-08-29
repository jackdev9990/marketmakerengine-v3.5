/* The catalogue must not be on the critical path of a phone's first chart, and must still be
   there by the time the picker asks for it. */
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
const BASE = process.env.BASE || 'http://localhost:8080';
const b = await chromium.launch({ executablePath: findChromium() });
async function run(phone) {
  const ctx = await b.newContext(phone
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } }
    : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const t0 = Date.now();
  let catAt = null;
  let barsDone = null;
  let readyAt = null;
  page.on('request', (r) => { if (r.url().includes('/api/catalogue') && catAt === null) catAt = Date.now() - t0; });
  page.on('response', (r) => { if (r.url().includes('/api/bars') && barsDone === null) barsDone = Date.now() - t0; });
  await page.exposeFunction('__mark', () => { if (readyAt === null) readyAt = Date.now() - t0; });
  await page.addInitScript(() => {
    const obs = new MutationObserver(() => {
      if (document.body && document.body.classList.contains('chart-ready')) { globalThis.__mark(); obs.disconnect(); }
    });
    addEventListener('DOMContentLoaded', () => obs.observe(document.body, { attributes: true, attributeFilter: ['class'] }));
  });
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 40000 }).catch(() => {});
  const ready = Date.now() - t0;
  await page.waitForTimeout(1200);
  const before = catAt;
  /* And it must be there when the picker asks - open it and check the list has rows. */
  let rows = 'n/a';
  if (phone) {
    await page.locator('#symBtn').click();
    await page.waitForTimeout(2500);
    rows = await page.locator('.ip-row, .symrow').count();
  }
  await page.waitForTimeout(9000);
  console.log((phone ? 'phone  ' : 'desktop'), 'first bars response', barsDone + 'ms', '| chart-ready (observed in page)', readyAt + 'ms', '| catalogue requested at',
    (before === null ? 'not during boot' : before + 'ms'), '| picker rows', rows,
    '| catalogue eventually at', (catAt === null ? 'NEVER' : catAt + 'ms'));
  await ctx.close();
}
await run(false);
await run(true);
await b.close();
