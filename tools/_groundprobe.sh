#!/usr/bin/env bash
# 21z.11 ground-lane probe: are the four new OSINT channels public, alive, and parseable from the box.
for h in Middle_East_Spectator Alibk3 Alfaqaar313 IraninArabic OSINT613; do
  code=$(curl -s -o /tmp/tg_$h.html -m 15 -w '%{http_code}' "https://t.me/s/$h")
  n=$(grep -c 'tgme_widget_message_text' /tmp/tg_$h.html 2>/dev/null)
  t=$(tr '\n' ' ' < /tmp/tg_$h.html | grep -o 'tgme_widget_message_text[^>]*>[^<]*' | head -1 | sed 's/.*>//' | cut -c1-70)
  echo "$h: http=$code msgs=$n first=[$t]"
done
