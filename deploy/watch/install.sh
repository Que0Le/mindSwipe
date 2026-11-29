#!/bin/sh
# Install on the VPS: sudo sh install.sh   (safe to run again)
set -eu
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }

install -d -m 755 /opt/mindswipe-watch
install -m 755 watch.py set-webhook.sh /opt/mindswipe-watch/
install -d -m 700 /etc/mindswipe-watch
[ -e /etc/mindswipe-watch/webhook ] || install -m 600 /dev/null /etc/mindswipe-watch/webhook

# Pre-create the log so it is group-readable (Caddy keeps an existing file's mode).
install -d -o caddy -g adm -m 750 /var/log/caddy
[ -e /var/log/caddy/access.log ] || install -o caddy -g adm -m 640 /dev/null /var/log/caddy/access.log

command -v logrotate >/dev/null || apt-get install -y logrotate
install -m 644 logrotate.conf /etc/logrotate.d/mindswipe-caddy

# Validate as the caddy user so no root-owned log file gets created.
tmp=$(mktemp)
install -m 644 Caddyfile "$tmp"
if ! out=$(runuser -u caddy -- caddy validate --adapter caddyfile --config "$tmp" 2>&1); then
  echo "$out"; rm -f "$tmp"; echo "Caddyfile invalid, nothing changed in Caddy"; exit 1
fi
rm -f "$tmp"
cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak
install -m 644 Caddyfile /etc/caddy/Caddyfile
if ! systemctl restart caddy; then
  cp /etc/caddy/Caddyfile.bak /etc/caddy/Caddyfile
  systemctl restart caddy
  echo "Caddy failed to start, rolled back"; exit 1
fi

install -m 644 mindswipe-watch@.service mindswipe-watch-check.timer mindswipe-watch-daily.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now mindswipe-watch-check.timer mindswipe-watch-daily.timer
echo "installed"
