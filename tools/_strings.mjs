/* WHAT the cells actually print, at a range of bar widths. "It shows plus five - it doesn't show
   the whole number." */
import { applyPalette, drawClusterText, shadeBasis } from '../web/lib/draw.js';
applyPalette({});
const rec = () => { const c = { globalAlpha:1, fillStyle:'', font:'', textAlign:'left', textBaseline:'alphabetic',
  out: [], fillText:(t)=>c.out.push(t), fillRect:()=>{}, strokeRect:()=>{}, beginPath:()=>{}, moveTo:()=>{},
  lineTo:()=>{}, stroke:()=>{}, fill:()=>{}, closePath:()=>{}, save:()=>{}, restore:()=>{}, rect:()=>{},
  clip:()=>{}, setLineDash:()=>{}, measureText:(t)=>({width:t.length*6}), arc:()=>{} }; return c; };
const cells = [];
const vals = [5340, 5090, 4970, 53400, 121000, 987, 1240000, 76, 8900, 340, 62000, 4100];
for (let i=0;i<vals.length;i++) {
  const askVol = vals[i], bidVol = Math.round(vals[i] * 0.4);
  cells.push({ price: 100-i, bidVol, askVol, delta: askVol-bidVol, trades: 5+i });
}
const BAR = { timeStart:0, open:96, high:100, low:89, close:92, cells,
  totalBid: cells.reduce((a,c)=>a+c.bidVol,0), totalAsk: cells.reduce((a,c)=>a+c.askVol,0), trades:120, poc:96, cvdClose:0 };
BAR.volume = BAR.totalBid + BAR.totalAsk; BAR.delta = BAR.totalAsk - BAR.totalBid;
const base = { font:'Mono', clusterMaxFontSize:11, clusterMinFontSize:5, minClusterHeightForText:7,
  tintSteps:20, tintStop:80, autoLowColor:true, colorHighPos:'#22c55e', colorHighNeg:'#ef4444',
  volumeColor:'#3f74ee', calcMode:'Volume based', barWidthMode:'Current rotation', barWidthSensitivity:3,
  showVa:false, hideZeroCells:true, clusterMode:'Delta Cluster', textMode:'Delta',
  overrideTextColor:true, clusterTextColor:'#ffffff', noCenterGutter:true };
const H = 14;
for (const w of [60, 40, 28, 20, 16, 14]) {
  const ctx = rec();
  drawClusterText(ctx, BAR, { x:40, w, cellH:H, tick:1, clipTop:0, clipBottom:cells.length*H+40, dpr:2,
    crisp:true, yOf:(p)=>(100-p)*H+10 }, base, null, shadeBasis([BAR],'Adaptive',0,50)(BAR));
  console.log(`${String(w).padStart(3)}px  ${ctx.out.length ? ctx.out.join(' ') : '(nothing)'}`);
}
