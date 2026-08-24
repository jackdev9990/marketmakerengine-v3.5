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
trap 'rm -f "$T"; rm -rf "$T.head"' EXIT

# Rule 5, learned 2026-08-21 the expensive way: HEAD ITSELF CAN BE BROKEN. One session's
# `git add web/app.js` swept the other's in-flight import of a symbol whose defining module
# was still uncommitted - every gate passed, because gates run against the WORKING TREE where
# both halves exist, and the deploy shipped a HEAD whose module graph could not load. The app
# died with a blank page on prod. So the boot check runs HERE, against an extraction of the
# exact archive being shipped, not against the tree.
# Hand-testing note: do NOT pipe boot-check through tail/head when reproducing a failure -
# the pipe's exit status masks the check's, and a broken tree reads as passing.
echo "==> boot-checking HEAD (not the tree)"
mkdir -p "$T.head"
tar -xf "$T" -C "$T.head"
if ! (cd "$T.head" && node tools/boot-check.mjs >/dev/null 2>&1); then
  echo "DEPLOY ABORTED: HEAD's module graph does not boot. A shared-file commit likely"
  echo "swept half of the other session's in-flight feature. Diagnose with:"
  echo "  (cd $T.head && node tools/boot-check.mjs)"
  exit 1
fi

# Rule 7, learned 2026-08-23 with the site answering 502: RULE 5 ONLY COVERS THE BROWSER.
#
# boot-check imports web/app.js. That is the client graph, and it is genuinely the one that used to
# break - but on this day the half-committed module was src/live/hlTwap.ts, imported by hlLiq.ts,
# which is the SERVER graph. Nothing looked at it. The archive shipped, the service crash-looped on
# ERR_MODULE_NOT_FOUND, and nginx answered 502 for every request including the home page while
# atjliquidity on the same box carried on serving, which makes it read as a routing fault.
#
# Every local check passed, and all for one reason: typecheck and verify:imports read the WORKING
# TREE, where the uncommitted file is sitting right there. This reads the archive.
#
# Static: it resolves import specifiers by reading text. It must never IMPORT the server, which
# would bind a port and start writing to the archive from a deploy script.
echo "==> checking HEAD's server graph"
if ! node tools/verify-server-graph.mjs "$T.head"; then
  echo "DEPLOY ABORTED: see above."
  exit 1
fi

# Rule 6, learned 2026-08-23 after three nights of silent failure: THE ARCHIVE MUST NOT CARRY CR.
#
# `git archive` applies core.autocrlf, which is `true` on the Windows machine this is deployed
# from. The blobs are LF in the object store and every local check reads LF, so nothing on this
# side can see it - but the box received `set -euo pipefail\r`, which bash rejects as an invalid
# option name. The nightly catch-up exited 2 the instant it started, from 2026-08-21, and the
# archive gaps it exists to repair became permanent.
#
# .gitattributes pins eol=lf for these files, which is the fix. This is the check that the fix
# is still in force, made against the exact bytes being shipped rather than against the tree.
# In NODE, not in the shell. The first version of this line was `grep -rlU $'\r'`, and Git Bash
# mangled the CR out of the pattern - so grep ran with an EMPTY pattern, matched every file it
# looked at, and aborted a deploy whose archive was correct. A guard that cries wolf gets deleted,
# which would have left the original bug unguarded. node is already a hard dependency one line up.
echo "==> checking the archive for CR"
if ! node tools/verify-eol.mjs "$T.head"; then
  echo "DEPLOY ABORTED: see above."
  exit 1
fi

echo "==> shipping"
scp -i "$KEY" "$T" "$HOST:$RT"

# Rule 4, learned twice in one evening: NO nested quoting into the remote shell. A printf with
# inner double quotes killed every deploy; the repair with close/reopen single quotes silently
# swallowed the whole block after its own echo. The remote half is now a SCRIPT, generated here
# with an unquoted heredoc (locals expand at write time, nothing expands remotely), shipped and
# executed by path. What runs on the box is exactly what you can read in /tmp before it ships.
RSCRIPT=/root/lc-deploy.$$.sh
cat > "$T.sh" <<EOS
#!/usr/bin/env bash
set -e
cd $DIR
tar -cf /root/lc-backup-$STAMP-$$.tar web src package.json
tar -xf $RT
rm -f $RT
printf '%s %s
' "$HASH" "$BUILT" > build.txt
npm install --no-audit --no-fund 2>&1 | tail -2
# The memory override travels with the code. Without it this service dies with a V8 heap OOM
# every forty seconds on a box recording more than a handful of tapes - see the file's own header.
# Idempotent: same bytes, no reload; changed bytes, one reload.
mkdir -p /etc/systemd/system/liquiditycharts.service.d
reload=0
if ! cmp -s deploy/liquiditycharts-memory.conf /etc/systemd/system/liquiditycharts.service.d/memory.conf; then
  cp deploy/liquiditycharts-memory.conf /etc/systemd/system/liquiditycharts.service.d/memory.conf
  reload=1
  echo "memory override updated"
