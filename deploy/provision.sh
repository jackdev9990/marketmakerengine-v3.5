#!/usr/bin/env bash
# Move liquiditycharts OFF the ATJ box and onto a box of its own, without pointing anything at it.
#
#   bash deploy/provision.sh 167.233.80.114          full run: packages, config, data, service
#   bash deploy/provision.sh 167.233.80.114 sync     just re-sync the data and restart
#
# WHY THIS EXISTS. liquiditycharts has been a lodger on the box that serves atjliquidity.org - one
# 956MB machine running two products, which is why it spent its life against a memory ceiling, got
# throttled by the kernel, and OOMed twice in one night. It gets its own 4GB box. atjliquidity
# stays exactly where it is and is not touched by any of this; the ATJ box is then scrubbed of
# every trace of liquiditycharts by decommission.sh, which runs LAST and refuses to run early.
#
# WHAT THIS DELIBERATELY DOES NOT DO: touch DNS, stop anything on the ATJ box, or delete anything
# anywhere. When it finishes, the new box is serving liquiditycharts.xyz on its own IP while the
# world is still being served by the old one, so the cutover is one A record with everything else
# already proven.
#
# WHY A SCRIPT rather than a session of typed commands: this has to run at least twice. Once to
# build the box, and once at the moment of cutover to carry across the hours of journal and bars
# recorded while the first copy ran. A migration whose second run is done from memory is a
# migration whose second run differs from the first.
#
# THE DATA MOVES BOX TO BOX, not through here. It is ~5GB and both machines sit in datacentres
# with far more bandwidth between them than a home connection has to either, so the new box is
# given its own key and that key is added to the old one.
set -euo pipefail

NEW=${1:?usage: provision.sh <new-ip> [sync]}
MODE=${2:-full}
OLD=${LC_OLD:-72.5.42.132}
# TWO BOXES, TWO KEYS, and that is the point rather than an inconvenience.
#
# The ATJ box is opened by the key that was made for it. The new box gets its own, so a compromised
# private key opens one machine instead of both - which is the same separation this whole move is
# about, applied to the thing that unlocks the door. The old key's name, atjliquidity-vps, is just
# the comment it was generated with; SSH never reads it, and it is only confusing because it was
# doing double duty.
OLD_KEY=${LC_OLD_KEY:-$HOME/.ssh/atjliquidity_ed25519}
NEW_KEY=${LC_KEY:-$HOME/.ssh/liquiditycharts_ed25519}
SO="ssh -i $OLD_KEY -o BatchMode=yes -o ConnectTimeout=15"
S="ssh -i $NEW_KEY -o BatchMode=yes -o ConnectTimeout=15"
NOHOST="-o StrictHostKeyChecking=no"

say() { printf '==> %s\n' "$*"; }

say "checking both boxes answer"
$SO "root@$OLD" true || { echo "cannot reach the ATJ box at $OLD"; exit 1; }
$S "root@$NEW" true || {
  cat <<TXT
cannot reach the NEW box at $NEW.

Add this key to it as root, then run this again:

  $(cat "$NEW_KEY.pub")

In the Hetzner console: open the server's web console and append that line to
/root/.ssh/authorized_keys - or rebuild the server selecting this key.
TXT
  exit 1
}

# --------------------------------------------------------------------------- packages
if [ "$MODE" = full ]; then
  say "installing what the old box runs (node 24, nginx, certbot, rsync)"
  $S "root@$NEW" bash -s <<'REMOTE'
set -e
export DEBIAN_FRONTEND=noninteractive
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1)" != "v24" ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
apt-get install -y nginx certbot python3-certbot-nginx rsync
mkdir -p /opt/liquiditycharts
REMOTE

  say "giving the new box a key to read the old one"
  PUB=$($S "root@$NEW" "test -f /root/.ssh/id_ed25519 || ssh-keygen -q -t ed25519 -N '' -f /root/.ssh/id_ed25519; cat /root/.ssh/id_ed25519.pub")
  # Appended only if absent, so running this twice does not grow the file.
  # NOTE: this plants the new box's transfer key on the ATJ box so rsync can read it. That is
  # itself a trace, and decommission.sh removes it - see the note there.
  $SO "root@$OLD" "grep -qxF '$PUB' /root/.ssh/authorized_keys || echo '$PUB' >> /root/.ssh/authorized_keys"
  $S "root@$NEW" "ssh-keyscan -H $OLD >> /root/.ssh/known_hosts 2>/dev/null; true"

  # ------------------------------------------------------------------------- config
  #
  # ONLY WHAT BELONGS TO LIQUIDITYCHARTS. atjliquidity's unit, its nginx site and its certificate
  # stay on the ATJ box; copying them here would leave the same mess in the other direction, and
  # the whole point of this move is that each product stops carrying the other's weight.
  say "copying the unit, the nginx site and the certificate"
  $S "root@$NEW" bash -s <<REMOTE
set -e
rsync -a -e 'ssh $NOHOST' \
  root@$OLD:/etc/systemd/system/liquiditycharts.service \
  root@$OLD:/etc/systemd/system/liquiditycharts-catchup.service \
  root@$OLD:/etc/systemd/system/liquiditycharts-catchup.timer \
  /etc/systemd/system/
