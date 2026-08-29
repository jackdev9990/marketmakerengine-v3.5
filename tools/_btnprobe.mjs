/* Which controls are still wearing a raised FACE in the appearance a visitor actually gets?
 * Walks the shell and the chart frame, and reports every element whose computed style carries a
 * gradient body, an inset rim, or a contact shadow. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT = process.argv[2];
const APPEARANCE = process.argv[3] ?? '';
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 1500, height: 940 } });
const p = await ctx.newPage();
await p.goto(process.env.LC_ORIGIN ?? 'http://localhost:8080', { waitUntil: 'domcontentloaded' });
await p.evaluate(([k, a]) => {
  localStorage.setItem(k, JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null }], active: 0 }));
  if (a) localStorage.setItem('orderflow.appearance.attr', a); else localStorage.removeItem('orderflow.appearance.attr');
}, ['orderflow.tabs.v2', APPEARANCE]);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForTimeout(8000);
const probe = `(() => {
  const out = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    const bg = cs.backgroundImage || '';
    const sh = cs.boxShadow || '';
    const grad = /gradient/.test(bg);
    const inset = /inset/.test(sh);
    const drop = sh && sh !== 'none' && !/^inset/.test(sh);
    if (!grad && !inset && !drop) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const key = el.tagName + '.' + el.className;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 70), grad: grad ? bg.slice(0, 90) : '', shadow: sh.slice(0, 110), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
})()`;
const rows = [];
rows.push(...(await p.evaluate(probe)).map(r => ({ ...r, doc: 'shell' })));
const fr = p.frames().find(x => x.url().includes('chart.html'));
if (fr) rows.push(...(await fr.evaluate(probe)).map(r => ({ ...r, doc: 'chart' })));
writeFileSync(OUT, rows.map(r => `${r.doc.padEnd(6)} ${r.tag}.${r.cls}\n        grad=${r.grad}\n        shadow=${r.shadow}`).join('\n'));
console.log('rows', rows.length);
await b.close();
