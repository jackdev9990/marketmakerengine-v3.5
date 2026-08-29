/* The open interest pane's visual audit: three shots at the zooms where its geometry changes.
 *
 * A footprint-wide bar (the candle stands in its own left gutter), a plain one, and a phone - each
 * with the crosshair parked on a bar, because the thing being looked at is whether the candle, the
 * CVD vertex, the OI column and the time chip all stand on the same vertical.
 *
 *   node tools/_oishot.mjs <outdir>      (needs a server: npm run serve)
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const OUT = process.argv[2] ?? '_shots';
mkdirSync(OUT, { recursive: true });
const KEY = 'orderflow.settings.v7';
const BASE = process.env.SHOT_BASE || 'http://localhost:8080';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('none');
}
const browser = await chromium.launch({ executablePath: findChromium() });
async function shot(name, vp, dsf, targetBw, hoverX) {
  const page = await browser.newPage({ viewport: vp, deviceScaleFactor: dsf, isMobile: vp.width < 600, hasTouch: vp.width < 600 });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([k, p]) => {
    const s = JSON.parse(localStorage.getItem(k) || '{}');
    const q = JSON.parse(p);
    for (const g of Object.keys(q)) s[g] = { ...(s[g] || {}), ...q[g] };
    localStorage.setItem(k, JSON.stringify(s));
  }, [KEY, JSON.stringify({
    oi: { show: true, candles: true },
    dbars: { show: true },
    grid: { showCrosshair: true, snapCrosshair: true },
    data: { enableOiData: true, live: true, lookBackDays: 3 },
  })]);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(10000);
  if (targetBw) {
    await page.mouse.move(Math.round(vp.width * 0.4), 300);
    for (let i = 0; i < 24; i++) {
      const w = await page.evaluate(() => window.__clusDiag?.bw ?? 0);
      if (w >= targetBw[0] && w <= targetBw[1]) break;
      await page.mouse.wheel(0, w < targetBw[0] ? -400 : 400);
      await page.waitForTimeout(200);
    }
  }
  if (hoverX) { await page.mouse.move(hoverX, 320); await page.waitForTimeout(900); }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, name + '.png') });
  console.log(name, 'bw=', await page.evaluate(() => window.__clusDiag?.bw?.toFixed(1)), errs.length ? 'ERRORS ' + errs.slice(0,3).join(' | ') : 'clean console');
  await page.close();
}
await shot('oi-footprint-hover', { width: 1500, height: 950 }, 1, [200, 400], 700);
await shot('oi-normal', { width: 1500, height: 950 }, 1, [24, 60], 700);
await shot('oi-phone', { width: 430, height: 932 }, 2, null, null);
await browser.close();
