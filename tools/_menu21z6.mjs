/* 21z.6 - the + chooser speaks: subtitles under every row, "Last used" memory chip.
 * Boots the LOCAL static tree (own server on 127.0.0.1 - pin the host, IPv4/IPv6 split stack),
 * opens the chooser, then: every row carries a .newtab-msub; picking News remembers it;
 * a fresh chooser shows the chip on the News row and nowhere else. Desktop + phone shots.
 * node tools/_menu21z6.mjs */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = join(import.meta.url.startsWith('file:') ? '.' : '.', '..');
const OUT = '_menu21z6';
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

/* the static server, on a pinned IPv4 port */
const srv = spawn(process.execPath, [join('tools', '_serve21t.mjs')], {
  env: { ...process.env, PORT: '8129' }, stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 800));
const BASE = 'http://127.0.0.1:8129';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium found');
}

let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + msg); if (!ok) fails++; };

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);

/* 1. open the chooser, every live row has a subtitle */
await page.evaluate(() => document.querySelector('.tab-add')?.click());
await page.waitForSelector('.newtab-menu', { timeout: 8000 });
await page.waitForTimeout(400);
const rows = await page.evaluate(() =>
  [...document.querySelectorAll('.newtab-mrow')].map((r) => ({
    label: r.querySelector('.newtab-mlabel')?.textContent ?? '',
    sub: r.querySelector('.newtab-msub')?.textContent ?? '',
  })));
check(rows.length === 9, `nine rows (${rows.length})`);
check(rows.every((r) => r.sub.length > 5), `every row has a subtitle (${rows.filter((r) => r.sub.length > 5).length}/9)`);
console.log(rows.map((r) => `  ${r.label} - ${r.sub}`).join('\n'));
await page.screenshot({ path: join(OUT, 'chooser-desktop.png') });

/* 2. the Last used chip is GONE (owner 21z.53: "not sure why it says last used, remove that") */
check(await page.locator('.newtab-mlast').count() === 0, 'no Last used chip on a fresh profile');

/* 3. choose News -> close it by the strip's cross (the page has no close of its own since 21z.51)
   -> reopen -> still no chip, and nothing written to the key that used to feed it */
await page.locator('.newtab-mrow').filter({ hasText: 'News' }).first().click();
await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelector('.tab.on .tab-x')?.click());
await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector('.tab-add')?.click());
await page.waitForSelector('.newtab-menu', { timeout: 8000 });
await page.waitForTimeout(400);
check(await page.locator('.newtab-mlast').count() === 0,
  'no Last used chip after a choice - the memory is gone (owner 21z.53)');
const lastStore = await page.evaluate(() => localStorage.getItem('newtab.last'));
check(lastStore === null, `newtab.last is no longer written (${JSON.stringify(lastStore)})`);
await page.screenshot({ path: join(OUT, 'chooser-memory.png') });

/* 4. phone: the two-line rows still fit their 48px lane */
const ph = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
ph.on('pageerror', (e) => errors.push('phone: ' + String(e).slice(0, 120)));
await ph.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await ph.waitForTimeout(3500);
await ph.evaluate(() => document.querySelector('.tab-add')?.click());
await ph.waitForSelector('.newtab-menu', { timeout: 8000 });
await ph.waitForTimeout(400);
const fit = await ph.evaluate(() => {
  const menu = document.querySelector('.newtab-menu');
  const over = [...document.querySelectorAll('.newtab-mrow')]
    .filter((r) => r.scrollWidth > r.clientWidth + 1).length;
  return { h: menu.getBoundingClientRect().height, over };
});
check(fit.over === 0, `no phone row overflows horizontally (${fit.over})`);
check(fit.h < 844 - 120, `menu fits the phone stage (${Math.round(fit.h)}px)`);
await ph.screenshot({ path: join(OUT, 'chooser-phone.png') });

check(errors.length === 0, `zero page errors (${errors.join(' | ') || 'clean'})`);

await browser.close();
srv.kill();
console.log(fails === 0 ? 'ALL GREEN' : `${fails} FAILURES`);
process.exit(fails === 0 ? 0 : 1);
