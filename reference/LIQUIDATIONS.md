# The liquidation lane - feed, map, and what the venue will and will not tell you

Written 2026-08-24, after the night the feed went from publishing a seventh of what happened to
publishing nearly all of it. This is the note to read before touching `src/live/hlLiq.ts`,
`src/live/hlFillsWs.ts`, `src/live/hlTwap.ts` or `web/lib/liqmap-view.js` - it records what was
measured, so nobody spends another evening re-deriving it.

## What Hyperliquid publishes, and what it does not

There is **no global liquidation stream**. Three routes look like one and are not:

- **The HLP vault has no fills at all**, and the liquidator address has two liquidations in two
  thousand fills over three months, because the backstop path is rare. Neither is a feed.
- **The makers who absorb a liquidation never see it.** Eight of the busiest wallets on the tape,
  three hours of their fills each: not one `liquidation` object between them. The field is on the
  victim's own fill and nowhere else, so there is no small set of accounts to watch.
- **The chain's own action stream does not carry it.** `wss://rpc.hyperliquid.xyz/ws` with
  `{type:'explorerTxs'}` is a global feed of every signed action - 872 rows in a minute, all
  order / cancel / cancelByCloid / evmRawTx / batchModify / noop. A forced close is the
  clearinghouse acting, not an account signing, so it is not there. (That stream IS how TWAP
  placements and large deposits are found - see `hlChain.ts` - which is exactly why it invites
  this idea.)

What exists instead: every fill in `userFills` carries a `liquidation` object when it was forced,
and the public `trades` stream names both counterparties of every trade. So the shape is: watch the
tape, take the aggressor, ask that wallet whether its fill was forced.

## The lookup channel is a websocket, not the REST endpoint

`userFillsByTime` is one of the venue's heavy calls and the liquidation map runs on the same IP, so
the adaptive REST ceiling had settled at **30 lookups a minute against a tape that names 251
distinct aggressors a minute**. That is why, on 2026-08-23, the reference channel published 21
liquidations over $50K and this feed published 3.

The `userFills` **subscription** is public - any address - and it opens with a snapshot of that
wallet's last thirty fills carrying the same `liquidation` object. Measured before it was built:

- the fifteen-user cap is **per connection, not per IP**: three sockets each accepted fifteen.
- one socket rotated sixty wallets in 14.2 seconds - 254 a minute - with zero errors.
- the snapshot reaches a median of four hours back; a REST lookup asked about three minutes.

So `hlFillsWs.ts` is a pool of sockets rotating wallets through their slots: subscribe, take the
snapshot, unsubscribe, next. It spends nothing from the /info weight budget. Production runs it at
320 rotations a minute over four sockets, twelve slots each - the margin under fifteen is what
stops a slot being reused before its unsubscribe has settled, which the venue answers with
"Cannot track more than 15 total users".

Two things ride on top:

- **At-risk wallets hold a slot** instead of being polled. The map already knows who is standing at
  their liquidation price; a liquidation is instantaneous and the rotation is a minute wide.
- **Thirty fills is not always the whole event.** When a snapshot names a liquidation the wallet is
  asked again over REST, which returns a window rather than a count, and the row is built from that.

## Hyperliquid liquidates in TRANCHES

The same wallet, coin and side appearing twice within a few seconds - splitting one in four, then
three in four - is not a bug in the burst window. Checked against the venue: XRP oid `...313482`,
one fill, $25.2K at 00:46:17.965, and oid `...367461`, eighteen fills, $100.8K at 00:46:21.002.
Same mark, different orders. A position is taken in steps, and two rows is what happened.

The burst window (`BURST_MS`, 4s) exists for a narrower reason: our own two transports can deliver
one order's fills separately. The key carries the order id, so the window can only ever merge an
order with itself.

## TWAPs: the zero hash

A quarter of the public tape carries `hash: 0x000...0`, and those trades appear in nobody's
`userFills`. Both facts have one cause - a TWAP slice is placed by no signed action, so it names no
transaction, and its fills live in `userTwapSliceFills`. So the tape names, for free, which wallet
is working a TWAP on which coin; `twapHistory` returns the order behind it (side, size, minutes).
Probing both sides of live zero-hash trades: the taker owns an activated TWAP every time, the maker
owns none.

