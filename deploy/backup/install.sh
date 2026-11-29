#!/bin/sh
# Install on the VPS: sudo sh install.sh   (safe to run again)
set -eu
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }
install -d -m 755 /opt/mindswipe-backup
install -m 755 backup.sh restore-test.sh /opt/mindswipe-backup/
install -m 644 mindswipe-backup.service mindswipe-backup.timer /etc/systemd/system/

# Debian security updates, installed daily. No automatic reboot.
apt-get update -q >/dev/null
DEBIAN_FRONTEND=noninteractive apt-get install -y -q unattended-upgrades >/dev/null
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades

systemctl daemon-reload
systemctl enable --now mindswipe-backup.timer
echo "installed"
