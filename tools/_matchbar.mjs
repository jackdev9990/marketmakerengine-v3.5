/* Score every (tf, tick) bar by how many values from a screenshot it contains.
 *
 * A ladder screenshot with no price axis is still a fingerprint, but OCR of a small image is not
 * reliable enough for the strict consecutive-row match _findladder does. This is the loose
 * version: give it the numbers you can read, it ranks bars by how many of them appear at all.
 *
 *   node tools/_matchbar.mjs "184k,172k,141k,139k,94k" 2026-08-21 2026-08-23
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const WANT = (process.argv[2] ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const FROM = process.argv[3] ?? '2026-08-21';
const TO = process.argv[4] ?? '2026-08-23';
const SYMBOL = process.env.SYMBOL || 'BTCUSD';
const TFS = (process.env.TFS || '15').split(',').map(Number);
const TICKS = (process.env.TICKS || '20').split(',').map(Number);
const SCALE = process.env.SCALE || 'usd';   /* usd = as stored; btc = size / price */

function display(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(2) + 'b';
  if (a >= 1e6) return (v / 1e6).toFixed(2) + 'm';
  if (a >= 1e4) return (v / 1e3).toFixed(0) + 'k';
  if (a >= 1e3) return (v / 1e3).toFixed(1) + 'k';
  if (a >= 10) return String(Math.round(v));
  if (a >= 1) return v.toFixed(2);
  return v.toFixed(3);
}

function days(from, to) {
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

const rows = [];
for (const day of days(FROM, TO)) {
  const p = join('data', 'bars', 'bybit', SYMBOL, 't1_1m', `${day}.ndjson`);
  if (!existsSync(p)) continue;
  for (const l of readFileSync(p, 'utf8').split('\n')) if (l) rows.push(JSON.parse(l));
}

for (const tfMin of TFS) for (const tick of TICKS) {
  const groups = new Map();
  for (const b of rows) {
    const k = Math.floor(b.timeStart / (tfMin * 60_000)) * tfMin * 60_000;
    if (!groups.has(k)) groups.set(k, new Map());
    const cells = groups.get(k);
    for (const c of b.cells ?? []) {
      const level = Math.floor(c.price / tick) * tick;
      let cell = cells.get(level);
      if (!cell) { cell = { price: level, bidVol: 0, askVol: 0 }; cells.set(level, cell); }
      const f = SCALE === 'btc' ? 1 / c.price : 1;
      cell.bidVol += c.bidVol * f;
      cell.askVol += c.askVol * f;
    }
  }
  const scored = [];
  for (const [ts, cells] of groups) {
    const seen = new Set();
    for (const c of cells.values()) { seen.add(display(c.bidVol)); seen.add(display(c.askVol)); }
    const hit = WANT.filter((w) => seen.has(w));
    scored.push({ ts, n: hit.length, hit, rows: cells.size });
  }
  scored.sort((a, b) => b.n - a.n);
  console.log(`\n== ${tfMin}m / $${tick} / ${SCALE}  (${WANT.length} wanted)`);
  for (const s of scored.slice(0, 6)) {
    console.log(`  ${new Date(s.ts).toISOString().slice(0, 16).replace('T', ' ')}Z  ${s.n}/${WANT.length}  rows=${s.rows}  ${s.hit.join(' ')}`);
  }
}
