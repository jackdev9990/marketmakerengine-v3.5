/* 21z.43: the alert banner loses the AI look, and the alert seed moves off the price axis.
   PART 1 - BANNER: a seeded alert fired through the store's own check() lands as ONE quiet chip
   in a host column - flat --panel ground, hairline border, surface radius, the toolbar's bell
   svg, the market name bold, the old glowing yellow dot gone, no 999px pill, no hard-coded
   #1c1c1e.
   PART 2 - SEED: with CPR on the wall (the owner's default), deploying the crosshair puts the +
   chip against the CPR column's LEFT edge (S.colEdges.cpr) - nowhere near the price axis - and a
   deliberate pointerdown on the chip places exactly one alert.
   usage: node tools/_shot44-alertbanner.mjs [base] */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
mkdirSync('_mrk', { recursive: true });

const boot = async () => {
  const browser = await chromium.launch({ executablePath: exe });
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 860 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
        tabs: [{ symbol: 'BTCUSD', venue: 'bybit', market: 'futures', timeframe: '15m', tick: 10, followNow: true }],
        active: 0,
      }));
      /* An armed alert far ABOVE the market: it must NOT fire on load - only when the probe
         deliberately crosses it through the store's own check(). */
      localStorage.setItem('orderflow.alerts.bybit:BTCUSD', JSON.stringify([
        { id: 'probe-seed', price: 999999, dir: 'above', mode: 'auto', once: true, note: '', armed: true, firedAt: null },
      ]));
      /* Crosshair readout on, CPR on the wall - the owner's arrangement. */
      const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
      s.grid = { ...(s.grid || {}), showMouseCoordinate: true };
      s.cprSettings = { ...(s.cprSettings || {}), show: true };
      localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
    } catch { /* private mode */ }
  });
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('iframe').length > 0, null, { timeout: 60000 });
  let panel = null;
  for (let i = 0; i < 40 && !panel; i++) {
    const f = page.frames().find((fr) => fr.url().includes('chart.html'));
    if (f && await f.evaluate(() => !!document.getElementById('chart')).catch(() => false)) panel = f;
    else await page.waitForTimeout(1500);
  }
  if (!panel) { console.log('NO PANEL FRAME'); process.exit(1); }

/* ---- part 1: the fired banner is a quiet house chip ---- */
let bannerPass = false;
{
  const { browser, page, panel, errs } = await boot();
  const fired = await panel.evaluate(async () => {
    const m = await import('/lib/alerts.js?v=20261001h'); // SAME url app.js imports: the one store
    const before = m.items().length;
    /* Crosses the 999999 seed upward; sound muted by prefs, browser shelf untouched - the in-app
       banner is notify()'s own and is not pref-gated. */
    const n = m.check(1000000, 999998, { sound: false });
    return { before, n };
  });
  await panel.waitForSelector('.alert-toast', { timeout: 5000 }).catch(() => null);
  await panel.waitForTimeout(400); // let the entry transition settle
  const got = await panel.evaluate(() => {
    const t = document.querySelector('.alert-toast');
    if (!t) return { toast: false };
    const cs = getComputedStyle(t);
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--panel);border-color:var(--line);color:var(--ink)';
    document.body.appendChild(probe);
    const pcs = getComputedStyle(probe);
    const out = {
      toast: true,
      inHost: !!t.closest('.alert-toast-host'),
      dotGone: !document.querySelector('.alert-toast-dot'),
      bell: !!t.querySelector('.alert-toast-ic svg'),
      bold: t.querySelector('.alert-toast-text b')?.textContent ?? null,
      text: t.querySelector('.alert-toast-text')?.textContent ?? '',
      radius: cs.borderRadius,
      ground: cs.backgroundColor,
      panelRgb: pcs.backgroundColor,
      inkRgb: pcs.color,
      borderRgb: cs.borderTopColor,
      lineRgb: pcs.borderTopColor,
      shadow: cs.boxShadow,
    };
    probe.remove();
    return out;
  });
  console.log('fired:', JSON.stringify(fired));
  console.log('banner:', JSON.stringify(got, null, 1));
  bannerPass =
    fired.n === 1
    && got.toast && got.inHost
    && got.dotGone && got.bell
    && got.bold === 'BTCUSD'
    && got.text === 'BTCUSD crossed above 999999'
    && got.radius !== '999px'
    && got.ground === got.panelRgb && got.ground !== 'rgb(28, 28, 30)'
    && got.borderRgb === got.lineRgb
    && !/34px/.test(got.shadow);
  await page.screenshot({ path: '_mrk/r21z43-banner.png' });
  console.log(bannerPass ? '21z.43 BANNER: PASS' : '21z.43 BANNER: FAIL');
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
}

