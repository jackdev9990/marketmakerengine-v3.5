/* "Theirs shows +373k at the POC, ours shows -215k" - find the bar, and say which number is which.
 *
 *   node tools/_pocscan.mjs 2026-08-24 373000 -215000
 *
 * Builds one-minute ladders at every plausible tick, from OUR stored grid and from Exocharts' own
 * raw tape, and reports every cell in either that carries a number close to the two quoted. Two
 * questions are answered at once:
 *
 *   1. is there a cell whose VOLUME is the first number and whose DELTA is the second? That is one
 *      cell read through two different text modes, not a disagreement.
 *   2. is there a bar where our delta at a level and theirs at the SAME level differ by that much?
 *      That is a real difference and names the minute to look at.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readExoDay } from './exo-read.mjs';

const DAY = process.argv[2] ?? '2026-08-24';
const A = Math.abs(Number(process.argv[3] ?? 373_000));
const B = Math.abs(Number(process.argv[4] ?? 215_000));
const TOL = Number(process.env.TOL ?? 3_000);
const TICKS = (process.env.TICKS ?? '1,2,5,10,20,25,50,100').split(',').map(Number);
const SYMBOL = process.env.SYMBOL || 'BTCUSD';
const OURVEN = process.env.OURVEN || 'bybit';
const EXOVEN = process.env.EXOVEN || 'bybit';
const TF = 60_000;

const near = (v, want) => Math.abs(Math.abs(v) - want) <= TOL;
const hhmm = (t, off = 0) => new Date(t + off * 3_600_000).toISOString().slice(11, 16);

/* ---- ours: the stored $1 grid, folded to each tick ---- */
const rawOurs = [];
{
  const p = join('data', 'bars', OURVEN, SYMBOL, 't1_1m', `${DAY}.ndjson`);
  if (!existsSync(p)) throw new Error(`no local base grid for ${DAY}`);
  for (const l of readFileSync(p, 'utf8').split('\n')) {
    if (l) rawOurs.push(JSON.parse(l));
  }
}

/* ---- theirs: the raw tape Exocharts renders from ---- */
let exoTrades = [];
for (const f of [DAY.replace(/-/g, '') + '.exo', '_latest.exo']) {
  const p = join('C:/Exocharts/dao/raw', EXOVEN, SYMBOL, f);
  if (!existsSync(p)) continue;
  const { trades } = readExoDay(p);
  for (const t of trades) exoTrades.push(t);
}
const dayStart = Date.parse(DAY + 'T00:00:00Z');
exoTrades = exoTrades.filter((t) => t.ts >= dayStart && t.ts < dayStart + 86_400_000);
console.log(`ours ${rawOurs.length} one-minute bars, theirs ${exoTrades.length} prints, ${DAY}\n`);

function fold(tick) {
  const ours = new Map();
  for (const m of rawOurs) {
    const k = Math.floor(m.timeStart / TF) * TF;
    let b = ours.get(k);
    if (!b) { b = new Map(); ours.set(k, b); }
    for (const c of m.cells ?? []) {
      const lvl = Math.floor(c.price / tick) * tick;
      const cc = b.get(lvl) ?? { bidVol: 0, askVol: 0 };
      cc.bidVol += c.bidVol; cc.askVol += c.askVol;
      b.set(lvl, cc);
    }
  }
  const theirs = new Map();
  for (const t of exoTrades) {
    const k = Math.floor(t.ts / TF) * TF;
    let b = theirs.get(k);
    if (!b) { b = new Map(); theirs.set(k, b); }
    const lvl = Math.floor(t.price / tick) * tick;
    const cc = b.get(lvl) ?? { bidVol: 0, askVol: 0 };
    if (t.side === 'sell') cc.bidVol += t.size; else cc.askVol += t.size;
    b.set(lvl, cc);
  }
  return { ours, theirs };
}

const pocOf = (cells) => {
  let best = null;
  for (const [lvl, c] of cells) {
    const v = c.bidVol + c.askVol;
    if (!best || v > best.vol) best = { lvl, vol: v, delta: c.askVol - c.bidVol, ...c };
  }
  return best;
};

