#!/bin/sh
# Store the Discord webhook URL (root only) and send a test message.
set -eu
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }
printf 'Discord webhook URL (input hidden): '
trap 'stty echo' EXIT INT TERM
stty -echo
read -r url
stty echo
echo
case $url in
  https://discord.com/api/webhooks/*|https://discordapp.com/api/webhooks/*) ;;
  *) echo "not a Discord webhook URL"; exit 1 ;;
esac
(umask 077; printf '%s\n' "$url" > /etc/mindswipe-watch/webhook)
/usr/bin/python3 /opt/mindswipe-watch/watch.py test && echo "sent: check the channel"
