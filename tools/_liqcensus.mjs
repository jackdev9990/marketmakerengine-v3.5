/* WHAT ACTUALLY HAPPENED, asked exhaustively, so the feed can be measured against it.
 *
 * The feed selects: a floor on the order, a maker filter, an address cache, a governor. Every one
 * of those is a place coverage can be lost, and none of them is visible from inside - a detector
 * that never asks looks exactly like a quiet market, which is how this feed came to publish three
 * of the twenty-one liquidations the reference channel did on 2026-08-23.
 *
 * So this asks about EVERY wallet that takes liquidity on the top hundred coins, with no floor and
 * no filter, over its own sockets on this machine - which is a different IP from production, so it
 * costs the live feed nothing. What it finds is the census. What production published over the same
 * minutes is read back out of its own recording, and the difference is the coverage number.
 *
 *   node tools/_liqcensus.mjs [minutes]
 */

const MINUTES = Number(process.argv[2] ?? 45);
const WS_URL = 'wss://api.hyperliquid.xyz/ws';
const INFO = 'https://api.hyperliquid.xyz/info';
/* SIX, because the venue counts SLOT REUSE, not messages. At four the first run answered only
   three of every four asks: the rest came back "Cannot track more than 15 total users", which is
   the cap noticing a slot being reused before its unsubscribe had settled. More sockets at the
   same rate means each slot is reused less often, and an instrument that silently answers three
   quarters of its own questions is not a measurement. */
const SOCKETS = 6;
const SLOTS = 12;
const SUBS_PER_MIN = 360;
const MIN_USD = 50_000;

const post = (body) => fetch(INFO, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  .then((r) => (r.ok ? r.json() : null)).catch(() => null);

const t0 = Date.now();
const hhmm = (t) => new Date(t).toISOString().slice(11, 19);
const k = (u) => '$' + (u / 1000).toFixed(2) + 'K';

/* ---- the census's own lookup channel ---- */
const socks = [];
const queue = [];
const inFlight = new Set();
const askedAt = new Map();
let tokens = SUBS_PER_MIN;
let tokensAt = Date.now();
let asked = 0; let answered = 0; let errors = 0; let lastErr = '';

const takeToken = () => {
  const now = Date.now();
  tokens = Math.min(SUBS_PER_MIN, tokens + ((now - tokensAt) / 60_000) * SUBS_PER_MIN);
  tokensAt = now;
  if (tokens < 1) return false;
  tokens -= 1;
  return true;
};

/* ---- fills in, events out: the same cut the feed makes, by wallet, coin, side and order ---- */
const seenFills = new Set();
const events = new Map();

function note(f) {
  const tid = String(f.tid ?? `${f.hash}:${f.oid}`);
  if (seenFills.has(tid) || !f.liquidation) return;
  const ts = Number(f.time);
  if (!Number.isFinite(ts) || ts < t0) return;
  seenFills.add(tid);
  const victim = String(f.liquidation.liquidatedUser ?? '').toLowerCase();
  const dir = String(f.dir ?? '').toLowerCase();
  const side = dir.includes('long') ? 'long' : 'short';
  const key = `${victim}|${f.coin}|${side}|${f.oid}`;
  const px = Number(f.px);
  const sz = Math.abs(Number(f.sz));
  const e = events.get(key) ?? { ts, coin: f.coin, side, address: victim, size: 0, usd: 0 };
  e.size += sz;
  e.usd += px * sz;
  e.ts = Math.max(e.ts, ts);
  e.price = e.usd / e.size;
  events.set(key, e);
}

function pump() {
  while (queue.length) {
    const sock = socks.find((s) => s.ready && s.slots.size < SLOTS);
    if (!sock || !takeToken()) return;
    const addr = queue.shift();
    sock.slots.set(addr, setTimeout(() => release(sock, addr), 5000));
    asked++;
    try { sock.ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'userFills', user: addr } })); } catch { release(sock, addr); }
  }
}

