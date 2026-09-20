# AGENTS.md — liquiditycharts.xyz

Notes for any AI agent (or human) picking this project up. Read this first.

## DESIGN LAW (owner, 2026-09-19 — PERMANENT RULE, never violate)

- **Windows app: native Windows conventions ONLY.** Caption buttons are drawn with Segoe MDL2
  Assets glyphs (ChromeMinimize/Maximize/Restore/Close), native hover fills (light fill on
  min/max, `#C42B1C` + white glyph on close), native 46px DPI-scaled metrics, Win11 rounded
  corners. NEVER hand-drawn line-art stand-ins for system controls.
- **Clean, professional design everywhere — website and app.** The shipped language: flat,
  near-black surfaces, hairlines, one teal accent, tabular figures, monospace only where it
  earns its place.
- **NO AI SLOP. No gratuitous gradients, no glass/blur, no emoji as UI, no rounded-everything,
  no decorative bloat, no "generated landing page" look, no fake marketing copy.** If a control
  looks reconstructed or a page looks auto-generated, it is wrong — redo it native or delete it.

## Where things run

- **Production VPS**: `ssh liquiditycharts-vps` (root@167.233.80.114, Hetzner nbg1).
  Host alias lives in the local `~/.ssh/config` with key `~/.ssh/liquiditycharts_ed25519`.
- **Project root on VPS**: `/opt/liquiditycharts`
- **Service**: `systemctl status liquiditycharts` (node app on :8081, nginx + Let's Encrypt in front)
- **GitHub**: `git@github.com:bigwinner01/liquiditycharts.xyz` (branch `main`).
  The VPS authenticates with the repo deploy key at `/root/.ssh/gh_deploy`
  (ssh config `Host github.com` already points at it).
  **The LOCAL PC CANNOT push to GitHub** (2026-09-20): its `Host github.com`
  key authenticates as the HyperDiscipline account, not bigwinner01. To push:
  commit locally, then `git push ssh://liquiditycharts-vps/tmp/lc-repo
  main:refs/heads/tmpXX`, then on the VPS `cd /tmp/lc-repo &&
  git merge --ff-only tmpXX && git push origin main && git branch -d tmpXX`.

## Session protocol

1. `git -C /opt/...` does NOT exist — the working copy on the VPS is deployed, not a repo.
   To commit: clone to `/tmp/lc-repo`, rsync the tree in (the .gitignore already excludes
   `node_modules/ data/ _*/`), commit, push. See the 2026-08-29 commit for the exact recipe.
2. Read `NEXT-SESSION.md` (top entry) and `STATUS.md` before changing anything — they carry
   the design reasoning and the "why" behind every gate.
3. After changes: run the gates that touch what you changed. The full list is in
   `package.json` → `check`. The usual suspects:
   `verify:clusters verify:textgrid verify:css verify:type verify:undef verify:polish verify:exoparity`
4. `verify:watchlist` has one known flaky test ("24h line", upstream-timing dependent).
   Re-run before believing a failure; never "fix" the watchlist because of it.

## Screenshot harness (run on the OWNER'S WINDOWS PC, not the VPS)

- `tools/_mrkdrive.mjs` boots the chart in Playwright at `http://localhost:8080`
  (open an ssh tunnel: `ssh -N -L 8080:localhost:8081 liquiditycharts-vps`).
- `tools/_exoshot.mjs [venue] [symbol] [tf] [tick]` shoots it (env `OUT` sets the dir).
  Chromium comes from `%LOCALAPPDATA%\ms-playwright`; `playwright-core` is installed locally.
- Useful settings to seed for a readable ladder: `appearance.minCellPx: 26`,
  `chart.minClusterHeightForText: 7`, `chart.fastMode: false`.

## Standing owner preferences

- **Exocharts parity, pixel by pixel.** He compares against the real Exocharts app
  (bybit inverse BTCUSD 15m, tick override ×10 = $1 rows). Match presentation, not just data.
- Bid-Ask text mode = two unsigned columns, zeros print (`5k 0`), solid side-coloured
  imbalance plates with dark digits. Delta Ladder Profile = ONE signed white delta per row,
  even in Bid-Ask text mode.
- Time-bar opens are CHAINED (previous close) — that is what Bybit's own klines do and
  what Exo shows. The tape's first-trade open is kept in `openTrade`.
- He is on bybit inverse BTCUSD; check inverse before linear when auditing numbers.
- Backups before editing: copy the file to `/root/<name>.bak-<tag>` first.

## Known state

- 2026-08-29: exocharts-parity pass shipped (see NEXT-SESSION.md top entry and commit
  `8e584d8`). All gates that were run are green.
- OI: recorder already stamps exchange time; forming bar lags Exo because Bybit publishes
  OI every 5 min and our live socket catches changes ~1/min. If he wants instant,
  wire the OI socket push to the client stream.
