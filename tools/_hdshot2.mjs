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
const [,, URL, OUT, WAITs, SCROLL] = process.argv;
const b = await chromium.launch({ executablePath: findChromium(), args: ['--disable-blink-features=AutomationControlled'] });
const ctx = await b.newContext({ viewport: { width: 1680, height: 1100 },
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36', locale: 'en-US' });
await ctx.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => undefined }); });
const p = await ctx.newPage();
await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e)=>console.log('nav',e.message));
await p.waitForTimeout(Number(WAITs ?? 18000));
for (const t of ['Accept', 'Decline', 'I agree']) {
  await p.getByRole('button', { name: t, exact: false }).first().click({ timeout: 1500 }).catch(()=>{});
}
await p.waitForTimeout(1500);
if (SCROLL) await p.mouse.wheel(0, Number(SCROLL));
await p.waitForTimeout(2500);
await p.screenshot({ path: OUT });
console.log(OUT, '|', await p.title());
await b.close();
