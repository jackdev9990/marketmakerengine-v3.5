#!/bin/bash
cd /opt/liquiditycharts/data/journal/bybit
for S in BTCUSD ETHUSD OPUSD SOLUSD; do
  F=$S/$(date -u +%F).csv
  if [ -f "$F" ]; then
    echo "$S: mtime $(stat -c %y "$F" | cut -c12-19) size $(stat -c %s "$F") last: $(tail -1 "$F" | head -c 80)"
  else
    echo "$S: no file today"
  fi
done
echo '--- 12s growth watch:'
F=BTCUSD/$(date -u +%F).csv
s1=$(stat -c %s "$F"); sleep 12; s2=$(stat -c %s "$F")
echo "BTCUSD grew $((s2 - s1)) bytes in 12s"