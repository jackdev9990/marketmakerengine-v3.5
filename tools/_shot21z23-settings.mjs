/* 21z.23: settings-dialog audit - before/after shots of the live dialog plus a computed-style
   inventory of everything control-ish inside it, so the de-AI pass is a measurement. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'before';
const BASE = process.argv[3] ?? 'https://liquiditycharts.xyz';
/* LOCALCSS=1 fulfils every .css request from the working copy - so the new sheet can be judged
   against the LIVE app (which boots, has data) before anything is deployed. */
const LOCALCSS = process.env.LOCALCSS === '1';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 950 } });
if (LOCALCSS) {
  const { readFileSync } = await import('node:fs');
  const webdir = join(new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'web');
  /* A predicate, not a css glob: the served links carry ?v= queries, and a glob matches the
     whole URL - query included - so every request silently fell through. */
  await ctx.route((url) => url.pathname.endsWith('.css'), (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/+/, '');
    try { return route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: readFileSync(join(webdir, name)) }); }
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
const shot = async (n) => {
  const c = await page.evaluate(() => {
    const w = document.querySelector('.set-root')?.closest('.win');
    if (!w) return null;
    const r = w.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  if (!c) { console.log('MISS', n); return; }
  await page.screenshot({ path: join(P, `r21z23-set-${n}-${tag}.png`), clip: c });
  console.log('ok', n);
};
const nav = async (txt) => {
  await page.evaluate((t) => {
    const w = document.querySelector('.set-root')?.closest('.win');
    const b = [...w.querySelectorAll('.set-navitem')].find((x) => new RegExp(t, 'i').test(x.textContent));
    if (b) b.click(); else console.log('nav MISS', t);
  }, txt);
  await page.waitForTimeout(700);
};
const tab = async (txt) => {
  await page.evaluate((t) => {
    const w = document.querySelector('.set-root')?.closest('.win');
    const b = [...w.querySelectorAll('.set-tab')].find((x) => new RegExp(t, 'i').test(x.textContent));
    if (b) b.click(); else console.log('tab MISS', t);
  }, txt);
  await page.waitForTimeout(700);
};

await page.click('#settingsBtn');
await page.waitForTimeout(1200);
await shot('data');                       // front page: source header, heads, notes, checkbox rows
await nav('cluster'); await shot('cluster');
await nav('imbalance'); await shot('imb'); // colour swatch rows
await nav('font'); await shot('font');
await tab('big trades'); await shot('big');      // another tab: tape page
await tab('chart settings'); await nav('candle'); await shot('candle');
/* search mode: chips? where-buttons? crumb? */
await page.evaluate(() => { const s = document.querySelector('.set-search'); if (s) { s.focus(); } });
await page.keyboard.type('col', { delay: 40 });
await page.waitForTimeout(900);
await shot('search');

/* inventory: every control-ish element inside the settings window */
const inv = await page.evaluate(() => {
  const w = document.querySelector('.set-root')?.closest('.win');
  if (!w) return null;
  const css = (el) => {
    const s = getComputedStyle(el);
    return { r: s.borderRadius, h: el.offsetHeight, fs: s.fontSize, fw: s.fontWeight,
      bg: s.backgroundColor, bc: s.borderColor, bw: s.borderWidth, col: s.color,
      p: `${parseInt(s.paddingTop)}/${parseInt(s.paddingRight)}/${parseInt(s.paddingBottom)}/${parseInt(s.paddingLeft)}` };
  };
  const seen = [];
  w.querySelectorAll('button, input, select, .chip, .swatch, .btn, [class*="pill"], [class*="seg"]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    seen.push({ tag: el.tagName, cls: (el.className?.toString?.() ?? '').slice(0, 34), txt: (el.textContent ?? el.value ?? '').trim().slice(0, 16), ...css(el) });
  });
  const key = (c) => `${c.r}|${c.h}|${c.fs}|${c.bg}|${c.bw}`;
  const groups = {};
  for (const c of seen) (groups[key(c)] ??= { n: 0, ex: c }).n++;
  return { total: seen.length, variants: Object.entries(groups).sort((a, b) => b[1].n - a[1].n).slice(0, 36)
    .map(([k, v]) => ({ n: v.n, ...v.ex })) };
});
console.log('settings-window control variants (top 36 by count):');
for (const v of inv?.variants ?? []) console.log(`  x${String(v.n).padStart(3)} r=${v.r} h=${v.h} fs=${v.fs} fw=${v.fw} bg=${v.bg} bc=${v.bc} bw=${v.bw} col=${v.col} cls="${v.cls}" ex="${v.txt}"`);
console.log('errors:', errs.length);
await browser.close();
