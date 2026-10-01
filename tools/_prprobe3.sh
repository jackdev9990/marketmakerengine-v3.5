#!/usr/bin/env bash
# Probe 3: what godel's own news API returns (source field = their upstream), + last GNW/ACCESS guesses.
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
echo "=== godel /api/news/items:"
curl -s -m 20 -A "$UA" "https://app.godelterminal.com/api/news/items?limit=3" -o /tmp/gi.json -w "http=%{http_code} bytes=%{size_download}\n"
head -c 1500 /tmp/gi.json; echo
echo "=== godel /api/news/categories:"
curl -s -m 20 -A "$UA" "https://app.godelterminal.com/api/news/categories" -o /tmp/gc.json -w "http=%{http_code} bytes=%{size_download}\n"
head -c 600 /tmp/gc.json; echo
echo "=== more wire guesses:"
for u in \
  "https://www.globenewswire.com/rss/feeds/globenewswire.xml" \
  "https://www.globenewswire.com/en/rss/feeds/ALL_en.xml" \
  "https://www.accessnewswire.com/rss.xml" \
  "https://www.accessnewswire.com/feed" \
  ; do
  code=$(curl -s -o /tmp/pr3.rss -w "%{http_code}" -m 15 -A "$UA" "$u")
  newest=$(grep -o "<pubDate>[^<]*</pubDate>" /tmp/pr3.rss 2>/dev/null | head -1)
  echo "$code $newest  <- $u"
done
