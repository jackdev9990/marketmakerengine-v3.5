/* The handbook, on a phone. It documents a phone build; it had better work on one. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const OUT = '_docs';
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const PAGES = [['home', '/'], ['manual', '/manual/'], ['phone', '/manual/on-a-phone/'],
  ['touch', '/reference/touch/'], ['settings', '/reference/settings-index/'],
  ['keys', '/reference/keyboard/'], ['guide', '/guides/choosing-a-tick-size/']];
const b = await chromium.launch({ executablePath: findChromium() });
for (const [name, url] of PAGES) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 110)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 110)); });
  await page.goto('http://localhost:8081' + url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const m = await page.evaluate(() => {
    const de = document.documentElement;
    const over = de.scrollWidth - innerWidth;
    const scaled = window.visualViewport ? Math.round(innerWidth - window.visualViewport.width) : 0;
    const wide = [...document.querySelectorAll('body *')].filter((n) => {
      const r = n.getBoundingClientRect();
      const st = getComputedStyle(n);
      if (st.display === 'none' || !r.width) return false;
      for (let p = n.parentElement; p; p = p.parentElement) { const ps = getComputedStyle(p); if (/(auto|scroll)/.test(ps.overflowX) && p.scrollWidth > p.clientWidth + 1) return false; }
      return r.right > innerWidth + 1 && r.width < innerWidth * 2;
    }).map((n) => (n.id || n.className || n.tagName) + ' r=' + Math.round(n.getBoundingClientRect().right)).slice(0, 4);
    const small = [...document.querySelectorAll('a, button, input, select')].filter((n) => {
      const r = n.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.height < 34 && n.closest('nav, header, footer, .pager, .contents');
    }).length;
    return { over, scaled, wide, small, fontPx: getComputedStyle(document.body).fontSize };
  });
  console.log(name.padEnd(10), JSON.stringify(m), errs.length ? 'ERR ' + errs[0] : '');
  await page.screenshot({ path: join(OUT, name + '.png'), fullPage: false });
  await ctx.close();
}
await b.close();
