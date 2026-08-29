/* Which 15m/$20 bar is in the Exocharts screenshot, and in what unit is it drawn?
 *
 * Reads Exocharts' own raw tape, builds the ladder three ways - USD contracts as stored, coin
 * converted per print, coin converted at the row's own price - formats each to three significant
 * figures the way the screenshot does, and ranks bars by how many of the numbers read off the
 * screenshot they contain. The unit that produces a match IS the unit the tool draws in.
 */
import { readExoDay } from './exo-read.mjs';

const WANT = (process.argv[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const DAYS = (process.argv[3] ?? '20260820,20260821,20260822,20260823').split(',');
const TF = Number(process.env.TF || 15) * 60_000;
const TICK = Number(process.env.TICK || 20);
const SYM = process.env.SYM || 'BTCUSD';
const VEN = process.env.VEN || 'bybit';

/* Three significant figures, which is what the reference tool prints. */
const sig3 = (v) => {
  if (!v) return '0';
  const s = Number(v.toPrecision(3));
  return String(s);
};

for (const day of DAYS) {
  let trades;
  try { trades = readExoDay(`C:/Exocharts/dao/raw/${VEN}/${SYM}/${day}.exo`).trades; }
  catch (e) { console.log(`${day}: ${e.message}`); continue; }
  for (const unit of ['usd', 'coin-print', 'coin-row']) {
    const bars = new Map();
    for (const t of trades) {
      const k = Math.floor(t.ts / TF) * TF;
      let b = bars.get(k);
      if (!b) { b = new Map(); bars.set(k, b); }
      const lvl = Math.floor(t.price / TICK) * TICK;
      let c = b.get(lvl);
      if (!c) { c = { price: lvl, bidVol: 0, askVol: 0 }; b.set(lvl, c); }
      const sz = unit === 'coin-print' ? t.size / t.price : t.size;
      if (t.side === 'sell') c.bidVol += sz; else c.askVol += sz;
    }
    const scored = [];
    for (const [ts, cells] of bars) {
      const seen = new Set();
      for (const c of cells.values()) {
        const f = unit === 'coin-row' ? 1 / (c.price + TICK / 2) : 1;
        seen.add(sig3(c.bidVol * f)); seen.add(sig3(c.askVol * f));
      }
      const hit = WANT.filter((w) => seen.has(w));
      scored.push({ ts, n: hit.length, hit });
    }
    scored.sort((a, b) => b.n - a.n);
    const top = scored[0];
    if (top && top.n >= 3) {
      console.log(`${day} ${unit.padEnd(10)} best ${new Date(top.ts).toISOString().slice(11, 16)}Z ` +
        `${top.n}/${WANT.length}  ${top.hit.join(' ')}`);
      for (const s of scored.slice(1, 3)) {
        console.log(`    also ${new Date(s.ts).toISOString().slice(11, 16)}Z ${s.n}/${WANT.length} ${s.hit.join(' ')}`);
      }
    } else {
      console.log(`${day} ${unit.padEnd(10)} best ${top ? top.n : 0}/${WANT.length}`);
    }
  }
}
