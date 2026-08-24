#!/bin/bash
# What a restart actually costs a viewer: poll the cheapest endpoint every 250ms across a restart
# and print the timeline. Run on the box. Args: [seconds] (default 150). Set NORESTART=1 to watch a
# running process instead of restarting it. curl reports its own timing, so nothing here needs a
# millisecond clock - `date +%3N` is not portable and silently produced nonsense when it was tried.
WATCH=${1:-150}
PORT=8081
OUT=/tmp/bootprobe.txt
: > "$OUT"
[ "$NORESTART" = 1 ] || systemctl restart liquiditycharts
T0=$(date +%s)
while [ $(( $(date +%s) - T0 )) -lt "$WATCH" ]; do
  # A refused connection is recorded at its real duration, which is roughly nothing. Writing the
  # timeout here instead - as this did at first - invents four ten-second hangs out of the two
  # seconds it takes the port to come back, and they then have to be explained away in the summary.
  curl -s -o /dev/null --max-time 10 -w "$(( $(date +%s) - T0 )) %{http_code} %{time_total}\n" \
    "http://127.0.0.1:$PORT/api/version" >> "$OUT" 2>/dev/null \
    || echo "$(( $(date +%s) - T0 )) 000 0" >> "$OUT"
  sleep 0.25
done
echo "=== requests slower than 500ms, or not 200 ==="
awk '{ ms = $3 * 1000 } ms >= 500 || $2 != "200" { printf "%4ss  %s  %6.0fms\n", $1, $2, ms }' "$OUT"
echo "=== summary ==="
awk '{ ms = $3 * 1000; n++; tot += ms; if (ms > max) { max = ms; at = $1 }
       if (ms >= 500) slow++; if ($2 != "200") bad++ }
     END { if (!n) { print "no samples"; exit }
           printf "%d samples over %ds: worst %.0fms at %ss in, %d slower than 500ms, %d not 200, mean %.0fms\n",
                  n, n/4, max, at, slow+0, bad+0, tot/n }' "$OUT"
echo "=== worst sample in each 10s bucket ==="
awk '{ ms = $3 * 1000; b = int($1/10)*10; if (ms > worst[b]) worst[b] = ms; code[b] = $2 }
     END { for (b = 0; b <= 150; b += 10) if (b in worst) printf "%4ds  worst %6.0fms\n", b, worst[b] }' "$OUT"
