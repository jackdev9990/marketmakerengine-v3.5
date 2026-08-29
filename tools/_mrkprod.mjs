/* Verify Auto-Markers on the live domain, not on localhost. */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { findChromium } from './_mrkdrive.mjs';

mkdirSync('_mrk/prod', { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => {
  try {
    const raw = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    raw.markers = { ...(raw.markers || {}), show: true };
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(raw));
  } catch { /* private mode */ }
});
await page.goto('https://liquiditycharts.xyz/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(15000);
await page.screenshot({ path: '_mrk/prod/chart.png' });

await page.evaluate(() => { location.hash = '#settings/mrk'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
await page.waitForTimeout(2000);
const nav = await page.evaluate(() => [...document.querySelectorAll('.set-navitem')].map((b) => b.textContent));
console.log('pages:', JSON.stringify(nav));
await page.screenshot({ path: '_mrk/prod/dialog.png' });
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.set-navitem')].find((x) => x.textContent.trim() === 'Day');
  if (b) b.click();
});
await page.waitForTimeout(600);
await page.screenshot({ path: '_mrk/prod/day.png' });

const levels = await page.evaluate(async () => {
  const L = await import('/lib/levels.js');
  const win = L.markerWindow(Date.now());
  const q = new URLSearchParams({ symbol: 'BTCUSD', venue: 'bybit', tf: '1440', tick: '10', from: win.from, to: win.to });
  const r = await fetch(`/api/bars?${q}`).then((x) => x.json());
  const ls = L.periodLevels(r.bars || [], { valueAreaPct: 0.68, tickSize: 10 });
  const g = {};
  for (const l of ls) (g[l.prefix] ||= {})[l.level] = Math.round(l.price * 10) / 10;
  return { bars: (r.bars || []).length, win, g };
});
console.log(`prod daily bars ${levels.bars} over ${levels.win.from}..${levels.win.to}`);
for (const [p, v] of Object.entries(levels.g)) {
  console.log(`  ${p.padEnd(3)} O ${v.open} H ${v.high} L ${v.low} POC ${v.poc} VAH ${v.vah} VAL ${v.val}`);
}
await browser.close();
console.log(errors.length ? `ERRORS: ${errors.slice(0, 5).join(' | ')}` : 'no console errors');
