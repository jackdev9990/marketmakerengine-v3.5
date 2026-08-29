import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const SEL = process.argv[2];
const PROPS = (process.argv[3] || 'height,width,min-height,min-width,display').split(',');
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
const r = await page.evaluate(([sel, props]) => {
  const n = document.querySelector(sel);
  if (!n) return { err: 'no node' };
  const st = getComputedStyle(n);
  const out = {};
  for (const p of props) out[p] = st.getPropertyValue(p);
  const matched = [];
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    const walk = (rs, media) => {
      for (const rule of rs) {
        if (rule.media) { walk(rule.cssRules, rule.conditionText); continue; }
        if (!rule.selectorText) continue;
        try { if (n.matches(rule.selectorText)) matched.push({ href: (sheet.href || '').split('/').pop(), media, sel: rule.selectorText, css: rule.style.cssText.slice(0, 160) }); } catch {}
      }
    };
    walk(rules, '');
  }
  return { out, matched };
}, [SEL, PROPS]);
console.log(JSON.stringify(r, null, 1).slice(0, 6000));
await b.close();
