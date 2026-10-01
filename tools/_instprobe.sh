#!/usr/bin/env bash
# Probe the institutional wires from the box: SEC EDGAR atom, GlobeNewswire's RSS host, Polygon shapes.
UA="liquiditycharts.xyz research contact@liquiditycharts.xyz"
curl -s -m 20 -A "$UA" "https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&count=10&output=atom" -o /tmp/edgar.xml
echo "edgar: $(grep -c '<entry>' /tmp/edgar.xml) entries; first title:"
grep -o "<title>[^<]*</title>" /tmp/edgar.xml | sed "s/<title>//; s/<\/title>//" | head -3
echo "=== globenewswire host:"
for u in \
  "https://rss.globenewswire.com/WpFeed/search/Nvidia/xml" \
  "https://rss.globenewswire.com/WpFeed/search/nvidia/rss" \
  "https://rss.globenewswire.com/WpFeed/organization/US/xml" \
  ; do
  code=$(curl -s -4 -L -o /tmp/gnw.xml -w "%{http_code}" -m 20 -A "$UA" "$u")
  echo "$code $(grep -o '<item>' /tmp/gnw.xml | wc -l)items  <- $u"
done
echo "=== prnewswire rss index page:"
curl -s -4 -o /tmp/prn.html -w "%{http_code}\n" -m 20 -A "$UA" "https://www.prnewswire.com/rss/"
grep -oE 'href="[^"]*\.rss[^"]*"' /tmp/prn.html | head -8
