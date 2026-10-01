#!/usr/bin/env bash
set -e
cd "$(dirname "$0")/.."
for f in lib/newtab.js lib/wheel-picker.js lib/views.js mobile.css panel.css lib/watchlist-view.js; do
  h0=$(git show "HEAD:web/$f" | md5sum | cut -c1-8)
  h1=$(git show "HEAD~1:web/$f" 2>/dev/null | md5sum | cut -c1-8)
  echo "$f HEAD=$h0 PREV=$h1"
done
