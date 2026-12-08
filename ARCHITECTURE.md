# Architecture

## Process model

One process per venue group. Inside, a single event loop owns all state that
orders touch (books, inventory, open orders). Threads exist only for feed IO,
persistence, and telemetry — they communicate with the loop over bounded
SPSC rings and never touch live state.

```
        feed thread(s)                event loop                 io threads
   ┌────────────────────┐      ┌──────────────────────┐      ┌────────────┐
   │ ws reader          │ ring │ book apply           │ ring │ binlog      │
   │ seq-gap detect     │─────>│ quote update (A–S)   │─────>│ metrics     │
   │ normalize/dedupe   │      │ risk pre-trade       │      │ SDM server  │
   └────────────────────┘      │ exec router          │      └────────────┘
                               │ order/fill handling  │
                               └──────────────────────┘
```

## Tick-to-trade path

1. Feed frame lands on the feed thread; seq/nonce checked, normalized into a
   fixed-layout `Tick` (no per-frame allocation).
2. Ring hand-off into the loop.
3. Book apply (price-level arrays, no tree: ≤ 512 levels/side, bitmask walk).
4. Quote update: reserve price from EWMA vol, spread from A–S, inventory skew,
   position clamp from soft caps.
5. Risk pre-trade: hard caps, fat-finger, duplicate-order guard, kill-switch check.
6. Child orders sliced (POV/TWAP) and pushed to the gateway's order ring.
7. Gateway serializes (flatbuffers, preallocated buffers) and sends.

Nothing between (1) and (7) allocates, locks, or syscalls. Panic on the loop
is fatal by design: the kill switch fires on unwind, orders are pulled, and the
supervisor restarts the process.

## Determinism & replay

- Every input (feed frame, ack, fill, timer, SDM command) is journaled to the
  session binlog with its ingest timestamp *before* it is applied.
- Replay feeds the binlog through today's loop with wall-clock disabled; a
  session hash pins engine version + config.
- CI runs a 24-hour golden session through the risk stack on every PR; any
  divergence in orders or risk decisions fails the build.

## Failover

- The engine is stateless across restarts *given* the venue: on boot it
  downloads open orders + positions, reconciles against the binlog tail, and
  only then quotes. Mismatch beyond tolerance → safe mode (quote nothing, page).
- SDM (single deployment manager) runs on the box; `enginectl drain` pulls
  quotes without cancelling resting child orders, for clean handover.

## What v3 changed

v2 was the Python/asyncio prototype (retired, kept on the `v2-frozen` tag).
v3 moved quoting + risk into Rust, made the loop allocation-free, and made
replay the unit of correctness. The numbers in the README are v3 numbers.
