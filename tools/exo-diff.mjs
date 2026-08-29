/* Diff our footprint against Exocharts' own, bar by bar and cell by cell, on the SAME prints.
 *
 *   node tools/exo-diff.mjs 2026-08-22 15 20
 *
 * Left column is what Exocharts' raw day file says; right is what we store. Anything that is not
 * zero here is a difference a user can see on the screen.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readExoDay } from './exo-read.mjs';

const DAY = process.argv[2] ?? '2026-08-22';
const TF = Number(process.argv[3] ?? 15) * 60_000;
const TICK = Number(process.argv[4] ?? 20);
const SYMBOL = process.env.SYMBOL || 'BTCUSD';
const OURVEN = process.env.OURVEN || 'bybit';
const EXOSYM = process.env.EXOSYM || SYMBOL;
const EXOVEN = process.env.EXOVEN || 'bybit';

const exoPath = join('C:/Exocharts/dao/raw', EXOVEN, EXOSYM, DAY.replace(/-/g, '') + '.exo');
const { trades } = readExoDay(exoPath);

function ladderFromTrades(ts) {
  const bars = new Map();
  for (const t of ts) {
    const k = Math.floor(t.ts / TF) * TF;
    let b = bars.get(k);
    if (!b) { b = { cells: new Map(), bid: 0, ask: 0, n: 0 }; bars.set(k, b); }
    const lvl = Math.floor(t.price / TICK) * TICK;
    let c = b.cells.get(lvl);
    if (!c) { c = { price: lvl, bidVol: 0, askVol: 0 }; b.cells.set(lvl, c); }
    if (t.side === 'sell') { c.bidVol += t.size; b.bid += t.size; } else { c.askVol += t.size; b.ask += t.size; }
    b.n++;
  }
  return bars;
}

function ladderFromOurs() {
  const p = join('data', 'bars', OURVEN, SYMBOL, 't1_1m', `${DAY}.ndjson`);
  if (!existsSync(p)) throw new Error(`no local base grid for ${DAY}`);
  const bars = new Map();
  for (const l of readFileSync(p, 'utf8').split('\n')) {
    if (!l) continue;
    const m = JSON.parse(l);
    const k = Math.floor(m.timeStart / TF) * TF;
    let b = bars.get(k);
    if (!b) { b = { cells: new Map(), bid: 0, ask: 0, n: 0, candle: 0 }; bars.set(k, b); }
    if (m.src === 'candle') b.candle++;
    for (const c of m.cells ?? []) {
      const lvl = Math.floor(c.price / TICK) * TICK;
      let cc = b.cells.get(lvl);
      if (!cc) { cc = { price: lvl, bidVol: 0, askVol: 0 }; b.cells.set(lvl, cc); }
      cc.bidVol += c.bidVol; cc.askVol += c.askVol;
      b.bid += c.bidVol; b.ask += c.askVol;
    }
    b.n += m.trades ?? 0;
  }
  return bars;
}

const exo = ladderFromTrades(trades);
const ours = ladderFromOurs();
const keys = [...new Set([...exo.keys(), ...ours.keys()])].sort((a, b) => a - b);

let worst = [];
for (const k of keys) {
  const e = exo.get(k), o = ours.get(k);
  const eTot = e ? e.bid + e.ask : 0, oTot = o ? o.bid + o.ask : 0;
  const lvls = new Set([...(e ? e.cells.keys() : []), ...(o ? o.cells.keys() : [])]);
  let cellDiff = 0, cellsOff = 0;
  for (const lv of lvls) {
    const ec = e?.cells.get(lv) ?? { bidVol: 0, askVol: 0 };
    const oc = o?.cells.get(lv) ?? { bidVol: 0, askVol: 0 };
    const d = Math.abs(ec.bidVol - oc.bidVol) + Math.abs(ec.askVol - oc.askVol);
    if (d > 0) { cellDiff += d; cellsOff++; }
  }
  const pct = eTot ? (100 * (oTot - eTot)) / eTot : 0;
  worst.push({ k, eTot, oTot, pct, lvls: lvls.size, cellsOff, cellDiff, candle: o?.candle ?? 0 });
}

const hhmm = (t) => new Date(t).toISOString().slice(11, 16);
console.log(`${DAY}  ${TF / 60_000}m / $${TICK}   exo=${exoPath}`);
console.log('time   exoVol        ourVol        diff%   levels cellsOff  cellDiff   candleMin');
for (const w of worst) {
  console.log(
    `${hhmm(w.k)}  ${Math.round(w.eTot).toString().padStart(11)}  ${Math.round(w.oTot).toString().padStart(11)}  ` +
    `${w.pct.toFixed(2).padStart(7)}  ${String(w.lvls).padStart(5)}  ${String(w.cellsOff).padStart(6)}  ` +
    `${Math.round(w.cellDiff).toString().padStart(9)}  ${w.candle ? w.candle + 'm' : ''}`);
}
const eAll = worst.reduce((a, w) => a + w.eTot, 0);
const oAll = worst.reduce((a, w) => a + w.oTot, 0);
console.log(`\nday total   exo ${Math.round(eAll).toLocaleString()}   ours ${Math.round(oAll).toLocaleString()}   ` +
  `${(100 * (oAll - eAll) / eAll).toFixed(2)}%`);
