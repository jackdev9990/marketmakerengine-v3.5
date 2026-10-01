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

# CUT OVER 2026-08-25. liquiditycharts has its own box now - 4GB and 2 vCPU, instead of lodging on
# atjliquidity's 956MB machine where it lived against a memory ceiling and was throttled by the
# kernel. The key changed with the host: one key per box, so a compromised private key opens one
# machine rather than both products. The old pair is kept here, commented, for one week - long
# enough that a rollback is an edit rather than an excavation.
#   HOST=root@72.5.42.132   KEY=$HOME/.ssh/atjliquidity_ed25519
HOST=${LC_HOST:-root@167.233.80.114}       # liquiditycharts.xyz A record; this box is ours alone
KEY=${LC_KEY:-$HOME/.ssh/liquiditycharts_ed25519}
DIR=/opt/liquiditycharts

if [ -n "$(git status --porcelain -- src web package.json)" ]; then
  echo "WARNING: uncommitted changes in src/, web/ or package.json - they will NOT be deployed."
  git status --short -- src web package.json
fi


# Rule 9, measured 2026-08-24 01:12-01:34 UTC: THE DEPLOYS WERE THE OUTAGE.
#
# Fourteen deploys in twenty-two minutes - one roughly every ninety seconds, twice two inside a
# single minute - because ten sessions share this checkout and each ran this script after its own
# commit. Every run restarts the service, and it needs several seconds to answer again, so a
# one-minute poll of the live site during that stretch measured 13x200, 1x502 and 2 timeouts.
# A fifth of requests failing, all self-inflicted, none of it shipping anything new: HEAD already
# carried every one of those commits, so the first deploy of the burst had shipped them all.
#
# Rule 3 below coordinates deploys that OVERLAP. This coordinates deploys that MERELY FOLLOW each
# other, which is the common case and the expensive one. Asking ten sessions to batch by hand has
# been the written rule since 08-21 and does not work, so the script decides:
#
#   1. Is it already live? /api/version names the commit the box is running. If that commit
#      contains this HEAD, this work shipped minutes ago under someone else's deploy and there is
#      nothing to do. This alone removes most of the storm.
#   2. Is it too soon? If the running process started inside the cooldown, wait for it rather than
#      adding a restart to the pile - then re-check (1), because the deploy we waited for may have
#      carried this commit.
#
# NEVER WAIT ON A SICK BOX. `upSec` is time since the PROCESS started and `builtAt` is when the
# running code was packed; when the first is much smaller than the second, the service restarted
# on its own - a crash loop, which is how this site spent six minutes down on 08-23 twice - and
# the deploy in hand is likely the fix. Then the cooldown is exactly the wrong instinct, so it is
# skipped. An unreachable box, unparseable JSON or a commit git does not know all fall through to
# deploying, for the same reason: a guard that blocks what it cannot reason about is worse than
# the storm it was written for.
#
# LC_FORCE=1 skips both checks. LC_COOLDOWN=0 skips only the wait.
COOLDOWN=${LC_COOLDOWN:-480}

lc_live() {
  curl -fsS --max-time 10 https://liquiditycharts.xyz/api/version 2>/dev/null | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      try {
        const j = JSON.parse(s);
        // build upSec builtAt - one line, blank fields where the box did not say.
        process.stdout.write([j.build || "", j.upSec || "", j.builtAt || ""].join(" "));
      } catch { /* fall through to an empty line: the caller treats that as unknown */ }
    });
  ' 2>/dev/null
}

