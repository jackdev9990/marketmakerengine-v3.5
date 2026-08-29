/* Watch production's liquidation channel for a few minutes and say whether the venue is refusing
   anything. Raising a governor is a claim about someone else's rate limit; this is the check. */
const url = process.env.LC_STATUS ?? 'https://liquiditycharts.xyz/api/live/status';
const mins = Number(process.argv[2] ?? 6);
const every = 60_000;
let last = null;
for (let i = 0; i < mins; i++) {
  const j = await fetch(url).then((r) => r.json()).catch(() => null);
  const h = j?.hlLiq;
  if (!h) { console.log('  (no answer)'); }
  else {
    const d = last ? {
      ws: h.wsAnswers - last.wsAnswers, rest: h.restLookups - last.restLookups,
      found: h.found - last.found, err: h.fillsWs.errors - last.fillsWs.errors,
      to: h.fillsWs.timedOut - last.fillsWs.timedOut,
    } : null;
    console.log(`  ${new Date().toISOString().slice(11, 19)} ws ${h.wsAnswers}${d ? ` (+${d.ws}/min)` : ''}`
      + ` rest ${h.restLookups} found ${h.found} queued ${h.fillsWs.queued} tokens ${h.fillsWs.tokens}`
      + ` errors ${h.fillsWs.errors}${d && d.err ? ` (+${d.err})` : ''} timeouts ${h.fillsWs.timedOut}`
      + ` | twap asks ${h.twap.asks} err ${h.twap.errors} waiting ${h.twap.waiting} found ${h.twap.found}`);
    last = h;
  }
  if (i < mins - 1) await new Promise((r) => setTimeout(r, every));
}
