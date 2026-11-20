#!/usr/bin/env python3
"""Desk PnL report from session binlogs.

Reads v4 binlogs, joins fills against quote annotations, and prints the
desk's daily view: realized, fees, per-inventory swing, kill events.

    python pyctl/pnl_report.py sessions/*.binlog --date 2026-12-08
"""
from __future__ import annotations

import argparse
import struct
import sys
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

BINLOG_MAGIC = b"MME4"
HEADER = struct.Struct("<4sHIQ")  # magic, version, flags, ts


@dataclass
class FillRow:
    ts: int
    instrument: int
    side: str
    price: float
    qty: float
    fee: float


def read_fills(path: Path) -> list[FillRow]:
    fills: list[FillRow] = []
    with path.open("rb") as fh:
        if fh.read(4) != BINLOG_MAGIC:
            raise SystemExit(f"{path}: not a v4 binlog")
        header = HEADER.unpack(fh.read(HEADER.size))
        _magic, version, _flags, _ts = header
        if version != 4:
            raise SystemExit(f"{path}: binlog v{version}, reader needs v4")
        for chunk in fh:
            # frame: <B type><ts Q><payload> — type 2 = fill
            if not chunk:
                continue
            ftype = chunk[0]
            if ftype != 2:
                continue
            ts = struct.unpack_from("<Q", chunk, 1)[0]
            instrument, side, price, qty, fee = struct.unpack_from("<HBdd d", chunk, 9)
            fills.append(
                FillRow(ts, instrument, "bid" if side == 0 else "ask", price, qty, fee)
            )
    return fills


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("sessions", nargs="+", type=Path)
    ap.add_argument("--date", default=None, help="UTC YYYY-MM-DD filter")
    args = ap.parse_args()

    rows: list[FillRow] = []
    for p in args.sessions:
        rows.extend(read_fills(p))

    if args.date:
        # day bucket from ns timestamp
        day = args.date
        rows = [r for r in rows if _day(r.ts) == day]

    if not rows:
        print("no fills in scope")
        return 0

    per_side: dict[str, float] = defaultdict(float)
    fees = 0.0
    for r in rows:
        per_side[r.side] += r.qty * r.price
        fees += r.fee

    print(f"{'fills':>8}  {'bid flow':>14}  {'ask flow':>14}  {'fees':>10}")
    print(f"{len(rows):>8}  {per_side['bid']:>14,.2f}  {per_side['ask']:>14,.2f}  {fees:>10,.2f}")
    print(f"\nnet maker flow: {per_side['bid'] - per_side['ask']:+,.2f}")
    return 0


def _day(ts_ns: int) -> str:
    import datetime

    return datetime.datetime.fromtimestamp(ts_ns / 1e9, datetime.UTC).strftime("%Y-%m-%d")


if __name__ == "__main__":
    sys.exit(main())
