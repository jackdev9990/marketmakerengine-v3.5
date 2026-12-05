# Contributing (internal)

This repo is developed by the desk team. External PRs are read but the bar is
"you can show it works on live-shaped data" — see below.

## Branches

- `main` — shippable at all times. The deploy pipeline tags `main` HEAD nightly
  into staging and runs the golden-session replay.
- feature branches: `feat/<ticket>-<slug>`, fixes: `fix/<ticket>-<slug>`.

## The rules that matter

1. **No merge without replay.** CI runs the 24 h golden session through the
   changed loop. If order flow or risk decisions diverge from `main`, the PR
   needs an explicit justification in the description.
2. **No allocation on the hot path.** New loop code needs an `allocs = 0`
   line from `cargo bench --bench hotpath` in the PR.
3. **Risk changes need a second reviewer from risk**, not just the desk.
4. **Every incident gets a replay check** before the fix is merged: the
   reproducibility claim goes in the PR description with the session hash.

## Benchmarks are part of review

`cargo bench --bench hotpath` runs in CI. A PR that regresses tick→wire p99
by >5 % without a compensating feature lands only with desk-head sign-off.

## Commits

Conventional-ish, imperative, ticket where one exists:
`fix(gateway): monotonic nonce across reconnect (#612)`.

We squash on merge; the PR title becomes the commit subject.
