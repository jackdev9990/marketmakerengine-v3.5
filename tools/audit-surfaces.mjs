/* EVERY SURFACE, MEASURED - the faults a screenshot flatters and a source gate cannot see.
 *
 *   npm run serve
 *   npm run audit:surfaces [width] [height]
 *
 * The static gates read the stylesheets, so they catch a number written wrongly and miss a number
 * that is right everywhere and wrong together. The layout audit reads the rendered page and asks
 * one question: does everything fit. This asks the other three, over every window the product can
 * raise and every view it can open:
 *
 *   TEXT CUT WITH NOTHING SAYING SO. A nowrap element whose content is wider than its box, with no
 *   ellipsis. Two pixels of a letter missing reads as a rendering fault rather than as "there is
 *   more here", and it is invisible in a screenshot because the eye completes the word.
 *
 *   A BOX WIDER THAN THE BOX HOLDING IT, where nothing clips or scrolls - the shape a class
 *   collision makes, and the shape a column takes when its content grew and its track did not.
 *
 *   THE BROWSER'S OWN CHROME. An outset or inset border is the user agent's default button face
 *   showing through a control nobody dressed. Two of those shipped in Select Period for months:
 *   white, square-cornered, and the brightest thing on a dark screen.
 *
 *   A CONTROL AT A HEIGHT NOTHING ELSE STANDS ON. The control system settles three - 20 for an
 *   icon in a list row, 24 for dense chrome, 28 for the default and for anything that commits -
 *   plus 36 for a window's headline search. This REPORTS the rest rather than failing on them:
 *   several are deliberate ports of a denser reference dialog, and a gate that cannot tell those
 *   apart from drift is a gate that gets switched off. The list is a work queue.
 *
 * Needs a running build and a browser, so it is not part of `npm run check`.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const W = Number(process.argv[2] || 1680);
const H = Number(process.argv[3] || (W < 700 ? 860 : 1050));
const BASE = process.env.AUDIT_URL || 'http://localhost:8080';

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

/* Runs inside the page, so it is kept as one self-contained function. */
const MEASURE = (label) => {
  const out = { label, overflow: [], clipped: [], ua: [], odd: [] };
  const SYSTEM = new Set([20, 24, 28, 36]);
  const nm = (e) => (String(e.className || e.tagName).trim().split(/\s+/)[0] || e.tagName).slice(0, 26);
  const root = document.querySelector('.win.focused') || document.querySelector('.win') || document.body;
  for (const el of root.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;

    const par = el.parentElement;
    if (par && cs.position === 'static') {
      const ps = getComputedStyle(par);
      const pr = par.getBoundingClientRect();
      /* A NEGATIVE horizontal margin is a row bleeding into its container's padding on purpose -
         a hover ground that reaches the panel edge instead of stopping short of it. It is the one
         way an element leaves its parent by intent, and it says so in its own declaration. */
      /* ...and a container whose CHILD bleeds is carried past its own edge by that child, which is
         the same intent one level up. One level is enough: the padding a row bleeds into belongs
         to the box that holds the list. */
      const neg = (e) => parseFloat(getComputedStyle(e).marginLeft) < 0
        || parseFloat(getComputedStyle(e).marginRight) < 0;
      const bleeds = neg(el) || [...el.children].some((c) => c instanceof HTMLElement && neg(c));
      if (ps.overflowX === 'visible' && pr.width > 0 && !bleeds) {
        const spill = Math.round(Math.max(r.right - pr.right, pr.left - r.left));
        if (spill > 2) out.overflow.push({ el: nm(el), inside: nm(par), by: spill });
      }
    }

    if (cs.whiteSpace === 'nowrap' && cs.textOverflow !== 'ellipsis'
        && el.scrollWidth > el.clientWidth + 1 && el.children.length === 0
        && (el.textContent || '').trim().length > 2) {
      out.clipped.push({ el: nm(el), by: el.scrollWidth - el.clientWidth, txt: el.textContent.trim().slice(0, 20) });
    }

    if (/outset|inset/.test(cs.borderTopStyle)) out.ua.push({ el: nm(el), why: cs.borderTopStyle });

    /* Only real form elements, and only COMPACT ones.
     *
     * A span inside a button inherits `cursor: pointer` and is text, not a control - counting
     * those buried the signal under three hundred false alarms. And a button that spans its
     * container is a LIST ROW, which the control system deliberately does not legislate: a row
     * carrying a name, a sentence and a swatch is sized by what is in it, and the three heights
     * are for the controls that sit inside one. Judging rows by them reported half the product. */
    if (/^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
      const h = Math.round(r.height);
      const type = (el.getAttribute && el.getAttribute('type')) || '';
      const pw = par ? par.getBoundingClientRect().width : 0;
      const isRow = pw > 0 && r.width > pw * 0.6;
      /* A button with no frame, no ground and no height of its own is a LINK - a word in a
         sentence that happens to be pressable, sized by its type. "+ Add condition" and
         "Copy" are those, and judging them by a control's rungs reports the font. */
      const isLink = cs.borderTopWidth === '0px'
        && /rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)
        && cs.paddingTop === '0px' && cs.paddingBottom === '0px';
      if (!isRow && !isLink && !/checkbox|radio|range|color/.test(type) && h >= 14 && h <= 60 && !SYSTEM.has(h)) {
        out.odd.push({ el: nm(el), h });
      }
    }
  }
  return out;
};