`hlChain.ts` now also catches the **placement** itself off the explorer stream, which arrives
seconds before the first slice and sees TWAPs that never fill at all.

## The map

Two tabs, one instrument: candles, a price axis, and every level drawn as a horizontal bar from the
right edge. The heat field that used to be the first tab was removed on 2026-08-23 - it was built
from an archive sampled every few minutes, so it drew as dashes with holes in it, and it claimed a
history the data does not have.

Rules that are easy to break and hard to see:

- **A bar is capped at 4px** and never exceeds its bucket band. The hit test uses the BAND - capping
  the ink once capped the target, and the readout card silently stopped appearing.
- **The share crop is the chrome band's height.** It was a stale constant, so every posted image
  carried a strip of blank canvas.
- **The hits layer is the sixty loudest at or above $50K**, and lives on the levels tab only.
- The sweep walks 6,000 accounts (the leaderboard carries 43,617; six thousand reaches $317K of
  account value), and the at-risk set is re-read every minute so the levels price can actually
  reach stay fresh while the tail comes round in twenty-five.

## Every kind the reference channel prints

Counted off the twenty-day fixture (`tools/fixtures/hyperdash-flows-history.txt`), 3,997 messages:

| their label | rows | ours |
| --- | --- | --- |
| Liquidated Long / Short | 3,055 | yes |
| Liquidation Cascade | ~180 | **no - deliberately** |
| Imminent Long / Short Liquidation | 258 | yes |
| Large Deposit | 247 | yes |
| TWAP Started | 79 | yes |
| Large HYPE Staked / Unstake Initiated / Unstake Finalized | 28 | yes |
| `#COIN Buy: / Sell:` | 4 | **no - deliberately** |
| channel announcements, a news headline, an earnings print | ~7 | not data |

**The cascade summary was built, shipped and then removed.** It rolled a run of prints up in the
client on their own measured rule - two qualifying liquidations inside a minute, $100K between
them - and Gustav took it out after reading a screen of it. A tape is rows: a line that interrupts
them to restate the four above it as a total is a second voice, and in a real cascade it fired
again and again down the feed. The run of rows IS the cascade, and it reads as one. If the total
ever earns its place it belongs in the header, not in the column it is counting.

**The default is three kinds, not six.** Liquidations, imminent liquidations and TWAPs are what
the window opens on; deposits, staking and large closes are switches in the filter panel, off
until somebody asks for them. Same reasoning: money arriving and HYPE leaving the market are real
events and they are not the question a liquidation feed is opened to answer.

**The four Buy/Sell rows are not built, and the reason is that nothing in the fixture says what
they are.** They range $10.57M to $60.04M, which reads like a floor at ten million on a single
print - except that the same twenty days carry ten LIQUIDATIONS at or above ten million, and every
one of those is also a print. If the rule were "any fill over $10M" there would be fourteen rows,
not four. So the rule is something else: a desk filter like their deposit path, an order rather
than a fill, or a bar far higher than it looks. Four rows in twenty days is not worth inventing a
rule for, in a feed whose whole value is that its numbers were measured rather than chosen.

## THE `explorerTxs` STREAM IS A SAMPLE, NOT A FEED

Measured 2026-08-24, and it is the most useful thing in this document: captured forty-five seconds
of the stream with each transaction's own block height, then asked the explorer for those same
blocks.

| block | transactions the stream delivered | the block's own count |
| --- | --- | --- |
| 1121918029 | 1 | 3,486 |
| 1121918112 | 1 | 1,455 |
| 1121918195 | 1 | 1,897 |
| 1121918276 | 1 | 1,271 |
| ... eight sampled, all the same shape | 1 | 1,500-3,500 |

**About one twentieth of one per cent.** So:

- The **deposit** watcher is fine, because its primary source is the Arbitrum bridge poll -
  `eth_getLogs` for every USDC transfer into the bridge contract, which misses nothing. What
  arrives on the stream is a bonus on top of that.
- The **TWAP** watcher is fine for the same reason: it infers placements from the public trade
  tape's zero hash, and only uses the stream opportunistically.
- Anything that exists ONLY on the stream will essentially never be seen. **HYPE staking was built
  that way first and never fired.** It reads balances now.

