set -e
cd /tmp/lc-repo
AN=$(git log -1 --format='%an' HEAD)
AE=$(git log -1 --format='%ae' HEAD)
git add web/app.js web/chart.html NEXT-SESSION.md tools/_ns_zoomfix.md tools/_zoomshot.mjs tools/_holscan.mjs tools/_holsteps.mjs tools/_frops.mjs tools/_winops.mjs tools/_zoomfix_patch.py
git -c user.name="$AN" -c user.email="$AE" commit -m 'zoom-out holes: the 1-3px band drew wick-only HL candles; bodies now tile from 1px up (stamp 20260906j)'
git push
git log --oneline -2
git status --short | head -3