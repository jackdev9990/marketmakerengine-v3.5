#!/usr/bin/env bash
#
# Pull yesterday's completed archive into the warehouse, once a day.
#
# WHY THIS EXISTS. The server records the live tape, so today's bars are correct while it runs -
# but they live in the recorder, not on disk. The archive shipped with the deploy ends the day
# before it was made. Without a nightly catch-up the warehouse never grows, so every day that
# passes becomes a permanent hole: the live recorder has moved on to the next day, and nothing
# ever writes the one it left behind. A restart at the wrong moment loses the current day too.
#
# It asks for the last few days rather than exactly yesterday. The exchange archive lags by up to
# a day and occasionally by more, so a job that only ever tries yesterday will silently skip a day
# that was not published in time and never come back for it. Re-fetching a day already held is
# cheap and idempotent; missing one is not recoverable without noticing first.
set -euo pipefail

cd /opt/liquiditycharts

DAYS="${DAYS:-4}"
SYMBOL="${SYMBOL:-bybit:BTCUSD}"

# The tick and timeframe pairs the deployed chart reads: data/bars/<venue>/<symbol>/t<tick>_<tf>/
GRIDS=("1 1" "5 5" "10 15")

from=$(date -u -d "${DAYS} days ago" +%F)
to=$(date -u -d "1 day ago" +%F)

echo "[catchup] $(date -u +%FT%TZ)  ${SYMBOL}  ${from} -> ${to}"

for grid in "${GRIDS[@]}"; do
  read -r tick tf <<< "$grid"
  echo "[catchup] grid t${tick}_${tf}m"
  # A failure on one grid must not abandon the others: a partial catch-up is still better than
  # none, and the next run will retry whatever did not land.
  if ! npx tsx src/cli/backfill-range.ts "$SYMBOL" "$from" "$to" "$tick" "$tf"; then
    echo "[catchup] grid t${tick}_${tf}m FAILED, continuing" >&2
  fi
done

echo "[catchup] done. warehouse now holds:"
for grid in "${GRIDS[@]}"; do
  read -r tick tf <<< "$grid"
  dir="data/bars/bybit/BTCUSD/t${tick}_${tf}m"
  [ -d "$dir" ] && echo "  t${tick}_${tf}m  $(ls "$dir"/*.ndjson 2>/dev/null | wc -l) days, newest $(ls "$dir"/*.ndjson 2>/dev/null | tail -1 | xargs -r basename)"
done
