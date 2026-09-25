#!/usr/bin/env bash
# Probe AI/semis news feeds for liveness + freshness, measured from the box 2026-09-24.
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
for u in \
  "https://www.tomshardware.com/feeds.xml" \
  "https://www.theregister.com/Chip/News/rss" \
  "https://www.datacenterdynamics.com/en/feed/" \
  "https://www.servethehome.com/feed/" \
  "https://www.nextplatform.com/feed/" \
  "https://www.hpcwire.com/feed/" \
  "https://semianalysis.substack.com/feed" \
  "https://morethanmoore.substack.com/feed" \
  "https://www.trendforce.com/rss/en/rss.xml" \
  "https://www.fierceelectronics.com/rss.xml" \
  ; do
  code=$(curl -s -4 -o /tmp/semi.rss -w "%{http_code}" -m 15 -A "$UA" "$u")
  items=$(grep -o "<item>" /tmp/semi.rss | wc -l)
  newest=$(grep -o "<pubDate>[^<]*</pubDate>" /tmp/semi.rss | head -1 | sed "s/<pubDate>//; s/<\/pubDate>//")
  echo "$code ${items}items  [$newest]  <- $u"
done
