# marketmakerengine

**v3.5** — low-latency, multi-venue market making engine for perpetual futures.

![CI](https://github.com/jackdev9990/marketmakerengine-v3.5/actions/workflows/ci.yml/badge.svg)
![rust](https://img.shields.io/badge/rust-1.79.0-informational?logo=rust)
![license](https://img.shields.io/badge/license-BSL--1.1-blue)

marketmakerengine runs continuous two-sided quoting on perpetual futures venues
from a single process: an event-driven core fed by normalized market data, an
inventory-aware quoting model (Avellaneda–Stoikov with adaptive skew), a
pre-trade risk stack with a hardware-grade kill switch, and a child-order
execution layer (POV / TWAP) on top of venue gateways.

It has been trading production flow since v2.1 (2024-03). v3.x is the
arena-allocated rewrite: zero allocation on the hot path, tick-to-trade
p99 under 9 µs on the reference box, and replayable determinism — every
production session can be replayed tick-exact against the risk stack.

---

## Architecture

```mermaid
flowchart LR
    subgraph feed[Market data]
        WS[venue feeds] --> N[normalizer / book builder]
    end
    subgraph core[Engine, single event loop]
        N --> Q[quoting\nAvellaneda–Stoikov]
        INV[inventory + PnL] --> Q
        Q --> R[pre-trade risk]
        R --> X[execution router\nPOV / TWAP slicing]
    end
    X --> G[gateway: order entry]
    G --> V[(venue)]
    V --> WS
    K[kill switch] -.-> R
```

- **`crates/mme-core`** — domain types, L2 book, allocation-free primitives.
- **`crates/mme-gateway`** — venue traits, websocket feed, reconnect/backoff, mock venue for replay.
- **`crates/mme-strategy`** — quoting models. A–S reserve price + optimal spread, inventory skew.
- **`crates/mme-risk`** — limits, fat-finger, notional/position caps, kill-switch state machine.
- **`crates/mme-exec`** — routing and child-order slicing (POV, TWAP).
- **`crates/mme-telemetry`** — tracing, Prometheus counters, realtime PnL.
- **`crates/mme-bin`** — the engine binary: config, boot, event loop, graceful shutdown.
- **`pyctl/`** — operator tooling: PnL reports, session replay, pre-flight sanity checks.

## Quickstart

```bash
# sandbox (paper venue, no keys needed)
cargo run --release -p mme-bin -- --config configs/engine.sandbox.yaml

# run the full test suite + determinism replay
cargo test --workspace
python pyctl/replay.py --session sessions/2026-12-08T1430.binlog --against live
```

Configuration lives in `configs/`. Risk limits are enforced at two layers
(strategy-side soft caps, gateway-side hard caps) — see `docs/risk-controls.md`.

## Performance

Reference box: Ryzen 7950X3D, kernel 6.8, `perf` pinned isolcpus, UDP feed.

| path                          | p50     | p99     |
|-------------------------------|---------|---------|
| tick → quote (same symbol)    | 1.4 µs  | 3.1 µs  |
| tick → order on wire          | 3.8 µs  | 8.9 µs  |
| fill → quote replacement      | 2.2 µs  | 5.6 µs  |
| steady-state book rebuild     | 41 ms   | 96 ms   |

Methodology and reproducers: `docs/benchmarks.md`.

## Production posture

- **Determinism**: every session writes a binary log; `pyctl/replay.py` re-runs
  any incident tick-exact through today's risk stack before a fix ships.
- **Kill switch**: tripped on drawdown, fat-finger, stale feed, or manual SDM
  command; transitions are persisted before orders are pulled (see `mme-risk/src/kill.rs`).
- **No allocation on the hot path**: arenas sized at boot, `#![forbid(unsafe_code)]`
  except `mme-core/src/arena.rs` (reviewed, fuzzed).

## Repository layout

```
├── crates/          # the engine (Rust workspace, 7 crates)
├── configs/         # per-environment engine + instrument config
├── docs/            # runbook, benchmarks, risk controls
├── pyctl/           # operator tooling (Python)
├── docker-compose.yml
└── Cargo.toml
```

## License

Business Source License 1.1 — free to inspect, not free to run in production.
Change date: 2029-01-01 → GPL-3.0-or-later. See `LICENSE`.
