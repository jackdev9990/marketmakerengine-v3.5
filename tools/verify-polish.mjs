/* WHERE THE CHROME DISAGREES WITH ITSELF.
 *
 * "It feels cheap" is not a bug report anybody can act on, and it is almost never one ugly thing.
 * It is the accumulation: four radii where there should be two, six transition durations where
 * there should be one, a control that snaps while the one beside it fades, a label at 10.5px
 * next to one at 11px, a row that highlights on hover next to one that does nothing. Each is
 * defensible alone. Together they are what a stranger means by machine-made.
 *
 * So this reads the RENDERED page - every visible element in the real chrome, in the states a
 * person actually opens - and counts the distinct answers the product gives to questions it
 * should only have one or two answers to. Source cannot tell you this: the values arrive from
 * five stylesheets, a theme, and whatever a component decided locally.
 *
 * It deliberately does NOT look at the canvas. The chart's own drawing has its own gates
 * (verify:clusters, verify:levels) and its own locked rules.
 *
 *   npm run serve
 *   npm run verify:polish            the chart, its menus and its dialogs
 *   VERBOSE=1 npm run verify:polish  every offending selector, not just the count
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}

const HOST = process.env.HOST || 'http://localhost:8080';
const VERBOSE = process.env.VERBOSE === '1';

/* What the system says it has. Anything outside these is the finding. */
const BUDGET = {
  /* --r, --r-sm, --r-surface, the tag capsule, a circle, the two segmented ends that round only
     one side, and the BAND CORNER: the tab strip / toolbar / status strip pin their own control
     radius inside themselves - "THE WINDOW FURNITURE IS NOT A PAGE" in style.css - so the base
     look carries one more corner than a floating-surface count expects. A budget is not a
     target: it is the number above which the answer stops being a system and starts being an
     accident. */
  radius: 8,
  /* The system's three heights, the text field, and the two list rows a menu and a settings row
     legitimately take. */
  height: 6,
  /* One interval for a pointer, one for a surface, and the compound the browser prints when a
     rule lists three properties. */
  duration: 3,
  fontSize: 7,
  /* The UI face, the icon face (nav glyphs resolve to the host's Arial), and the mono the BASE
     look sets digits and tick fields in - the TV look folds that third one away by setting its
     whole chrome in one face, which is why this budget read 2 before the audit pinned a look. */
  fontFamily: 3,
  /* pop, window, the accent underline, the scroll fade, a focus ring. */
  shadow: 5,
};

const SCENES = [
  { name: 'chart', act: null },
  { name: 'menu', act: async (p) => { await p.mouse.click(800, 500, { button: 'right' }); } },
  { name: 'settings', act: async (p) => { await p.click('#settingsBtn'); } },
  { name: 'indicators', act: async (p) => { await p.click('#indicatorsBtn'); } },
  { name: 'timeframes', act: async (p) => { await p.click('#tfBtn'); } },
  /* The design-pass surfaces: the new-tab menu and the two views it opens live in the chart
     document; the Add Widget drawer lives in the SHELL document, so that scene loads the root
     and opens it the way the File menu does - by posting the shell-action the menu routes. */
  { name: 'newtab', act: async (p) => { await p.locator('.tab-add').first().click({ timeout: 8000 }); } },
  { name: 'watchlist', act: async (p) => {
    await p.locator('.tab-add').first().click({ timeout: 8000 });
    await p.waitForTimeout(700);
    await p.locator('.newtab-mrow').filter({ hasText: 'Watchlist' }).first().click({ timeout: 8000 });
  } },
  { name: 'book', act: async (p) => {
    await p.locator('.tab-add').first().click({ timeout: 8000 });
    await p.waitForTimeout(700);
    await p.locator('.newtab-mrow').filter({ hasText: 'Order book' }).first().click({ timeout: 8000 });
  } },
  { name: 'drawer', url: '/', act: async (p) => {
    await p.evaluate(() => window.postMessage({ t: 'shell-action', name: 'addWidget' }, '*'));
    await p.waitForSelector('.aw', { timeout: 8000 });
  } },
];

