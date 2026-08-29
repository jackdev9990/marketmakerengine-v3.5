import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT=process.argv[2];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const browser=await chromium.launch({executablePath:findChromium()});
const page=await browser.newPage({viewport:{width:1680,height:1050},deviceScaleFactor:2});
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto('http://localhost:8080/chart.html?panel=p1',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(7000);
const clipOf=(sel,p=14)=>page.evaluate(([s,pp])=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();const x=Math.max(0,r.x-pp),y=Math.max(0,r.y-pp);return{x,y,width:Math.min(1680-x,r.width+pp*2),height:Math.min(1050-y,r.height+pp*2)};},[sel,p]);
const shot=async(n,sel,p)=>{const c=sel?await clipOf(sel,p):null;if(sel&&!c){console.log('MISS',n,sel);return;}await page.screenshot({path:join(OUT,n+'.png'),...(c?{clip:c}:{})});console.log('ok',n);};
const esc=async()=>{await page.keyboard.press('Escape');await page.waitForTimeout(250);await page.mouse.click(840,930);await page.waitForTimeout(250);};

/* alert dialog */
const alertBtn = await page.$('#alertBtn, [title*="Alert" i]');
if (alertBtn) { await alertBtn.click(); await page.waitForTimeout(900); await shot('70-alert','.win.focused',16); await esc(); }
/* replay bar */
const rep = await page.$('#replayBtn, [title*="Replay" i]');
if (rep) { await rep.click(); await page.waitForTimeout(1200); await shot('71-replay','.rb',10); }
console.log(errs.length?'ERRORS '+errs.slice(0,6).join(' | '):'no console errors');
await browser.close();
