/* Compute the exact FPBS ramp band colours the new recipe produces, composited at cell alpha
   0.85 over bg #141414, so the prod probe can use +-3 buckets. Run: node tools/_ramp50b.mjs */
import { rampColor } from '../web/lib/draw.js';

const deep = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16);
  const d = (c) => Math.round(c * (1 - amt));
  return `rgb(${d((n >> 16) & 255)}, ${d((n >> 8) & 255)}, ${d(n & 255)})`;
};
const comp = (rgb, a = 0.85, bg = 20) => {
  const [r, g, b] = rgb.match(/\d+/g).map(Number);
  return [r, g, b].map((c) => Math.round(a * c + (1 - a) * bg));
};
const rows = { vol: '#7d9bf0', up: '#7ed3a0', down: '#eb9a94' };
for (const [k, hex] of Object.entries(rows)) {
  const hi = deep(hex, 0.6);
  const bands = [];
  for (let i = 0; i < 20; i++) {
    /* stopPct is a PERCENT (90), and fpbsHeat applies it inside rampColor - pass t directly */
    bands.push(comp(rampColor(i / 19, 20, 90, { colorHighPos: hi, colorHighNeg: hi, autoLowColor: false, colorLow: '#ffffff' }, 1)));
  }
  console.log(k, 'high=', hi);
  console.log(bands.map((c) => c.join(',')).join(' '));
}
/* and the OLD quiet ends for contrast (row colour at band 0, old recipe colorLow: high) */
for (const [k, hex] of Object.entries(rows)) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(0.85 * v + 3));
  console.log('OLD-band0', k, c.join(','));
}