function release(sock, addr) {
  /* ONCE. The timeout and the snapshot race - a slow answer arriving just as the slot is taken
     back means release runs twice, and the second unsubscribe comes back as "Already
     unsubscribed". Harmless to the measurement and noisy in the error count, which is exactly the
     kind of number that later gets mistaken for the venue refusing us. */
  if (!sock.slots.has(addr)) return;
  const timer = sock.slots.get(addr);
  if (timer) clearTimeout(timer);
  sock.slots.delete(addr);
  inFlight.delete(addr);
  try { sock.ws.send(JSON.stringify({ method: 'unsubscribe', subscription: { type: 'userFills', user: addr } })); } catch { /* gone */ }
  pump();
}

function connect(i) {
  const sock = socks[i] ?? { ws: null, ready: false, slots: new Map() };
  socks[i] = sock;
  const ws = new WebSocket(WS_URL);
  sock.ws = ws;
  sock.ready = false;
  ws.addEventListener('open', () => { sock.ready = true; pump(); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
    if (m?.channel === 'error') { errors++; lastErr = String(m.data ?? '').slice(0, 90); return; }
    if (m?.channel !== 'userFills' || m.data?.isSnapshot !== true) return;
    const addr = String(m.data.user ?? '').toLowerCase();
    if (!sock.slots.has(addr)) return;
    answered++;
    for (const f of (m.data.fills ?? [])) note(f);
    release(sock, addr);
  });
  const bounce = () => {
    if (sock.ws !== ws) return;
    sock.ready = false;
    for (const addr of [...sock.slots.keys()]) release(sock, addr);
    setTimeout(() => connect(i), 2000).unref?.();
  };
  ws.addEventListener('close', bounce);
  ws.addEventListener('error', bounce);
  const ping = setInterval(() => {
    if (sock.ws !== ws) { clearInterval(ping); return; }
    try { ws.send(JSON.stringify({ method: 'ping' })); } catch { /* the bounce handles it */ }
  }, 30_000);
  ping.unref?.();
}

const ask = (addr) => {
  const now = Date.now();
  if (inFlight.has(addr) || now - (askedAt.get(addr) ?? 0) < 20_000) return;
  askedAt.set(addr, now);
  inFlight.add(addr);
  queue.push(addr);
  pump();
};

/* ---- the tape, for the names to ask about ---- */
/* THE UNIVERSE HAS TO BE THE REAL ONE, and a single refused request used to decide it was not.
   The first overnight run fell back to ten majors because metaAndAssetCtxs answered 429 once at
   startup - and then measured coverage over a tenth of the tape for three hours while printing a
   line that said so in passing. It retries, and it says loudly what it settled on. */
let universe = null;
for (let i = 0; i < 5 && !universe; i++) {
  const res = await post({ type: 'metaAndAssetCtxs' });
  if (Array.isArray(res)) universe = res;
  else await new Promise((r) => setTimeout(r, 4000 * (i + 1)));
}
if (!universe) {
  console.error('CENSUS ABORTED: the venue would not name its markets, so there is nothing to be exhaustive over.');
  process.exit(1);
}
const coins = universe[0].universe
  .map((u, i) => ({ n: u.name, v: Number(universe[1][i]?.dayNtlVlm ?? 0) }))
  .sort((a, b) => b.v - a.v).slice(0, 100).map((x) => x.n);

for (let i = 0; i < SOCKETS; i++) connect(i);

/* THE TAPE HAS TO SURVIVE THE NIGHT. The first run of this census went quiet after five minutes -
   the socket dropped, nothing reconnected it, and the counters froze while the script happily
   reported an hour of "coverage" over the first five minutes of it. A measuring instrument that
   fails silently is worse than no instrument. */
