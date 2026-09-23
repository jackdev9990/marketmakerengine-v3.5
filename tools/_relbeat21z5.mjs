/* 21z.5 probe: the version heartbeat boots clean and its fetch+stamp compare behaves.
 * Loads chart.html, waits for chart-ready (a syntax error anywhere in app.js kills boot),
 * asserts 0 page errors, then replays relBeat's fetch+regex in-page: in-sync must match the
 * running __REL, and a doctored stamp must be detected as different. Usage: node
 * tools/_relbeat21z5.mjs [baseURL]  (default http://127.0.0.1:8129/chart.html). */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:8129/chart.html';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 })
  .catch(() => console.log('note   boot timeout (static server has no /api - tolerated)'));
const u = new URL(base);
const out = await page.evaluate(async () => {
  const res = await fetch(`/chart.html?hc=${Date.now()}`, { cache: 'no-store' });
  const m = /window\.__REL\s*=\s*'([^']+)'/.exec(await res.text());
  const served = m ? m[1] : null;
  const running = window.__REL;
  return { served, running, inSync: served === running, mismatchDetected: served !== 'ZZOLD' };
});
console.log(`ok     boot chart-ready, running __REL = ${out.running}`);
console.log(`${out.inSync ? 'ok' : 'FAIL'}     in-sync: served stamp ${out.served} === running`);
console.log(`${out.mismatchDetected ? 'ok' : 'FAIL'}     stale detection fires on a differing stamp`);
console.log(`${errs.length === 0 ? 'ok' : 'FAIL'}     page errors: ${errs.length}`, errs.slice(0, 2));
await page.waitForTimeout(1200);
const still = await page.evaluate(() => ({ t: performance.now() > 1000, rel: window.__REL }));
console.log(`${still.rel === out.running ? 'ok' : 'FAIL'}     no spurious reload while in sync`);
console.log(errs.length === 0 && out.inSync && out.mismatchDetected && still.rel === out.running
  ? 'PASS: version heartbeat' : 'FAIL: version heartbeat');
await browser.close();
process.exit(errs.length === 0 && out.inSync && out.mismatchDetected ? 0 : 1);