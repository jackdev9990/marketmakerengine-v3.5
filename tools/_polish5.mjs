import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT = process.argv[2];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const browser=await chromium.launch({executablePath:findChromium()});
const page=await browser.newPage({viewport:{width:1680,height:1050},deviceScaleFactor:2});
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto('http://localhost:8080/chart.html?panel=p1',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(7000);
const clipOf=(sel,p=14)=>page.evaluate(([s,pp])=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();const x=Math.max(0,r.x-pp),y=Math.max(0,r.y-pp);return{x,y,width:Math.min(1680-x,r.width+pp*2),height:Math.min(1050-y,r.height+pp*2)};},[sel,p]);
const shot=async(n,sel,p)=>{const c=sel?await clipOf(sel,p):null;if(sel&&!c){console.log('MISS',n,sel);return;}await page.screenshot({path:join(OUT,n+'.png'),...(c?{clip:c}:{})});console.log('ok',n);};
const esc=async()=>{await page.keyboard.press('Escape');await page.waitForTimeout(250);await page.mouse.click(840,900);await page.waitForTimeout(250);};

await page.click('#tfBtn'); await page.waitForTimeout(700);
await shot('40-period','.ctxmenu, .pp-root, .win.focused'); await esc();
await page.click('#symBtn'); await page.waitForTimeout(1200);
await shot('41-symbol','.sym-root, .win.focused',16); await esc();
await page.click('#venueBtn'); await page.waitForTimeout(700);
await shot('42-venue','.ctxmenu, .win.focused'); await esc();
await page.click('#clusterBtn'); await page.waitForTimeout(700);
await shot('43-cluster','.ctxmenu, .win.focused'); await esc();
console.log(errs.length?'ERRORS '+errs.slice(0,6).join(' | '):'no console errors');
await browser.close();
