/* The streamed leaderboard returns exactly what parsing the whole thing returned.
 *
 * fetchLeaderboardAddresses used to call res.json() on a 34.6MB body: a 34.6MB string and 43,522
 * objects at once, in a process whose heap is pinned at 520MB. It now pulls the two fields it wants
 * out of the byte stream and never holds the payload. That is only a safe trade if the answer is
 * identical, so this asks the venue once and compares the two.
 *
 *   node tools/verify-leaderboard.mjs          # against the real endpoint, ~35MB, one request
 *   node tools/verify-leaderboard.mjs --offline   # the parser alone, on a planted payload
 *
 * The offline half runs anywhere and is what belongs in a gate; the live half is for the box, where
 * the payload actually lives. Only the offline half runs by default in `check` - a gate that costs
 * a 35MB download and one of a shared per-IP budget is a gate people learn to skip.
 */
import { fetchLeaderboardAddresses } from '../src/liqmap/hl.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const LIVE = !process.argv.includes('--offline');

/* ------------------------------------------------------------------ the parser, on planted rows */

const addr = (n) => `0x${n.toString(16).padStart(40, '0')}`;
const rows = Array.from({ length: 500 }, (_, i) => ({
  ethAddress: addr(i + 1),
  accountValue: String((i * 7919) % 100000),
  /* Fields the venue actually carries, so the scan has to skip real neighbours rather than a
     two-key object. One row writes its pair the other way round on purpose. */
  displayName: null,
  windowPerformances: [['day', { pnl: '1.5', roi: '0.01', vlm: '900' }]],
}));
/* BOTH SHAPES. The venue sends this PRETTY-PRINTED - two spaces of indent, a space after every
   colon - and the first streamed reader assumed compact JSON. It matched nothing at all against
   36MB of the real thing while passing this file, because this file planted JSON.stringify output.
   A parser that reads a wire format is tested against the wire format, both ways. */
const shape = (indent) => JSON.stringify({
  leaderboardRows: rows.map((r, i) => (i % 3 === 0
    ? { accountValue: r.accountValue, ethAddress: r.ethAddress, displayName: r.displayName, windowPerformances: r.windowPerformances }
    : r)),
}, null, indent);

/* Serve the planted payload through a real stream, in small chunks, so the rolling window is
   genuinely exercised across chunk joins rather than seeing one tidy buffer. */
const realFetch = globalThis.fetch;
const serve = (payload) => {
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(c) {
      const bytes = new TextEncoder().encode(payload);
      for (let i = 0; i < bytes.length; i += 1000) c.enqueue(bytes.slice(i, i + 1000));
      c.close();
    },
  }), { status: 200 });
};

const want = rows
  .map((r) => ({ a: r.ethAddress.toLowerCase(), v: Number(r.accountValue) }))
  .sort((x, y) => y.v - x.v)
  .slice(0, 50)
  .map((r) => r.a);

for (const [name, indent] of [['compact', 0], ['pretty, as the venue sends it', 2]]) {
  serve(shape(indent));

  const got = await fetchLeaderboardAddresses(50);
  check(`${name}: the same fifty accounts, in the same order`,
    JSON.stringify(got) === JSON.stringify(want),
    `got ${got.length}: ${got.slice(0, 3).join(' ')}...`);

  const all = await fetchLeaderboardAddresses(10_000);
  check(`${name}: every row is found across the chunk joins`, all.length === rows.length,
    `${all.length} of ${rows.length}`);

  const rich = await fetchLeaderboardAddresses(10_000, 50_000);
  check(`${name}: a minimum account value filters rather than truncates`,
    rich.length === rows.filter((r) => Number(r.accountValue) >= 50_000).length,
    `${rich.length} over $50k`);
}

globalThis.fetch = realFetch;

/* -------------------------------------------------------------------------- against the venue */

if (LIVE) {
  console.log('\nasking the venue once (~35MB) - use --offline to skip\n');
  const t0 = Date.now();
  const before = process.memoryUsage().heapUsed;
  const streamed = await fetchLeaderboardAddresses(2000);
  const streamMs = Date.now() - t0;
  const streamPeak = Math.round((process.memoryUsage().heapUsed - before) / 1048576);

  const t1 = Date.now();
  const res = await fetch('https://stats-data.hyperliquid.xyz/Mainnet/leaderboard');
  const json = await res.json();
  const whole = (json.leaderboardRows ?? [])
    .map((r) => ({ a: (r.ethAddress ?? '').toLowerCase(), v: Number(r.accountValue) }))
    .filter((r) => /^0x[0-9a-f]{40}$/.test(r.a) && Number.isFinite(r.v))
    .sort((x, y) => y.v - x.v)
    .slice(0, 2000)
    .map((r) => r.a);
  const wholeMs = Date.now() - t1;

  check('the venue agrees with itself: same two thousand accounts, same order',
    JSON.stringify(streamed) === JSON.stringify(whole),
    `streamed ${streamed.length}, whole ${whole.length}, first differs at `
      + `${streamed.findIndex((a, i) => a !== whole[i])}`);
  console.log(`        streamed in ${streamMs}ms holding about ${streamPeak}MB; `
    + `whole in ${wholeMs}ms holding the lot`);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nthe streamed leaderboard is the same leaderboard');
process.exitCode = failed ? 1 : 0;
