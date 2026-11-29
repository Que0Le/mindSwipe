#!/bin/bash
# Nightly backup:
#   base-*.tar.gz    exact copy of the database cluster: THIS is what you restore (same Postgres major version)
#   db-*.sql.gz      readable SQL dump, to recover single tables by hand
#   config-*.tar.gz  secrets and settings
# Output is readable by root and the admin group member only: it holds secrets.
set -euo pipefail
umask 077

DEST=${DEST:-/var/backups/mindswipe}
READER=${READER:-qqq}      # may copy backups off the server
KEEP_DAYS=14
STACK=/srv/supabase
stamp=$(date +%F_%H%M)
work=$(mktemp -d)
restart_db=0
finish() {
  [ "$restart_db" = 0 ] || docker start supabase-db >/dev/null
  rm -rf "$work" "$DEST"/*.tmp
}
trap finish EXIT

install -d -m 750 -o root -g "$READER" "$DEST"

# 1. every database and role as SQL
docker exec supabase-db pg_dumpall -U supabase_admin | gzip > "$DEST/db-$stamp.sql.gz.tmp"
gzip -dc "$DEST/db-$stamp.sql.gz.tmp" | tail -n 8 | grep -q "database cluster dump complete" \
  || { echo "dump is incomplete" >&2; exit 1; }

# 2. secrets, compose files, encryption key, web server config
docker exec supabase-db tar -C /etc/postgresql-custom -cf - . > "$work/postgresql-custom.tar"
cp "$STACK/.env" "$work/env"
cp "$STACK"/docker-compose.yml "$STACK"/docker-compose.local.yml "$work/"
cp /etc/caddy/Caddyfile "$work/Caddyfile"
cp /srv/mindswipe/home/index.html "$work/home.html"
tar -C "$work" -czf "$DEST/config-$stamp.tar.gz.tmp" .

# 3. exact copy of the cluster files. Postgres is stopped for a few seconds so the
# files are consistent; the trap starts it again even if the copy fails.
restart_db=1
docker stop -t 120 supabase-db >/dev/null
[ "$(docker inspect -f '{{.State.ExitCode}}' supabase-db)" = 0 ] || { echo "database did not stop cleanly" >&2; exit 1; }
tar -C "$STACK/volumes/db/data" -czf "$DEST/base-$stamp.tar.gz.tmp" .
docker start supabase-db >/dev/null
restart_db=0
gzip -t "$DEST/base-$stamp.tar.gz.tmp"

for f in "base-$stamp.tar.gz" "db-$stamp.sql.gz" "config-$stamp.tar.gz"; do
  mv "$DEST/$f.tmp" "$DEST/$f"
  chown root:"$READER" "$DEST/$f"
  chmod 640 "$DEST/$f"
done

# Only reached after a good backup, so failures never delete the old ones.
find "$DEST" -maxdepth 1 \( -name 'base-*.gz' -o -name 'db-*.gz' -o -name 'config-*.gz' \) -mtime +"$KEEP_DAYS" -delete
echo "backup ok: $(du -h "$DEST/base-$stamp.tar.gz" | cut -f1) database copy, $stamp"
