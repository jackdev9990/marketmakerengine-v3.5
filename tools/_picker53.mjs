/* 21z.53 probe: (1) the instrument picker lists ONLY BTC/ETH/SOL - every venue, columns and
   search; (2) the statusbar clock chip prints HH:MM with no rolling seconds. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
const fail = (m) => { console.log('FAIL: ' + m); process.exitCode = 1; };

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
console.log('REL:', await page.evaluate(() => window.__REL));

/* statusbar clock chip */
const clock = await page.evaluate(() => {
  const ids = ['sbTz', 'sb-clock', 'statusbar'];
  for (const id of ids) {
    const n = document.getElementById(id);
    if (n) return { id, text: n.textContent.replace(/\s+/g, ' ').trim() };
  }
  const sb = document.querySelector('.statusbar, #statusbar, footer');
  return sb ? { id: sb.className || 'footer', text: sb.textContent.replace(/\s+/g, ' ').trim().slice(0, 200) } : null;
});
console.log('statusbar clock chip:', JSON.stringify(clock));
if (clock && /\d\d:\d\d:\d\d/.test(clock.text)) fail('statusbar still prints seconds: ' + clock.text);

/* the instrument picker */
await page.locator('#symBtn').click({ timeout: 15000 });
await page.waitForSelector('.ip-row', { timeout: 25000 }).catch(async () => {
  const dbg = await page.evaluate(() => ({
    wins: [...document.querySelectorAll('.win')].map((w) => w.className),
    ipNodes: document.querySelectorAll('[class*=ip-]').length,
    body: document.body.className,
  }));
  console.log('DEBUG no .ip-row:', JSON.stringify(dbg));
});
await page.waitForTimeout(1500);
const syms = await page.evaluate(() =>
  [...document.querySelectorAll('.ip-row .ip-sym')].map((n) => n.textContent.trim()));
console.log('picker rows (' + syms.length + '):', JSON.stringify(syms));
const bad = syms.filter((s) => !/^(BTC|ETH|SOL)/i.test(s));
if (!syms.length) fail('picker listed nothing');
if (bad.length) fail('unsupported instruments still listed: ' + bad.join(', '));

/* search for something unsupported: must come up empty */
await page.locator('input.im-search').first().fill('XRP');
await page.waitForTimeout(900);
const found = await page.evaluate(() => document.querySelectorAll('.ip-row').length);
console.log('search XRP rows:', found);
if (found > 0) fail('search still surfaces unsupported instruments');

/* search SOL: must find it */
await page.locator('input.im-search').first().fill('SOL');
await page.waitForTimeout(900);
const sol = await page.evaluate(() => document.querySelectorAll('.ip-row').length);
console.log('search SOL rows:', sol);
if (!sol) fail('search lost the supported instruments');
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();