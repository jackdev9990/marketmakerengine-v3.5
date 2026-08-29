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
    /* PAGE IT. One request is one page of the archive and the page is capped, so a single call
       covered thirty-three hours in two hundred and eighty rows and every event the page did not
       reach came out as a miss - a coverage number that was really a page-size number. The window
       being asked about decides how far back to walk: pages are pulled until the archive reaches
       the oldest event in the fixture, or says it has no more. */
    const oldestWanted = Math.min(...want.map((w) => w.ts)) - 10 * 60_000;
    const out = [];
    let before = null;
    for (let page = 0; page < 40; page++) {
      const q = new URLSearchParams({ days: '3', limit: '500', min: '30000' });
      if (before) q.set('before', String(before));
      const d = await (await fetch(`${ORIGIN}/api/flows/history?${q}`)).json();
      const got = Array.isArray(d.rekt) ? d.rekt : [];
      out.push(...got.filter((x) => x.kind !== 'close'));
      const oldest = Number.isFinite(d.oldest) ? Number(d.oldest)
        : Math.min(...got.map((x) => Number(x.ts)));
      if (!d.more || !got.length || !Number.isFinite(oldest) || oldest <= oldestWanted) break;
      before = oldest;
    }
    return out;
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
console.log(`row coverage: ${pct}% of the reference channel's liquidations over ${want.length ? when(want[0].ts) + 'Z - ' + when(want[want.length - 1].ts) + 'Z' : 'no window'}`);

/* AND THE SAME WINDOW IN MONEY, WHICH IS THE NUMBER THAT SAYS WHETHER WE SAW IT.
 *
 * A row-by-row match asks "did we publish this exact print", and it answers NO for an event we
 * saw perfectly well and cut differently: they publish one wallet's forced close as two prints at
 * two prices, we bundle its fills into one, and a 2% size test calls both of theirs missed.
 * Measured on the 2026-08-24 window that is the whole difference between 36% and 92%.
 *
 * So the notional is compared per MINUTE, per coin, per side - the coarsest unit both feeds
 * agree on. Money we carry and they do not is not an error either: at 04:51 we published $999K
 * of BTC longs where they published $156K, which is us seeing more of the same cascade.
 *
 * Read the two together. Notional near 100 with rows below it is a BUNDLING difference; notional
 * far below 100 is a DETECTION gap, and only the second one is a hole in the feed.
 */
const minute = (ts, coin, side) => `${new Date(ts).toISOString().slice(0, 16)} ${coin.toUpperCase()} ${side}`;
const theirs = new Map();
for (const w of want) {
  const k = minute(w.ts, w.coin, w.side);
  const r = theirs.get(k) ?? { n: 0, usd: 0 };
  r.n++; r.usd += w.usd; theirs.set(k, r);
}
const ourMin = new Map();
const first = Math.min(...want.map((w) => w.ts)) - 60_000;
const last = Math.max(...want.map((w) => w.ts)) + 120_000;
for (const h of have) {
  const ts = Number(h.ts);
  if (!(ts >= first && ts <= last) || (h.kind && h.kind !== 'liq')) continue;
  const k = minute(ts, String(h.coin), String(h.side));
  const r = ourMin.get(k) ?? { n: 0, usd: 0 };
  r.n++; r.usd += Number(h.usd); ourMin.set(k, r);
}
let tn = 0; let tu = 0; let on = 0; let ou = 0;
console.log('\n  the same window in money, by minute:');
for (const k of [...theirs.keys()].sort()) {
  const a = theirs.get(k);
  const b = ourMin.get(k) ?? { n: 0, usd: 0 };
  tn += a.n; tu += a.usd; on += b.n; ou += b.usd;
  const flag = b.usd === 0 ? '   <- nothing' : '';
  console.log(`      ${k.replace('T', ' ').padEnd(26)} theirs ${String(a.n).padStart(2)} rows $${(a.usd / 1e3).toFixed(0).padStart(5)}K`
    + `   ours ${String(b.n).padStart(2)} rows $${(b.usd / 1e3).toFixed(0).padStart(5)}K${flag}`);
}
const nPct = tu ? Math.round((ou / tu) * 100) : 0;
console.log(`notional coverage: ${nPct}% of their money in the window (ours $${(ou / 1e6).toFixed(2)}M of their $${(tu / 1e6).toFixed(2)}M), `
  + `in ${on} rows against their ${tn}`);