/* ---- part 2: the + seed stands against the CPR wall, not on the axis ---- */
let seedPass = false;
{
  const { browser, page, panel, errs } = await boot();
  await panel.evaluate(() => {
    const cv = document.getElementById('chart');
    const r = cv.getBoundingClientRect();
    cv.dispatchEvent(new PointerEvent('pointermove', {
      clientX: r.left + r.width * 0.45, clientY: r.top + r.height * 0.35,
      bubbles: true, cancelable: true, pointerType: 'mouse', isPrimary: true, pointerId: 7, buttons: 0,
    }));
  });
  await panel.waitForTimeout(400);
  const seed = await panel.evaluate(() => {
    const hit = globalThis.__plusHit ? globalThis.__plusHit() : null;
    const edges = window.__colEdges || {};
    const r = document.getElementById('chart').getBoundingClientRect();
    return { hit, cpr: edges.cpr, cpl: edges.cpl, canvasW: r.width };
  });
  console.log('seed:', JSON.stringify(seed));
  let tap = null;
  if (seed.hit && seed.cpr != null) {
    tap = await panel.evaluate(() => {
      const cv = document.getElementById('chart');
      const hit = globalThis.__plusHit();
      const r = cv.getBoundingClientRect();
      const cx = r.left + hit.x + hit.w / 2;
      const cy = r.top + hit.y + hit.h / 2;
      const key = 'orderflow.alerts.bybit:BTCUSD';
      const before = JSON.parse(localStorage.getItem(key) || '[]').length;
      cv.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: cx, clientY: cy, bubbles: true, cancelable: true,
        pointerType: 'mouse', isPrimary: true, pointerId: 7, button: 0, buttons: 1,
      }));
      cv.dispatchEvent(new PointerEvent('pointerup', {
        clientX: cx, clientY: cy, bubbles: true, cancelable: true,
        pointerType: 'mouse', isPrimary: true, pointerId: 7, button: 0, buttons: 0,
      }));
      const after = JSON.parse(localStorage.getItem(key) || '[]').length;
      return { before, after };
    });
    console.log('tap:', JSON.stringify(tap));
  }
  const onRightPlacement = seed.hit && seed.cpr != null
    && seed.hit.x + seed.hit.w <= seed.cpr + 2.5 // chip right edge welded to the column's left
    && seed.hit.x + seed.hit.w < seed.canvasW - 70; // and nowhere near the price axis
  seedPass = onRightPlacement && tap && tap.after === tap.before + 1;
  await page.screenshot({ path: '_mrk/r21z43-seed.png' });
  console.log(seedPass ? '21z.43 SEED: PASS' : '21z.43 SEED: FAIL', '(placement', onRightPlacement, '| tap +1', !!(tap && tap.after === tap.before + 1), ')');
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
}
console.log('21z.43 alert banner probe done');
process.exit(bannerPass && seedPass ? 0 : 1);
  const bars = await panel.waitForFunction(() => (globalThis.__vp ? globalThis.__vp().total : 0) > 60, null, { timeout: 60000 })
    .then(() => true).catch(() => false);
  if (!bars) { console.log('NO BARS (need the real API for a price window)'); await browser.close(); process.exit(1); }
  await page.waitForTimeout(1200);
  return { browser, page, panel, errs };
};
