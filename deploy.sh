#!/usr/bin/env bash
# mindSwipe — build the PWA and push it to the VPS web root.
#
# Runs on YOUR machine. Needs only SSH access to the unprivileged `deploy`
# user (no Docker, no sudo). It does NOT touch Supabase or the database —
# schema changes are applied manually by the admin (see docs/DEPLOY.md).
#
# Usage:   ./deploy.sh
# Config:  override via env, e.g.  HOST=deploy@vps4c8gb WEBROOT=/srv/mindswipe/web ./deploy.sh
set -euo pipefail

HOST="${HOST:-deploy@vps4c8gb}"          # ssh target (the unprivileged deploy user)
WEBROOT="${WEBROOT:-/srv/mindswipe/web}" # dir the deploy user owns; Caddy serves it
APP_DIR="$(cd "$(dirname "$0")/frontend" && pwd)"

echo "==> Building PWA ($APP_DIR)"
cd "$APP_DIR"
npm ci
npm run build   # tsc -b && vite build -> dist/

echo "==> Deploying dist/ -> $HOST:$WEBROOT"
rsync -az --delete --human-readable dist/ "$HOST:$WEBROOT/"

echo "==> Done. (No Caddy reload needed; file_server serves new files live.)"
