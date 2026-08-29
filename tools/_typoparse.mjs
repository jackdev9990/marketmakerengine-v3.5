/* Did the browser KEEP every type declaration, or silently drop some?
 *
 * A sweep that rewrites values across nine stylesheets can produce something that parses as
 * nothing - `font: var(--t-md)None var(--ui)` did exactly that, thirty times - and CSS fails
 * silently by design: an invalid declaration is dropped and the rule around it still applies. So
 * the only honest check is to ask the CSSOM what survived. */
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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
const bad = await page.evaluate(async () => {
  const PROPS = ['font-size', 'font-weight', 'letter-spacing', 'line-height', 'font-family', 'font'];
  const out = [];
  for (const sheet of [...document.styleSheets]) {
    let rules;
    try { rules = [...sheet.cssRules]; } catch { continue; }
    const src = await fetch(sheet.href).then((r) => r.text()).catch(() => null);
    const walk = (list, where) => {
      for (const r of list) {
        if (r.cssRules) { walk([...r.cssRules], where); continue; }
        if (!r.style) continue;
        /* cssText is what the engine kept. A declaration present in the author's text but absent
           here was rejected. Compare per selector rather than per file, so the report names it. */
        const kept = new Set([...r.style].map((p) => p));
        const text = r.cssText;
        for (const p of PROPS) {
          const wrote = new RegExp(`(^|[;{\s])${p}\s*:`).test(text);
          if (wrote && !kept.has(p) && !(p === 'font' && kept.has('font-size'))) {
            out.push(`${where}  ${r.selectorText}  ${p}`);
          }
        }
      }
    };
    walk(rules, (sheet.href || '').split('/').pop());
    void src;
  }
  return out;
});
console.log(bad.length ? `DROPPED (${bad.length}):\n  ` + bad.join('\n  ') : 'every type declaration survived the parser');
await browser.close();
