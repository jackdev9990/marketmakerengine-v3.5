/* WHAT COLOUR IS A MARKET PROFILE, measured off the reference rather than chosen.
 *
 *   node tools/_palcmp.mjs <png> [x y w h]
 *
 * Decodes a screenshot in chromium and prints the colours that actually cover the region, most
 * ground first. "It feels like AI" is usually a palette nobody can point at; a histogram can be
 * pointed at.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const file = resolve(process.argv[2]);
const box = process.argv.slice(3, 7).map(Number);
if (process.argv[7]) box.push(process.argv[7]);
const b = await chromium.launch({ executablePath: findChromium() });
const p = await b.newPage();
const data = 'data:image/png;base64,' + readFileSync(file).toString('base64');
const out = await p.evaluate(async ([src, box]) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const [x, y, w, h] = box.length >= 4 ? box.slice(0, 4).map(Number) : [0, 0, img.width, img.height];
  const d = g.getImageData(x, y, w, h).data;
  /* Quantised to sixteen levels per channel and background dropped. A screenshot of a dark chart
     is nine tenths near-black noise, and unbucketed that noise takes every slot in the table
     while the marks - which is the question - fall off the bottom. */
  const hist = new Map();
  const q = (v) => Math.min(255, Math.round(v / 16) * 16);
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    if (lum < 40) continue;
    const k = `${q(d[i])},${q(d[i + 1])},${q(d[i + 2])}`;
    hist.set(k, (hist.get(k) || 0) + 1);
  }
  const total = d.length / 4;
  /* WHERE the top colour actually is, because a histogram entry with no address is a fact you
     cannot act on: the bounding box and a couple of sample points name the element. */
  const want = box.length === 5 ? box[4] : null;
  let hit = null;
  if (want) {
    let x0 = 1e9; let y0 = 1e9; let x1 = -1; let y1 = -1; let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const k = `${q(d[i])},${q(d[i + 1])},${q(d[i + 2])}`;
      if (k !== want) continue;
      const px = (i / 4) % w; const py = Math.floor((i / 4) / w);
      if (px < x0) x0 = px; if (px > x1) x1 = px;
      if (py < y0) y0 = py; if (py > y1) y1 = py;
      n++;
    }
    hit = n ? `${n}px  x ${x + x0}..${x + x1}  y ${y + y0}..${y + y1}` : 'not found';
  }
  return { hit, size: `${img.width}x${img.height}`, total,
    top: [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)
      .map(([k, n]) => {
        const [r, gg, bb] = k.split(',').map(Number);
        const hex = '#' + [r, gg, bb].map((v) => v.toString(16).padStart(2, '0')).join('');
        const mx = Math.max(r, gg, bb), mn = Math.min(r, gg, bb);
        const sat = mx ? Math.round(((mx - mn) / mx) * 100) : 0;
        return `${hex}  ${String(Math.round((n / total) * 1000) / 10).padStart(5)}%  sat ${String(sat).padStart(3)}%`;
      }) };
}, [data, box]);
console.log(file.split(/[\/]/).pop(), out.size, `${out.total} px`);
console.log(out.top.join('\n'));
if (out.hit) console.log('where:', out.hit);
await b.close();