rsync -a -e 'ssh $NOHOST' root@$OLD:/etc/systemd/system/liquiditycharts.service.d/ /etc/systemd/system/liquiditycharts.service.d/
rsync -a -e 'ssh $NOHOST' root@$OLD:/etc/nginx/sites-available/liquiditycharts /etc/nginx/sites-available/
# The certificate, and only this domain's. -L follows live/'s symlinks into archive/, so the new
# box gets real files and certbot re-establishes its own layout on the first renewal.
mkdir -p /etc/letsencrypt/live/liquiditycharts.xyz /etc/letsencrypt/renewal
rsync -aL -e 'ssh $NOHOST' root@$OLD:/etc/letsencrypt/live/liquiditycharts.xyz/ /etc/letsencrypt/live/liquiditycharts.xyz/
rsync -a -e 'ssh $NOHOST' root@$OLD:/etc/letsencrypt/renewal/liquiditycharts.xyz.conf /etc/letsencrypt/renewal/ 2>/dev/null || true
rsync -a -e 'ssh $NOHOST' root@$OLD:/etc/letsencrypt/options-ssl-nginx.conf root@$OLD:/etc/letsencrypt/ssl-dhparams.pem /etc/letsencrypt/ 2>/dev/null || true
ln -sf /etc/nginx/sites-available/liquiditycharts /etc/nginx/sites-enabled/liquiditycharts
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl daemon-reload
REMOTE
fi

# --------------------------------------------------------------------------- the application
say "syncing the application and its data (this is the slow part)"
# node_modules is excluded on purpose: it is rebuilt on the box for the box, and copying a tree of
# a hundred thousand small files is the slowest possible way to move something npm will replace.
$S "root@$NEW" bash -s <<REMOTE
set -e
rsync -a --delete --exclude node_modules --exclude .git -e 'ssh $NOHOST' \
  root@$OLD:/opt/liquiditycharts/ /opt/liquiditycharts/
cd /opt/liquiditycharts && npm install --no-audit --no-fund 2>&1 | tail -2
REMOTE

# --------------------------------------------------------------------------- run it
say "starting liquiditycharts on the new box"
$S "root@$NEW" bash -s <<'REMOTE'
set -e
# ENABLE IS NOT RELOAD. apt starts nginx the moment it installs it, with the stock config, so by
# the time the site is copied in nginx is already running - and `enable --now` on a running unit
# does nothing at all. The site sat on disk, unread, and the box served the default page on :80
# with nothing on :443 while both units reported active. Reload, and reload AFTER the config test
# above has passed, so a bad file never reaches a running server.
systemctl reload-or-restart nginx
# ENABLED, not merely started. `restart` brings it up now; only `enable` brings it up after a
# reboot, and a box that has been running for months is exactly the one that reboots for a kernel
# update while nobody is watching. Without this, nginx comes back and serves 502s indefinitely -
# the failure looks like the application crashed rather than like it was never asked to start.
systemctl enable liquiditycharts.service
systemctl restart liquiditycharts.service
systemctl enable --now liquiditycharts-catchup.timer 2>/dev/null || true
sleep 8
systemctl is-active nginx liquiditycharts.service || true
REMOTE

# --------------------------------------------------------------------------- prove it serves
#
# WITH THE HOST HEADER, against the new IP directly. This is the whole point of provisioning ahead
# of the switch: the site can be shown to work on the new box while the world is still being
# served by the old one, so the DNS change is the only thing left that can go wrong.
say "asking the new box for the site, by name, on its own IP"
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 \
  --resolve "liquiditycharts.xyz:443:$NEW" "https://liquiditycharts.xyz/" || echo 000)
printf '    %-22s %s\n' liquiditycharts.xyz "$code"
say "and its API"
curl -s --max-time 25 --resolve "liquiditycharts.xyz:443:$NEW" \
  "https://liquiditycharts.xyz/api/version" | head -c 300; echo

# And that nothing of ATJ's came along for the ride.
say "confirming atjliquidity was NOT copied here"
$S "root@$NEW" "ls /srv/atjliquidity 2>/dev/null && echo 'ATJ FILES PRESENT - unexpected' || echo '    clean: no atjliquidity on the new box'"

# --------------------------------------------------------------------------- and then stand down
#
# THE APPLICATION IS STOPPED AGAIN once it has been proven, and that is not tidiness.
#
# Both boxes read X with the SAME session - there is one account, and X's rate limit is counted
# against the account rather than the machine. Leaving this one polling would spend half the live
# site's quota on a box nobody is looking at, and the live site would start reporting accounts it
# could not read. The same argument is true in miniature of every venue tape it would record over
# data that `sync` is about to replace.
#
# nginx stays up, so the box goes on answering on its own IP and this can be re-run and re-checked
# at any time. `sync` starts the application again, which is the moment it should be running.
if [ "$MODE" = full ]; then
  say "standing the application down until cutover, so it stops sharing the live site's X quota"
  $S "root@$NEW" "systemctl stop liquiditycharts.service"
fi

cat <<TXT

==> the new box is serving liquiditycharts. NOTHING points at it yet.

At the moment you are ready to cut over, run this again to carry across the
journal and bars recorded since - it is a delta, so it takes seconds:

  bash deploy/provision.sh $NEW sync

Then:
  1. change the A record for liquiditycharts.xyz to $NEW
  2. in deploy/deploy.sh set both, and commit, or every other session on this
     machine keeps deploying to the ATJ box with a key the new one will not take:
       HOST=\${LC_HOST:-root@$NEW}
       KEY=\${LC_KEY:-\$HOME/.ssh/liquiditycharts_ed25519}
  3. wait for DNS to settle, then scrub the ATJ box:
       bash deploy/decommission.sh $NEW
     It refuses to delete anything until the name actually resolves here.
TXT