/** Runs in the page: everything visible, with the values that are supposed to be systematic. */
const COLLECT = () => {
  const out = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (el.tagName === 'CANVAS' || el.tagName === 'SVG' || el.closest('svg')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') continue;
    /* A stable-ish name for the offender, so a count can be chased to a selector. */
    const name = el.id ? `#${el.id}`
      : `${el.tagName.toLowerCase()}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join('')}`;
    const key = `${name}|${Math.round(r.height)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const text = (el.textContent || '').trim();
    /* THE GROUND A LABEL ACTUALLY SITS ON, composited.
     *
     * Half the surfaces in this chrome are a translucent white or black over the ground beneath -
     * `--track` is rgba(255,255,255,.06) - and reading the computed backgroundColor as if it were
     * opaque says the tab's period chip is white-on-white at 1.25:1. It is 6% white over #0f0f11,
     * which is thirteen to one. An audit that reports that as a contrast failure is an audit
     * nobody will read twice, so the layers are composited the way the compositor does it. */
    const parse = (c) => {
      const m = /rgba?\(([^)]+)\)/.exec(c);
      if (!m) return null;
      const p = m[1].split(',').map((x) => parseFloat(x));
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    let ground = { r: 15, g: 15, b: 17, a: 1 };            // the palette floor, and the worst case
    const stack = [];
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (!c || c.a === 0) continue;
      stack.push(c);
      if (c.a >= 1) { ground = c; break; }
    }
    let eff = ground;
    for (let i = stack.length - 1; i >= 0; i--) {
      const t = stack[i];
      if (t.a >= 1) { eff = t; continue; }
      eff = {
        r: t.r * t.a + eff.r * (1 - t.a),
        g: t.g * t.a + eff.g * (1 - t.a),
        b: t.b * t.a + eff.b * (1 - t.a),
        a: 1,
      };
    }
    const tag = el.tagName;
    /* The nearest ancestor that lays its children out in a row - the container whose alignment a
       person actually sees. */
    /* Stop at the NEAREST layout parent, whatever direction it runs in. Walking past a column to
       find a row above it put a stacked spinner's two 11px buttons in the same "row" as the 22px
       field beside them and called the result ragged - the audit inventing its own finding. */
    let row = '';
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const pcs = getComputedStyle(n);
      if (!pcs.display.includes('flex') && !pcs.display.includes('grid')) continue;
      if (pcs.display.includes('flex') && pcs.flexDirection.startsWith('column')) break;
      row = n.id ? `#${n.id}` : `${n.tagName.toLowerCase()}${[...n.classList].slice(0, 2).map((c) => `.${c}`).join('')}`;
      break;
    }
    out.push({
      row,
      control: tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA'
        || el.getAttribute('role') === 'button',
      effBg: `rgb(${Math.round(eff.r)}, ${Math.round(eff.g)}, ${Math.round(eff.b)})`,
      name,
      w: Math.round(r.width),
      h: Math.round(r.height),
      radius: cs.borderRadius,
      duration: cs.transitionDuration,
      timing: cs.transitionTimingFunction,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      fontFamily: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
      shadow: cs.boxShadow === 'none' ? 'none' : cs.boxShadow.slice(0, 60),
      color: cs.color,
      bg: cs.backgroundColor,
      /* Only leaf-ish text nodes are worth a contrast check. */
      leafText: text && el.children.length === 0 ? text.slice(0, 24) : '',
      cursor: cs.cursor,
    });
  }
  return out;
};

/* ------------------------------------------------------------------ contrast */

