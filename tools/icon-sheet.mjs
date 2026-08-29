/* Contact sheet of the whole icon set, at the sizes the app actually draws it.
 *
 *   node tools/icon-sheet.mjs out.html [name,name,...]
 *
 * With no name list it draws the whole set; with one it draws just those, which is how you review
 * one menu's worth of tools against each other.
 *
 * An icon set cannot be reviewed one glyph at a time - the failures are all comparative. Two tools
 * that look fine alone are the same picture side by side, and a stroke that reads at 64px is a
 * smudge at 13. So the sheet shows every name at 64 (the drawing), then at 21 / 16 / 13 (the rail,
 * the menus, the small buttons), on the app's own panel colour.
 *
 * Pair it with tools/_shotfile-style headless capture, or just open the file.
 */
import { ICONS, FRAME, INSTRUMENT_STROKE } from '../web/lib/icons.js';
import { writeFileSync } from 'node:fs';

const SIZES = [21, 16, 13];

function svg(name, parts, size) {
  /* the icon's own box: Material's 960 with a negative origin, or our 24. */
  const stroke = size >= 16 ? INSTRUMENT_STROKE : INSTRUMENT_STROKE * 1.33;
  let s = `<svg viewBox="${FRAME[name] ?? '0 0 24 24'}" width="${size}" height="${size}" fill="none" `
        + `stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">`;
  for (const p of parts) {
    const f = typeof p === 'object' && p !== null && p.f ? ' fill="currentColor" stroke="none"' : '';
    if (typeof p === 'string') s += `<path d="${p}"/>`;
    else if (p.d) s += `<path d="${p.d}"${f}/>`;
    else if (p.c) s += `<circle cx="${p.c[0]}" cy="${p.c[1]}" r="${p.c[2]}"${f}/>`;
    else s += `<rect x="${p.r[0]}" y="${p.r[1]}" width="${p.r[2]}" height="${p.r[3]}" rx="${p.r[4] ?? 0}"${f}/>`;
  }
  return `${s}</svg>`;
}

const only = process.argv[3] ? new Set(process.argv[3].split(',')) : null;
const names = Object.keys(ICONS).filter((n) => !only || only.has(n));
const cols = only ? Math.min(8, names.length) : 10;
const cells = names.map((n) => {
  const p = ICONS[n];
  const small = SIZES.map((s) => svg(n, p, s)).join('');
  return `<div class="cell"><div class="big">${svg(n, p, only ? 80 : 64)}</div>`
       + `<div class="row">${small}</div><div class="nm">${n}</div></div>`;
}).join('');

writeFileSync(process.argv[2] ?? 'icon-sheet.html', `<meta charset="utf-8"><title>Icon set</title><style>
body{background:#0d0f11;color:#c9ced6;font:11px/1.3 -apple-system,Segoe UI,sans-serif;margin:0;padding:16px}
.grid{display:grid;grid-template-columns:repeat(${cols},1fr);gap:9px}
.cell{background:#15181c;border:1px solid #232830;border-radius:4px;padding:7px 3px;text-align:center}
.big{height:${only ? 88 : 68}px;display:flex;align-items:center;justify-content:center;color:#e6eaf0}
.row{display:flex;align-items:flex-end;justify-content:center;gap:9px;height:24px;color:#9aa3ad;margin-top:3px}
.nm{margin-top:6px;color:#6b737d;font-size:9.5px;word-break:break-all}
</style><div class="grid">${cells}</div>`);
console.log(`${names.length} icons -> ${process.argv[2] ?? 'icon-sheet.html'}`);
