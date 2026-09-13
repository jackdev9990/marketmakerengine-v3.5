/* 20k: HL's l2Book carries levels as a [asks, bids] PAIR, not the named object the old docs show. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const P = dir + '../web/lib/trade-view.js';
let t = readFileSync(P, 'utf8').replace(/\r\n/g, '\n');
const once = (s, tag) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`${tag} x${n}: ${s.slice(0, 70)}`); };

const A = `    if (m.channel === 'l2Book' && m.data && m.data.coin === st.coin) {
      st.book = m.data;
      if (st.tab === 'book') paintTape();`;
once(A, 'book');
t = t.replace(A, `    if (m.channel === 'l2Book' && m.data && m.data.coin === st.coin && Array.isArray(m.data.levels)) {
      /* levels arrives as [asks, bids] - whichever list opens above the other is the ask side. */
      const [l0, l1] = m.data.levels;
      const p0 = Number(l0[0]?.px) || 0, p1 = Number(l1[0]?.px) || 0;
      st.book = p0 > p1 ? { asks: l0, bids: l1 } : { asks: l1, bids: l0 };
      if (st.tab === 'book') paintTape();`);
writeFileSync(P, t);
console.log('book levels normalized');
