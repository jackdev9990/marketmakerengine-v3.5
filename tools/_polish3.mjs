import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT = process.argv[2];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const clipOf = (sel, p=14) => page.evaluate(([s,pp]) => { const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.max(0,r.x-pp),y:Math.max(0,r.y-pp),width:Math.min(1680-Math.max(0,r.x-pp),r.width+pp*2),height:Math.min(1050-Math.max(0,r.y-pp),r.height+pp*2)};}, [sel,p]);
const shot = async (n, sel, p) => { const c = sel ? await clipOf(sel,p) : null; if (sel && !c) { console.log('MISS',n,sel); return; } await page.screenshot({ path: join(OUT,n+'.png'), ...(c?{clip:c}:{}) }); console.log('ok',n); };

await page.mouse.click(760, 520, { button: 'right' });
await page.waitForTimeout(700);
await shot('20-ctx', '.ctxmenu');
/* open a submenu */
const sub = await page.$('.ctx-item.has-sub');
if (sub) { await sub.hover(); await page.waitForTimeout(600); await shot('21-ctxsub', '.ctxmenu'); }
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
await page.mouse.click(400, 300); await page.waitForTimeout(300);

/* toolbar: measure the whole strip */
await shot('22-toolbar', '#toolbar, .toolbar, header', 6);
const tb = await page.evaluate(() => {
  const out = [];
  for (const e of document.querySelectorAll('#toolbar *, .toolbar *')) {
    if (!(e instanceof HTMLElement)) continue;
    const r = e.getBoundingClientRect(); if (!r.height) continue;
    const cs = getComputedStyle(e);
    out.push({ cls: e.className, tag: e.tagName, h: Math.round(r.height), y: Math.round(r.y), fs: cs.fontSize, br: cs.borderRadius });
  }
  return out.slice(0, 60);
});
console.log('TOOLBAR', JSON.stringify(tb));
console.log(errs.length ? 'ERRORS ' + errs.slice(0,5).join(' | ') : 'no errors');
await browser.close();
