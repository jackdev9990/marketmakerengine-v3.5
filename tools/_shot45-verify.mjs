/* 21z.45 VERIFY vs prod: (1) served chart.html carries the new stamp, (2) served app.js is the
   new module (hash vs disk), (3) legend crop for the eye - "Delta Cluster / Text Delta" as one
   faint unit, (4) alert empty-state CTA is a real outline button (class + computed border),
   (5) zero page errors. usage: node tools/_shot45-verify.mjs */
import { chromium } from 'playwright-core';
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = 'https://app.liquiditycharts.xyz';
let bad = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`); if (!cond) bad++; };

// 0. served html stamp + served js hash vs disk
const html = await (await fetch(`${BASE}/chart.html`)).text();
ok('chart.html stamps app.js?v=20261001j', html.includes('/app.js?v=20261001j'));
const served = await (await fetch(`${BASE}/app.js?v=20261001j`)).text();
const disk = readFileSync('web/app.js', 'utf8');
ok('served app.js == disk (sha256)', createHash('sha256').update(served).digest('hex') === createHash('sha256').update(disk).digest('hex'));
const servedList = await (await fetch(`${BASE}/lib/alert-list.js?v=20261001j`)).text();
const diskList = readFileSync('web/lib/alert-list.js', 'utf8');
ok('served alert-list.js == disk (sha256)', createHash('sha256').update(servedList).digest('hex') === createHash('sha256').update(diskList).digest('hex'));
ok('store import still 20261001h in app.js (dual-URL guard)', /import \* as Alerts from '\.\/lib\/alerts\.js\?v=20261001h'/.test(disk));
const hub = await (await fetch('https://liquiditycharts.xyz/')).text();
ok('hub meta carries the multiplication sign', hub.includes('Bid \u00d7 ask in every candle'));

// 1. live chart: legend crop + alert window empty state
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 860 }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.addInitScript(() => {
  try {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ symbol: 'BTCUSD', venue: 'bybit', market: 'futures', timeframe: '15m', tick: 10, followNow: true }],
      active: 0,
    }));
    localStorage.removeItem('of.alerts.v1');
    localStorage.removeItem('of.alerts');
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
if (!panel) { console.log('FAIL no panel frame'); process.exit(1); }
await panel.waitForFunction(() => (globalThis.__vp ? globalThis.__vp().total : 0) > 60, null, { timeout: 60000 }).catch(() => false);
await page.waitForTimeout(2500);

const chartRect = await panel.evaluate(() => {
  const r = document.getElementById('chart').getBoundingClientRect();
  const f = document.querySelector('iframe')?.getBoundingClientRect() ?? { left: 0, top: 0 };
  return { left: r.left + f.left, top: r.top + f.top, width: r.width, height: r.height };
});
await page.screenshot({ path: '_mrk/r21z45-legend.png', clip: { x: chartRect.left, y: chartRect.top, width: Math.min(760, chartRect.width), height: 120 } });

// alert window empty state
await panel.evaluate(() => document.getElementById('alertBtn')?.click());
await page.waitForTimeout(1200);
const cta = await panel.evaluate(() => {
  const b = document.querySelector('.alw-empty .btn');
  if (!b) return null;
  const cs = getComputedStyle(b);
  return { cls: b.className, text: b.textContent, border: cs.borderTopColor, borderW: cs.borderTopWidth, bg: cs.backgroundColor };
});
ok('empty-state CTA exists', !!cta, cta ? JSON.stringify(cta) : 'no .alw-empty .btn');
ok("CTA is outline btn, not ghost", !!cta && cta.cls === 'btn' && cta.text === 'New alert', cta?.cls);
ok('CTA border is visible (not transparent)', !!cta && cta.border !== 'transparent' && !/rgba\(0, 0, 0, 0\)/.test(cta.border), cta?.border);
await page.screenshot({ path: '_mrk/r21z45-empty.png' });

ok('page errors 0', errs.length === 0, errs.join(' | ') || 'clean');
await browser.close();
console.log(bad === 0 ? '21z.45 VERIFY: ALL PASS' : `21z.45 VERIFY: ${bad} FAILED`);
process.exit(bad === 0 ? 0 : 1);
