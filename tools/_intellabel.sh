#!/usr/bin/env bash
# Rows whose title starts with the wire label "INTEL:" - and which source they came from.
for f in /opt/liquiditycharts/data/news/2026-09-2*.ndjson; do
  [ -f "$f" ] || continue
  grep -o '"title":"INTEL:[^"]*"' "$f" | head -6
done
echo "--- firstsquawk intel-label rows today:"
grep '"src":"firstsquawk"' /opt/liquiditycharts/data/news/2026-09-24.ndjson | grep -o '"title":"[^"]*"' | head -8
