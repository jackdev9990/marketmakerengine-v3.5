#!/usr/bin/env bash
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
curl -s -m 20 -A "$UA" https://www.prnewswire.com/rss/news-releases-list.rss -o /tmp/prn.xml
grep -o "<title>[^<]*</title>" /tmp/prn.xml | sed "s|<title>||; s|</title>||" | sed "1d" | head -25 > /tmp/prn.titles
wc -l /tmp/prn.titles
