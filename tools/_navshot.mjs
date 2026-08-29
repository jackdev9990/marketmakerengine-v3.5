/* The corner navigation cluster, at the size it actually renders. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const BASE = process.env.LCBASE || `http://localhost:${process.env.LCPORT || 8080}`;
mkdirSync('_nav',{recursive:true});
const b = await chromium.launch({executablePath:findChromium()});
const p = await b.newPage({viewport:{width:1680,height:1000},deviceScaleFactor:Number(process.env.DSF||3)});
await p.goto(`${BASE}/chart.html`,{waitUntil:'domcontentloaded'});
await p.waitForSelector('body.chart-ready',{timeout:60000});
await p.waitForTimeout(2500);
const nav = await p.locator('#navStrip').boundingBox();
console.log('cluster box', nav && {w:Math.round(nav.width),h:Math.round(nav.height)});
const cv = await p.locator('#chart').boundingBox();
await p.screenshot({path:'_nav/corner.png',clip:{x:Math.max(0,cv.x+cv.width-460),y:cv.y+cv.height-70,width:520,height:70}});
await b.close();