if [ "${LC_FORCE:-0}" != "1" ]; then
  read -r LIVE UPSEC BUILTAT <<< "$(lc_live)" || true
  if [ -n "${LIVE:-}" ] && git cat-file -e "$LIVE^{commit}" 2>/dev/null; then
    if git merge-base --is-ancestor HEAD "$LIVE" 2>/dev/null; then
      echo "==> already live: the box runs $LIVE, which contains $(git rev-parse --short HEAD)."
      echo "    Nothing to deploy. Use LC_FORCE=1 to deploy anyway."
      exit 0
    fi
    # Only pace deploys when the running process IS the last deploy. A process younger than the
    # code it runs restarted by itself, and a restarting box is never a reason to hold a fix back.
    PACE=1
    if [ -n "${BUILTAT:-}" ] && [ -n "${UPSEC:-}" ]; then
      PACKED=$(date -u -d "$BUILTAT" +%s 2>/dev/null || echo '')
      if [ -n "$PACKED" ]; then
        DEPLOY_AGE=$(( $(date -u +%s) - PACKED ))
        if [ "$UPSEC" -lt $((DEPLOY_AGE - 60)) ]; then
          PACE=0
          echo "==> the box restarted on its own ${UPSEC}s ago, $((DEPLOY_AGE / 60))m after its code shipped."
          echo "    Not pacing this deploy - check 'journalctl -u liquiditycharts' once it lands."
        fi
      fi
    fi
    if [ "$PACE" = "1" ] && [ "$UPSEC" -lt "$COOLDOWN" ] 2>/dev/null; then
      WAIT=$((COOLDOWN - UPSEC))
      echo "==> a deploy landed ${UPSEC}s ago; waiting ${WAIT}s so this batches with it."
      echo "    Every deploy is a restart, and restarts are what users feel. LC_FORCE=1 to go now."
      sleep "$WAIT"
      read -r LIVE _ _ <<< "$(lc_live)" || true
      if [ -n "${LIVE:-}" ] && git cat-file -e "$LIVE^{commit}" 2>/dev/null \
         && git merge-base --is-ancestor HEAD "$LIVE" 2>/dev/null; then
        echo "==> shipped while waiting: the box now runs $LIVE, which contains this HEAD."
        exit 0
      fi
    fi
  fi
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

# Rule 9, learned 2026-08-25 while he watched the site say "reconnecting": A RESTART IS THE MOST
# EXPENSIVE THING A DEPLOY DOES, AND MOST DEPLOYS DO NOT NEED ONE.
#
# Thirty-one restarts in six hours, three of them a minute apart, because several sessions ship UI
# from this one checkout. Every one of them kills every open connection on the site: the news feed
# goes to "reconnecting", the live rooms empty and reseed, and a page loading through the gap waits
# for a server that is starting. That is what he saw, and none of those deploys changed a line the
# server process runs.
#
# The server reads web/ off disk per request and re-reads build.txt when it changes, so a deploy
# that touches nothing in the SERVER GRAPH is complete the moment the files land. The graph is
# asked rather than assumed - it reaches into web/ (session-time.js), so any hand-written list of
# "server paths" would be wrong the first time that happened again.
#
# Every unknown restarts: no live build, a hash git does not have, a failed diff. The restart is
# the safe answer and this only ever skips one it can prove is unnecessary.
RESTART=1
WHY="the box did not say what it runs"
read -r LIVEB _ _ <<< "$(lc_live)" || true
if [ -n "${LIVEB:-}" ] && git cat-file -e "$LIVEB^{commit}" 2>/dev/null; then
  CHANGED=$(git diff --name-only "$LIVEB" HEAD 2>/dev/null || echo '__unknown__')
  if [ "$CHANGED" = "__unknown__" ]; then
    WHY="git could not diff $LIVEB..HEAD"
  elif [ -z "$CHANGED" ]; then
    RESTART=0
    WHY="no file changed since $LIVEB"
  else
    # The graph of the tree being SHIPPED, not of the working tree - same reason every other check
    # here reads the archive.
    GRAPH=$(node tools/verify-server-graph.mjs "$T.head" --list 2>/dev/null || echo '__unknown__')
    if [ "$GRAPH" = "__unknown__" ]; then
      WHY="the server graph could not be listed"
    else
      # Anything that decides HOW the process starts, or what it starts with, is a restart too:
      # dependencies, the unit files and its drop-ins, the TypeScript config tsx compiles through.
      # deploy/ is not one thing: the unit file and its drop-ins ARE the running process, while
      # deploy.sh itself runs from the dev machine and the box's copy is never read. Restarting for
      # an edit to this script would be a restart for nothing, which is the whole bug.
      HITS=$(echo "$CHANGED" | grep -E '^(package(-lock)?\.json|tsconfig\.json|deploy/[^/]*\.(conf|service|timer))$' || true)
      GRAPHHITS=$(echo "$CHANGED" | grep -Fxf <(echo "$GRAPH") || true)
      if [ -z "$HITS" ] && [ -z "$GRAPHHITS" ]; then
        RESTART=0
        WHY="$(echo "$CHANGED" | wc -l | tr -d ' ') changed file(s), none in the server graph"
      else
        WHY="$(echo "$HITS" "$GRAPHHITS" | tr -s ' \n' ' ' | cut -c1-90)"
      fi
    fi
  fi
