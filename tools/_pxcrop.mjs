/* One surface, close up. OUT, SELECTOR, NAME, [OPENER-SELECTOR] */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT=process.argv[2], SEL=process.argv[3], NAME=process.argv[4], OPEN=process.argv[5];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const page=await b.newPage({viewport:{width:1680,height:1050},deviceScaleFactor:3});
await page.goto('http://localhost:8080/chart.html?panel=p1',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(7000);
if (OPEN) { await page.click(OPEN); await page.waitForTimeout(1300); }
const c=await page.evaluate((s)=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return{x:Math.max(0,r.x),y:Math.max(0,r.y),width:Math.min(1680-Math.max(0,r.x),r.width),height:Math.min(1050-Math.max(0,r.y),r.height)};},SEL);
if(!c) console.log('MISS'); else { await page.screenshot({path:join(OUT,NAME+'.png'),clip:c}); console.log('ok', NAME); }
await b.close();