fi
# And how the process is started - see the file's own header. Same idempotent rule: same bytes, no
# reload; changed bytes, one reload, and the restart below picks it up.
if ! cmp -s deploy/liquiditycharts-runtime.conf /etc/systemd/system/liquiditycharts.service.d/runtime.conf; then
  cp deploy/liquiditycharts-runtime.conf /etc/systemd/system/liquiditycharts.service.d/runtime.conf
  reload=1
  echo "runtime override updated"
fi
if [ "\$reload" = "1" ]; then systemctl daemon-reload; fi
systemctl restart liquiditycharts

# Rule 8, learned 2026-08-24 after two outages in one night: A RESTART THAT COMES BACK IS NOT A
# DEPLOY THAT WORKED.
#
# The old check was "sleep 6" and one curl. Both of the night's failures passed it. A service that
# crash-loops every forty seconds is "active" and answers 200 for most of each cycle, so a single
# sample taken six seconds in reports a healthy deploy over a site that is down - and both times it
# was found minutes later by hand, which on a night nobody is watching is hours.
#
# So the deploy WATCHES it settle: the restart counter must not move, and a real endpoint must
# answer, sampled across half a minute. NRestarts is the honest signal - "systemctl restart" resets
# it to zero, so anything above zero afterwards is the service dying on its own.
#
# NOTE THE BACKSLASHES. This heredoc is UNQUOTED, deliberately - $DIR, $RT and $HASH are meant to
# expand HERE, at write time, so what ships is a script with no unresolved names in it. Everything
# below belongs to the BOX and has to survive that, which is what \$ is for. Written without them
# the first time: systemctl ran on Windows, found nothing, and set -u aborted the deploy on an
# unbound loop variable before anything shipped - the comment describing that failure caused it a
# second time, because prose in this heredoc is expanded exactly like code. Nothing reached
# production either time, which is the one good thing about failing at write time.
#
# AND IT HAS TO LET THE SERVICE FINISH STARTING FIRST. The check sampled from eight seconds and
# failed if any of five samples was imperfect - but this service boots through tsx, which compiles
# on the way up and can take twenty. So a healthy deploy reported "NOT SETTLED", which is worse
# than no check at all: an alarm that cries wolf on every deploy is one nobody reads on the night
# it is right. It waits for the first good answer, up to a minute, and only then watches for the
# thing it is actually looking for - the service dying under itself.
up=0
for w in 1 2 3 4 5 6 7 8 9 10 11 12; do
  sleep 5
  if [ "\$(curl -s -o /dev/null -m 8 -w '%{http_code}' http://127.0.0.1:8081/api/version || echo 000)" = "200" ]; then up=1; break; fi
done
if [ "\$up" != "1" ]; then
  echo ""
  echo "DEPLOY LANDED AND THE SERVICE NEVER ANSWERED."
  echo "  journalctl -u liquiditycharts -n 60 --no-pager"
  exit 1
fi
before=\$(systemctl show liquiditycharts -p NRestarts --value)
bad=0
last=000
for i in 1 2 3 4 5; do
  sleep 5
  state=\$(systemctl show liquiditycharts -p ActiveState --value)
  now=\$(systemctl show liquiditycharts -p NRestarts --value)
  code=\$(curl -s -o /dev/null -m 15 -w '%{http_code}' http://127.0.0.1:8081/api/version 2>/dev/null) || code=000
  echo "  settle \$i/5  state=\$state restarts=\$now http=\$code"
  # THE RESTART COUNTER IS THE HARD SIGNAL and cannot be explained away: systemctl restart zeroes
  # it, so anything above zero afterwards is the service dying on its own. HTTP is the soft one -
  # this server opens fourteen tapes and seeds each from the venue before it settles, and a blip
  # while it is doing that is busy rather than broken, so only the LAST sample has to answer.
  if [ "\$state" != "active" ] || [ "\$now" != "\$before" ]; then bad=1; fi
  last=\$code
done
if [ "\$last" != "200" ]; then bad=1; fi
if [ "\$bad" != "0" ]; then
  echo ""
  echo "DEPLOY LANDED BUT THE SERVICE IS NOT SETTLED."
  echo "It restarted itself, or stopped answering, within thirty seconds of starting."
  echo "The reason is in the journal and nowhere else:"
  echo "  journalctl -u liquiditycharts -n 60 --no-pager"
  echo "Look for a V8 heap OOM (the memory drop-in), a missing module or a missing export"
  echo "(npm run verify:server catches both against the archive)."
  exit 1
fi
echo "  settled: no restarts, api answering"
rm -f $RSCRIPT
EOS
scp -i "$KEY" "$T.sh" "$HOST:$RSCRIPT"
rm -f "$T.sh"
ssh -i "$KEY" "$HOST" "flock -w 300 /root/lc.deploy.lock bash $RSCRIPT"

echo "==> public check"
curl -s -o /dev/null -w 'https://liquiditycharts.xyz %{http_code}\n' https://liquiditycharts.xyz/