fi
if [ "$RESTART" = "1" ]; then
  echo "==> this deploy RESTARTS the service: $WHY"
else
  echo "==> browser-only deploy: no restart ($WHY)"
  echo "    open streams stay up; the new build stamp is picked up on the next HTML request."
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
tar -cf /root/lc-backup-$STAMP-$$.tar web src package.json site deploy
tar -xf $RT
rm -f $RT
# THE BOX KEEPS EIGHT ROLLBACKS, NOT FIVE HUNDRED.
#
# One of these is written on every deploy and nothing ever removed them: 502 files, 1.8GB, on a
# 24GB disk that was already at 52%. A rollback nobody can name a reason to want is not a backup,
# it is disk. Eight covers a bad afternoon, which is the only window anyone has ever rolled back
# inside. Newest-first, so the list survives a clock that is not monotonic across reboots.
ls -1t /root/lc-backup-*.tar 2>/dev/null | tail -n +9 | xargs -r rm -f
# THE APEX SERVES site/, NOT deploy/site/. nginx's root for liquiditycharts.xyz is
# /opt/liquiditycharts/site - a mirror of deploy/site that NOTHING else copied (learned 21z.45,
# 2026-10-01: a hub meta edit landed in deploy/site and the apex went on serving the 09-26 file,
# because the two had only ever been in sync since the last hand sync). deploy/site is the source
# of truth; overlay it onto site/ on every deploy. COPY, NEVER DELETE - site/ carries files
# deploy/site does not own (the old single-origin app assets, dl/, favicons).
if [ -d site ] && [ -d deploy/site ]; then cp -a deploy/site/. site/; fi
# And the UPLOADS. This one is removed two lines up on a deploy that gets this far; a deploy that
# aborts before it - a failed boot check, a module graph that does not resolve - leaves its
# tarball behind forever. Ten of them, 93MB. An hour is far longer than any deploy takes, so this
# cannot touch a run that is still in flight beside this one.
find /root -maxdepth 1 -name 'lc.*.tar' -mmin +60 -delete 2>/dev/null || true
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
# THE NIGHTLY HYPERLIQUID CANDLE BACKFILL, installed the same way and for the same reason the
# archive catch-up is: a market listed next week records its tape from the moment it is declared
# and has nothing behind it until this runs. Enabled here rather than by hand, so a rebuilt box
# comes back with its history job rather than without it. The unit is a oneshot; enabling the
# TIMER is what schedules it, and 'systemctl enable --now' on a timer starts the clock without
# running the job at deploy time.
for u in liquiditycharts-hlcandles.service liquiditycharts-hlcandles.timer; do
  if ! cmp -s "deploy/\$u" "/etc/systemd/system/\$u"; then
    cp "deploy/\$u" "/etc/systemd/system/\$u"
    reload=1
    echo "\$u updated"
  fi
done
if [ "\$reload" = "1" ]; then systemctl daemon-reload; fi
systemctl enable --now liquiditycharts-hlcandles.timer >/dev/null 2>&1 || true
if [ "$RESTART" = "1" ]; then
  systemctl restart liquiditycharts
else
  echo "no restart: nothing under this deploy is loaded into the running process"
fi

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
# A DEPLOY THAT DID NOT RESTART IS CHECKED FOR ITS OWN FAILURE, NOT FOR THE RESTART'S.
#
# Nothing can crash-loop here - the process was never touched - so the settle watch below has
# nothing to watch. What CAN go wrong is the one thing the restart used to do for free: the
# running process still serving the old build stamp, which would leave every browser on the old
# JavaScript with no way to know. So the check is the stamp itself, read back through the server.
if [ "$RESTART" != "1" ]; then
  said=000
  for i in 1 2 3 4 5 6; do
    said=\$(curl -s -m 8 http://127.0.0.1:8081/api/version | tr -d ' "' | sed -n 's/.*build:\([^,}]*\).*/\1/p')
    [ "\$said" = "$HASH" ] && break
    sleep 2
  done
  if [ "\$said" != "$HASH" ]; then
    echo ""
    echo "FILES LANDED BUT THE SERVER STILL SAYS BUILD \$said, NOT $HASH."
    echo "It is not re-reading build.txt - so browsers would keep the old assets. Restarting."
    systemctl restart liquiditycharts
    sleep 8
  else
    echo "  settled: build \$said, no restart, every stream kept"
    rm -f $RSCRIPT
    exit 0
  fi
fi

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
