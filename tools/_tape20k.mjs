/* 20k: paintTape reads the normalized {asks, bids}. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const P = dir + '../web/lib/trade-view.js';
let t = readFileSync(P, 'utf8').replace(/\r\n/g, '\n');
const once = (s, tag) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`${tag} x${n}: ${s.slice(0, 70)}`); };

const A = `    const b = st.book;
    if (!b || !b.levels || !b.levels.bids || !b.levels.bids.length) {`;
once(A, 'tape');
t = t.replace(A, `    const b = st.book;
    if (!b || !b.bids || !b.bids.length || !b.asks || !b.asks.length) {`);
const B = `    const mid = (Number(b.levels.asks[0].px) + Number(b.levels.bids[0].px)) / 2;
    for (const r of b.levels.asks.slice(0, 9).reverse()) addBookRow(grid, r, 'is-ask', mid);
    grid.appendChild(el('div', 'hdtv-book-mid', fmtPx(mid)));
    for (const r of b.levels.bids.slice(0, 9)) addBookRow(grid, r, 'is-bid', mid);`;
once(B, 'rows');
t = t.replace(B, `    const mid = (Number(b.asks[0].px) + Number(b.bids[0].px)) / 2;
    for (const r of b.asks.slice(0, 9).reverse()) addBookRow(grid, r, 'is-ask', mid);
    grid.appendChild(el('div', 'hdtv-book-mid', fmtPx(mid)));
    for (const r of b.bids.slice(0, 9)) addBookRow(grid, r, 'is-bid', mid);`);
writeFileSync(P, t);
console.log('paintTape reads the normalized book');
