set -e
cd /tmp/lc-repo
echo '--- scripts available:'
grep -o '"verify:[a-z]*' package.json || true
echo '--- gates:'
npm run verify:legend --silent && npm run verify:smoke --silent && npm run verify:tools --silent && echo GATES-OK
echo '--- sync changed files:'
cp /tmp/_dep_app.js web/app.js
cp /tmp/_dep_chart.html web/chart.html
cp /tmp/_ns_zoomfix.md tools/_ns_zoomfix.md
for t in _zoomshot _holscan _holsteps _frops _winops; do cp /tmp/${t}.mjs tools/${t}.mjs; done
cp /tmp/_zoomfix_patch.py tools/_zoomfix_patch.py
python3 - <<'EOF'
import io
p = '/opt/liquiditycharts/NEXT-SESSION.md'
s = io.open(p, encoding='utf-8').read()
entry = io.open('/tmp/_ns_zoomfix.md', encoding='utf-8').read()
marker = '\n## 09-06 - SHIPPED (commit 246a4a2'
assert s.count(marker) == 1, 'NS anchor not unique'
s = s.replace(marker, '\n' + entry + marker, 1)
io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('NEXT-SESSION.md updated')
EOF
cp /opt/liquiditycharts/NEXT-SESSION.md NEXT-SESSION.md
git add web/app.js web/chart.html NEXT-SESSION.md tools/_ns_zoomfix.md tools/_zoomshot.mjs tools/_holscan.mjs tools/_holsteps.mjs tools/_frops.mjs tools/_winops.mjs tools/_zoomfix_patch.py
git commit -m "zoom-out holes: the 1-3px band drew wick-only HL candles; bodies now tile from 1px up (stamp 20260906j)" 
git push
git log --oneline -2