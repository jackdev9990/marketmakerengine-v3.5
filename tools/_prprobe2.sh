#!/usr/bin/env bash
# Probe 2: godelterminal's JS bundles -> which news backend; alternate PR-wire RSS URLs.
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
echo "=== godel bundle sweep:"
grep -oE '/_next/static/chunks/[a-zA-Z0-9/._-]+\.js' /tmp/godel.html | sort -u | while read -r c; do
  curl -s -m 15 -A "$UA" "https://app.godelterminal.com$c" -o /tmp/ch.js
  hit=$(grep -oE 'benzinga|globenewswire|prnewswire|businesswire|accessnewswire|marketaux|newsapi|finnhub|financialmodelingprep|polygon\.io|tiingo|api/[a-z-]*news[a-z/-]*|news/[a-z-]*api' /tmp/ch.js | sort -u | head -3)
  if [ -n "$hit" ]; then echo "$c => $hit"; fi
done
echo "=== alternate PR-wire feeds:"
for u in \
  "https://www.globenewswire.com/rss/feeds/ALL_en.xml" \
  "https://www.globenewswire.com/rss/feeds/United_States_en.xml" \
  "https://www.accessnewswire.com/rss/latest.rss" \
  "https://www.accessnewswire.com/index.php/news.rss" \
  "https://feeds.feedburner.com/BusinessWireLatestNews" \
  "https://www.businesswire.com/news/home/rss.xml" \
  ; do
  code=$(curl -s -o /tmp/pr2.rss -w "%{http_code}" -m 15 -A "$UA" "$u")
  newest=$(grep -o "<pubDate>[^<]*</pubDate>" /tmp/pr2.rss 2>/dev/null | head -1)
  echo "$code $newest  <- $u"
done
