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

## Gates

- `npm run verify:hlfills` - the coverage invariants: the cheap door first, the ceiling is not the
  gate, a snapshot's reach is bounded, an event is measured over REST, the slot cap, the governor.
- `npm run verify:liqmap` - the map's geometry: band-not-ink hit test, the bar cap, the share crop,
  the DOM readout, the hits floor, the ladder's direction, one money grammar.
- `node tools/verify-mapdrive.mjs` - drives the view (hover, wheel, drag, reset, latch, timeframe,
  both tabs, a market change) against a running server. Not in `check`: it needs live data.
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

## Still open

- The census's own numbers are the only honest measure of coverage, and it needs a busy market to
  say much: on a quiet night it finds two hundred events of which none clear $50K.
- The map's sweep is a sample by construction. Six thousand accounts is not the book; a venue-wide
  picture needs a node.
