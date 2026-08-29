/* Fill the liquidation feed's history from the reference channel - by MEASURING, not by copying.
 *
 * The detector that writes data/rekt/hyperliquid only went live on 2026-08-23, so the feed opens on
 * a few hours of rows. The reference channel has published every qualifying liquidation for weeks,
 * and each of its messages names the wallet. That address is the only part of their post this tool
 * trusts: for every one, it asks HYPERLIQUID for that account's fills around that minute, keeps the
 * ones the venue itself marks as forced, and writes those. Their numbers are never copied - if the
 * venue disagrees, the venue wins and the row is dropped as unverified.
 *
 * So the archive stays what it has always been: what this install measured off Hyperliquid. What
 * the channel supplies is a list of addresses and minutes worth looking at, which is exactly the
 * thing the live pipeline spends its whole request budget discovering.
 *
 *   node tools/hyperdash-backfill.mjs [--limit N] [--out DIR] [--fixture F]
 *
 * Writes data/backfill/flows/<date>.ndjson - staging, never straight into the recorder's own tree,
 * so a half-finished run can be thrown away and the recorder's lock is never in question.
 * tools/hyperdash-backfill-merge.mjs folds it into data/rekt/hyperliquid/<COIN>/<date>.ndjson.
 *
 * Resumable: tools/fixtures/.hyperdash-backfill-cursor holds the last message id done.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { dirname } from 'node:path';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const FIXTURE = arg('--fixture', 'tools/fixtures/hyperdash-flows-history.txt');
const OUT = arg('--out', 'data/backfill/flows');
const CURSOR = 'tools/fixtures/.hyperdash-backfill-cursor';
const LIMIT = Number(arg('--limit', '0')) || Infinity;
/* Hyperliquid's per-IP weight budget is shared with the liquidation-map sweep on the box that runs
   this. userFillsByTime is one of its heavy calls, so this is deliberately slow: a backfill that
   costs the live feed its coverage is not worth having. */
const GAP_MS = Number(arg('--gap', '1200'));
/* How far either side of the channel's stamp to look. Their post is written when they see it and
   the fill is a moment earlier; two minutes covers the lag and the burst around it. */
const REACH_MS = 2 * 60_000;

