import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({...devices['iPhone 13'],isMobile:true,hasTouch:true});
const p=await ctx.newPage();
await p.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'});
await p.waitForTimeout(14000);
const tap=async(s)=>{await p.locator(s).first().click({timeout:6000}).catch(()=>{});await p.waitForTimeout(1200);};
await tap('.mtabs-add'); await tap('.msheet-row:has-text("News")');
await p.waitForTimeout(7000);
console.log(await p.evaluate(() => {
  const out=[];
  const head=document.querySelector('.nw-head, .nw-top, .nw-bar');
  if (head) { const r=head.getBoundingClientRect(); out.push(`head ${head.className} ${Math.round(r.width)}x${Math.round(r.height)}`); }
  for (const n of document.querySelectorAll('.nw-chip')) {
    const r=n.getBoundingClientRect();
    out.push(`chip ${n.textContent.trim().padEnd(8)} x${Math.round(r.left)}..${Math.round(r.right)} w${Math.round(r.width)} clipped=${n.scrollWidth>n.clientWidth+1}`);
  }
  for (const sel of ['.nw-cats','.nw-tools','.nw-day','.nw-gear']) {
    const n=document.querySelector(sel); if(!n) continue;
    const r=n.getBoundingClientRect();
    out.push(`${sel} x${Math.round(r.left)}..${Math.round(r.right)} scrollW=${n.scrollWidth} clientW=${n.clientWidth}`);
  }
  out.push('win '+innerWidth);
  return out.join('\n');
}));
await b.close();
