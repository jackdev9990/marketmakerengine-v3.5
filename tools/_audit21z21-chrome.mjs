/* 21z.21: chrome audit - the upper bar and side panels, screenshot + computed-style inventory.
   Finds the AI tells: mixed radii, random paddings, mixed font sizes/weights, stray colors. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
const shot = (n, clip) => page.screenshot({ path: new URL(`../_mrk/r21z21-${n}.png`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), ...(clip ? { clip } : {}) });
await shot('full');
/* The chrome inventory: every control-ish element in the top 64px + the docked side panels. */
const audit = await page.evaluate(() => {
  const css = (el) => {
    const s = getComputedStyle(el);
    return { r: s.borderRadius, p: `${s.paddingTop}/${s.paddingRight}/${s.paddingBottom}/${s.paddingLeft}`,
      fs: s.fontSize, fw: s.fontWeight, tt: s.textTransform, ls: s.letterSpacing,
      bg: s.backgroundColor, bc: s.borderColor, bw: s.borderWidth, h: el.offsetHeight, cls: el.className?.toString?.().slice(0, 40) };
  };
  const seen = [];
  const pick = (sel, zone) => document.querySelectorAll(sel).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    if (r.top > 70 && !(r.left > innerWidth - 330) && !(r.left < 330)) return;   // top bar or right/left 330px columns only
    const c = css(el);
    seen.push({ zone: r.top <= 70 ? 'top' : (r.left > innerWidth - 330 ? 'right' : 'left'), tag: el.tagName, text: (el.textContent ?? '').trim().slice(0, 18), ...c });
  });
  pick('button', 'all'); pick('[class*="btn"]', 'all'); pick('[class*="pill"]', 'all');
  pick('[class*="seg"]', 'all'); pick('[class*="head"]', 'all'); pick('[class*="title"]', 'all');
  pick('input', 'all'); pick('select', 'all'); pick('[class*="tab"]', 'all');
  const key = (c) => `${c.r}|${c.fs}|${c.fw}|${c.tt}|${c.bg}`;
  const groups = {};
  for (const c of seen) { (groups[key(c)] ??= { n: 0, ex: c }).n++; }
  return { total: seen.length, variants: Object.entries(groups).sort((a, b) => b[1].n - a[1].n).slice(0, 40)
    .map(([k, v]) => ({ n: v.n, r: v.ex.r, fs: v.ex.fs, fw: v.ex.fw, tt: v.ex.tt, bg: v.ex.bg, ex: v.ex.text, zone: v.ex.zone, cls: v.ex.cls })) };
});
console.log('chrome control variants (top 40 by count):');
for (const v of audit.variants) console.log(`  x${String(v.n).padStart(3)} r=${v.r} fs=${v.fs} fw=${v.fw} tt=${v.tt || '-'} bg=${v.bg} zone=${v.zone} cls=${v.cls} ex="${v.ex}"`);
console.log('errors:', errs.length);
await browser.close();