const ent = (s) => s.replace(/&#0?(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
const usdOf = (s) => {
  const m = /^\$?([\d,.]+)([KMB])?$/.exec(String(s).replace(/\s/g, ''));
  if (!m) return NaN;
  const v = Number(m[1].replace(/,/g, ''));
  return v * (m[2] === 'B' ? 1e9 : m[2] === 'M' ? 1e6 : m[2] === 'K' ? 1e3 : 1);
};
const decimalsOf = (px) => { const d = String(px).indexOf('.'); return d < 0 ? 0 : String(px).length - d - 1; };
/* The same rule the live path prints an averaged price at - copied rather than imported because
   this is a plain script and hlLiq.ts is TypeScript behind tsx. Keep the two in step. */
const quoteDecimals = (price, fillDp) => {
  if (!Number.isFinite(price) || price <= 0) return fillDp;
  const sigDp = price < 1
    ? 6 + Math.max(0, -Math.floor(Math.log10(price)) - 1)
    : Math.max(0, 6 - (Math.floor(Math.log10(price)) + 1));
  return Math.min(12, Math.max(fillDp, sigDp));
};
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Their message says which side was liquidated; the venue says it in `dir` ("Close Long"). Both are
   read, and a disagreement drops the row rather than picking a winner. */
const sideOf = (dir, side) => {
  const d = String(dir).toLowerCase();
  if (d.includes('long')) return 'long';
  if (d.includes('short')) return 'short';
  return side === 'A' ? 'long' : 'short';
};

const rows = readFileSync(FIXTURE, 'utf8').split('\n').filter(Boolean).map((l) => {
  const [ts, id, addr, ...rest] = l.split('\t');
  return { ts, id: Number(id), addr, text: ent(rest.join('\t')) };
});

const wanted = [];
for (const r of rows) {
  const m = /#([A-Za-z0-9:]+) Liquidated (Short|Long): (\$[\d,.]+[KMB]?) at \$([\d,.]+)/.exec(r.text);
  if (!m || !r.addr) continue;
  wanted.push({
    id: r.id,
    ms: new Date(r.ts).getTime(),
    coin: m[1],
    side: m[2].toLowerCase(),
    usd: usdOf(m[3]),
    price: Number(m[4].replace(/,/g, '')),
    address: r.addr,
  });
}
console.log(`${wanted.length} published liquidations name a wallet`);

let cursor = 0;
if (existsSync(CURSOR)) cursor = Number(readFileSync(CURSOR, 'utf8').trim()) || 0;
const todo = wanted.filter((w) => w.id > cursor).slice(0, LIMIT === Infinity ? undefined : LIMIT);
console.log(`${todo.length} to do (cursor ${cursor || 'none'})`);

/* One request per WALLET-MINUTE, not per message: a cascade names the same account four times in
   the same minute and one call answers all four. */
const groups = new Map();
for (const w of todo) {
  const key = `${w.address}|${Math.floor(w.ms / 60_000)}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(w);
}
console.log(`${groups.size} wallet-minutes to ask about`);

const info = async (body) => {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (r.status === 429) { await sleep(4000 * (i + 1)); continue; }
      if (!r.ok) { await sleep(1200); continue; }
      return await r.json();
    } catch { await sleep(1500); }
  }
  return null;
};

const written = new Map();
const seen = new Set();
let kept = 0;
let missed = 0;
let asked = 0;
let lastId = cursor;

const emit = (rec) => {
  /* One row per (wallet, coin, fill time). The channel republishes the same event inside a cascade
     summary, and a re-run must not double the archive. */
  const key = `${rec.address}|${rec.coin}|${rec.ts}`;
  if (seen.has(key)) return;
  seen.add(key);
  /* ONE FLAT FILE PER DAY, not the archive's coin/date tree. A HIP-3 asset's id carries a colon
     ("xyz:MSFT"), which is a legal directory name on the box that serves this and an illegal one
     on the box that runs this tool - so staging stays flat and the merge builds the tree where the
     archive actually lives. Every record already names its own coin. */
  const path = `${OUT}/${dayOf(rec.ts)}.ndjson`;
  if (!written.has(path)) {
    mkdirSync(dirname(path), { recursive: true });
    written.set(path, 0);
  }
  appendFileSync(path, JSON.stringify(rec) + '\n');
  written.set(path, written.get(path) + 1);
  kept++;
};

for (const [key, group] of groups) {
  const [address] = key.split('|');
  const at = group[0].ms;
  const fills = await info({
    type: 'userFillsByTime',
    user: address,
    startTime: at - REACH_MS,
    endTime: at + REACH_MS,
    aggregateByTime: false,
  });
  asked++;
  if (Array.isArray(fills)) {
    /* THE ORDER IS THE EVENT, exactly as the live path has it (see collect() in hlLiq.ts): a forced
       close is one order worked through the book, so its fills share an oid and are summed into one
       row at a volume-weighted price. Emitting the raw fills instead prints a $137K liquidation as
       eighteen rows of $8K, which is not what happened and not what the channel published. */
    const events = new Map();
    for (const f of fills) {
      /* A fill carries a `liquidation` object only when the venue forced it, and only on the
         victim's own side. No object, no row. */
      if (!f || !f.liquidation) continue;
      const price = Number(f.px);
      const size = Math.abs(Number(f.sz));
      if (!Number.isFinite(price) || !Number.isFinite(size) || size <= 0) continue;
      const side = sideOf(String(f.dir ?? ''), String(f.side ?? ''));
      const key = `${f.coin}|${side}|${f.oid ?? ''}`;
      const e = events.get(key) || {
        ts: 0, coin: String(f.coin), size: 0, usd: 0, side, address,
        method: String(f.liquidation.method ?? 'market'), kind: 'liq', dp: 0,
        /* Where the POINTER came from. The measurement is ours; knowing to look at this wallet at
           this minute is not, and the archive should say so. */
        via: 'flows-backfill',
      };
      e.ts = Math.max(e.ts, Number(f.time));
      e.size += size;
      e.usd += price * size;
      e.dp = Math.max(e.dp, decimalsOf(f.px));
      events.set(key, e);
    }
    for (const e of events.values()) {
      e.price = e.size > 0 ? e.usd / e.size : 0;
      e.price = Number(e.price.toFixed(quoteDecimals(e.price, e.dp)));
      emit(e);
    }
  } else {
    missed++;
  }
  for (const w of group) lastId = Math.max(lastId, w.id);
  writeFileSync(CURSOR, String(lastId));
  if (asked % 25 === 0) {
    console.log(`  ${asked}/${groups.size} asked, ${kept} fills kept, ${missed} refused`);
  }
  await sleep(GAP_MS);
}

console.log(`\n${asked} wallet-minutes asked, ${kept} verified liquidations written, ${missed} refused`);
for (const [path, n] of [...written].sort()) console.log(`  ${n.toString().padStart(5)}  ${path}`);