for (const tick of TICKS) {
  const { ours, theirs } = fold(tick);

  /* 1. one cell, two readings */
  const both = [];
  for (const [k, cells] of ours) {
    for (const [lvl, c] of cells) {
      const vol = c.bidVol + c.askVol;
      const delta = c.askVol - c.bidVol;
      const hitVol = near(vol, A) && near(delta, B);
      /* The other reading, and the one a Delta Ladder prints: TWO numbers per row, one per side.
         A row whose bid is the first number and whose delta is the second is the same cell seen
         through a two-column mode and a signed one - not a disagreement. */
      const hitSide = (near(c.bidVol, A) || near(c.askVol, A)) && near(delta, B);
      if (hitVol || hitSide) {
        both.push({ k, lvl, vol, delta, bid: c.bidVol, ask: c.askVol, how: hitVol ? 'volume' : 'one side',
          poc: pocOf(cells).lvl === lvl });
      }
    }
  }
  for (const hit of both) {
    console.log(`$${tick}  ONE CELL, TWO READINGS  ${hhmm(hit.k)}Z (${hhmm(hit.k, 2)} his clock) @${hit.lvl}`
      + `  [${hit.how}]  bid ${Math.round(hit.bid)}  ask ${Math.round(hit.ask)}`
      + `  volume ${Math.round(hit.vol)}  delta ${hit.delta > 0 ? '+' : ''}${Math.round(hit.delta)}`
      + `${hit.poc ? '   <- this level IS the bar POC' : ''}`);
  }

  /* 2. the same level, genuinely disagreeing */
  const off = [];
  for (const [k, cells] of ours) {
    const t = theirs.get(k);
    if (!t) continue;
    for (const [lvl, c] of cells) {
      const tc = t.get(lvl);
      if (!tc) continue;
      const od = c.askVol - c.bidVol;
      const td = tc.askVol - tc.bidVol;
      if (Math.abs(od - td) > TOL) off.push({ k, lvl, od, td, gap: Math.abs(od - td) });
    }
  }
  off.sort((a, b2) => b2.gap - a.gap);
  const pocDelta = [];
  for (const [k, cells] of ours) {
    const t = theirs.get(k);
    if (!t) continue;
    const op = pocOf(cells);
    const tp = pocOf(t);
    if (!op || !tp) continue;
    if (op.lvl !== tp.lvl || Math.abs(op.delta - tp.delta) > TOL) {
      pocDelta.push({ k, ours: op, theirs: tp });
    }
  }
  console.log(`$${tick}  cells whose delta differs from theirs by >${TOL}: ${off.length}`
    + `${off.length ? `  worst ${hhmm(off[0].k)}Z @${off[0].lvl} ours ${Math.round(off[0].od)} theirs ${Math.round(off[0].td)}` : ''}`);
  console.log(`$${tick}  bars where the POC level or its delta differs: ${pocDelta.length} of ${ours.size}`
    + `${pocDelta.length ? `  first ${hhmm(pocDelta[0].k)}Z ours @${pocDelta[0].ours.lvl} ${Math.round(pocDelta[0].ours.delta)} theirs @${pocDelta[0].theirs.lvl} ${Math.round(pocDelta[0].theirs.delta)}` : ''}`);

  /* 3. does any bar's POC carry either number? */
  for (const [k, cells] of ours) {
    const op = pocOf(cells);
    if (!op) continue;
    if (near(op.delta, A) || near(op.delta, B) || near(op.vol, A) || near(op.vol, B)) {
      const t = theirs.get(k);
      const tp = t ? pocOf(t) : null;
      console.log(`$${tick}  POC HIT  ${hhmm(k)}Z (${hhmm(k, 2)} his clock) ours @${op.lvl}`
        + ` vol ${Math.round(op.vol)} delta ${op.delta > 0 ? '+' : ''}${Math.round(op.delta)}`
        + (tp ? `  |  theirs @${tp.lvl} vol ${Math.round(tp.vol)} delta ${tp.delta > 0 ? '+' : ''}${Math.round(tp.delta)}` : ''));
    }
  }
  console.log('');
}
