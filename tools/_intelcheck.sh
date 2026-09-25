#!/usr/bin/env bash
# What actually carries "intel" in the wire: intelligence flashes or Intel Corp?
for f in /opt/liquiditycharts/data/news/2026-09-24.ndjson /opt/liquiditycharts/data/news/2026-09-23.ndjson; do
  [ -f "$f" ] || continue
  grep -o '"title":"[^"]*[Ii]ntel[^"]*"' "$f" | sed 's/"title":"//; s/"$//' | head -12
done