function srgb(c) {
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (!m) return null;
  const [r, g, b, a = '1'] = m[1].split(',').map((x) => parseFloat(x));
  return { r, g, b, a: Number(a) };
}
const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
function ratio(fg, bg) {
  const a = lum(fg), b = lum(bg);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/* ------------------------------------------------------------------ run */

const browser = await chromium.launch({ executablePath: findChromium() });
const rows = [];
const errs = [];

for (const scene of SCENES) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', (e) => errs.push(`${scene.name}: ${e}`));
  await page.goto(scene.url ? `${HOST}${scene.url}` : `${HOST}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
  /* ONE APPEARMENT PER AUDIT. Pages in a context share localStorage, and the shell writes the
     appearance attribute on boot while a chart page opened directly does not - so which theme a
     scene rendered depended on which scenes ran before it, and one run counted TV's type rungs
     (13/15/18) against base's (12/14/17) as if the product disagreed with itself. The audit
     measures the base look and pins it; an appearance-aware sweep can run it again per theme. */
  await page.evaluate(() => {
    try { localStorage.removeItem('orderflow.appearance.attr'); } catch { /* private mode */ }
    document.documentElement.removeAttribute('data-appearance');
  });
  await page.waitForTimeout(11_000);
  if (scene.act) {
    try { await scene.act(page); await page.waitForTimeout(900); }
    catch (e) { errs.push(`${scene.name}: ${e.message}`); }
  }
  /* The chart app and the shell may apply the DEFAULT appearance themselves while the scene
     settles; re-pin before reading so the count is of one look, not of whichever wrote last. */
  await page.evaluate(() => document.documentElement.removeAttribute('data-appearance'));
  for (const r of await page.evaluate(COLLECT)) rows.push({ ...r, scene: scene.name });
  await page.close();
}
await browser.close();

if (errs.length) {
  console.log('page errors:');
  for (const e of [...new Set(errs)].slice(0, 6)) console.log('  ' + e);
}

/** Count distinct values of one property, with an example holder for each. */
function tally(prop, keep = () => true) {
  const m = new Map();
  for (const r of rows) {
    if (!keep(r)) continue;
    const v = r[prop];
    if (!v || v === 'none' || v === '0s' || v === '0px') continue;
    const hit = m.get(v) ?? { n: 0, who: new Set() };
    hit.n++;
    hit.who.add(`${r.scene}:${r.name}`);
    m.set(v, hit);
  }
  return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
}

let failures = 0;
function report(label, list, budget, unit = '') {
  const over = list.length > budget;
  if (over) failures++;
  console.log(`\n${over ? 'FAIL' : 'OK  '}  ${label}: ${list.length} distinct (budget ${budget})`);
  for (const [v, hit] of list.slice(0, VERBOSE ? 40 : 12)) {
    const tail = VERBOSE ? `  ${[...hit.who].slice(0, 4).join(' ')}` : `  e.g. ${[...hit.who][0]}`;
    console.log(`   ${String(v + unit).padEnd(34)} x${String(hit.n).padStart(4)}${tail}`);
  }
  if (!VERBOSE && list.length > 12) console.log(`   … ${list.length - 12} more (VERBOSE=1)`);
}

console.log(`polish audit over ${rows.length} visible elements in ${SCENES.length} scenes\n`);
report('border radius', tally('radius'), BUDGET.radius);
report('transition duration', tally('duration'), BUDGET.duration);
report('font size', tally('fontSize'), BUDGET.fontSize);
report('font family', tally('fontFamily'), BUDGET.fontFamily);
report('box shadow', tally('shadow'), BUDGET.shadow);

/* CONTROLS IN THE SAME ROW, at the same height.
 *
 * Counting every control height in the product finds fourteen and means nothing: a checkbox is
 * 16, a rail tool is 34, a settings tab is 36, and none of those is wrong for being unlike the
 * others. What actually reads as machine-made is two controls SIDE BY SIDE at different heights,
 * because the eye has both in one glance and the baseline between them wobbles. So the question
 * is asked per container: within one horizontal row, do the pressable things agree?
 *
 * A row is allowed one deliberate outlier - a lone tall search field among chips is a decision
 * somebody made - so it fails on three heights in one row, not two. */
const byRow = new Map();
for (const r of rows) {
  if (!r.control || r.h > 48 || !r.row) continue;
  const hit = byRow.get(r.row) ?? { heights: new Map(), scene: r.scene };
  hit.heights.set(r.h, (hit.heights.get(r.h) ?? 0) + 1);
  byRow.set(r.row, hit);
}
const ragged = [...byRow.entries()].filter(([, v]) => v.heights.size > 2);
console.log(`\n${ragged.length ? 'FAIL' : 'OK  '}  ragged rows: ${ragged.length} of ${byRow.size} control rows carry 3+ heights`);
for (const [name, v] of ragged.slice(0, VERBOSE ? 30 : 10)) {
  const spread = [...v.heights.entries()].sort((a, b) => b[1] - a[1]).map(([h, n]) => `${h}px x${n}`).join(', ');
  console.log(`   ${v.scene}:${name.padEnd(28)} ${spread}`);
}
if (ragged.length) failures++;

/* Text a person is meant to read, against the ground it sits on. */
const CONTRAST_MIN = 4.5;
const LARGE_MIN = 3;
const bad = [];
for (const r of rows) {
  if (!r.leafText) continue;
  const fg = srgb(r.color);
  const bgc = srgb(r.effBg);
  if (!fg || !bgc) continue;
  const size = parseFloat(r.fontSize);
  const large = size >= 18 || (size >= 14 && Number(r.fontWeight) >= 600);
  const need = large ? LARGE_MIN : CONTRAST_MIN;
  const got = ratio(fg, bgc);
  if (got < need) bad.push({ ...r, got, need });
}
bad.sort((a, b) => a.got - b.got);
const HARD = bad.filter((b) => b.got < 3);
console.log(`\n${HARD.length ? 'FAIL' : 'OK  '}  text contrast: ${bad.length} under target, ${HARD.length} under 3:1`);
for (const b of (VERBOSE ? bad : HARD).slice(0, 14)) {
  console.log(`   ${b.got.toFixed(2)}:1  need ${b.need}  ${b.scene}:${b.name}  ${b.fontSize}  "${b.leafText}"`);
}
if (HARD.length) failures++;

/* A pointer promise nothing keeps: cursor:pointer with no transition and no hover rule is how a
   row ends up feeling dead next to one that responds. */
/* A span inside a row that DOES respond is not a dead pointer - the row is the hit target and the
   row is what lights up. Only an element whose own hover leads nowhere counts. */
const responsive = new Set(rows.filter((r) => r.duration && r.duration !== '0s').map((r) => r.row));
const deadPointers = rows.filter((r) => r.cursor === 'pointer'
  && (!r.duration || r.duration === '0s') && !responsive.has(r.row));
const byName = new Map();
for (const r of deadPointers) byName.set(r.name, (byName.get(r.name) ?? 0) + 1);
console.log(`\n${byName.size > 12 ? 'WARN' : 'OK  '}  pointer with no transition: ${byName.size} kinds`);
for (const [n, c] of [...byName.entries()].sort((a, b) => b[1] - a[1]).slice(0, VERBOSE ? 30 : 10)) {
  console.log(`   ${n.padEnd(34)} x${c}`);
}

console.log(failures ? `\n${failures} budget(s) exceeded.` : '\nEvery budget holds.');
process.exit(failures ? 1 : 0);
