#!/usr/bin/env bash
# Backfill a set of symbols in sequence.
#
# Sequential on purpose: the venues rate-limit, and one polite stream per host finishes sooner than
# several throttled ones. Each entry is "venue:SYMBOL tick tfMinutes days".
#
#   bash tools/backfill-set.sh
set -u

DAYS="${DAYS:-180}"
END=$(node -e "const d=new Date();d.setUTCDate(d.getUTCDate()-1);console.log(d.toISOString().slice(0,10))")
START=$(node -e "const d=new Date();d.setUTCDate(d.getUTCDate()-1-${DAYS});console.log(d.toISOString().slice(0,10))")

echo "backfilling $START -> $END"

# base grids: fine tick + 1m so any coarser (tick, timeframe) rolls up from them
SETS=(
  "binance-spot:BTCUSDT 1 1"
  "binance-spot:ETHUSDT 0.1 1"
  "binance-spot:SOLUSDT 0.01 1"
  "binance-spot:XRPUSDT 0.0001 1"
  "binance-um:BTCUSDT 1 1"
  "binance-um:ETHUSDT 0.1 1"
  "binance-um:SOLUSDT 0.01 1"
)

for entry in "${SETS[@]}"; do
  set -- $entry
  target=$1; tick=$2; tf=$3
  echo ""
  echo "=============================================================="
  echo "  $target   tick $tick   ${tf}m   $START -> $END"
  echo "=============================================================="
  npm run backfill:range -- "$target" "$START" "$END" "$tick" "$tf" 2>&1 | tail -6
done

echo ""
echo "set complete"
