#!/usr/bin/env bash
# 21z.12 live check: translated rows on the tape.
curl -s -m 8 'http://127.0.0.1:8081/api/news?limit=300' > /tmp/tape2.json
echo '--- latest ground-lane rows (title previews):'
grep -o '{[^{]*"src":"alibk3"[^{]*}' /tmp/tape2.json | head -2 | sed 's/"url[^,]*//' | cut -c1-220
grep -o '{[^{]*"src":"iraninarabic"[^{]*}' /tmp/tape2.json | head -2 | sed 's/"url[^,]*//' | cut -c1-220
grep -o '{[^{]*"src":"alfaqaar"[^{]*}' /tmp/tape2.json | head -1 | sed 's/"url[^,]*//' | cut -c1-220
echo '--- any rows still in arabic script:'
grep -c 'الدفاع\|العراق\|إيران' /tmp/tape2.json
