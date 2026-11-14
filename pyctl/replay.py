#!/usr/bin/env python3
"""Session replay: run a production binlog through today's engine and diff
every decision against the session's own decisions.

This is the unit of correctness (CONTRIBUTING rule 1). A session that cannot
replay clean does not get a fix merged on top of it.

    python pyctl/replay.py --session sessions/2026-12-08T1430.binlog --against live
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path


def session_hash(path: Path) -> str:
    """Engine version + config pin. First 4 KiB is enough to identify."""
    h = hashlib.sha256()
    with path.open("rb") as fh:
        h.update(fh.read(4096))
    return h.hexdigest()[:16]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--session", required=True, type=Path)
    ap.add_argument("--against", choices=["live", "baseline"], default="live")
    ap.add_argument("--engine", default="target/release/marketmakerengine")
    ap.add_argument("--max-divergence", type=int, default=0,
                    help="allowed decision diffs (0 = byte-exact)")
    args = ap.parse_args()

    if not args.session.exists():
        print(f"session not found: {args.session}")
        return 2
    if not Path(args.engine).exists():
        print(f"engine binary not found: {args.engine} (cargo build --release first)")
        return 2

    print(f"session: {args.session.name}  hash: {session_hash(args.session)}")
    print(f"mode:    replay vs {args.between(args) if False else args.against}")

    # The engine's replay mode reads the binlog on stdin, writes decision
    # events on stdout as JSON lines; both are stable formats (binlog v4).
    proc = subprocess.run(
        [args.engine, "replay", "--input", str(args.session), "--diff-mode", args.against],
        capture_output=True,
        text=True,
        timeout=1800,
    )
    if proc.returncode != 0:
        print(proc.stderr[-4000:])
        print("REPLAY FAILED (engine error)")
        return 1

    try:
        report = json.loads(proc.stdout.splitlines()[-1])
    except (ValueError, IndexError):
        print("REPLAY FAILED (no report line)")
        return 1

    diverged = report.get("decision_diffs", 0)
    total = report.get("decisions", 0)
    print(f"decisions compared: {total}")
    print(f"decision diffs:     {diverged} (allowed {args.max_divergence})")

    if diverged > args.max_divergence:
        print("REPLAY FAILED")
        return 1
    print("REPLAY OK")
    return 0


def between(args: argparse.Namespace) -> str:  # pragma: no cover
    return args.against


if __name__ == "__main__":
    sys.exit(main())
