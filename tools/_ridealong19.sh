#!/bin/bash
# ride-along: chart.html stamps to x (the c076616 scp wave shipped the w-stamped copy)
set -e
cd /tmp/lc-repo
git pull -q origin main
cp /opt/liquiditycharts/web/chart.html web/chart.html
git add web/chart.html
git -c user.name="bigwinner01" -c user.email="bigwinner01@users.noreply.github.com" \
  commit -m "ride-along: chart.html stamps to 20260907x (missed the c076616 scp wave)" --quiet
git push -q origin main
git log -1 --format='COMMIT %h %s'
