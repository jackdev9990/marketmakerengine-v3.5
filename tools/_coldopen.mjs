/* HOW LONG THE FIRST LOOK TAKES, from a cold browser. A returning reader has caches and a warm
   server; a first-time visitor has neither, and that is the impression the product makes. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const ORIGIN=process.env.LC_ORIGIN??'http://localhost:8080';
const b=await chromium.launch({executablePath:findChromium()});
for (const [name, open, ready] of [
  ['Liq Map', /^(Liq Map|Liquidation map)$/, () => (window.__liqBars ?? []).length > 0],
  ['Liquidations feed', /^Liquidations feed$/, () => document.querySelectorAll('.fl-row').length > 0],
]) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const t0 = Date.now();
  await p.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
  await p.evaluate((k) => localStorage.setItem(k, JSON.stringify({ tabs: [{ fresh: true, name: 'New Tab' }], active: 0 })), 'orderflow.tabs.v2');
  await p.reload({ waitUntil: 'domcontentloaded' });
  const f = p.frameLocator('iframe[src*="chart.html"]');
  await f.getByText(open).first().click({ timeout: 25000 });
  const clicked = Date.now();
  const fr = () => p.frames().find((x) => x.url().includes('chart.html'));
  let painted = null;
  for (let i = 0; i < 120; i++) {
    const ok = await fr().evaluate(ready).catch(() => false);
    if (ok) { painted = Date.now(); break; }
    await p.waitForTimeout(250);
  }
  console.log(`${name}: page ${clicked - t0}ms, first data ${painted ? painted - clicked : '>30000'}ms`);
  await ctx.close();
}
await b.close();
