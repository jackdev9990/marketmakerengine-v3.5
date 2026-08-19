# Benchmarks

Reproducers in `crates/mme-core/benches/` and `crates/mme-bin/benches/`.
CI runs the smoke subset on every PR (failure = regression > 5 % on p99).

## Reference box

Ryzen 7950X3D, 64 GB, Linux 6.8, `isolcpus=2-7 nohz_full=2-7 rcu_nocbs=2-7`,
CPU governor performance, MEAS lock pages. The numbers below are that box,
not your laptop.

## Results (3.5.2)

| path                          | p50     | p99     | budget |
|-------------------------------|---------|---------|--------|
| tick → quote (same symbol)    | 1.4 µs  | 3.1 µs  | 10 µs  |
| tick → order on wire          | 3.8 µs  | 8.9 µs  | 25 µs  |
| fill → quote replacement      | 2.2 µs  | 5.6 µs  | 15 µs  |
| book rebuild (full snapshot)  | 41 ms   | 96 ms   | 250 ms |

p99s are the numbers that matter; p50 is there for the trend line only.

## How to run

```bash
cargo bench --bench hotpath -p mme-core
cargo bench --bench hotpath -p mme-bin -- --warm-up-time 3
```

Environment matters more than the code: run nothing else on the box, pin the
benches to the isolated cores, and take three runs an hour apart before you
believe a regression.

## History

- 3.1.0 (arena rewrite): tick→quote p99 22 µs → 3.4 µs. The win was allocation,
  not algorithm — see `ARCHITECTURE.md` "What v3 changed".
- 3.4.1 (timer wheel): TWAP drift 400 ms → 9 ms by scheduling against ingest ts.
