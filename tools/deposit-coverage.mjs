/* Would the deposit watcher have caught the reference channel's most recent deposits?
 *
 *   node tools/hyperdash-flows-scrape.mjs 200 tools/fixtures/hyperdash-flows-history.txt
 *   node tools/deposit-coverage.mjs [fixture] [howMany]
 *
 * Run it when the feed has been quiet long enough to make you wonder, which is the moment the
 * question is worth asking and the moment it is easiest to answer with a shrug. Last run on
 * 2026-08-24 over their fourteen most recent: 11 send, 1 spotTransfer, 2 bridge - 14 of 14.
 *
 * It hits the venue once per deposit, so it is a MANUAL check and not part of the check chain.
 *
 * It cannot be asked directly - the transaction stream is live-only - but every published deposit
 * leaves an entry in the recipient's ledger, and the ledger says which SHAPE it was. The watcher
 * catches a shape if it is a signed transfer (send / spotTransfer -> explorerTxs) or a bridge
 * credit (deposit -> the Arbitrum poller). Anything else is a gap.
 */
import { readFileSync } from 'node:fs';

const ent = (s) => s.replace(/&#0?(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
const file = process.argv[2] || 'tools/fixtures/hyperdash-flows-history.txt';
const want = Number(process.argv[3] || 12);
const rows = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => {
  const [ts, id, addr, ...rest] = l.split('\t');
  return { ts, addr, text: ent(rest.join('\t')) };
});
const deposits = rows.filter((r) => /Large Deposit/.test(r.text) && r.addr).slice(-want);

const SEEN_BY = {
  send: 'explorerTxs (signed)',
  spotTransfer: 'explorerTxs (system spot)',
  deposit: 'Arbitrum bridge poller',
  accountClassTransfer: 'NOT SEEN - same account, spot<->perp',
  internalTransfer: 'NOT SEEN',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tally = new Map();

for (const d of deposits) {
  const at = new Date(d.ts).getTime();
  const res = await fetch('https://api.hyperliquid.xyz/info', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'userNonFundingLedgerUpdates', user: d.addr, startTime: at - 180_000, endTime: at + 60_000 }),
  });
  const j = res.ok ? await res.json() : null;
  const said = /\$([\d.]+)M/.exec(d.text);
  const usd = said ? Number(said[1]) * 1e6 : NaN;
  let best = null;
  for (const u of (j || [])) {
    const v = Number(u.delta?.usdc ?? u.delta?.usdcValue ?? u.delta?.amount ?? 0);
    if (!Number.isFinite(v) || v <= 0) continue;
    const gap = Math.abs(v - usd) / usd;
    if (!best || gap < best.gap) best = { gap, type: u.delta?.type, v };
  }
  const type = best && best.gap < 0.02 ? best.type : 'no ledger match';
  const verdict = SEEN_BY[type] ?? `UNKNOWN SHAPE (${type})`;
  tally.set(verdict, (tally.get(verdict) || 0) + 1);
  console.log(`${d.ts}  ${d.text.slice(0, 42).padEnd(44)} ${String(type).padEnd(14)} ${verdict}`);
  await sleep(1100);
}

console.log('\ncoverage:');
let seen = 0;
for (const [k, n] of [...tally].sort((a, b) => b[1] - a[1])) {
  if (!/NOT SEEN|UNKNOWN|no ledger/.test(k)) seen += n;
  console.log(`  ${String(n).padStart(3)}  ${k}`);
}
console.log(`\n${seen} of ${deposits.length} would reach the feed`);
