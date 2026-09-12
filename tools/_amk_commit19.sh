#!/bin/bash
# session 19: FPBS pass - phone settings sheet rebuilt, strip figures survive deep zoom-out,
# row rules stop at the last bar, gutter names on one x, fpbs chip label on phone
set -e
if [ -d /tmp/lc-repo/.git ]; then
  git -C /tmp/lc-repo fetch origin
  git -C /tmp/lc-repo reset --hard origin/main
else
  git clone git@github.com:bigwinner01/liquiditycharts.xyz.git /tmp/lc-repo
fi
cd /tmp/lc-repo
for f in web/app.js web/chart.html web/mobile.css web/lib/panes.js \
         web/lib/fpbs-dialog.js tools/_stamp_wheel.py tools/_verify19.mjs \
         tools/_fpbsrecon.mjs; do
  mkdir -p "/root/prev/$(dirname "$f")"
  cp "$f" "/root/prev/$f" 2>/dev/null || true
  cp "/opt/liquiditycharts/$f" "$f"
done
git add web/app.js web/chart.html web/mobile.css web/lib/panes.js \
        web/lib/fpbs-dialog.js tools/_stamp_wheel.py tools/_verify19.mjs \
        tools/_fpbsrecon.mjs
git -c user.name="bigwinner01" -c user.email="bigwinner01@users.noreply.github.com" \
  commit -F /tmp/commitmsg19.txt --quiet
git push -q origin main
git log -1 --format='COMMIT %h %s'
