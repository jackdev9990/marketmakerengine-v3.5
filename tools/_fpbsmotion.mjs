/* Does the FPBS strip EASE, and does it stop? Two failures with one shape: no motion at all, and
   motion that never lands and pins a core at 60fps forever. */
import { applyPalette } from '../web/lib/draw.js';
import { drawFpbs, fpbsMoving } from '../web/lib/panes.js';
applyPalette({});
const rec = () => { const c = { globalAlpha:1, fillStyle:'', strokeStyle:'', lineWidth:1, font:'',
  textAlign:'left', textBaseline:'alphabetic', out:[],
  fillText:(t)=>c.out.push(String(t)), fillRect:()=>{}, strokeRect:()=>{}, beginPath:()=>{},
  moveTo:()=>{}, lineTo:()=>{}, stroke:()=>{}, fill:()=>{}, closePath:()=>{}, save:()=>{},
  restore:()=>{}, rect:()=>{}, clip:()=>{}, setLineDash:()=>{}, measureText:(t)=>({width:String(t).length*5.4}),
  arc:()=>{} }; return c; };
const mkBar = (ts, vol, delta) => ({ timeStart: ts, timeEnd: ts+60000, open:100, high:101, low:99,
  close:100, cells:[], totalBid:(vol-delta)/2, totalAsk:(vol+delta)/2, delta, volume:vol,
  trades:50, poc:100, cvdClose: delta });
const rows = [{ type:'Volume', on:true }, { type:'Delta', on:true }];
const geom = { plotW: 1200, barX:(i)=>40+i*40, barW: 38 };
const pane = { y: 0, h: 60 };
const cfg = { rowSpec: rows, colorGradeSteps:20, colorGradeStopPct:90, minTextWidth:5, zone:'UTC',
  session:'Default UTC', textAlign:'Right' };
const bars = [];
for (let i=0;i<20;i++) bars.push(mkBar(i*60000, 100000 + i*1000, (i%3-1)*20000));
// settle
for (let i=0;i<40;i++) drawFpbs(rec(), pane, bars, geom, cfg);
const settled = fpbsMoving();
// the forming bar jumps
bars[bars.length-1] = mkBar(19*60000, 900000, 400000);
const seen = [];
let frames = 0;
const t0 = performance.now();
for (; frames < 5000; frames++) {
  const ctx = rec();
  drawFpbs(ctx, pane, bars, geom, cfg);
  // the cell figures, not the row legends: legends are drawn once per row and never change
  seen.push(ctx.out.filter((t) => /^-?[\d.]+[kMB]?$/.test(t)).join('|'));
  if (!fpbsMoving()) break;
}
console.log('settled before the jump:', settled ? 'NO - still moving' : 'yes');
const ms = performance.now() - t0;
console.log('travel time           :', ms.toFixed(0) + 'ms of eased motion', frames + 1 >= 5000 ? '<-- NEVER LANDS' : `(${frames + 1} frames)`);
console.log('distinct values drawn :', new Set(seen).size, new Set(seen).size > 3 ? '(eased)' : '(JUMPED)');
console.log('first frame           :', (seen[0]||'').slice(0, 70));
console.log('last frame            :', (seen[seen.length-1]||'').slice(0, 70));
// a NEW bar must not travel up from the old one
bars.push(mkBar(20*60000, 120000, 10000));
const c2 = rec(); drawFpbs(c2, pane, bars, geom, cfg);
console.log('a new bar starts at its own value:', fpbsMoving() ? 'NO - it eased' : 'yes');
