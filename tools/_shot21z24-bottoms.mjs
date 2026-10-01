/* 21z.24: the two bottom strips - the shell statusbar (web app + the Windows software, which
   embeds this page) and the landing site's footer. Shots + computed inventory + the alignment
   measurement that names "cheap" (footer content vs the page column). */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'before';
const browser = await chromium.launch({ executablePath: exe });
const P = new URL(`../_mrk/`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

/* --- 1. the shell statusbar (the software's bottom strip) --- */
{
  const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 100)));
  await page.goto('https://app.liquiditycharts.xyz/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('.statusbar'), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(7000);
  const sb = await page.evaluate(() => {
    const bar = document.querySelector('.statusbar');
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    const cs = (el) => { const s = getComputedStyle(el); return { col: s.color, bg: s.backgroundColor, fs: s.fontSize, ff: s.fontFamily.slice(0, 22), pad: s.paddingLeft + '/' + s.paddingRight }; };
    const kids = [...bar.children].filter((k) => k.getBoundingClientRect().width > 2)
      .map((k) => ({ cls: k.className?.toString?.().slice(0, 22), txt: k.textContent.trim().slice(0, 22), x: Math.round(k.getBoundingClientRect().x), w: Math.round(k.getBoundingClientRect().width), ...cs(k) }));
    return { h: Math.round(r.height), barBg: cs(bar).bg, barCol: cs(bar).col, kids };
  });
  console.log('STATUSBAR:', JSON.stringify(sb, null, 1));
  const fs = await import('node:fs');
  fs.writeFileSync(join(P, `r21z24-sb-${tag}.json`), JSON.stringify(sb, null, 1));
  const clip = await page.evaluate(() => {
    const r = document.querySelector('.statusbar')?.getBoundingClientRect();
    return r ? { x: 0, y: Math.max(0, r.y - 6), width: 1680, height: r.height + 12 } : null;
  });
  if (clip) await page.screenshot({ path: join(P, `r21z24-sb-${tag}.png`), clip });
  console.log('sb errors:', errs.length);
  await page.close();
}

/* --- 2. the landing site footer --- */
{
  const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 } })).newPage();
  await page.goto('https://liquiditycharts.xyz/', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const m = await page.evaluate(() => {
    const f = document.querySelector('footer');
    const h2 = document.querySelector('section h2');
    const r = f?.getBoundingClientRect();
    /* the alignment measurement: footer content's left edge vs the page column's left edge */
    const colLeft = h2 ? Math.round(h2.getBoundingClientRect().x) : null;
    const fLeft = f?.querySelector('.flogo') ? Math.round(f.querySelector('.flogo').getBoundingClientRect().x) : null;
    const inWrap = !!f?.closest('.wrap');
    return { fY: r ? Math.round(r.y) : null, fH: r ? Math.round(r.height) : null, colLeft, fLeft, inWrap,
      bodyW: document.body.clientWidth };
  });
  console.log('SITE FOOTER:', JSON.stringify(m));
  /* the footer is below the fold: bring it into the viewport first, then clip viewport-relative */
  await page.evaluate(() => document.querySelector('footer')?.scrollIntoView({ block: 'end' }));
  await page.waitForTimeout(400);
  const clip = await page.evaluate(() => {
    const r = document.querySelector('footer')?.getBoundingClientRect();
    return r ? { x: 0, y: Math.max(0, r.y - 150), width: 1680, height: Math.min(950 - Math.max(0, r.y - 150), r.height + 160) } : null;
  });
  if (clip) await page.screenshot({ path: join(P, `r21z24-site-${tag}.png`), clip });
  await page.close();
}
await browser.close();
console.log('done');