Before wiring anything new to this stream, check whether the thing it reads has a complete source
somewhere else.

## Staking: read from balances, because there is no feed

`delegatorSummary` is one light `/info` call per address and carries the three numbers that matter.
A CHANGE in them is the event:

| what moved | the row |
| --- | --- |
| `delegated + undelegated` up past the floor | Staked |
| `totalPendingWithdrawal` up past the floor | Unstake Initiated |

**A wallet's first reading publishes nothing** - it establishes what that wallet already held.
Without that rule every restart republishes every staked balance on the leaderboard, and these are
eight-figure balances.

**The walk is written to disk with the queue**, and that is not an optimisation. A lap of six
thousand accounts takes about forty minutes and this box is deployed to every few minutes by
several sessions at once: started from zero each time, the walk never finished, so the rotation
that publishes rows never began. Observed as `watching: 0` with `known` climbing to two hundred and
resetting. The map's sweep made exactly the same mistake three hours earlier - anything on this box
that walks a long list has to write down where it got to. The baselines travel with it, so a wallet
whose balance moved during a deploy is compared against what it held before the deploy and the
event is published late rather than lost.

**Who is worth asking**: the map already keeps the leaderboard's top accounts and already pays for
that list. Of four hundred of them, 170 stake at all and 124 hold at least 100K HYPE - and a wallet
holding less than the floor cannot produce a row above it. So the pass is two-tier, the same shape
as the map's own hot-account pass: a slow walk of everybody to learn who qualifies, and a fast
rotation over the largest of those. They **share the budget** rather than queue, because the walk
takes hours and the rotation is the part that publishes.

**THE /info BUDGET ON THIS BOX HAS NO ROOM, and that is the constraint the design is built around.**
The governor (additive increase, halve on a 429) settles at its FLOOR of twenty asks a minute:
everything above that is refused, because the map's sweep - the thing the levels actually rest on -
has already spent the budget. Twenty a minute over 1,860 wallets is an hour and a half a lap, which
is not a live feed. So the rotation is capped at the **300 largest holders**: a row needs 100K HYPE
to MOVE, and the reference channel's twenty-eight rows in twenty days came from about fifteen
distinct addresses. Three hundred is a lap every fifteen minutes at the floor rate.

If this box ever gets its own /info budget - a second IP, or a node - `HL_STAKE_WATCH_MAX` and the
sweep's six thousand are the two lines to spend it on.

**Not `tokenDelegate`**, and not `cDeposit`/`cWithdraw` either: those are the transaction shapes,
and the same wallet signs `cDeposit` and then `tokenDelegate` minutes later for the same amount to
pick a validator. Reading balances sidesteps the double entirely.

Nothing on the chain marks the moment a withdrawal matures - no transaction is signed for it. The
reference channel does not read it either, it schedules it, and its own history says so: five
initiated/finalized pairs inside the fixture, all seven days apart to the second.

**The venue says the same thing, and says it 208 times.** `delegatorHistory` records a withdrawal
twice - `phase: "initiated"` and later `phase: "finalized"` - so the queue is measurable directly:
190 staking wallets off the map's own leaderboard, 208 pairs matched by wallet and amount, every
one 7.00000 days apart, worst 1.1 seconds. So the queue is remembered on disk and replayed at
`+7d`. On disk because a seven-day timer in memory, on a box that deploys several times a day,
never fires.

That second ledger record is also the alternative to scheduling, and it is deliberately not used:
it is readable only per address, so it means polling wallets to learn something already known the
moment the withdrawal was signed.

The floor is **100,000 HYPE - a floor in coin, not in dollars**. Their smallest row is $5.55M and a
$6.15M row also appears, so no dollar threshold separates them; every one of the twenty-eight rows
is at or above 100.0K HYPE and three are exactly that.

**The rate, for reading the counters**: 190 staking wallets off the map's leaderboard produced ten
ledger records in twenty-four hours between them, and none in the last hour. Almost all of that is
far under the floor. `stake.reads` climbing against a flat `stake.baselines` is the shape of a
working pass; a row is expected about one and a half times a day.

The fixtures `verify:stake` drives the watcher with are real amounts from two real transactions
(`0xfb599be4` staking 3,019,063.17 HYPE, `0x6ada5cd6` queueing 169,578.43), read back from
`delegatorHistory` and confirmed against `txDetails`.

