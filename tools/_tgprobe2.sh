#!/usr/bin/env bash
# Probe fast-squawk Telegram mirrors for public channel pages (kind tg needs t.me/s/<name>).
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
for ch in WatcherGuru financialjuice livesquawk ransquawk; do
  code=$(curl -s -4 -L -L -o /tmp/tg.html -w "%{http_code}" -m 15 -A "$UA" "https://t.me/s/$ch")
  msgs=$(grep -o 'tgme_widget_message_text' /tmp/tg.html | wc -l)
  newest=$(grep -o '<time datetime="[^"]*"' /tmp/tg.html | tail -1 | sed 's/<time datetime="//; s/"//')
  echo "$ch: $code ${msgs}msgs [$newest]"
done
