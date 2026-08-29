/* WHAT THE PHONE ACTUALLY SPENDS ITS SCREEN ON.
 *
 * "It looks bulky" is a budget: how many of the 844 points a phone has go to chrome before the
 * chart gets one, and how much of the 390 across go to the price scale and to labels parked on
 * the plot. Printed as a table so a change can be argued with.
 *
 *   node tools/_mobmeasure.mjs [surface]
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ ...devices['iPhone 13'], isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(14000);
const out = await p.evaluate(() => {
  const f = document.querySelector('iframe[src*="chart.html"]');
  const d = f ? f.contentDocument : document;
  const box = (sel) => {
    const n = d.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top) };
  };
  const win = { w: innerWidth, h: innerHeight, dpr: devicePixelRatio };
  const rows = {};
  for (const sel of ['.tabstrip', '.mtabs', 'header.bar', '.stage', 'main', '#chart', '.mobilebar', '.statusbar']) {
    rows[sel] = box(sel);
  }
  const cv = d.getElementById('chart');
  const axis = d.defaultView.__colEdges ? d.defaultView.__colEdges : null;
  return { win, rows, axis, canvas: cv ? { w: cv.clientWidth, h: cv.clientHeight } : null };
});
console.log(JSON.stringify(out, null, 1));
await b.close();
