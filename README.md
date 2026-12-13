[![Version](https://img.shields.io/badge/version-3.5.2-blue)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

# marketmakerengine

`marketmakerengine` is a low latency market making engine for crypto
perpetuals, written in Rust. It quotes two-sided with an
Avellaneda-Stoikov model, passes every order through a pre-trade risk
check and a kill switch before it reaches the venue, and writes each
session to a log that can be replayed tick by tick. On our reference box
it gets from a tick to an order on the wire in about 9 µs at p99.

The venue adapters for the exchanges we trade on are not in this
repository. The engine, a mock venue and a sandbox config are, and the
sandbox runs without keys or a network connection.

## The workspace

- `mme-core`: fixed-point price and quantity types, the order book, the
  session log format.
- `mme-gateway`: the venue trait, the websocket feed with sequence gap
  detection and reconnect backoff, the mock venue.
- `mme-strategy`: the Avellaneda-Stoikov model. It proposes quotes and
  never sends anything itself.
- `mme-risk`: position and notional caps, the duplicate order check, the
  kill switch.
- `mme-exec`: order routing and POV/TWAP slicing.
- `mme-telemetry`: counters, latency histograms, PnL.
- `mme-bin`: the `marketmakerengine` binary. Config, boot reconciliation,
  the event loop.

Version 2 was a Python prototype. Version 3, the one in this repository,
moved quoting and risk into Rust. [ARCHITECTURE.md](ARCHITECTURE.md) has
the thread model and the tick-to-trade path.

## Running it

You need Rust 1.79 (the toolchain file pins it). It runs on Linux and
macOS. The control socket is a unix socket, so there is no Windows build.
Python 3 is only needed for the scripts in `pyctl`, and they use the
standard library only.

From source:

1. `git clone https://github.com/jackdev9990/marketmakerengine-v3.5.git`
2. `cargo build --release`
3. `cargo run --release -p mme-bin -- --config configs/engine.sandbox.yaml`

That runs the engine against the mock venue: it quotes, the orders go
through the risk stack, and it shuts down cleanly. For a real venue, copy
`configs/engine.prod.yaml`, point `feed_url` and `order_url` at the
venue, and plug in your own gateway.

With Docker, `docker compose up` builds the image and runs the same
sandbox config.

Tests: `cargo test --workspace`.

## Configuration

Three YAML files in `configs/`:

- `engine.sandbox.yaml` and `engine.prod.yaml` are the engine configs.
  `venue`, `feed_url` and `order_url` say where it trades, `session_dir`
  where the session logs go.
- `instruments.yaml` is the instrument table: tick size, minimum
  quantity, fees, and whether the contract is inverse. The `id` of each
  instrument ends up in the session log, so never renumber them.

Inside an engine config:

- `risk`: `max_position`, `max_order_notional` and `max_open_notional`
  are hard caps, and an order that breaks one is rejected.
  `soft_cap_fraction` is the soft one. When the position gets that close
  to `max_position`, the engine stops refreshing its quotes.
  `dedup_resting` rejects a second order at a price where one is already
  resting.
- `kill`: `drawdown_usd` and `drawdown_window_s` trip the kill switch.
  `feed_stale_ms` puts the engine in safe mode when the feed goes quiet.
  `cooldown_sec` is the cool-down.
- `quoting`: the Avellaneda-Stoikov parameters. `gamma` and `kappa` set
  the spread, with `spread_floor_ticks` and `spread_ceiling_ticks` as the
  bounds. `sigma_halflife_s` is the volatility estimate.
  `skew_ticks_per_unit` and `skew_halflife_s` say how hard the quotes
  lean against inventory. `clip_qty` is the size on each side.

## Risk and the kill switch

Risk is checked twice. The strategy clamps its quotes against the soft
cap, and the risk stack rejects anything that breaks a hard cap. The
order of the hard checks matters and is written up in
[docs/risk-controls.md](docs/risk-controls.md).

The kill switch has four states: live, safe mode, pulling and tripped.
Safe mode stops new quotes and leaves resting orders alone. Tripped
cancels everything and stays that way until an operator re-arms it.
Every change of state is written to the session log before the engine
acts on it, so a crash in the middle of a pull replays as a tripped
switch.

## Replay

Every input the engine sees, feed frames, acks, fills, timers and
operator commands, is written to a session log (binlog format v4).
`pyctl/replay.py` runs a session back through the current engine and
diffs every decision against what the engine did at the time. We don't
merge a change to the event loop or the risk stack without a clean
replay.

## Performance

Measured on our reference box, a Ryzen 7950X3D under Linux 6.8:

| Path | p50 | p99 |
| --- | --- | --- |
| Tick to quote | 1.4 µs | 3.1 µs |
| Tick to order on the wire | 3.8 µs | 8.9 µs |
| Fill to quote replacement | 2.2 µs | 5.6 µs |
| Full book rebuild | 41 ms | 96 ms |

The environment matters more than the code here.
[docs/benchmarks.md](docs/benchmarks.md) has the setup.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md): threads, the tick-to-trade path,
  failover
- [docs/runbook.md](docs/runbook.md): what to do when it won't boot, the
  feed is stale, or the kill switch trips
- [docs/risk-controls.md](docs/risk-controls.md): the full check matrix
- [docs/benchmarks.md](docs/benchmarks.md): how the numbers above were
  measured
- [CHANGELOG.md](CHANGELOG.md): every version back to 2.1.0

## Contributing

External pull requests get read. The bar is that you can show the change
works on live-shaped data, and two rules hold for everyone: no
allocation on the hot path, and a change to the event loop or the risk
stack comes with a clean replay. Details are in
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
