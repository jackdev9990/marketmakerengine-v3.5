#!/usr/bin/env bash
# Probe the four press-release wires for RSS liveness, measured 2026-09-24 from the box.
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
for u in \
  "https://www.prnewswire.com/rss/news-releases-list.rss" \
  "https://www.businesswire.com/rss/home.rss" \
  "https://www.globenewswire.com/RssFeed/1352/rss" \
  "https://www.accessnewswire.com/rss" \
  "https://www.prnewswire.com/rss/press-releases.rss" \
  ; do
  code=$(curl -s -o /tmp/pr.rss -w "%{http_code}" -m 20 -A "$UA" "$u")
  items=$(grep -c "<item>" /tmp/pr.rss 2>/dev/null || echo 0)
  newest=$(grep -o "<pubDate>[^<]*</pubDate>" /tmp/pr.rss 2>/dev/null | head -1)
  echo "$code ${items}items $newest  <- $u"
done
echo "=== godel recon:"
curl -s -o /tmp/godel.html -w "root: %{http_code} %{size_download}b\n" -m 20 -A "$UA" "https://app.godelterminal.com/"
grep -oE 'src="[^"]*\.js[^"]*"|/api/[a-zA-Z0-9/_-]*|https://[a-z0-9.-]*godel[a-z0-9.-]*[/.a-zA-Z0-9-]*' /tmp/godel.html 2>/dev/null | sort -u | head -20
