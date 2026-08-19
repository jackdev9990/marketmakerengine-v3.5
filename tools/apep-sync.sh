#!/usr/bin/env bash
# Pull the recent Bybit inverse tape from the APEP box and import it as partial day files.
#
# Bybit publishes each day's archive about a day late; APEP records the same tape into Postgres
# around the clock with 4-day retention. Between the two, "today is a hole" stops being true on
# any machine that can reach the box. Days the official archive already covers are skipped by the
# importer, and the import never touches the manifest - so the archive replaces it on publish.
#
#   bash tools/apep-sync.sh [SYMBOL]
#
# Fails soft: no route to the box means no sync, not a broken server.
set -u
HOST="${APEP_HOST:-root@168.100.10.235}"
SYMBOL="${1:-BTCUSD}"
SINCE=$(date -u -d "2 days ago" +%Y-%m-%d 2>/dev/null || date -u -v-2d +%Y-%m-%d)
OUT=$(mktemp "${TMPDIR:-/tmp}/apep-tape.XXXXXX.csv")
trap 'rm -f "$OUT"' EXIT

if ! timeout 90 ssh -o BatchMode=yes -o ConnectTimeout=10 "$HOST" \
  "sudo -u postgres psql -d apep_terminal -tAc \"COPY (SELECT (extract(epoch from time)*1000)::bigint, lower(side), quantity, price FROM raw_trades WHERE symbol='${SYMBOL}' AND time >= '${SINCE}' ORDER BY time) TO STDOUT WITH (FORMAT csv)\"" \
  > "$OUT" 2>/dev/null; then
  echo "[apep-sync] ${HOST} unreachable - skipped"
  exit 0
fi

LINES=$(wc -l < "$OUT")
if [ "$LINES" -lt 10 ]; then
  echo "[apep-sync] export too small (${LINES} rows) - skipped"
  exit 0
fi

npx tsx src/cli/import-tape-csv.ts "$OUT" "$SYMBOL" bybit
