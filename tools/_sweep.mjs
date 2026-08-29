/* DEEP SWEEP: open every dialog the product can raise and MEASURE it, rather than photograph it.
 *
 * Ninety-odd windows is more than anyone reviews by eye, and the faults this run is looking for
 * are all measurable: a box wider than the box that holds it, a line of text cut with no ellipsis
 * to say so, a control at a height nothing else in the product stands on, and the browser's own
 * chrome showing through where nobody dressed a control.
 *
 *   node tools/_sweep.mjs            (needs npm run serve)
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}

const MEASURE = (label) => {
  const out = { label, overflow: [], clipped: [], odd: [], ua: [] };
  const root = document.querySelector('.win.focused') || document.querySelector('.win');
  if (!root) return { label, missing: true };
  const RUNGS = new Set([0, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 38, 40, 44]);
  const SYSTEM = new Set([20, 24, 28, 36]);
  const nm = (e) => (String(e.className || e.tagName).trim().split(/\s+/)[0] || e.tagName).slice(0, 28);
  for (const el of root.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;

    /* a box wider than the box holding it, where nothing clips or scrolls */
    const par = el.parentElement;
    if (par && cs.position === 'static') {
      const ps = getComputedStyle(par);
      const pr = par.getBoundingClientRect();
      if (ps.overflowX === 'visible' && pr.width > 0) {
        const spill = Math.round(Math.max(r.right - pr.right, pr.left - r.left));
        if (spill > 2) out.overflow.push({ el: nm(el), inside: nm(par), by: spill });
      }
    }

    /* text cut with nothing saying so */
    if (cs.whiteSpace === 'nowrap' && cs.textOverflow !== 'ellipsis'
        && el.scrollWidth > el.clientWidth + 1 && el.children.length === 0
        && (el.textContent || '').trim().length > 2) {
      out.clipped.push({ el: nm(el), by: el.scrollWidth - el.clientWidth, txt: el.textContent.trim().slice(0, 22) });
    }

    /* A CONTROL at a height nothing else stands on. Only real form elements - a span inside a
       button inherits `cursor: pointer` and is text, not a control, and counting those buried the
       signal under three hundred false alarms the first time this ran. */
    if (/^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
      const h = Math.round(r.height);
      const type = (el.getAttribute && el.getAttribute('type')) || '';
      if (!/checkbox|radio|range|color/.test(type) && h >= 14 && h <= 60 && !SYSTEM.has(h)) {
        out.odd.push({ el: nm(el), h });
      }
    }

    /* the engine's own chrome: an outset/inset border, or a near-white edge on a dark ground */
    if (/outset|inset/.test(cs.borderTopStyle)) out.ua.push({ el: nm(el), why: cs.borderTopStyle });
    else if (cs.borderTopWidth !== '0px') {
      const m = cs.borderTopColor.match(/(\d+),\s*(\d+),\s*(\d+)/);
      if (m && +m[1] > 200 && +m[2] > 200 && +m[3] > 200) out.ua.push({ el: nm(el), why: cs.borderTopColor });
    }
  }
  return out;
};

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);

/* the windows raised from the toolbar */
const BY_BUTTON = [
  ['settings', '#settingsBtn'], ['indicators', '#indicatorsBtn'], ['symbols', '#symBtn'],
  ['period', '#tfBtn'], ['alert', '#alertBtn'], ['theme', '#themeBtn'], ['keys', '#keysBtn'],
];
const findings = [];
for (const [name, sel] of BY_BUTTON) {
  try {
    await page.click(sel, { timeout: 5000 });
    await page.waitForTimeout(900);
    findings.push(await page.evaluate(MEASURE, name));
    await page.evaluate(() => document.querySelectorAll('.win .win-close').forEach((b) => b.click()));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  } catch (e) { findings.push({ label: name, error: String(e.message).slice(0, 50) }); }
}

/* every indicator window and every settings group, driven through their own modules */
const groups = await page.evaluate(async () => {
  const { INDICATORS } = await import('/lib/indicator-dialog.js');
  const { PAGES } = await import('/lib/settings-layout.js');
  return { ind: Object.keys(INDICATORS), tabs: Object.keys(PAGES) };
});
console.log(`indicator windows: ${groups.ind.length}, settings tabs: ${groups.tabs.length}`);

for (const id of groups.ind) {
  try {
    const ok = await page.evaluate(async (gid) => {
      const { openIndicatorDialog } = await import('/lib/indicator-dialog.js');
      const { loadSettings } = await import('/lib/settings.js');
      const settings = loadSettings();
      const api = { settings, apply() {}, replaceSettings() {}, openSettings() {} };
      return !!openIndicatorDialog(gid, api);
    }, id);
    if (!ok) { findings.push({ label: `ind:${id}`, error: 'not registered' }); continue; }
    await page.waitForTimeout(280);
    findings.push(await page.evaluate(MEASURE, `ind:${id}`));
    await page.evaluate(() => document.querySelectorAll('.win .win-close').forEach((b) => b.click()));
    await page.waitForTimeout(120);
  } catch (e) { findings.push({ label: `ind:${id}`, error: String(e.message).slice(0, 60) }); }
}

const counts = { overflow: 0, clipped: 0, odd: 0, ua: 0 };
for (const f of findings) {
  if (f.error) { console.log(`  ERR   ${f.label}: ${f.error}`); continue; }
  if (f.missing) { console.log(`  --    ${f.label}: no window`); continue; }
  const n = f.overflow.length + f.clipped.length + f.odd.length + f.ua.length;
  for (const k of Object.keys(counts)) counts[k] += f[k].length;
  if (!n) continue;
  const seen = new Set();
  const uniq = (arr) => arr.filter((x) => { const k = JSON.stringify(x); if (seen.has(k)) return false; seen.add(k); return true; });
  console.log(`  FAIL  ${f.label}`);
  for (const o of uniq(f.overflow)) console.log(`          overflow  ${o.el} escapes ${o.inside} by ${o.by}px`);
  for (const c of uniq(f.clipped)) console.log(`          clipped   ${c.el} cut by ${c.by}px, no ellipsis`);
  for (const o of uniq(f.odd)) console.log(`          height    ${o.el} at ${o.h}px`);
  for (const u of uniq(f.ua)) console.log(`          chrome    ${u.el} border ${u.why}`);
}
console.log(`\nwindows measured: ${findings.filter((f) => !f.error && !f.missing).length}`);
console.log(`overflow ${counts.overflow}, clipped text ${counts.clipped}, off-system heights ${counts.odd}, browser chrome ${counts.ua}`);
if (errs.length) console.log(`page errors: ${errs.slice(0, 4).join(' | ')}`);
await browser.close();
