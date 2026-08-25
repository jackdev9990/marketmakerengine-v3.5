#!/usr/bin/env bash
# Stand a NEW box up as a working copy of the old one, without pointing anything at it.
#
#   bash deploy/provision.sh 167.233.80.114          full run: packages, config, data, services
#   bash deploy/provision.sh 167.233.80.114 sync     just re-sync the data and restart
#
# WHAT THIS DELIBERATELY DOES NOT DO: touch DNS, stop anything on the old box, or delete anything
# anywhere. When it finishes, the new box is serving both sites on its own IP and the old box is
# still the one the world is talking to. The cutover is a DNS change made by a human who has first
# read the verification this prints - see the end of this file.
#
# WHY A SCRIPT rather than a session of typed commands: this has to be run at least twice. Once to
# build the box, and once more at the moment of cutover to carry across the few hours of journal
# and bars that were recorded while the first copy was running. A migration whose second run is
# "do what I did before, from memory" is how the second run differs from the first.
#
# THE DATA MOVES BOX TO BOX, not through here. It is ~5GB, and both machines sit in datacentres
# with far more bandwidth between them than a home connection has to either. The new box is given
# its own key and that key is added to the old box, read-only in practice because nothing on this
# path writes back.
set -euo pipefail

NEW=${1:?usage: provision.sh <new-ip> [sync]}
MODE=${2:-full}
OLD=${LC_OLD:-72.5.42.132}
KEY=${LC_KEY:-$HOME/.ssh/atjliquidity_ed25519}
S="ssh -i $KEY -o BatchMode=yes -o ConnectTimeout=15"

say() { printf '==> %s\n' "$*"; }

say "checking both boxes answer"
$S "root@$OLD" true || { echo "cannot reach the OLD box at $OLD"; exit 1; }
$S "root@$NEW" true || {
  cat <<TXT
cannot reach the NEW box at $NEW.

Add this key to it as root, then run this again:

  $(cat "$KEY.pub")

In the Hetzner console: the server > Rescue > or open the web console and append
that line to /root/.ssh/authorized_keys.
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
mkdir -p /opt/liquiditycharts /srv/atjliquidity
REMOTE

  # ------------------------------------------------------------------------- the path between them
  say "giving the new box a key to read the old one"
  PUB=$($S "root@$NEW" "test -f /root/.ssh/id_ed25519 || ssh-keygen -q -t ed25519 -N '' -f /root/.ssh/id_ed25519; cat /root/.ssh/id_ed25519.pub")
  # Appended only if it is not already there, so running this twice does not grow the file.
  $S "root@$OLD" "grep -qxF '$PUB' /root/.ssh/authorized_keys || echo '$PUB' >> /root/.ssh/authorized_keys"
  $S "root@$NEW" "ssh-keyscan -H $OLD >> /root/.ssh/known_hosts 2>/dev/null; true"
fi

# --------------------------------------------------------------------------- config
if [ "$MODE" = full ]; then
  say "copying units, nginx sites and certificates"
  $S "root@$NEW" bash -s <<REMOTE
set -e
R="rsync -a --info=none -e 'ssh -o StrictHostKeyChecking=no'"
rsync -a -e 'ssh -o StrictHostKeyChecking=no' \
  root@$OLD:/etc/systemd/system/liquiditycharts.service \
  root@$OLD:/etc/systemd/system/liquiditycharts-catchup.service \
  root@$OLD:/etc/systemd/system/liquiditycharts-catchup.timer \
  root@$OLD:/etc/systemd/system/atjliquidity.service \
  /etc/systemd/system/
rsync -a -e 'ssh -o StrictHostKeyChecking=no' root@$OLD:/etc/systemd/system/liquiditycharts.service.d/ /etc/systemd/system/liquiditycharts.service.d/
rsync -a -e 'ssh -o StrictHostKeyChecking=no' root@$OLD:/etc/nginx/sites-available/ /etc/nginx/sites-available/
rsync -a -e 'ssh -o StrictHostKeyChecking=no' root@$OLD:/etc/letsencrypt/ /etc/letsencrypt/
ln -sf /etc/nginx/sites-available/liquiditycharts /etc/nginx/sites-enabled/liquiditycharts
ln -sf /etc/nginx/sites-available/atjliquidity   /etc/nginx/sites-enabled/atjliquidity
rm -f /etc/nginx/sites-enabled/default
systemctl daemon-reload
REMOTE
fi

# --------------------------------------------------------------------------- the applications
say "syncing the applications and their data (this is the slow part)"
# node_modules is excluded on purpose: it is rebuilt on the box for the box, and copying a tree of
# a hundred thousand small files is the slowest possible way to move something npm will replace.
$S "root@$NEW" bash -s <<REMOTE
set -e
rsync -a --delete --exclude node_modules --exclude .git -e 'ssh -o StrictHostKeyChecking=no' \
  root@$OLD:/opt/liquiditycharts/ /opt/liquiditycharts/
rsync -a --delete --exclude node_modules -e 'ssh -o StrictHostKeyChecking=no' \
  root@$OLD:/srv/atjliquidity/ /srv/atjliquidity/
cd /opt/liquiditycharts && npm install --no-audit --no-fund 2>&1 | tail -2
cd /srv/atjliquidity && [ -f package.json ] && npm install --no-audit --no-fund 2>&1 | tail -2 || true
REMOTE

# --------------------------------------------------------------------------- run it
say "starting both services on the new box"
$S "root@$NEW" bash -s <<'REMOTE'
set -e
systemctl enable --now nginx
systemctl enable --now liquiditycharts.service
systemctl enable --now atjliquidity.service
systemctl enable --now liquiditycharts-catchup.timer 2>/dev/null || true
sleep 6
systemctl is-active liquiditycharts.service atjliquidity.service nginx || true
REMOTE

# --------------------------------------------------------------------------- prove it serves
#
# WITH THE HOST HEADER, against the new IP directly. This is the whole point of provisioning
# before cutting over: both sites can be proven to work on the new box while the world is still
# being served by the old one, so the DNS change is the only thing left that can go wrong.
say "asking the new box for both sites, by name, on its own IP"
for host in liquiditycharts.xyz atjliquidity.org; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 \
    --resolve "$host:443:$NEW" "https://$host/" || echo 000)
  printf '    %-22s %s\n' "$host" "$code"
done
say "the news API on the new box"
curl -s --max-time 20 --resolve "liquiditycharts.xyz:443:$NEW" \
  "https://liquiditycharts.xyz/api/version" | head -c 300; echo

cat <<TXT

==> the new box is up and serving. NOTHING points at it yet.

Before cutting over, run this again with 'sync' to carry across the journal and
bars recorded since the copy started - it is a delta, so it takes seconds:

  bash deploy/provision.sh $NEW sync

Then, and only then:
  1. change the A records for liquiditycharts.xyz and atjliquidity.org to $NEW
  2. change HOST in deploy/deploy.sh to root@$NEW and commit it, or every other
     session on this machine will keep deploying to the old box
  3. leave the old box running for a day - DNS has a tail, and it is the rollback
TXT
