/* DO WE PUBLISH WHAT THE REFERENCE CHANNEL PUBLISHES?
 *
 * "I think we're missing a couple. Ours is not the same liquidation feed as Hyperdash. Please make
 * sure it's the same." So this is the scoreboard: their own output, forwarded verbatim, checked
 * one event at a time against what this install actually recorded.
 *
 * It is not a pass/fail gate on a build - coverage is a property of a feed that has been running,
 * not of a commit - so it exits 0 and prints a percentage. What makes it worth having is that the
 * number is measured rather than felt, and that every miss is named with the coin, the size and
 * the minute, which is what tells you whether the gap is one coin, one hour, or the detector.
 *
 *   node tools/verify-flow-coverage.mjs                       # against data/rekt on this box
 *   LC_ORIGIN=https://liquiditycharts.xyz node tools/...      # against production's archive
 *
 * THE CHANNEL STAMPS ITS MESSAGES IN LOCAL TIME. The forwarded sample is UTC+2, established by an
 * event both sides hold: their "[11:59] #ENA Liquidated Short: $237.93K at $0.17496" is our
 * 09:59Z ENA short of $237,930 at 0.17496. The offset is applied rather than guessed, and printed
 * so a future sample from a different season is not silently mismatched.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const FIXTURE = process.env.FLOWS_FIXTURE || 'tools/fixtures/hyperdash-flows-window.txt';
const OFFSET_H = Number(process.env.FLOWS_UTC_OFFSET ?? 2);
const ORIGIN = process.env.LC_ORIGIN || '';

const LINE = /^\[(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})\] Hyperdash Flows: (\S+) #(\S+) Liquidated (Short|Long): \$([\d.]+)([KMB]) at \$([\d,.]+)/u;
const MULT = { K: 1e3, M: 1e6, B: 1e9 };

const want = [];
const skipped = [];
for (const raw of readFileSync(FIXTURE, 'utf8').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const m = LINE.exec(line);
  if (!m) { skipped.push(line.replace(/^\[[^\]]+\] Hyperdash Flows: /, '')); continue; }
  const [, date, hh, mm, , coin, side, num, suf, px] = m;
  const local = Date.parse(`${date}T${hh}:${mm}:00Z`);
  want.push({
    ts: local - OFFSET_H * 3600_000,
    coin, side: side.toLowerCase(),
    usd: Number(num) * MULT[suf],
    price: Number(px.replace(/,/g, '')),
    text: `${coin} ${side} $${num}${suf} @ ${px}`,
  });
}

/** Everything we recorded for the fixture's day, from disk or from a running install. */
async function ours() {
  if (ORIGIN) {
    const r = await fetch(`${ORIGIN}/api/flows/history?days=2&limit=500&min=30000`);
    const d = await r.json();
    return (d.rekt || []).filter((x) => x.kind !== 'close');
  }
  const root = join('data', 'rekt', 'hyperliquid');
  if (!existsSync(root)) return [];
  const days = [...new Set(want.map((w) => new Date(w.ts).toISOString().slice(0, 10)))];
  const out = [];
  for (const coin of readdirSync(root)) {
    for (const day of days) {
      const f = join(root, coin, `${day}.ndjson`);
      if (!existsSync(f)) continue;
      for (const l of readFileSync(f, 'utf8').split('\n')) {
        if (!l.trim()) continue;
        try {
          const r = JSON.parse(l);
          if (r.kind !== 'close') out.push(r);
        } catch { /* a half-written last line */ }
      }
    }
  }
  return out;
}

const have = await ours();
/* A match is the same coin and side, within six minutes, and within 2% on size. The channel and
   this install both round, and they measure the same forced close from the same fills - so an
   exact equality test would report misses that are really rounding. */
const near = (a, b, pct) => Math.abs(a - b) <= Math.abs(b) * pct;
const hits = [];
const misses = [];
for (const w of want) {
  const m = have.find((r) => String(r.coin).toUpperCase() === w.coin.toUpperCase()
    && String(r.side) === w.side
    && Math.abs(Number(r.ts) - w.ts) <= 6 * 60_000
    && near(Number(r.usd), w.usd, 0.02));
  (m ? hits : misses).push(w);
}

const when = (ts) => new Date(ts).toISOString().slice(5, 16).replace('T', ' ');
console.log(`flow coverage vs the reference channel (${ORIGIN || 'local data/rekt'}), stamps UTC${OFFSET_H >= 0 ? '+' : ''}${OFFSET_H}:`);
console.log(`  their liquidations in the window   ${want.length}`);
console.log(`  we recorded                        ${hits.length}`);
console.log(`  missed                             ${misses.length}`);
if (skipped.length) {
  console.log(`  not liquidations, so not counted   ${skipped.length}`);
  for (const s of skipped) console.log(`      ${s}`);
}
if (misses.length) {
  console.log('  missed events:');
  for (const w of misses) console.log(`      ${when(w.ts)}Z  ${w.text}`);
}
const pct = want.length ? Math.round((hits.length / want.length) * 100) : 0;
console.log(`coverage: ${pct}% of the reference channel's liquidations over ${want.length ? when(want[0].ts) + 'Z - ' + when(want[want.length - 1].ts) + 'Z' : 'no window'}`);
