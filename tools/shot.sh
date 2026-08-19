#!/usr/bin/env bash
# Headless screenshot of the local app, in an ISOLATED browser profile.
#
# Never uses the user's browser: a separate --user-data-dir means no tabs are opened in their
# session and nothing steals focus.
#
# The page holds open server-sent-event connections when live data or the tape are on, so it never
# reaches network idle. --virtual-time-budget stalls on that and produces nothing; --timeout alone
# forces the shot after a fixed wall-clock wait, which is what makes live views capturable. Do not
# add --virtual-time-budget back.
#
#   bash tools/shot.sh out.png "?set=tape.show:1"           # live view, forced after 12s
#   bash tools/shot.sh out.png "?set=data.live:0" 6000      # static view, faster
set -u

OUT="${1:-shot.png}"
QUERY="${2:-}"
WAIT="${3:-12000}"
SIZE="${4:-1600,1000}"

BRAVE="/c/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe"
[ -x "$BRAVE" ] || BRAVE="/c/Program Files/Google/Chrome/Application/chrome.exe"
[ -x "$BRAVE" ] || { echo "no chromium browser found"; exit 1; }

PROFILE="${TMPDIR:-/tmp}/orderflow-shot-profile"
mkdir -p "$PROFILE"

# the screenshot path must be a Windows path for the browser, the rest stays POSIX for bash
WINOUT=$(cygpath -w "$OUT" 2>/dev/null || echo "$OUT")

timeout $(( WAIT / 1000 + 25 )) "$BRAVE" \
  --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
  --user-data-dir="$PROFILE" \
  --window-size="$SIZE" \
  --timeout="$WAIT" \
  --virtual-time-budget="$WAIT" \
  --screenshot="$WINOUT" \
  "http://localhost:8080/$QUERY" >/dev/null 2>&1

if [ -f "$OUT" ]; then
  echo "saved $OUT ($(stat -c %s "$OUT") bytes)"
else
  echo "no screenshot produced"
  exit 1
fi
