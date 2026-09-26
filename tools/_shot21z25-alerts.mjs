/* 21z.25: the alerts surfaces - manager window (empty + with rows + hover), create dialog,
   edit dialog, and the pick menu open. LOCALCSS=1 fulfils css from the working copy so a pass
   is judged against the LIVE app before deploy. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'before';
const BASE = process.argv[3] ?? 'https://liquiditycharts.xyz';
const LOCALCSS = process.env.LOCALCSS === '1';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 950 } });
if (LOCALCSS) {
  const { readFileSync } = await import('node:fs');
  const webdir = join(new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'web');
  /* LOCALCSS also serves /lib/ and /app.js from the working copy (by path, so the versioned
     import URLs still resolve) - the whole module graph is HEAD's, judged before deploy. */
  await ctx.route((url) => url.pathname.endsWith('.css') || url.pathname === '/app.js' || url.pathname.startsWith('/lib/'), (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/+/, '');
    const type = name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8';
    try { return route.fulfill({ status: 200, contentType: type, body: readFileSync(join(webdir, name)) }); }
    catch { return route.continue(); }
  });
}
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
const P = new URL(`../_mrk/`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

const winRect = () => page.evaluate(() => {
  const w = document.querySelector('.alw-root, .al-root')?.closest('.win');
  if (!w) return null;
  const r = w.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
const shot = async (n) => {
  const c = await winRect();
  if (!c) { console.log('MISS', n); return; }
  await page.screenshot({ path: join(P, `r21z25-${n}-${tag}.png`), clip: c });
  console.log('ok', n);
};
const clickIn = (sel, txt) => page.evaluate(([s, t]) => {
  const w = document.querySelector('.alw-root, .al-root')?.closest('.win');
  const els = [...w.querySelectorAll(s)];
  const b = t ? els.find((x) => new RegExp(t, 'i').test(x.textContent)) : els[0];
  if (b) b.click(); else console.log('click MISS', s, t);
}, [sel, txt]);
await page.click('#alertBtn');
await page.waitForTimeout(900);
await shot('list');

/* seed through the app's OWN alerts module instance (same URL as its import -> same store),
   so the key and the live state are exactly the app's: one armed row, one fired */
const seeded = await page.evaluate(async () => {
  try {
    const src = await (await fetch('/app.js')).text();
    const v = (src.match(/alerts\.js\?v=([\w-]+)/) || [])[1];
    if (!v) return false;
    const A = await import('/lib/alerts.js?v=' + v);
    A.add(104850, 101000, { note: 'position entry level' });
    A.add(97250, 101000, { mode: 'cross' });
    const b = A.items()[1];
    b.firedAt = Date.now() - 3600e3;
    b.armed = false;
    return true;
  } catch (e) { return String(e).slice(0, 80); }
});
console.log('seed:', seeded);
if (seeded === true) {
  /* the bell toggles: if the list was open, the click below re-opens it */
  const open = await page.evaluate(() => !!document.querySelector('.alw-row'));
  if (!open) { await page.click('#alertBtn'); await page.waitForTimeout(900); }
  await shot('list-rows');
  await page.hover('.alw-row');
  await page.waitForTimeout(350);
  await shot('list-hover');
}
/* the create dialog: the empty state's button or the list foot's */
await page.evaluate(() => {
  const w = document.querySelector('.alw-root')?.closest('.win');
  const b = w && [...w.querySelectorAll('button')].find((x) => /new alert/i.test(x.textContent));
  if (b) b.click();
});
await page.waitForTimeout(700);
await shot('dialog');

/* the pick menu: condition */
await page.evaluate(() => document.querySelector('.al-cond .fld-pick')?.click());
await page.waitForTimeout(500);
{
  const c = await page.evaluate(() => {
    const m = document.querySelector('.ctxmenu');
    if (!m) return null;
    const r = m.getBoundingClientRect();
    const w = document.querySelector('.al-root')?.closest('.win').getBoundingClientRect();
    return { x: Math.min(w.x, r.x) - 8, y: Math.min(w.y, r.y) - 8,
      width: Math.max(w.width, r.x + r.width - w.x) + 16, height: Math.max(w.height, r.y + r.height - w.y) + 16 };
  });
  if (c) { await page.screenshot({ path: join(P, `r21z25-menu-${tag}.png`), clip: c }); console.log('ok menu'); }
  else console.log('MISS menu');
  const rows = await page.evaluate(() => [...document.querySelectorAll('.ctxmenu .ctx-item')].map((i) => {
    const s = getComputedStyle(i);
    return { t: i.textContent.trim().slice(0, 24), h: i.offsetHeight, fs: s.fontSize, pad: `${s.paddingTop}/${s.paddingBottom}` };
  }));
  console.log('MENU ROWS:', JSON.stringify(rows));
}
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

/* the edit dialog (carries the delete bin): from the row's pencil */
if (!(await page.evaluate(() => !!document.querySelector('.alw-row')))) {
  await page.click('#alertBtn'); await page.waitForTimeout(800);
}
await page.hover('.alw-row');
await page.evaluate(() => document.querySelector('.alw-row .alw-act[title="Edit"]')?.click());
await page.waitForTimeout(700);
await shot('dialog-edit');

/* inventory of the dialog controls */
const inv = await page.evaluate(() => {
  const w = document.querySelector('.al-root')?.closest('.win');
  if (!w) return null;
  const css = (el) => { const s = getComputedStyle(el); return { h: el.offsetHeight, fs: s.fontSize, fw: s.fontWeight, col: s.color, bg: s.backgroundColor, bc: s.borderColor, bw: s.borderWidth, r: s.borderRadius }; };
  const out = { win: { w: Math.round(w.getBoundingClientRect().width), h: Math.round(w.getBoundingClientRect().height) } };
  for (const [k, sel] of [['label', '.al-label'], ['input', '.al-price'], ['pick', '.fld-pick.al-select'], ['help', '.al-help'], ['sep', '.al-sep'], ['chanLabel', '.al-chan-label'], ['save', '.al-foot .btn.primary'], ['cancel', '.al-foot .btn.ghost'], ['row', '.al-row']]) {
    const el = w.querySelector(sel);
    if (el) out[k] = css(el);
  }
  return out;
});
console.log('DIALOG INV:', JSON.stringify(inv));
console.log('errors:', errs.length);
await browser.close();

