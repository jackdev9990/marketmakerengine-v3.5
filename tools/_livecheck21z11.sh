#!/usr/bin/env bash
# 21z.11 live check: institutional wires + ground lane + impact floor on the running service.
echo '=== settings endpoint:'
curl -s -m 8 'http://127.0.0.1:8081/api/news/squawk/settings' | head -c 400; echo
echo '=== polled rows for the new sources:'
curl -s -m 8 'http://127.0.0.1:8081/api/news/sources' | tr ',' '\n' | grep -E '"id":"(edgar|polygon|mideastspectator|alibk3|alfaqaar|iraninarabic|osint)"' 
echo '=== journal: edgar/sec/ground lines since restart:'
journalctl -u liquiditycharts --since '-10 min' --no-pager | grep -E 'sec roster|edgar|polygon|mideastspectator|alibk3|alfaqaar|iraninarabic' | tail -12
