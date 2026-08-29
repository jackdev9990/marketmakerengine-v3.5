/* If every digit were WHITE, where would it stop being readable? */
import { PALETTE, applyPalette, rampColor, groundOf } from '../web/lib/draw.js';
applyPalette({});
const rl = (hex) => {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(hex) || [];
  const n = m.length ? [+m[1], +m[2], +m[3]] : [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
  const f = (c) => { c /= 255; return c <= 0.03928 ? c/12.92 : ((c+0.055)/1.055)**2.4; };
  return 0.2126*f(n[0]) + 0.7152*f(n[1]) + 0.0722*f(n[2]);
};
const contrast = (a, b) => { const [x,y] = [rl(a), rl(b)].sort((p,q)=>q-p); return (x+0.05)/(y+0.05); };
const cfg = { tintSteps: 20, tintStop: Number(process.argv[2] ?? 90), autoLowColor: true,
  colorHighPos: '#22c55e', colorHighNeg: '#ef4444' };
console.log(`tint stop ${cfg.tintStop}%   white=#ffffff   ink=${PALETTE.ink}`);
console.log('t      ground(buy)        white   ink      ground(sell)       white   ink');
let worstW = 99, worstI = 99;
for (let i = 0; i <= 10; i++) {
  const t = i / 10;
  const gp = rampColor(0.08 + 0.92 * t, cfg.tintSteps, cfg.tintStop, cfg, 1);
  const gn = rampColor(0.08 + 0.92 * t, cfg.tintSteps, cfg.tintStop, cfg, -1);
  const cw = [contrast('#ffffff', gp), contrast('#ffffff', gn)];
  const ci = [contrast(PALETTE.ink, gp), contrast(PALETTE.ink, gn)];
  worstW = Math.min(worstW, ...cw); worstI = Math.min(worstI, ...ci);
  console.log(`${t.toFixed(1)}   ${gp.padEnd(19)}${cw[0].toFixed(2).padStart(5)}  ${ci[0].toFixed(2).padStart(5)}    ${gn.padEnd(19)}${cw[1].toFixed(2).padStart(5)}  ${ci[1].toFixed(2).padStart(5)}`);
}
console.log(`\nworst white ${worstW.toFixed(2)}:1   worst chart ink ${worstI.toFixed(2)}:1   (3:1 is the gate)`);
