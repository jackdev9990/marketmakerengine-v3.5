/* THE LIQUIDATION FEED'S COVERAGE, PINNED AS INVARIANTS.
 *
 * On 2026-08-23 the reference channel published twenty-one liquidations over fifty thousand
 * dollars and this feed published three, and none of it was visible from inside the code: every
 * counter looked healthy, because a detector that is never allowed to ask is indistinguishable
 * from a quiet market. The cause was the REST ceiling - thirty lookups a minute against a tape
 * that names 251 distinct aggressors a minute - and the fix was a second transport that costs
 * nothing (src/live/hlFillsWs.ts).
 *
 * Every rule here is one that, if it silently reverted, would put the feed back to publishing a
 * seventh of what happened while still reading as healthy. That is the kind of regression a
 * screenshot cannot catch and a live test cannot catch quickly, so it is caught here.
 */

import { readFileSync } from 'node:fs';

const liq = readFileSync('src/live/hlLiq.ts', 'utf8');
const ws = readFileSync('src/live/hlFillsWs.ts', 'utf8');

let bad = 0;
const fail = (m) => { console.error(`  ${m}`); bad++; };

/* 1. THE CEILING MUST NOT BE THE DOOR AGAIN.
 *
 * The old admission dropped a candidate whenever this minute's REST allowance was spent, which on
 * production was six hundred wallets a minute turned away against a ceiling of thirty. A candidate
 * is only refused when BOTH transports are full. */
if (!/if \(!hlFillsWsReady\(\) && lookupsThisMinute >= lookupCeiling\)/.test(liq)) {
  fail('enqueue() no longer admits on the socket channel - the REST ceiling is the gate again');
}

