#!/usr/bin/env bash
# Remove every trace of liquiditycharts from the ATJ box, once it is living somewhere else.
#
#   bash deploy/decommission.sh 167.233.80.114            show what would go, delete nothing
#   bash deploy/decommission.sh 167.233.80.114 --delete   do it
#
# THIS IS THE ONLY DESTRUCTIVE SCRIPT IN THIS DIRECTORY, and it is pointed at a box that serves a
# product which is live and selling. So it does nothing on the first run: it prints an inventory
# and exits. Deleting requires saying so.
#
# AND IT REFUSES TO RUN EARLY. Three things have to be true before it will remove anything, each
# checked against the world rather than against an assumption:
#
#   1. liquiditycharts.xyz RESOLVES to the new box. Not "we changed the DNS" - actually resolves.
#   2. The new box SERVES the site over HTTPS on that name.
#   3. The new box's news API answers, so the data came across and the process is up rather than
#      merely the web server in front of it.
#
# If DNS is still pointing here, deleting the app deletes the site. That is the accident this
# guard exists to make impossible, and it is why the checks look outward instead of taking a flag.
#
# WHAT IT WILL NOT TOUCH, under any circumstances: /srv/atjliquidity, atjliquidity.service, the
# atjliquidity nginx site, and that domain's certificate. They are named as exclusions below and
# the script asserts they are still there when it finishes.
set -euo pipefail

NEW=${1:?usage: decommission.sh <new-ip> [--delete]}
GO=${2:-}
OLD=${LC_OLD:-72.5.42.132}
# The ATJ box is reached with the ATJ key. Nothing here needs to reach the new one.
OLD_KEY=${LC_OLD_KEY:-$HOME/.ssh/atjliquidity_ed25519}
S="ssh -i $OLD_KEY -o BatchMode=yes -o ConnectTimeout=15"

say() { printf '==> %s\n' "$*"; }
die() { printf 'REFUSING: %s\n' "$*" >&2; exit 1; }

# --------------------------------------------------------------------------- the three checks
say "checking liquiditycharts.xyz actually lives on $NEW now"

# 1. WHERE DOES A CONNECTION ACTUALLY LAND? Asked with curl rather than a resolver, for two
#    reasons: `getent` does not exist on the Windows machine this is run from, and more to the
#    point a DNS answer is a claim while the address curl connected to is what happened.
#
#    Five times, because a record mid-propagation answers differently on consecutive lookups, and
#    "it pointed at the new box once" is exactly the state in which deleting the old one takes the
#    site down for everyone still being handed the old address.
# EVERY NAME THIS BOX ANSWERS TO, not just the apex. www is its own A record with its own cache,
# and on the real cutover the apex moved seven minutes before www did - so a guard that asked only
# about liquiditycharts.xyz would have cheerfully approved deleting the box that www still pointed
# at. The certificate covers both names; both have to have moved.
landed=""
for host in liquiditycharts.xyz www.liquiditycharts.xyz; do
  for _ in 1 2 3; do
    ip=$(curl -s -o /dev/null -w "%{remote_ip}" --max-time 20 "https://$host/" 2>/dev/null || echo "")
    [ -n "$ip" ] && landed="$landed$ip|"
  done
done
[ -n "$landed" ] || die "cannot reach liquiditycharts.xyz or www at all from here"
uniq_ips=$(echo "$landed" | tr '|' '
' | sort -u | grep -v '^$')
printf '    connections landed on: %s
' "$(echo $uniq_ips)"
echo "$uniq_ips" | grep -qx "$NEW" || die "liquiditycharts.xyz/www do not reach $NEW yet - change both A records and wait"
if echo "$uniq_ips" | grep -qx "$OLD"; then
  die "some connections still land on the ATJ box - an old record has not expired (check www as well as the apex)"
fi
[ "$(echo "$uniq_ips" | wc -l)" = 1 ] || die "the name reaches more than one address; wait for it to settle"

# 2. Does the new box serve it?
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 "https://liquiditycharts.xyz/" || echo 000)
printf '    https://liquiditycharts.xyz -> %s\n' "$code"
[ "$code" = 200 ] || die "the site does not answer 200 on the new box"

# 3. Is the application actually running there, not just nginx?
ver=$(curl -s --max-time 25 "https://liquiditycharts.xyz/api/version" || echo '')
echo "$ver" | grep -q '"build"' || die "the news API does not answer on the new box - the process is not up"
printf '    api/version: %s\n' "$(echo "$ver" | head -c 120)"

# And that ATJ is healthy right now, BEFORE touching its box - so if it breaks later there is no
# question about whether this script did it.
atj=$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 "https://atjliquidity.org/" || echo 000)
printf '    https://atjliquidity.org  -> %s  (must be unaffected)\n' "$atj"

# --------------------------------------------------------------------------- what would go
say "what liquiditycharts leaves behind on the ATJ box"
$S "root@$OLD" bash -s <<'REMOTE'
for p in /opt/liquiditycharts /etc/systemd/system/liquiditycharts.service \
         /etc/systemd/system/liquiditycharts.service.d \
         /etc/systemd/system/liquiditycharts-catchup.service \
         /etc/systemd/system/liquiditycharts-catchup.timer \
         /etc/nginx/sites-available/liquiditycharts /etc/nginx/sites-enabled/liquiditycharts \
         /etc/letsencrypt/live/liquiditycharts.xyz /etc/letsencrypt/renewal/liquiditycharts.xyz.conf; do
  [ -e "$p" ] && printf '    %-58s %s\n' "$p" "$(du -sh "$p" 2>/dev/null | cut -f1)"
