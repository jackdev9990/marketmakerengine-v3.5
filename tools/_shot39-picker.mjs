/* 21z.38: the instrument picker, seen - open it on desktop and shoot it, so the restyle works
   against what is actually on screen rather than against imagination. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
/* --localcss: splice the LOCAL select-instrument block over the deployed one, so the shot shows
   the working tree's pixels inside the live app (static servers cannot serve the catalogue). */
if (process.argv[3] === '--localcss') {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../web/windows.css', import.meta.url), 'utf8');
  const a = css.indexOf('/* ---------------------------------------------------- select instrument */');
  const b = css.indexOf('/* --------------------------------------------------------- indicators menu */');
  await page.addStyleTag({ content: css.slice(a, b) });
}
await page.click('#symBtn');
await page.waitForTimeout(2500);
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
/* the picker window: shoot the whole thing, then a tight crop of the rows */
const winBox = await page.evaluate(() => {
  const ids = ['symbols'];
  for (const id of ids) {
    const n = document.getElementById(id) || document.querySelector(`[data-win="${id}"]`);
    if (n) { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }
  }
  return null;
});
console.log('winBox:', JSON.stringify(winBox));
await page.screenshot({ path: join(P, 'r21z38-picker-full.png') });
if (winBox) {
  await page.screenshot({ path: join(P, 'r21z38-picker.png'),
    clip: { x: winBox.x, y: winBox.y, width: Math.min(winBox.w, 1580), height: Math.min(winBox.h, 860) } });
}
/* type a query, shoot the searched state too */
await page.keyboard.type('btc');
await page.waitForTimeout(600);
await page.screenshot({ path: join(P, 'r21z38-picker-search.png'),
  clip: winBox ? { x: winBox.x, y: winBox.y, width: Math.min(winBox.w, 1580), height: Math.min(winBox.h, 860) } : undefined });
/* hover a row: the star and the download glyph owe their existence to exactly this moment */
await page.keyboard.selectAll && await page.keyboard.press('Control+a');
await page.keyboard.press('Backspace');
await page.waitForTimeout(400);
const rowBox = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ip-row')];
  const n = rows.find((r) => !r.classList.contains('on')) || rows[0];
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
if (rowBox) {
  await page.mouse.move(rowBox.x, rowBox.y);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(P, 'r21z38-picker-hover.png'),
    clip: winBox ? { x: winBox.x, y: winBox.y, width: Math.min(winBox.w, 1580), height: Math.min(winBox.h, 860) } : undefined });
}
/* measured, not guessed: the real boxes the picker renders today */
const m = await page.evaluate(() => {
  const g = (sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    const c = getComputedStyle(n);
    return { h: +r.height.toFixed(1), w: +r.width.toFixed(1), radius: c.borderRadius,
      font: c.fontSize, pad: c.padding, bg: c.backgroundColor, brd: c.borderColor };
  };
  return {
    search: g('.ip-searchwrap .im-search'), pill: g('.ip-pill'), pillOn: g('.ip-pill.on'),
    favpill: g('.ip-fav'), tab: g('.ip-tab'), tabOn: g('.ip-tab.on'), row: g('.ip-row'),
    rowOn: g('.ip-row.on'), star: g('.ip-star'), mark: g('.ip-mark'), sym: g('.ip-sym'),
    colhead: g('.ip-colhead'), win: g('#symbols'),
  };
});
console.log(JSON.stringify(m, null, 1));
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
/* hover reveal, measured: a real mouse over a row must light the star and the download glyph */
const row2 = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ip-row')];
  const r = rows.find((x) => !x.classList.contains('on')) || rows[0];
  if (!r) return null;
  const b = r.getBoundingClientRect();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
});
if (row2) {
  await page.mouse.move(row2.x, row2.y);
  await page.waitForTimeout(250);
  const hov = await page.evaluate(() => {
    const r = [...document.querySelectorAll('.ip-row')].find((x) => x.matches(':hover'));
    if (!r) return { hovered: false };
    return { hovered: true,
      star: getComputedStyle(r.querySelector('.ip-star')).opacity,
      dl: r.querySelector('.ip-dl') ? getComputedStyle(r.querySelector('.ip-dl')).opacity : 'n/a',
      rowBg: getComputedStyle(r).backgroundColor };
  });
  console.log('hover probe:', JSON.stringify(hov));
}
await browser.close();
