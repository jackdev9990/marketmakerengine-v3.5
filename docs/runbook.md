# Runbook

The desk runs this from the phone. Keep it that way.

## Engine will not boot

1. `marketmakerengine` exits in the first second → read the error line. 90 %
   is config schema (check `CHANGELOG` for **BREAKING**) or instruments file.
2. `reconcile gate failed: N orders missing on venue` — the venue lost orders
   we think we have (or the binlog tail is stale). **Do not delete state.**
   Run `pyctl/replay.py` on the last session, then page the quant on call.
3. Feed URL unreachable from the box → venue status page; if maintenance, set
   `maintenance_utc` in the feed policy and wait it out.

## Feed stale / safe mode

Safe mode is not an emergency: quotes stop, resting stays, the position is
frozen. The engine pages once, not repeatedly.

- If the venue came back and the engine is still safe 60 s later → `enginectl arm-once`
  (drains journal, re-arms) — only after the feed shows live ticks in the UI.
- Feed stale + kill tripped + pull complete → treat as a kill switch event (below).

## Kill switch event

1. Check the journal line: `KILL SWITCH TRIPPED cause=...`.
2. **Do not re-arm from the box.** Re-arming is an operator verb with a name
   on it (`enginectl arm --operator <you>`); the journal keeps it.
3. Drawdown: replay the window before re-arming. A drawdown the engine cannot
   explain is a drawdown that repeats.
4. FeedStale kill: see above; re-arm only on a live feed.

## Position mismatch at boot

The boot gate refuses to quote on any missing/unknown order (dust tolerance:
≤ 2 orders, cancelled silently). If you see the refusal twice in a row,
something at the venue is mutating orders — stop the process, do not re-arm,
open the venue's audit log and reconcile by hand.

## Metrics

`curl box:9100/metrics | grep mme_` — the two histograms to watch:
`mme_tick_to_quote_seconds` p99 and `mme_quote_to_wire_seconds` p99.
Either above 25 µs sustained → check the box (CPU steal, arena sizing), not the code.

## Known non-issues

- `E_FATFINGER` on inverse instruments ≥ 50 BTC: fixed in 3.5.2 (#619). If you
  see it on 3.5.2, it is a real fat finger. Believe the check.
- One dust cancel at boot: the tolerance path. Not a bug.
