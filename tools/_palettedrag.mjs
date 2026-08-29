/* Drag the floating palette and see whether it moved, stayed put across a re-render, and came
   back where it was left after a reload. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({...devices['iPhone 13'],isMobile:true,hasTouch:true});
const p=await ctx.newPage();
const errs=[]; p.on('pageerror',e=>errs.push(String(e)));
await p.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'});
await p.waitForTimeout(15000);
await p.locator('.mobilebar [data-act="draw"]').first().click();
await p.waitForTimeout(700);
const box = async () => p.evaluate(() => { const r=document.querySelector('.rail').getBoundingClientRect(); return {x:Math.round(r.left),y:Math.round(r.top)}; });
const before = await box();
const g = await p.locator('.fav-grip').first().boundingBox();
await p.mouse.move(g.x+g.width/2, g.y+g.height/2);
await p.mouse.down();
await p.mouse.move(g.x+g.width/2+180, g.y+g.height/2+120, { steps: 12 });
await p.mouse.up();
await p.waitForTimeout(500);
const after = await box();
/* a re-render must not put it back */
await p.evaluate(() => window.dispatchEvent(new Event('resize')));
await p.waitForTimeout(600);
const afterRender = await box();
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForTimeout(15000);
await p.locator('.mobilebar [data-act="draw"]').first().click();
await p.waitForTimeout(800);
const afterReload = await box();
const draggedPicker = await p.locator('.tp-root, .ctxmenu, .msheet').count();
/* AND A TAP IS STILL A TAP. The same handle does both jobs, which only works if a press that
   never travelled opens the picker. */
await p.locator('.fav-grip').first().click();
await p.waitForTimeout(700);
const picker = await p.locator('.tp-root, .ctxmenu, .msheet, .win').count();
console.log('picker after a tap:', picker, ' after a drag:', draggedPicker);
console.log('before', before, 'after drag', after, 'after re-render', afterRender, 'after reload', afterReload, 'picker opened by the drag:', draggedPicker);
console.log(errs.slice(0,3).join(' | ')||'no errors');
await b.close();
