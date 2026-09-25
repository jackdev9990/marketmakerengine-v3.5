#!/usr/bin/env bash
# 21z.11 publish: fresh clone, absorb the bundle, push to GitHub, clean up. Dependent steps, in order.
set -e
D=/tmp/lc-pub-$$
git clone -q git@github.com:bigwinner01/liquiditycharts.xyz.git "$D"
cd "$D"
git fetch -q /tmp/lc21z11.bundle 'refs/heads/main:refs/heads/bundle-main'
git push -q origin bundle-main:main
echo "published: $(git rev-parse --short bundle-main) is now origin/main"
cd /
rm -rf "$D" /tmp/lc21z11.bundle
echo cleaned
