/* Scratch: measure the phone chart's geometry from inside the page. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');for(const d of readdirSync(root).filter(x=>/^chromium-\d+$/.test(x)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]))){for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}}throw new Error('no chromium');}
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport:{width:390,height:844}, deviceScaleFactor:2, isMobile:true, hasTouch:true, userAgent: devices['iPhone 13'].userAgent });
const p = await ctx.newPage();
await p.goto(process.argv[2] || 'http://localhost:8099/', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(5000);
const g = await p.evaluate(() => {
  const cv = document.querySelector('canvas');
  const r = cv.getBoundingClientRect();
  const bars = [...document.querySelectorAll('*')].length;
  return {
    canvas: { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) },
    inner: { w: innerWidth, h: innerHeight },
    header: Math.round(document.querySelector('header.bar')?.getBoundingClientRect().height || 0),
    tabstrip: Math.round(document.querySelector('.tabstrip')?.getBoundingClientRect().height || 0),
    mobilebar: Math.round(document.querySelector('.mobilebar')?.getBoundingClientRect().height || 0),
    vp: window.__vpTrace || null,
    nodes: bars,
    phone: document.documentElement.hasAttribute('data-mobile'),
    plot: window.__S?.plot || null,
    count: window.__S?.vp?.count ?? null,

  };
});
console.log(JSON.stringify(g, null, 1));
await b.close();
