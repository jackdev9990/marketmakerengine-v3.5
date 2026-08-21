#!/usr/bin/env bash
# Ship the committed tree to liquiditycharts.xyz.
#
#   bash deploy/deploy.sh
#
# Two rules are load-bearing, both learned the hard way.
#
# 1. It ships `git archive HEAD`, never the working tree. A second session frequently edits this
#    directory, and its half-finished files must not reach production. Commit first; anything
#    uncommitted is deliberately left behind.
#
# 2. It runs a FULL `npm install`. Not `--omit=dev`. The unit file starts the server with
#    `npx tsx src/server/index.ts`, so tsx is a RUNTIME dependency of this box even though
#    package.json lists it under devDependencies. Omitting dev deps deletes tsx, npx then tries to
#    fetch it from the registry, ProtectHome=true denies it /root/.npm, and the service crash-loops
#    on ENOENT. That took the site down for ninety seconds on 2026-08-20.
#
# The box is shared with atjliquidity, which is why the unit has MemoryHigh/MemoryMax set. Nothing
# here should be run in a way that ignores them.
set -euo pipefail

HOST=${LC_HOST:-root@72.5.42.132}          # liquiditycharts.xyz A record; shared with atjliquidity
KEY=${LC_KEY:-$HOME/.ssh/atjliquidity_ed25519}
DIR=/opt/liquiditycharts

if [ -n "$(git status --porcelain -- src web package.json)" ]; then
  echo "WARNING: uncommitted changes in src/, web/ or package.json - they will NOT be deployed."
  git status --short -- src web package.json
fi

# Rule 3, learned 2026-08-21: TWO SESSIONS DEPLOY FROM THIS CHECKOUT. Fixed names collided -
# simultaneous runs overwrote /tmp/lc.tar and /root/lc.tar under each other and tar died
# mid-extract on a half-replaced archive. So the archive carries this run's PID, and the box
# side runs under flock: the second deploy WAITS instead of interleaving its writes into
# /opt/liquiditycharts while the first is still extracting.
T=/tmp/lc.$$.tar
RT=/root/lc.$$.tar
STAMP=$(date +%F-%H%M)   # computed here: inside the remote single-quoted block it would go literal
HASH=$(git rev-parse --short HEAD)
BUILT=$(date -u +%FT%TZ)

echo "==> packing $(git rev-parse --short HEAD)"
git archive --format=tar HEAD > "$T"
trap 'rm -f "$T"' EXIT

echo "==> shipping"
scp -i "$KEY" "$T" "$HOST:$RT"

ssh -i "$KEY" "$HOST" "flock -w 300 /root/lc.deploy.lock bash -e -c '
  cd $DIR
  tar -cf /root/lc-backup-'$STAMP'-$$.tar web src package.json
  tar -xf '$RT'
  rm -f '$RT'
  echo '$HASH $BUILT' > build.txt   # the statusbar chip reads this via /api/version
  npm install --no-audit --no-fund 2>&1 | tail -2   # FULL install - see rule 2 above
  systemctl restart liquiditycharts
  sleep 6
  systemctl is-active liquiditycharts
  curl -s -o /dev/null -w \"local http %{http_code}\n\" http://127.0.0.1:8081/
'"

echo "==> public check"
curl -s -o /dev/null -w 'https://liquiditycharts.xyz %{http_code}\n' https://liquiditycharts.xyz/
