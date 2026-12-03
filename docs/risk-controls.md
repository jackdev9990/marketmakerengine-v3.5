# Risk controls

Two layers, same config struct, different roles.

## Layer 1 — strategy side (soft)

`soft_cap_fraction`: when the *projected* position comes within this fraction
of `max_position`, the model stops refreshing quotes (SafeMode) before the
hard layer ever rejects. The desk should almost never see hard rejections;
a steady stream of them means the soft layer is mis-tuned.

## Layer 2 — gateway side (hard)

Checked in this order (order is load-bearing, see `mme-risk/src/lib.rs`):

| # | check             | reject code             |
|---|-------------------|-------------------------|
| 1 | kill switch       | PullAll                 |
| 2 | order notional    | `E_MAX_ORDER_NOTIONAL`  |
| 3 | position cap      | `E_POSITION_CAP`        |
| 4 | soft clamp        | SafeMode                |
| 5 | open notional     | `E_OPEN_NOTIONAL`       |
| 6 | duplicate resting | `E_DUPLICATE_RESTING`   |

Fat-finger (price-vs-mid, bps) runs upstream where the mid is; the static
notional cap here is the second net, not the first.

## Kill switch states

`Live → SafeMode → Pulling → Tripped`. SafeMode holds the position with
resting orders; Pulling cancels everything and is terminal; Tripped requires
a named operator to arm. Every transition is journaled **before** the loop
acts on it (persist-before-pull).

## Change procedure

Any change here is a risk change: two reviewers from risk, replay of the
golden session, and a note in `CHANGELOG.md` with the incident or desk
request that motivates it.
