#!/usr/bin/env bash
# 21z.63 deploy wrapper: this PC's `bash` is the broken WSL stub, so PowerShell calls Git Bash
# with THIS file (Start-Process splits -c on spaces - a wrapper file sidesteps the quoting).
cd "$(dirname "$0")/.." || exit 1
exec bash deploy/deploy.sh