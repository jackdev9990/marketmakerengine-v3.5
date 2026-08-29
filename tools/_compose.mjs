/* Stack the before and after shot of each cluster mode into one sheet. */
import { createCanvas, loadImage } from 'canvas';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MODES = process.argv[4]
  ? process.argv[4].split(',')
  : ['volume-cluster', 'delta-cluster', 'bid-ask-profile', 'volume-profile', 'delta-profile', 'delta-ladder'];
const A = process.argv[2];
const B = process.argv[3];
const OUT = process.argv[5] ?? 'compare.png';

const W = 1500;
const PAD = 26;
const HEAD = 46;

const rows = [];
for (const m of MODES) {
  const before = await loadImage(join(A, `${m}-zoom.png`));
  const after = await loadImage(join(B, `${m}-zoom.png`));
  rows.push({ m, before, after });
}
const cellW = (W - PAD * 3) / 2;
const cellH = Math.round(cellW * (rows[0].before.height / rows[0].before.width));
const H = PAD + rows.length * (HEAD + cellH + PAD);

const c = createCanvas(W, H);
const ctx = c.getContext('2d');
ctx.fillStyle = '#0d1017';
ctx.fillRect(0, 0, W, H);

let y = PAD;
for (const r of rows) {
  ctx.fillStyle = '#e6e9ef';
  ctx.font = 'bold 19px Segoe UI, sans-serif';
  ctx.fillText(r.m.replace(/-/g, ' ').toUpperCase(), PAD, y + 20);
  ctx.font = '15px Segoe UI, sans-serif';
  ctx.fillStyle = '#ef5350';
  ctx.fillText('before', PAD, y + 40);
  ctx.fillStyle = '#26a69a';
  ctx.fillText('after', PAD * 2 + cellW, y + 40);
  ctx.drawImage(r.before, PAD, y + HEAD, cellW, cellH);
  ctx.drawImage(r.after, PAD * 2 + cellW, y + HEAD, cellW, cellH);
  ctx.strokeStyle = '#2a2e39';
  ctx.lineWidth = 1;
  ctx.strokeRect(PAD + 0.5, y + HEAD + 0.5, cellW - 1, cellH - 1);
  ctx.strokeRect(PAD * 2 + cellW + 0.5, y + HEAD + 0.5, cellW - 1, cellH - 1);
  y += HEAD + cellH + PAD;
}
writeFileSync(OUT, c.toBuffer('image/png'));
console.log(`${OUT}  ${W}x${H}`);
