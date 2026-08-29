/* What the thumb bar is actually made of, in numbers: every child, its box, and whether the row
   is scrolled away from its start. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ ...devices['iPhone 13'], isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(15000);
console.log(await p.evaluate(() => {
  const f = document.querySelector('iframe[src*="chart.html"]');
  const d = f ? f.contentDocument : document;
  const sc = d.getElementById('mbScroll');
  const out = { scrollLeft: sc && sc.scrollLeft, scrollW: sc && sc.scrollWidth, clientW: sc && sc.clientWidth, kids: [] };
  for (const n of sc ? sc.children : []) {
    const r = n.getBoundingClientRect();
    out.kids.push(`${(n.id || n.className || n.tagName).toString().slice(0, 18).padEnd(18)} x${Math.round(r.left)} w${Math.round(r.width)}`);
  }
  const sym = d.getElementById('symBtn');
  if (sym) {
    const cs = getComputedStyle(sym);
    out.sym = { w: Math.round(sym.getBoundingClientRect().width), text: sym.textContent,
      maxW: cs.maxWidth, flex: cs.flex, pad: cs.paddingLeft + '/' + cs.paddingRight, overflow: cs.overflow };
  }
  const dn = d.getElementById('tickDown');
  if (dn) out.tickDown = getComputedStyle(dn).display;
  return JSON.stringify(out, null, 1);
}));
await b.close();
