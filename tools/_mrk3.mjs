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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('pageerror', (e) => console.log('PAGEERR', String(e)));
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const out = await page.evaluate(async () => {
  const m = await import('/lib/settings.js');
  const S = m.loadSettings();
  const groups = Object.keys(S);
  const has = (g) => !!S[g];
  return {
    markersShow: S.markers?.fields?.show?.value,
    hasMrk: has('mrk'), hasMrkDay: has('mrkDay'),
    mrkDayEnable: S.mrkDay?.fields?.enable?.value,
    mrkDayOpen: S.mrkDay?.fields?.open?.value,
    mrkRendering: S.mrk?.fields?.rendering?.value,
    fontSize: S.mrk?.fields?.fontSize?.value,
    dailyTickSync: S.mrk?.fields?.dailyTickSync?.value,
    dailyTick: S.mrk?.fields?.dailyTick?.value,
    groupCount: groups.length,
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
