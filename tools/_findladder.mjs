/* Find which bar, timeframe and row height produces a ladder someone screenshotted.
 *
 * A footprint screenshot without a price axis is still a fingerprint: four or five consecutive
 * rows of bid/ask numbers, rounded the way the chart rounds them, is enough to identify exactly
 * one bar out of thousands. This searches the local day files for it - every timeframe, every row
 * height - so a comparison against another tool can be made against the SAME bar rather than
 * against whatever each of us happened to have on screen.
 *
 *   node tools/_findladder.mjs "228k/45k,609k/1.4k" 2026-08-21 2026-08-23
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PATTERN = process.argv[2] ?? '';
const FROM = process.argv[3] ?? '2026-08-21';
const TO = process.argv[4] ?? '2026-08-23';
const SYMBOL = process.argv[5] ?? 'BTCUSD';

/* How the chart renders a number, so the search compares like with like. */
function display(v) {
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(a >= 1e10 ? 0 : 1)}b`.replace('.0', '');
  if (a >= 1e6) return `${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}m`.replace('.0', '');
  if (a >= 1e3) return `${(v / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`.replace('.0', '');
  return String(Math.round(v));
}

const rows = PATTERN.split(',').map((r) => {
  const [bid, ask] = r.split('/');
  return { bid: bid.trim().toLowerCase(), ask: ask.trim().toLowerCase() };
});

function days(from, to) {
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

function loadBase(day) {
  const p = join('data', 'bars', 'bybit', SYMBOL, 't1_1m', `${day}.ndjson`);
  if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/** Roll the $1/1m base to (tfMs, tick), cells only - this is the server's own arithmetic. */
function rollup(bars, tfMs, tick) {
  const groups = new Map();
  for (const b of bars) {
    const k = Math.floor(b.timeStart / tfMs) * tfMs;
    let g = groups.get(k);
    if (!g) { g = []; groups.set(k, g); }
    g.push(b);
  }
  const out = [];
  for (const [timeStart, group] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    const cells = new Map();
    for (const b of group) {
      for (const c of b.cells) {
        const level = Math.floor(c.price / tick) * tick;
        let cell = cells.get(level);
        if (!cell) { cell = { price: level, bidVol: 0, askVol: 0 }; cells.set(level, cell); }
        cell.bidVol += c.bidVol;
        cell.askVol += c.askVol;
      }
    }
    out.push({ timeStart, cells: [...cells.values()].sort((a, b) => b.price - a.price) });
  }
  return out;
}

const TFS = [1, 3, 5, 15, 30, 60];
const TICKS = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50];
let hits = 0;

for (const day of days(FROM, TO)) {
  const base = loadBase(day);
  if (!base.length) continue;
  for (const tfMin of TFS) {
    for (const tick of TICKS) {
      for (const bar of rollup(base, tfMin * 60_000, tick)) {
        const cs = bar.cells;
        for (let i = 0; i + rows.length <= cs.length; i++) {
          let ok = true;
          for (let j = 0; j < rows.length && ok; j++) {
            const c = cs[i + j];
            if (display(c.bidVol) !== rows[j].bid || display(c.askVol) !== rows[j].ask) ok = false;
          }
          if (!ok) continue;
          hits++;
          console.log(`${day} ${new Date(bar.timeStart).toISOString().slice(11, 16)}Z  ${tfMin}m  $${tick} rows  from ${cs[i].price}`);
          for (let j = 0; j < rows.length; j++) {
            const c = cs[i + j];
            console.log(`   ${String(c.price).padStart(9)}  ${display(c.bidVol).padStart(7)} | ${display(c.askVol)}`);
          }
        }
      }
    }
  }
}
console.log(`\n${hits} ladder${hits === 1 ? '' : 's'} matched "${PATTERN}"`);
