/* Does the chart get served the delta the tape says? The last untested link.
 *
 *   LCPORT=8085 node tools/_servedelta.mjs 2026-08-24 10
 *
 * verify:exo proves our STORED cells equal Exocharts' own raw tape. verify:cells proves the store
 * equals the journal. Neither asks what the SERVER hands the browser - and between the store and
 * the screen sits a fold from the $1 base grid to whatever tick the tab is on, which is its own
 * arithmetic and its own chance to be wrong.
 *
 * So: fetch the bars the chart itself would fetch, rebuild the same ladder straight from
 * Exocharts' tape, and compare the POC level and its delta bar by bar. A disagreement here is on
 * the screen; agreement means a mismatch the owner is reading is not in this path.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readExoDay } from './exo-read.mjs';

const DAY = process.argv[2] ?? '2026-08-24';
const TICK = Number(process.argv[3] ?? 10);
const TF = 60_000;
const SYMBOL = process.env.SYMBOL || 'BTCUSD';
const VENUE = process.env.OURVEN || 'bybit';
const PORT = process.env.LCPORT || 8080;

const q = new URLSearchParams({ symbol: SYMBOL, venue: VENUE, tick: String(TICK), tf: '1', from: DAY, to: DAY });
const res = await fetch(`http://127.0.0.1:${PORT}/api/bars?${q}`);
if (!res.ok) throw new Error(`/api/bars ${res.status}`);
const served = await res.json();
const bars = served.bars ?? served;
console.log(`served ${bars.length} one-minute bars at $${TICK}`);

let exoTrades = [];
for (const f of [DAY.replace(/-/g, '') + '.exo', '_latest.exo']) {
  const p = join('C:/Exocharts/dao/raw', 'bybit', SYMBOL, f);
  if (!existsSync(p)) continue;
  for (const t of readExoDay(p).trades) exoTrades.push(t);
}
const day0 = Date.parse(DAY + 'T00:00:00Z');
exoTrades = exoTrades.filter((t) => t.ts >= day0 && t.ts < day0 + 86_400_000);

const theirs = new Map();
for (const t of exoTrades) {
  const k = Math.floor(t.ts / TF) * TF;
  let b = theirs.get(k);
  if (!b) { b = new Map(); theirs.set(k, b); }
  const lvl = Math.floor(t.price / TICK) * TICK;
  const c = b.get(lvl) ?? { bidVol: 0, askVol: 0 };
  if (t.side === 'sell') c.bidVol += t.size; else c.askVol += t.size;
  b.set(lvl, c);
}

const pocOf = (entries) => {
  let best = null;
  for (const [lvl, c] of entries) {
    const v = c.bidVol + c.askVol;
    if (!best || v > best.vol) best = { lvl: Number(lvl), vol: v, delta: c.askVol - c.bidVol };
  }
  return best;
};
const hhmm = (t, off = 0) => new Date(t + off * 3_600_000).toISOString().slice(11, 16);

let checked = 0; let levelOff = 0; let deltaOff = 0; let worst = null;
for (const b of bars) {
  const t = theirs.get(b.timeStart);
  if (!t || !b.cells?.length) continue;
  const ours = pocOf(b.cells.map((c) => [c.price, c]));
  const them = pocOf(t);
  if (!ours || !them) continue;
  checked++;
  if (ours.lvl !== them.lvl) levelOff++;
  const gap = Math.abs(ours.delta - them.delta);
  if (gap > 1) {
    deltaOff++;
    if (!worst || gap > worst.gap) worst = { k: b.timeStart, gap, ours, them };
  }
}
console.log(`compared ${checked} bars against Exocharts' own tape`);
console.log(`  POC on a different level : ${levelOff}`);
console.log(`  POC delta differs        : ${deltaOff}`);
if (worst) {
  console.log(`  worst ${hhmm(worst.k)}Z (${hhmm(worst.k, 2)} his clock)`
    + `  ours @${worst.ours.lvl} ${Math.round(worst.ours.delta)}`
    + `  theirs @${worst.them.lvl} ${Math.round(worst.them.delta)}`
    + `  gap ${Math.round(worst.gap)}`);
}
process.exitCode = levelOff || deltaOff ? 1 : 0;
