# Changelog

All notable changes to marketmakerengine. Versions follow semver; the market
does not, so we err on the side of shipping less.

## [3.5.2] — 2026-12-08

### Fixed
- `gateway`: nonce regression on resume after reconnect could replay one stale
  order amendment; sequence is now monotonic across reconnects (#612)
- `risk`: fat-finger check compared raw size against the *quote* lot instead of
  the base lot on inverse instruments — orders ≥ 50 BTC were rejected with
  `E_FATFINGER` on BTC-PERP since 3.5.0 (#619, found by replay, not by the market)
- `exec`: POV slicer could emit one child order past the parent cap on the final
  slice; cap is now enforced pre-emission

### Changed
- binlog format bumped to v4 (adds venue seq to timer events); reader accepts v3

## [3.5.1] — 2026-11-27

### Fixed
- `strategy`: EWMA vol under-estimated after a feed stall because stale ticks
  kept the halflife warm; stall detection now freezes vol until the feed is live
- `telemetry`: PnL counter double-counted fees on amended fills

## [3.5.0] — 2026-11-14

### Added
- inventory skew model v2: skew now decays with realized-notional half-life,
  not fixed window (#587)
- `enginectl drain` — pull quotes, keep resting child orders (clean handover)
- per-instrument quote-throttle config (`max_quote_updates_per_s`)

### Changed
- arenas sized from config, not symbol count × constant (boxes with 40+
  instruments no longer over-allocate 3 GB)
- **BREAKING**: `configs/engine.*.yaml` schema v3; `migrate_config.py` in pyctl

## [3.4.3] — 2026-10-02

### Fixed
- reconnect storm after venue maintenance: backoff now respects the venue's
  published maintenance window instead of hammering (#540)
- kill-switch pull raced with in-flight child order; pull now waits for the
  gateway's cancel-ack or 2 s timeout, whichever first

## [3.4.2] — 2026-09-11

### Fixed
- book rebuild used the venue's snapshot *seq* against our *nonce* — safe under
  normal ops, wrong after a manual reset; reconciliation now keyes on venue seq

## [3.4.1] — 2026-08-19

### Fixed
- TWAP slices drifted up to 400 ms under load (timer wheel granularity); the
  slicer now schedules against the ingest timestamp, not the dispatch one

## [3.4.0] — 2026-08-03

### Added
- chaos harness: feed stalls, dup frames, out-of-order books, venue 5xx
- Prometheus histograms for tick→quote and quote→wire per stage

## [3.3.4] — 2026-06-21

### Fixed
- first production incident of v3: order-id collision after rollover at
  2^40 ids; ids are now time-segmented (per-hour prefix) (#471)

## [3.3.0] — 2026-05-09

### Added
- POV execution algo
- soft caps: strategy clamps quoting before hard caps reject

## [3.2.0] — 2026-03-15

### Added
- deterministic replay (`pyctl/replay.py`), golden session in CI
- kill-switch state machine persisted pre-pull

## [3.1.0] — 2026-02-08

### Added
- arena allocation on the loop; `#![forbid(unsafe_code)]` everywhere but arena

## [3.0.0] — 2026-01-19

- Rust rewrite of quoting + risk (v2's Python loop kept as reference on `v2-frozen`)
- **BREAKING**: config, binlog, SDM API all change; migration guide in `docs/`

## [2.1.0] — 2024-03-04

- first production version (asyncio, single venue)
