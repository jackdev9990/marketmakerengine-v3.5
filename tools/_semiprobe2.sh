#!/usr/bin/env bash
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
for u in \
  "https://www.theregister.com/Feed/news.rss" \
  "https://www.theregister.com/Feed/chip.rss" \
  "https://semianalysis.substack.com/feed/" \
  "https://www.datacenterdynamics.com/feed/" \
  "https://www.trendforce.com/rss/" \
  ; do
  code=$(curl -s -4 -L -o /tmp/semi.rss -w "%{http_code}" -m 20 -A "$UA" "$u")
  items=$(grep -o "<item>" /tmp/semi.rss | wc -l)
  newest=$(grep -o "<pubDate>[^<]*</pubDate>" /tmp/semi.rss | head -1 | sed "s/<pubDate>//; s/<\/pubDate>//")
  echo "$code ${items}items  [$newest]  <- $u"
done