let trades = 0;
let tape = null;
const openTape = () => {
  tape = new WebSocket(WS_URL);
  tape.addEventListener('open', () => {
    for (const c of coins) tape.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: c } }));
  });
  tape.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
    if (m?.channel !== 'trades') return;
    for (const t of m.data) {
      trades++;
      if (t.users?.length !== 2) continue;
      ask(String(t.users[t.side === 'B' ? 0 : 1]).toLowerCase());
    }
  });
  const bounce = () => { if (tape) { tape = null; setTimeout(openTape, 2000).unref?.(); } };
  tape.addEventListener('close', bounce);
  tape.addEventListener('error', bounce);
  const ping = setInterval(() => {
    if (!tape) { clearInterval(ping); return; }
    try { tape.send(JSON.stringify({ method: 'ping' })); } catch { /* the bounce handles it */ }
  }, 30_000);
  ping.unref?.();
};
openTape();

console.log(`census over ${coins.length} coins for ${MINUTES} min from ${hhmm(t0)}Z`);
const tick = setInterval(() => {
  console.log(`  [census] trades ${trades} asked ${asked} answered ${answered} queued ${queue.length} errors ${errors} events ${events.size}${lastErr ? ` | ${lastErr}` : ''}`);
}, 120_000);
tick.unref?.();

setTimeout(async () => {
  const t1 = Date.now();
  const mine = [...events.values()].filter((e) => e.usd >= MIN_USD).sort((a, b) => a.ts - b.ts);
  console.log(`\n=== census ${hhmm(t0)}Z -> ${hhmm(t1)}Z: ${events.size} liquidations, ${mine.length} at or above $${MIN_USD / 1000}K ===`);
  for (const e of mine) console.log(`  ${hhmm(e.ts)} ${e.coin.padEnd(9)} ${e.side.padEnd(5)} ${k(e.usd).padStart(11)} ${e.address.slice(0, 10)}`);

  const r = await fetch(`https://liquiditycharts.xyz/api/flows/history?days=1&min=0&limit=500`).then((x) => x.json()).catch(() => null);
  if (!r) { console.log('could not read production'); process.exit(0); }
  const prod = (r.rekt ?? []).filter((x) => x.kind === 'liq' && x.ts >= t0 && x.ts <= t1);
  const near = (a, b) => a.address === b.address && a.coin === b.coin && Math.abs(a.ts - b.ts) < 120_000;
  const missed = mine.filter((e) => !prod.some((p) => near(e, p)));
  const extra = prod.filter((p) => p.usd >= MIN_USD && !mine.some((e) => near(e, p)));
  const prodBig = prod.filter((p) => p.usd >= MIN_USD);
  const hit = mine.filter((e) => prod.some((p) => near(e, p))).length;
  const pct = mine.length ? ((hit / mine.length) * 100).toFixed(0) : '--';
  console.log(`\nCOVERAGE: production published ${hit} of the census's ${mine.length} (${pct}%) at or above $${MIN_USD / 1000}K`);
  console.log(`  production carried ${prodBig.length} rows over the threshold in this window`);
  /* The shape of what was missed matters as much as the count: a census full of dust and a feed
     that publishes the events people trade against are not in disagreement, and the bands are
     where you see which one you are looking at. */
  for (const [lo, hi] of [[50e3, 100e3], [100e3, 250e3], [250e3, 1e6], [1e6, Infinity]]) {
    const band = mine.filter((e) => e.usd >= lo && e.usd < hi);
    if (!band.length) continue;
    const got = band.filter((e) => prod.some((p) => near(e, p))).length;
    console.log(`  $${lo / 1000}K-${hi === Infinity ? 'up' : `$${hi / 1000}K`}: ${got}/${band.length}`);
  }
  for (const e of missed) console.log(`  MISSED  ${hhmm(e.ts)} ${e.coin} ${e.side} ${k(e.usd)} ${e.address.slice(0, 10)}`);
  for (const p of extra) console.log(`  ONLY ON PROD  ${hhmm(p.ts)} ${p.coin} ${p.side} ${k(p.usd)} ${(p.address ?? '').slice(0, 10)}`);
  process.exit(0);
}, MINUTES * 60_000);
