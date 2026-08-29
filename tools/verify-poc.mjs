/* Is the POC box on the row the tape says it is?
 *
 *   npm run verify:poc            (needs a server; date/timeframe/tick optional)
 *   node tools/verify-poc.mjs 2026-08-24 15 10
 *
 * "I'm not seeing the POC on a fifteen minute candle" turned out to be a row four pixels tall
 * rather than a mark in the wrong place - but that was only knowable by checking. The POC is the
 * max-VOLUME level, and on a delta-coloured ladder that is NOT the loudest-looking cell: the eye
 * cannot audit it, so a gate has to.
 *
 * Two independent claims, because they fail differently:
 *   1. the bar's own `poc` is the max-volume level of the cells the server served with it - a
 *      rollup that recomputes cells but not the POC breaks this and nothing else;
 *   2. that level is the one Exocharts' own raw tape gives for the same bar - which catches the
 *      whole aggregation path, not just its self-consistency.
 *
 * Skips cleanly when the tape or the server is not there, so it can sit in `check`.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readExoDay } from './exo-read.mjs';

const DAY = process.argv[2] ?? '2026-08-24';
const TF = Number(process.argv[3] ?? 15) * 60_000;
const TICK = Number(process.argv[4] ?? 10);
const SYMBOL = process.env.SYMBOL || 'BTCUSD';
const VENUE = process.env.OURVEN || 'bybit';
const PORT = process.env.LCPORT || 8080;

const q = new URLSearchParams({ symbol: SYMBOL, venue: VENUE, tick: String(TICK),
  tf: String(TF / 60_000), from: DAY, to: DAY });
let res;
try {
  res = await fetch(`http://127.0.0.1:${PORT}/api/bars?${q}`);
} catch {
  console.log('no server on this port - skipped (start one with npm run serve)');
  process.exit(0);
}
if (!res.ok) { console.log(`/api/bars ${res.status} - skipped`); process.exit(0); }
const bars = (await res.json()).bars ?? [];
console.log(`served ${bars.length} bars of ${TF / 60_000}m at $${TICK}`);

if (!bars.length) { console.log('no bars served for that day - skipped'); process.exit(0); }
let prints = [];
for (const f of [DAY.replace(/-/g, '') + '.exo', '_latest.exo']) {
  const p = join('C:/Exocharts/dao/raw', 'bybit', SYMBOL, f);
  if (!existsSync(p)) continue;
  for (const t of readExoDay(p).trades) prints.push(t);
}
const day0 = Date.parse(DAY + 'T00:00:00Z');
prints = prints.filter((t) => t.ts >= day0 && t.ts < day0 + 86_400_000);

const theirs = new Map();
for (const t of prints) {
  const k = Math.floor(t.ts / TF) * TF;
  let b = theirs.get(k);
  if (!b) { b = new Map(); theirs.set(k, b); }
  const lvl = Math.floor(t.price / TICK) * TICK;
  b.set(lvl, (b.get(lvl) ?? 0) + t.size);
}
const pocOfMap = (m) => { let best = null; for (const [lvl, v] of m) if (!best || v > best.v) best = { lvl: +lvl, v }; return best; };
const hhmm = (t, off = 0) => new Date(t + off * 3_600_000).toISOString().slice(11, 16);

let checked = 0; let sameLevel = 0; let ourPocIsMax = 0; const off = [];
for (const b of bars) {
  if (!b.cells?.length) continue;
  /* what OUR OWN cells say the max-volume level is - the box should be on this row */
  const mine = pocOfMap(new Map(b.cells.map((c) => [c.price, c.bidVol + c.askVol])));
  if (Math.abs(mine.lvl - b.poc) < 1e-6) ourPocIsMax++;
  const t = theirs.get(b.timeStart);
  if (!t) continue;
  checked++;
  const them = pocOfMap(t);
  if (Math.abs(them.lvl - b.poc) < 1e-6) sameLevel++;
  else off.push({ k: b.timeStart, ours: b.poc, mineMax: mine.lvl, theirs: them.lvl });
}
console.log(`  bar.poc equals the max-volume level of its OWN cells : ${ourPocIsMax}/${bars.filter((b) => b.cells?.length).length}`);
if (!checked) console.log("  Exocharts' tape not readable here - the self-consistency check stands alone");
else console.log(`  bar.poc equals Exocharts' tape POC                   : ${sameLevel}/${checked}`);
for (const o of off.slice(0, 5)) {
  console.log(`    ${hhmm(o.k)}Z (${hhmm(o.k, 2)} his clock)  ours @${o.ours}  our own max @${o.mineMax}  theirs @${o.theirs}`);
}
const selfOk = ourPocIsMax === bars.filter((b) => b.cells?.length).length;
if (!selfOk) console.log('  FAIL  a bar carries a POC that is not the busiest level of its own cells');
if (off.length) console.log(`  FAIL  ${off.length} bars put the POC on a different level from the tape`);
if (selfOk && !off.length) console.log('the point of control is on the row the tape says it is');
process.exitCode = (off.length || !selfOk) ? 1 : 0;