## Gates

- `npm run verify:hlfills` - the coverage invariants: the cheap door first, the ceiling is not the
  gate, a snapshot's reach is bounded, an event is measured over REST, the slot cap, the governor.
- `npm run verify:liqmap` - the map's geometry: band-not-ink hit test, the bar cap, the share crop,
  the DOM readout, the hits floor, the ladder's direction, one money grammar.
- `node tools/verify-mapdrive.mjs` - drives the view (hover, wheel, drag, reset, latch, timeframe,
  both tabs, a market change) against a running server. Not in `check`: it needs live data.
- `npm run verify:stake` - drives the staking watcher with four real transactions from the venue,
  end to end: a `tokenDelegate` produces nothing, a `cDeposit` reconciles to the amount
  `delegatorHistory` reports for the same hash, the doubled stream is one row, and a `cWithdraw` is
  queued, written, and matures into its own row on a shortened clock.
- `npm run verify:flowsfilters` - every publish threshold re-derived from the fixture, including
  the staking floor in coin and the seven-day pairing that says a finalization is scheduled.
- `npm run verify:feeddrive` - where the feed is LOOKING when it finishes opening. It settled
  twenty-eight pixels short of the bottom, four outside the stick threshold, and stayed unstuck.
- `node tools/_liqcensus.mjs [minutes]` - the measuring instrument. Asks about EVERY taker on the
  top hundred coins with no floor and no filter, over its own sockets, and diffs what it found
  against what production published in the same window.

## Knobs

| env | default | what it does |
| --- | --- | --- |
| `HL_FILLS_SUBS_MIN` | 320 | rotations a minute on the lookup channel |
| `HL_FILLS_SOCKETS` | 4 | sockets in the pool (12 slots each) |
| `HL_LIQ_PROBE_USD` | 2000 | order size that raises a candidate |
| `HL_LIQ_COINS` | 100 | main-dex markets on the tape (plus `HL_LIQ_DEX_COINS`, 12 of `xyz`) |
| `HL_BURST_MS` | 4000 | how long one order's fills may straggle |
| `HL_WS_REACH_MS` | 900000 | how far back a snapshot may publish |
| `LIQMAP_WHALES` | 6000 | accounts in the sweep |
| `LIQMAP_HOT_ACCOUNTS` | 40 | at-risk accounts re-read every minute |
| `LIQMAP_STOP_ORDER_MIN_USD` | 10000 | floor on a single resting stop |
| `HL_STAKE_HYPE` | 100000 | staking floor, in HYPE rather than dollars |
| `HL_STAKE_ASKS_MIN` | 150 | CEILING on `delegatorSummary` calls a minute; the pass finds its own rate under it (additive increase, halve on a 429) and on this box settles at the floor |
| `HL_STAKE_ASKS_FLOOR` | 20 | the rate it will not go below |
| `HL_STAKE_WATCH_MAX` | 300 | largest holders in the fast rotation |
| `HL_STAKE_DISCOVER_MS` | 1 day | how often the slow walk re-reads everybody |
| `HL_STAKE_PRICE` | unset | a fixed HYPE mark, so a gate need not ask the venue for one |
| `HL_UNSTAKE_MS` | 7 days | the queue a withdrawal waits in |
| `HL_UNSTAKE_PATH` | data/hl/pending-unstakes.json | where the queue lives (overriding it also lifts the recorder-lock guard, for gates) |

## Still open

- The census's own numbers are the only honest measure of coverage, and it needs a busy market to
  say much: on a quiet night it finds two hundred events of which none clear $50K.
- **The staking watcher has not yet seen a live event**, and at about one and a half a day it may
  be a while. `stake.reads` and `stake.watching` say whether the pass is working; `stake.staked`
  and `stake.unstakeInitiated` say whether anything happened. Rows should appear within a day or
  two, and `watching` should settle near 1,800 once the first discovery walk completes.
- **A staking row is up to fifteen minutes late**, and the wallets outside the top three hundred
  holders are not watched at all. Both are the /info budget, not the design; see above.
- The map's sweep is a sample by construction. Six thousand accounts is not the book; a venue-wide
  picture needs a node.
