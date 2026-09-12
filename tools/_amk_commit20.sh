#!/bin/bash
# session 19b: watchlist swipe-to-delete + alert seed on the crosshair price tag
set -e
if [ -d /tmp/lc-repo/.git ]; then
  git -C /tmp/lc-repo fetch origin
  git -C /tmp/lc-repo reset --hard origin/main
else
  git clone git@github.com:bigwinner01/liquiditycharts.xyz.git /tmp/lc-repo
fi
cd /tmp/lc-repo
for f in web/app.js web/chart.html web/mobile.css web/watchlist.css \
         web/lib/watchlist-view.js web/lib/newtab.js tools/_stamp_wheel.py \
         tools/_stamp19b.py tools/_verify19.mjs tools/_verify20.mjs \
         tools/_wlrecon.mjs tools/_catdiag.mts tools/_ridealong19.sh; do
  mkdir -p "/root/prev/$(dirname "$f")"
  cp "$f" "/root/prev/$f" 2>/dev/null || true
  cp "/opt/liquiditycharts/$f" "$f"
done
git add web/app.js web/chart.html web/mobile.css web/watchlist.css \
        web/lib/watchlist-view.js web/lib/newtab.js tools/_stamp_wheel.py \
        tools/_stamp19b.py tools/_verify19.mjs tools/_verify20.mjs \
        tools/_wlrecon.mjs tools/_catdiag.mts tools/_ridealong19.sh
git -c user.name="bigwinner01" -c user.email="bigwinner01@users.noreply.github.com" \
  commit -F /tmp/commitmsg20.txt --quiet
git push -q origin main
git log -1 --format='COMMIT %h %s'
