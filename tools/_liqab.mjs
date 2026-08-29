/* A/B the liquidation detector against the build that is on production.
 *
 * Both watch the same forty coins over the same minutes, so the only difference is the change
 * being measured. Prints every event this build finds, and at the end the same window read back
 * out of production's own recording - which is the old detector, live, on the same market.
 *
 *   npx tsx tools/_liqab.mjs [minutes]
 */
import { startHlLiq, subscribeHlLiq, hlLiqStatus } from '../src/live/hlLiq.ts';

const MINS = Number(process.argv[2] ?? 25);
const t0 = Date.now();
const found = [];
const hhmm = (t) => new Date(t).toISOString().slice(11, 19);
const k = (u) => '$' + (u / 1000).toFixed(2) + 'K';

subscribeHlLiq((batch) => {
  for (const p of batch) {
    if (p.kind !== 'liq') continue;
    found.push(p);
    const mark = p.usd >= 50_000 ? '*' : ' ';
    console.log(`${mark} ${hhmm(p.ts)} ${p.coin.padEnd(9)} ${p.side.padEnd(5)} ${k(p.usd).padStart(11)} @ ${p.price}  ${p.address.slice(0, 10)}`);
  }
});

await startHlLiq();
console.log(`watching for ${MINS} min from ${hhmm(t0)}Z`);

const tick = setInterval(() => {
  const s = hlLiqStatus();
  console.log(`  [status] trades ${s.trades} probes ${s.probes} ws ${s.wsAnswers} rest ${s.restLookups} confirms ${s.wsConfirms} capped ${s.cappedMin} found ${s.found} | sockets ${s.fillsWs.connected}/${s.fillsWs.sockets} asked ${s.fillsWs.asked} answered ${s.fillsWs.answered} timeouts ${s.fillsWs.timedOut} dropped ${s.fillsWs.dropped} queued ${s.fillsWs.queued} errors ${s.fillsWs.errors} ${s.fillsWs.lastError}`);
}, 60_000);
tick.unref?.();

setTimeout(async () => {
  const t1 = Date.now();
  const mine = found.filter((p) => p.ts >= t0 && p.usd >= 50_000);
  console.log(`\n=== ${MINS} min, ${hhmm(t0)}Z -> ${hhmm(t1)}Z ===`);
  console.log(`this build: ${found.length} liquidations, ${mine.length} at or above $50K`);
  try {
    const res = await fetch('https://liquiditycharts.xyz/api/flows/history?days=1&min=50000&limit=500');
    const { rekt } = await res.json();
    const theirs = (rekt ?? []).filter((r) => r.kind === 'liq' && r.ts >= t0 && r.ts <= t1);
    console.log(`production (old detector): ${theirs.length} at or above $50K`);
    const key = (r) => `${r.coin}|${r.address}|${Math.round(r.usd / 1000)}`;
    const seen = new Set(mine.map(key));
    for (const r of theirs) {
      if (!seen.has(key(r))) console.log(`  ONLY ON PROD  ${hhmm(r.ts)} ${r.coin} ${r.side} ${k(r.usd)} ${r.address.slice(0, 10)}`);
    }
  } catch (e) {
    console.log('could not read production:', String(e).slice(0, 80));
  }
  process.exit(0);
}, MINS * 60_000);