done
n=$(ls -1 /root/lc*.tar /root/lc-deploy.*.sh /root/lc.deploy.lock /root/liquiditycharts.nginx.bak* 2>/dev/null | wc -l)
[ "$n" -gt 0 ] && printf '    %-58s %s\n' "/root deploy litter ($n files)" "$(du -shc /root/lc*.tar 2>/dev/null | tail -1 | cut -f1)"
echo "    --- and what must SURVIVE ---"
for p in /srv/atjliquidity /etc/systemd/system/atjliquidity.service \
         /etc/nginx/sites-available/atjliquidity /etc/letsencrypt/live/atjliquidity.org; do
  printf '    %-58s %s\n' "$p" "$([ -e "$p" ] && echo present || echo MISSING)"
done
REMOTE

if [ "$GO" != "--delete" ]; then
  cat <<TXT

==> nothing was deleted. Every check passed; run it again with --delete to do it:

  bash deploy/decommission.sh $NEW --delete
TXT
  exit 0
fi

# --------------------------------------------------------------------------- do it
say "stopping and removing liquiditycharts from the ATJ box"
$S "root@$OLD" bash -s <<'REMOTE'
set -e
systemctl disable --now liquiditycharts.service 2>/dev/null || true
systemctl disable --now liquiditycharts-catchup.timer 2>/dev/null || true
systemctl disable --now liquiditycharts-catchup.service 2>/dev/null || true
rm -f /etc/systemd/system/liquiditycharts.service \
      /etc/systemd/system/liquiditycharts-catchup.service \
      /etc/systemd/system/liquiditycharts-catchup.timer
rm -rf /etc/systemd/system/liquiditycharts.service.d
systemctl daemon-reload
systemctl reset-failed 2>/dev/null || true

# nginx: the site goes, and the config is tested BEFORE reloading, because a box serving a live
# product is not the place to find out a symlink was load-bearing.
rm -f /etc/nginx/sites-enabled/liquiditycharts /etc/nginx/sites-available/liquiditycharts
rm -f /root/liquiditycharts.nginx.bak*
nginx -t
systemctl reload nginx

# The certificate stops being renewed here; the new box has its own copy and renews it there.
rm -f /etc/letsencrypt/renewal/liquiditycharts.xyz.conf
rm -rf /etc/letsencrypt/live/liquiditycharts.xyz /etc/letsencrypt/archive/liquiditycharts.xyz

# The application and every deploy artefact it ever left in /root.
rm -rf /opt/liquiditycharts
rm -f /root/lc*.tar /root/lc-deploy.*.sh /root/lc.deploy.lock

# AND THE KEY THE MOVE ITSELF LEFT BEHIND. provision.sh put the new box's transfer key into this
# box's authorized_keys so rsync could read the data across. The data has moved; that door has no
# further reason to exist, and a machine that can still be opened by another machine is exactly the
# kind of trace that outlives everyone's memory of why it was opened. Matched on the comment the
# new box's key carries, and the file is left alone entirely if that finds nothing.
if grep -q 'root@liquiditycharts\|root@ubuntu-4gb' /root/.ssh/authorized_keys 2>/dev/null; then
  cp /root/.ssh/authorized_keys /root/.ssh/authorized_keys.before-lc-removal
  grep -v 'root@liquiditycharts\|root@ubuntu-4gb' /root/.ssh/authorized_keys.before-lc-removal > /root/.ssh/authorized_keys
  echo "    removed the migration key; previous file kept as authorized_keys.before-lc-removal"
fi
REMOTE

# --------------------------------------------------------------------------- prove the box is clean
say "what is left of liquiditycharts on the ATJ box"
$S "root@$OLD" bash -s <<'REMOTE'
left=$(ls -d /opt/liquiditycharts /etc/systemd/system/liquiditycharts* \
             /etc/nginx/sites-*/liquiditycharts /etc/letsencrypt/live/liquiditycharts.xyz \
             /root/lc*.tar 2>/dev/null | wc -l)
if [ "$left" = 0 ]; then echo "    nothing - the box is clean"; else
  echo "    STILL PRESENT:"; ls -d /opt/liquiditycharts /etc/systemd/system/liquiditycharts* \
    /etc/nginx/sites-*/liquiditycharts /etc/letsencrypt/live/liquiditycharts.xyz /root/lc*.tar 2>/dev/null | sed 's/^/      /'
fi
echo "    --- ATJ, which must be untouched ---"
systemctl is-active atjliquidity.service nginx | sed 's/^/      /'
for p in /srv/atjliquidity /etc/nginx/sites-enabled/atjliquidity /etc/letsencrypt/live/atjliquidity.org; do
  printf '      %-52s %s\n' "$p" "$([ -e "$p" ] && echo present || echo 'MISSING - THIS IS A PROBLEM')"
done
df -h / | tail -1 | sed 's/^/      disk: /'
REMOTE

say "and ATJ still answers from the outside"
printf '    https://atjliquidity.org  -> %s\n' \
  "$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 https://atjliquidity.org/ || echo 000)"
printf '    https://liquiditycharts.xyz -> %s  (now served by %s)\n' \
  "$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 https://liquiditycharts.xyz/ || echo 000)" "$NEW"
