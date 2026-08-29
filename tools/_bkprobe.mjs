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
await tap('.mtabs-add'); await tap('.msheet-row:has-text("Order book")');
await p.waitForTimeout(7000);
console.log(await p.evaluate(() => {
  const out=[];
  const head=document.querySelector('.panel-head, .ladder-head');
  if (head) for (const n of head.querySelectorAll('button')) {
    const r=n.getBoundingClientRect();
    out.push(`${(n.className||'btn').slice(0,26).padEnd(28)} ${Math.round(r.width)}x${Math.round(r.height)}  "${n.textContent.trim().slice(0,10)}"`);
  }
  const small=[];
  for (const n of document.querySelectorAll('button, input')) {
    const r=n.getBoundingClientRect();
    if (r.width && (r.height < 33 || r.width < 33)) small.push(`${(n.className||n.tagName).slice(0,24)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  out.push('under the floor: '+small.length+'  '+small.slice(0,8).join(' | '));
  return out.join('\n');
}));
await b.close();