/* 2. THE CHEAP DOOR IS TRIED FIRST, or the metered one is being spent on questions that were free. */
const lookupFn = liq.slice(liq.indexOf('async function lookup('), liq.indexOf('/** Does this answer name'));
if (!/const fills = await hlAskFills\(/.test(lookupFn)) fail('lookup() does not ask the socket channel first');
if (lookupFn.indexOf('hlAskFills') > lookupFn.indexOf('restLookup(address)')) {
  fail('lookup() reaches for REST before the socket channel');
}

/* 3. A SNAPSHOT IS A COUNT, NOT A WINDOW.
 *
 * `userFills` answers with the last thirty fills, reaching a median of four hours back. Ingesting
 * that without a floor would replay a wallet's morning into a live feed the first time it is seen,
 * printing old liquidations as if they had just happened. */
if (!/ingestFills\(address, fills, WS_REACH_MS\)/.test(liq)) {
  fail('websocket fills are ingested without the reach floor - old events would print as live');
}
if (!/ts < startedAt \|\| ts < floor/.test(liq)) fail('ingestFills() does not apply its reach floor to liquidations');
if (!/ts2 < startedAt \|\| ts2 < floor/.test(liq)) fail('ingestFills() does not apply its reach floor to closes');

/* 4. THIRTY FILLS IS NOT ALWAYS THE WHOLE EVENT.
 *
 * A forced close is worked through the book in pieces - 136 of them, in the case this was measured
 * on - so a snapshot can hold the tail of a liquidation and none of its head. Publishing that
 * would print $60K of a $190K event, which is worse than missing it: the row would look right.
 * When the snapshot names a liquidation the wallet is asked again over REST, which returns a
 * window rather than a count. */
if (!/\(hasFreshLiquidation\(address, fills\) \|\| hasFreshClose\(fills\)\) && restBudget\(\)/.test(liq)) {
  fail('a snapshot naming a liquidation is published without the exact fills behind it');
}


/* 4b. AND A VOLUNTARY CLOSE IS THE WORSE CASE OF THE SAME THING.
 *
 * A liquidation of forty fills fits in a thirty-fill snapshot; an exit of a hundred and thirty does
 * not. Measured against the venue's own ledger: a wallet closed $5.058M of ETH in 132 fills and
 * this feed printed $2.15M of it, the realised profit short by the same fraction, because only the
 * tail of the order was in the snapshot. Two of our own processes printed two different numbers for
 * that one event - each had a different slice - which is how it was found. So a large close is
 * re-asked over REST exactly as a liquidation is, bounded by a floor so ordinary exits cost
 * nothing. */
if (!/function hasFreshClose\(/.test(liq)) {
  fail('a large voluntary close is published from the snapshot alone - its notional will be short');
}
if (!/CLOSE_PROBE_USD/.test(liq)) fail('the close re-ask has no floor - every exit would cost a REST lookup');
if (!/sum >= CLOSE_PROBE_USD/.test(liq)) fail('the close re-ask judges single fills rather than the order');

/* 4c. THE BOOKS THIS TAPE WATCHES ARE THE VENUE'S, NOT A LIST IN THIS FILE.
 *
 * A liquidation is only seen if the victim turns up as an aggressor on a market we subscribed to.
 * The builder dexes were hardcoded to `xyz` while the venue lists eleven, and the reference channel
 * printed two `io:SNDK` liquidations - EntropyIO - in one forwarded window with nothing here
 * listening to that book. The names are asked for; the env var is an override. Bounded by a volume
 * floor and a total cap, because every extra market is a subscription on a one-vCPU box. */
if (!/type: 'perpDexs'/.test(liq)) fail('the builder dexes are hardcoded - a new book will never be watched');
if (!/HL_LIQ_DEXES \?\? ''/.test(liq)) fail('HL_LIQ_DEXES is still the source of truth rather than an override');
if (!/DEX_TOTAL/.test(liq) || !/DEX_MIN_VOL/.test(liq)) {
  fail('the dex tail has no cap or no volume floor - a dozen empty books would be subscribed to');
}

/* 5. THE SLOT CAP IS THE VENUE'S, AND WE STAY UNDER IT. Fifteen per connection is where the venue
   refuses; a rotation reuses a slot the moment it unsubscribes, so the margin is what stops a race
   in the venue's own bookkeeping costing a wallet a five-second timeout. */
const slots = Number(/const SLOTS = (\d+);/.exec(ws)?.[1]);
if (!(slots > 0 && slots < 15)) fail(`SLOTS is ${slots}; the venue refuses the sixteenth user on a connection`);

/* 6. EVERY SUBSCRIBE IS PAID FOR BY AN UNSUBSCRIBE. A rotation that leaks slots fills its sockets
   and then answers nothing, which looks exactly like a quiet market. */
if (!/send\(sock, subMsg\(addr, 'unsubscribe'\)\)/.test(ws)) fail('the rotation never unsubscribes');
if (!/slot\.timer = setTimeout\(\(\) => \{ status\.timedOut\+\+; finish\(sock, w\.addr, null\); \}/.test(ws)) {
  fail('a slot with no answer is never taken back - one silent wallet would hold it forever');
}

/* 7. ONLY THE SNAPSHOT ANSWERS. A live update can land between the subscribe and the unsubscribe -
   the wallet is trading, which is why it is being asked about - and taking one for the answer
   resolves with a single fill instead of thirty. */
if (!/if \(msg\.data\.isSnapshot !== true\) return;/.test(ws)) {
  fail('a rotation slot resolves on any userFills message, not only the snapshot');
}

/* 8. THE GOVERNOR EXISTS AND IS UNDER THE VENUE'S MESSAGE LIMIT. Two messages per rotation against
   two thousand a minute per IP, shared with the trade socket, the book and the tape. */
const subsMin = Number(/HL_FILLS_SUBS_MIN \?\? (\d+)/.exec(ws)?.[1]);
if (!(subsMin > 0 && subsMin * 2 <= 1000)) {
  fail(`the rotation governor is ${subsMin}/min - ${subsMin * 2} messages, too close to the venue's 2000/min`);
}

/* 9. THE PROBE FLOOR IS NOT A BUDGET IN DISGUISE. It was fifteen thousand dollars because thirty
   REST lookups a minute could not pay for more, and it made cascades across small coins invisible.
   The tape names 91 wallets a minute at two thousand, which the channel can ask about. */
const probe = Number(/HL_LIQ_PROBE_USD \?\? ([\d_]+)/.exec(liq)?.[1].replace(/_/g, ''));
if (!(probe > 0 && probe <= 5000)) fail(`PROBE_USD is ${probe} - back at a level set by a budget that no longer binds`);

/* 10. THE WALLETS AT THE EDGE ARE WATCHED, NOT POLLED. A liquidation is instantaneous and the
   rotation is a minute wide; the accounts the map has already measured standing at their own
   liquidation price are the ones that cannot wait for their turn. */
if (!/hlWatchFills\(risk,/.test(liq)) fail('at-risk wallets no longer hold a live subscription');

/* 11. THE ZERO HASH IS THE ONLY THING THAT SEES A TWAP.
 *
 * A TWAP slice is not placed by a signed action, so its fills carry `0x000...0` and appear in
 * `userTwapSliceFills` rather than in `userFills` - which means neither the liquidation detector
 * nor a wallet lookup can see one. If this test goes, TWAP rows do not get quieter: they stop
 * existing, and the feed looks like a market where nobody is accumulating. */
const twap = readFileSync('src/live/hlTwap.ts', 'utf8');
if (!/if \(aggressor && \/\^0x0\+\$\/\.test\(hash\)\) noteTwapSlice\(/.test(liq)) {
  fail('the tape no longer hands zero-hash trades to the TWAP watcher - TWAPs would vanish silently');
}
if (!/type: 'twapHistory'/.test(twap)) fail('hlTwap no longer asks for the order behind the slice');
/* The slice tells us a TWAP exists; only the order says how big and how long, and a row without
   those is not the reference channel's message, it is a wallet trading. */
if (!/minutes/.test(twap) || !/allMids/.test(twap)) {
  fail('a TWAP row is being built without its duration or its mark - the notional would be a guess');
}

/* 12. A NEW KIND HAS TO REACH THE PEOPLE WHO ALREADY USE THE FEED. The switches are remembered, so
   a set stored before TWAPs existed cannot contain them: without the one-shot, every existing
   reader gets the feature and never sees it. */
const view = readFileSync('web/lib/flows-view.js', 'utf8');
/* Asserted on the BEHAVIOUR, not on a helper's name: the one-shot started as addTwapOnce and became
   addKindOnce when deposits arrived, which is the right generalisation and broke a gate that had
   pinned the spelling. What matters is that a stored set gains the new kind exactly once. */
if (!/MIGRATION_KEY/.test(view) || !/addKindOnce|addTwapOnce/.test(view)) {
  fail('nothing adds a newly shipped kind to a stored filter set - existing readers would never see one');
}
/* 13. ARRIVAL IS FOR ARRIVALS.
 *
 * The class that moves a row is applied by the LIVE path and nowhere else. A repaint that marked
 * rows fresh would replay the whole feed every time somebody touched a filter or paged the
 * archive - which is not a nicer feed, it is the tell that a piece of motion was added for its own
 * sake rather than to report something happening. */
if (!view.includes('const arrived = shown.map((p) => appendRow(p));')
  || !view.includes('markFresh(arrived);')) {
  fail('the live path no longer marks what it appended - prints would arrive with no motion at all');
}
const repaintFn = view.slice(view.indexOf('function repaint('), view.indexOf('const paintOlder ='));
if (repaintFn.includes('markFresh')) {
  fail('the repaint path animates rows - changing a filter would replay the whole feed');
}
/* And it must clean up after itself: `will-change` is a promise the browser keeps until told
   otherwise, and four thousand permanently promoted rows is how a smooth feed becomes a slow one. */
if (!view.includes("classList.remove('fresh'")) {
  fail('the arrival class is never removed - every row would keep its compositor layer forever');
}

/* 14. ONE ORDER'S FILLS REACH THIS PROCESS BY TWO ROUTES, AND HAVE TO END UP IN ONE ROW.
 *
 * A watched wallet's live updates and the REST answer for the same order can arrive seconds apart.
 * The burst key carries the order id, so the window can only ever merge an order with itself - and
 * if it is shorter than the skew between the two transports, half an event is published as a row
 * that looks exactly as authoritative as the whole.
 *
 * NOT a guard against Hyperliquid's own tranches: the venue liquidates a position in steps, as
 * separate orders seconds apart, and those are two events and print as two rows. That was the
 * first reading of the archive here and it was wrong - see the memo at BURST_MS. */
const burst = Number(/HL_BURST_MS \?\? (\d+)/.exec(liq)?.[1]);
if (!(burst >= 3000)) {
  fail(`BURST_MS is ${burst} - one order's fills could be published as two events`);
}

/* 15. THE MAKER FILTER MUST NOT EAT A CASCADE VICTIM.
 *
 * It recognises a market maker by the wallet appearing in many distinct orders in half a minute,
 * which was sound until the venue turned out to liquidate positions in TRANCHES: a wallet being
 * taken apart generates order after order and looks exactly like one. The census measured the cost
 * - ten of fifteen liquidations over $50K missed in one BTC cascade - so a big order is never
 * dismissed on that signal, whatever the wallet has been doing. */
const exempt = Number(/HL_MAKER_EXEMPT_USD \?\? ([\d_]+)/.exec(liq)?.[1]?.replace(/_/g, ''));
if (!(exempt > 0 && exempt <= 100_000)) {
  fail(`the maker filter has no size exemption (${exempt}) - a cascade victim reads as a market maker`);
}
if (!/order\.usd < MAKER_EXEMPT_USD/.test(liq)) {
  fail('the size exemption is not applied where the maker filter drops a candidate');
}

if (bad) {
  console.error(`\nverify:hlfills - ${bad} problem${bad === 1 ? '' : 's'}\n`);
  process.exit(1);
}
console.log('verify:hlfills - the feed asks through the free door, bounds what a snapshot may replay, and measures over REST');