const browser = await chromium.launch({ executablePath: findChromium() });
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
const page = await ctx.newPage();
const thrown = [];
page.on('pageerror', (e) => thrown.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') thrown.push(m.text()); });

const counts = { overflow: 0, clipped: 0, ua: 0, odd: 0 };
const oddSeen = new Map();
const report = (f) => {
  const hard = f.overflow.length + f.clipped.length + f.ua.length;
  for (const k of Object.keys(counts)) counts[k] += f[k].length;
  for (const o of f.odd) oddSeen.set(`${o.el} ${o.h}px`, (oddSeen.get(`${o.el} ${o.h}px`) || 0) + 1);
  if (!hard) { console.log(`   ok   ${f.label}`); return; }
  console.log(`  FAIL  ${f.label}`);
  const seen = new Set();
  const uniq = (a) => a.filter((x) => { const k = JSON.stringify(x); if (seen.has(k)) return false; seen.add(k); return true; });
  for (const o of uniq(f.overflow)) console.log(`          overflow  ${o.el} escapes ${o.inside} by ${o.by}px`);
  for (const c of uniq(f.clipped)) console.log(`          clipped   ${c.el} "${c.txt}" cut by ${c.by}px, no ellipsis`);
  for (const u of uniq(f.ua)) console.log(`          chrome    ${u.el} border-style ${u.why}`);
};

/* ---------------------------------------------------------------- the chart's own windows */
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(8000);
console.log(`\nwindows, at ${W}px`);
const BY_BUTTON = [
  ['settings', '#settingsBtn'], ['indicators', '#indicatorsBtn'], ['symbols', '#symBtn'],
  ['period', '#tfBtn'], ['alert', '#alertBtn'], ['theme', '#themeBtn'], ['shortcuts', '#keysBtn'],
];
for (const [name, sel] of BY_BUTTON) {
  try {
    await page.click(sel, { timeout: 6000 });
    await page.waitForTimeout(1000);
    report(await page.evaluate(MEASURE, name));
  } catch (e) { console.log(`  --    ${name}: ${String(e.message).slice(0, 40)}`); }
  await page.evaluate(() => document.querySelectorAll('.win .win-close').forEach((b) => b.click()));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}

/* Every indicator window, discovered rather than listed - a hand-kept roster stops covering the
   window added after it was written, which is how a dialog ships broken. */
const inds = await page.evaluate(async () => Object.keys((await import('/lib/indicator-dialog.js')).INDICATORS));
for (const id of inds) {
  try {
    const ok = await page.evaluate(async (gid) => {
      const { openIndicatorDialog } = await import('/lib/indicator-dialog.js');
      const { loadSettings } = await import('/lib/settings.js');
      return !!openIndicatorDialog(gid, { settings: loadSettings(), apply() {}, replaceSettings() {}, openSettings() {} });
    }, id);
    if (!ok) { console.log(`  --    ind:${id}: not registered`); continue; }
    await page.waitForTimeout(300);
    report(await page.evaluate(MEASURE, `ind:${id}`));
  } catch (e) { console.log(`  --    ind:${id}: ${String(e.message).slice(0, 40)}`); }
  await page.evaluate(() => document.querySelectorAll('.win .win-close').forEach((b) => b.click()));
  await page.waitForTimeout(120);
}

/* ---------------------------------------------------------------------------- the views */
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(8000);
console.log(`\nviews, at ${W}px`);
/* The panel's frame is re-resolved every time: opening a view REPLACES its document, and a held
   handle stops answering the moment the first one lands. */
const frame = () => page.frames().find((f) => /chart\.html/.test(f.url())) || page.mainFrame();
const clearStage = async () => {
  await frame().evaluate(() => { for (const w of document.querySelectorAll('.win')) w.querySelector('.win-close')?.click(); }).catch(() => {});
  await page.waitForTimeout(250);
};
let names = [];
try {
  await frame().locator('.tab-add').first().click({ timeout: 8000 });
  await page.waitForTimeout(900);
  names = await frame().locator('.newtab-mrow, button.newtab-view')
    .evaluateAll((ns) => ns.map((n) => (n.textContent || '').trim()).filter(Boolean));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
} catch (e) { console.log(`  --    could not read the new-tab menu: ${String(e.message).slice(0, 40)}`); }

let unreached = 0;
for (const [i, v] of names.entries()) {
  try {
    await clearStage();
    await frame().locator('.tab-add').first().click({ timeout: 8000 });
    await page.waitForTimeout(900);
    await frame().locator('.newtab-mrow, button.newtab-view').nth(i).click({ timeout: 8000 });
    await page.waitForTimeout(7000);
    await clearStage();
    report(await frame().evaluate(MEASURE, v));
  } catch (e) { unreached++; console.log(`  --    ${v}: ${String(e.message).slice(0, 40)}`); }
}

console.log('');
if (oddSeen.size) {
  console.log('controls at a height outside the four rungs (20 / 24 / 28 / 36) - a queue, not a failure:');
  for (const [k, n] of [...oddSeen].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${k}  (${n} surface${n === 1 ? '' : 's'})`);
  }
  console.log('');
}
const hard = counts.overflow + counts.clipped + counts.ua;
console.log(`${W}px: overflow ${counts.overflow}, clipped text ${counts.clipped}, browser chrome ${counts.ua}`);
if (unreached) console.log(`${unreached} surface(s) could not be opened - NOT audited, so nothing here is a claim about them`);
if (thrown.length) console.log(`page errors: ${[...new Set(thrown)].slice(0, 4).join(' | ')}`);
if (!hard && !unreached && !thrown.length) console.log('every surface fits, nothing is cut, and nothing is wearing the browser');
await browser.close();
process.exitCode = (hard || unreached || thrown.length) ? 1 : 0;
