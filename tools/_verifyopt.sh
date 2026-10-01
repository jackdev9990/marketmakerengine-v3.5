#!/usr/bin/env bash
# Verify /opt/liquiditycharts matches the git HEAD tree, file by file.
cd /tmp/lc-repo
echo "== HEAD =="
git log --oneline -1
echo "== repo clean? =="
git status --short | head -3
echo "== file-by-file vs /opt =="
for f in web/lib/trade/panel.js web/lib/trade/ticket.js web/lib/squawk-view.js src/news/speak.ts web/lib/news-view.js web/lib/newtab.js; do
  if git cat-file -e "HEAD:$f" 2>/dev/null; then
    if git show "HEAD:$f" | cmp -s - "/opt/liquiditycharts/$f"; then
      echo "OK  $f"
    else
      echo "DIFF $f"
    fi
  else
    if [ ! -e "/opt/liquiditycharts/$f" ]; then
      echo "OK  $f (absent in both)"
    else
      echo "EXTRA $f (on disk, not in HEAD)"
    fi
  fi
done
echo "== live =="
curl -s -o /dev/null -w 'root %{http_code}\n' http://127.0.0.1:8081/
systemctl is-active liquiditycharts
