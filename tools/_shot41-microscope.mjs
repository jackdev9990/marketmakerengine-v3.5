/* 21z.40: the wheel zoom is a MICROSCOPE - price and bars move in LOCKSTEP around the
   cursor, the way XO's does ("an even field ... everything is even, not taller, not
   stretched"). Drives the live chart with synthetic wheel events and asserts the
   arithmetic: span ratio == count ratio (even), the price under the cursor barely
   moves (anchored), the axis unlatches to manual, zoom-out mirrors zoom-in, the
   old 'Zoom time axis' default is migrated once, and the time-only opt-out still
   freezes the price. usage: node tools/_shot41-microscope.mjs [base] */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';

const boot = async (seed) => {
  const browser = await chromium.launch({ executablePath: exe });
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 860 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
  await page.addInitScript((s) => {
    try {
      localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
        tabs: [{ symbol: 'BTCUSD', venue: 'bybit', market: 'futures', timeframe: '15m', tick: 10, followNow: true }],
        active: 0,
      }));
      if (s && s.settings) localStorage.setItem('orderflow.settings.v7', JSON.stringify(s.settings));
      if (s && s.flag) localStorage.setItem('orderflow.migrated.wheelMicroscope21z40', '1');
    } catch { /* private mode */ }
  }, seed ?? null);
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('iframe').length > 0, null, { timeout: 60000 });
  let panel = null;
  for (let i = 0; i < 40 && !panel; i++) {
    const f = page.frames().find((fr) => fr.url().includes('chart.html'));
    if (f && await f.evaluate(() => !!document.getElementById('chart')).catch(() => false)) panel = f;
    else await page.waitForTimeout(1500);
  }
  if (!panel) { console.log('NO PANEL FRAME'); process.exit(1); }
  const bars = await panel.waitForFunction(() => (globalThis.__vp ? globalThis.__vp().total : 0) > 60, null, { timeout: 60000 })
    .then(() => true).catch(() => false);
  if (!bars) { console.log('NO BARS (need the real API for a price window)'); await browser.close(); process.exit(1); }
  await page.waitForTimeout(1200);
  return { browser, page, panel, errs };
};

/* ---- part 1: default boot -> the wheel is a microscope ---- */
{
  const { browser, page, panel, errs } = await boot();
  const vp = () => panel.evaluate(() => globalThis.__vp());
  const wheel = (dy) => panel.evaluate((d) => {
    const cv = document.getElementById('chart');
    const r = cv.getBoundingClientRect();
    cv.dispatchEvent(new WheelEvent('wheel', {
      deltaY: d, clientX: r.left + r.width * 0.4, clientY: r.top + r.height * 0.4,
      cancelable: true, bubbles: true,
    }));
    return { x: r.width * 0.4, y: r.height * 0.4 };
  }, dy);
  const before = await vp();
  const pt = await wheel(-120);
  await page.waitForTimeout(250);
  await wheel(-120);
  await page.waitForTimeout(400);
  const after = await vp();
  const frac = 1 - pt.y / Math.max(1, before.h);
  const anchorBefore = before.lo + frac * (before.hi - before.lo);
  const anchorAfter = after.lo + frac * (after.hi - after.lo);
  const spanRatio = (before.hi - before.lo) / (after.hi - after.lo);
  const countRatio = before.count / after.count;
  console.log('before:', JSON.stringify(before));
  console.log('after :', JSON.stringify(after));
  console.log('spanRatio', spanRatio.toFixed(4), '| countRatio', countRatio.toFixed(4), '| anchor drift', Math.abs(anchorAfter - anchorBefore).toFixed(4));
  const zoomedIn = after.count < before.count;
  const even = Math.abs(spanRatio - countRatio) / spanRatio < 0.06;
  const anchored = spanRatio > 1.1 && Math.abs(anchorAfter - anchorBefore) < (after.hi - after.lo) * 0.01;
  const unlatched = after.manual === true;
  console.log(zoomedIn && even && anchored && unlatched ? 'MICROSCOPE PASS' : 'MICROSCOPE FAIL', '(zoom', zoomedIn, '| even', even, '| anchored', anchored, '| unlatched', unlatched, ')');
  await wheel(120);
  await page.waitForTimeout(200);
  await wheel(120);
  await page.waitForTimeout(400);
  const back = await vp();
  console.log(back.count > after.count ? 'ZOOM OUT TRAVELS PASS' : 'ZOOM OUT FAIL');
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
}

/* ---- part 2: the old default ('Zoom time axis') migrates once ---- */
{
  const { browser, panel, errs } = await boot({ settings: { grid: { wheelMode: 'Zoom time axis' } } });
  await panel.waitForTimeout(600);
  const stored = await panel.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    return { mode: s.grid && s.grid.wheelMode, flag: localStorage.getItem('orderflow.migrated.wheelMicroscope21z40') };
  });
  console.log('migration:', JSON.stringify(stored), '(want both axis + flag 1)');
  console.log(stored.mode === 'Zoom both axis' && stored.flag === '1' ? 'MIGRATION PASS' : 'MIGRATION FAIL');
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
}

/* ---- part 3: 'Zoom time axis' by CHOICE (flag spent) still freezes the price ---- */
{
  const { browser, panel, errs } = await boot({ settings: { grid: { wheelMode: 'Zoom time axis' } }, flag: true });
  const vp = () => panel.evaluate(() => globalThis.__vp());
  const before = await vp();
  await panel.evaluate(() => {
    const cv = document.getElementById('chart');
    const r = cv.getBoundingClientRect();
    cv.dispatchEvent(new WheelEvent('wheel', {
      deltaY: -120, clientX: r.left + r.width * 0.4, clientY: r.top + r.height * 0.4,
      cancelable: true, bubbles: true,
    }));
  });
  await panel.waitForTimeout(300);
  const after = await vp();
  const frozen = Math.abs((before.hi - before.lo) / (after.hi - after.lo) - 1) < 0.001;
  console.log('time-only:', JSON.stringify({ count: [before.count, after.count], span: [+(before.hi - before.lo).toFixed(2), +(after.hi - after.lo).toFixed(2)] }));
  console.log(after.count < before.count && frozen && after.manual ? 'TIME-ONLY OPT-OUT PASS' : 'TIME-ONLY OPT-OUT FAIL');
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
}
console.log('21z.40 microscope probe done');
