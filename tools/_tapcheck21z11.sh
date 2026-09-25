#!/usr/bin/env bash
# 21z.11 tape check: are the new sources actually filing rows.
curl -s -m 8 'http://127.0.0.1:8081/api/news?limit=500' > /tmp/tape.json
echo 'rows by source:'
grep -o '"src":"[a-z0-9-]*"' /tmp/tape.json | sort | uniq -c | sort -rn | head -14
echo '--- edgar + ground-lane health (ok/err/count):'
grep -o '{[^{]*"id":"edgar"[^}]*}' /tmp/tape.json | head -1
curl -s -m 8 'http://127.0.0.1:8081/api/news/sources' > /tmp/srcs.json
node -e 'const j=JSON.parse(require("fs").readFileSync("/tmp/srcs.json","utf8"));for(const id of ["edgar","mideastspectator","alibk3","alfaqaar","iraninarabic","polygon"]){const h=(j.health||[]).find(x=>x.id===id)||{};console.log(id, JSON.stringify(h));}'

grep -o '{[^{]*"src":"edgar"[^{]*}' /tmp/tape.json | head -1
echo '--- a ground-lane row:'
grep -o '{[^{]*"src":"alibk3"[^{]*}' /tmp/tape.json | head -1
grep -o '{[^{]*"src":"mideastspectator"[^{]*}' /tmp/tape.json | head -1
