import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:1100,height:800}});
const p=await ctx.newPage();
await p.route('**/__t', r=>r.fulfill({status:200,contentType:'text/html',body:`<!doctype html><html><head>
<link rel=stylesheet href=/style.css><link rel=stylesheet href=/controls.css><link rel=stylesheet href=/windows.css>
<link rel=stylesheet href=/panel.css><link rel=stylesheet href=/news.css><link rel=stylesheet href=/theme-tv.css>
</head><body><span class="toggles"><button id=a class=on>CVD</button></span><button id=c class="fl-chip on">5m</button></body></html>`}));
await p.goto('http://localhost:8080/__t',{waitUntil:'networkidle'});
await p.evaluate(()=>document.documentElement.dataset.appearance='tv');
const cdp=await ctx.newCDPSession(p); await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
const {root}=await cdp.send('DOM.getDocument',{depth:-1});
for (const id of ['a','c']) {
  const before = await p.evaluate(i=>getComputedStyle(document.getElementById(i)).backgroundColor,id);
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#'+id});
  await cdp.send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['hover']});
  const after = await p.evaluate(i=>getComputedStyle(document.getElementById(i)).backgroundColor,id);
  const rules = await p.evaluate(i=>{const el=document.getElementById(i);const out=[];
    for (const sheet of document.styleSheets) { try { for (const r of sheet.cssRules) {
      if (r.selectorText && /background/.test(r.style.cssText) && el.matches(r.selectorText.split(',').map(s=>s.trim()).filter(s=>{try{el.matches(s);return true}catch{return false}}).join(',')||':not(*)')) out.push(sheet.href.split('/').pop()+' :: '+r.selectorText.slice(0,90)+' -> '+r.style.background+r.style.backgroundColor);
    } } catch {} } return out; }, id);
  console.log(id, 'rest='+before, 'hover='+after);
  rules.forEach(r=>console.log('   ', r));
}
await b.close();
