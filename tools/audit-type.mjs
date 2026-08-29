/* What face is ACTUALLY on the glass.
 *
 * A CSS census is not enough: `font-family` is a wish-list and the browser picks from it, so a
 * stack whose first name is missing renders in whatever the host happens to have - which is
 * exactly the failure that makes a product look like an OS applet. CDP's
 * CSS.getPlatformFontsForNode reports the font the rasteriser really used, per node.
 *
 *   node tools/audit-type.mjs [scene]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SCENE = process.argv[2] ?? 'picker';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
if (SCENE === 'picker') { await page.click('#symBtn'); await page.waitForTimeout(1500); }
if (SCENE === 'settings') { await page.click('#settingsBtn'); await page.waitForTimeout(2500); }
if (SCENE === 'indicators') { await page.click('#indicatorsBtn'); await page.waitForTimeout(2000); }
if (SCENE === 'keys') { await page.click('#keysBtn'); await page.waitForTimeout(1500); }

/* Tag every element that owns visible text, so the CDP walk has a stable handle on it. */
const nodes = await page.evaluate(() => {
  const out = [];
  let i = 0;
  for (const e of document.querySelectorAll('body *')) {
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    e.setAttribute('data-typeaudit', String(i));
    out.push({
      i, sel: e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''),
      text: e.textContent.trim().slice(0, 24),
      family: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight,
      spacing: cs.letterSpacing, height: cs.lineHeight, feat: cs.fontFeatureSettings,
    });
    i += 1;
  }
  return out;
});

const cdp = await page.context().newCDPSession(page);
await cdp.send('DOM.enable');
await cdp.send('CSS.enable');
const doc = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
for (const n of nodes) {
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: `[data-typeaudit="${n.i}"]` });
  if (!nodeId) continue;
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  n.rendered = fonts.map((f) => `${f.familyName}:${f.glyphCount}`).join(' + ');
}

/* Rolled up: what the product actually wears, by how much text wears it. */
const byFont = new Map();
for (const n of nodes) {
  const key = (n.rendered || '?').split(' + ')[0].split(':')[0];
  byFont.set(key, (byFont.get(key) || 0) + 1);
}
console.log('=== RENDERED FACES (elements) ===');
for (const [f, c] of [...byFont].sort((a, b) => b[1] - a[1])) console.log(String(c).padStart(4), f);

const byScale = new Map();
for (const n of nodes) {
  const key = `${n.size} / ${n.weight} / ${n.spacing} / ${n.height}`;
  byScale.set(key, (byScale.get(key) || 0) + 1);
}
console.log('\n=== SIZE / WEIGHT / TRACKING / LEADING COMBINATIONS ===');
for (const [k, c] of [...byScale].sort((a, b) => b[1] - a[1])) console.log(String(c).padStart(4), k);

console.log('\n=== NODES ===');
for (const n of nodes) {
  console.log([n.size, n.weight, n.spacing, (n.rendered || '?'), n.sel, JSON.stringify(n.text)].join(' | '));
}
await browser.close();
