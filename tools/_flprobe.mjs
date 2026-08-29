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
await tap('.mtabs-add'); await tap('.msheet-row:has-text("Liquidations feed")');
await p.waitForTimeout(6000); await tap('.fl-fbtn');
console.log(await p.evaluate(() => {
  const out=[];
  const small=[];
  for (const n of document.querySelectorAll('.fl-panel button, .fl-panel input')) {
    const r=n.getBoundingClientRect();
    if (r.height < 33 || r.width < 33) small.push(`${(n.className||n.tagName)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  out.push(`under the floor: ${small.length}  ${small.slice(0,6).join(' | ')}`);
  for (const n of document.querySelectorAll('.fl-kind')) {
    const cs=getComputedStyle(n);
    out.push(`${n.textContent.trim().slice(0,14).padEnd(16)} on=${n.classList.contains('on')?'Y':'n'}  bg=${cs.backgroundColor}  h=${Math.round(n.getBoundingClientRect().height)}`);
  }
  const panel=document.querySelector('.fl-panel');
  if (panel) { const r=panel.getBoundingClientRect(); out.push(`panel ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}  win ${innerWidth}x${innerHeight}`); }
  return out.join('\n');
}));
await b.close();
