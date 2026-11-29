#!/bin/bash
# Start a throwaway database from the newest copy and compare row counts with the
# live one. Reads the live database, changes nothing in it.
#   sudo /opt/mindswipe-backup/restore-test.sh
set -euo pipefail
base=$(ls -1t /var/backups/mindswipe/base-*.tar.gz | head -1)
image=$(docker inspect -f '{{.Config.Image}}' supabase-db)
name=ms-restore-test
cleanup() { docker rm -fv "$name" >/dev/null 2>&1 || true; docker volume rm "$name" >/dev/null 2>&1 || true; }
cleanup
trap cleanup EXIT

PGPASSWORD=$(grep '^POSTGRES_PASSWORD=' /srv/supabase/.env | cut -d= -f2-)
export PGPASSWORD

echo "restoring $base"
docker volume create "$name" >/dev/null
gzip -dc "$base" | docker run -i --rm --network none -v "$name":/restore --entrypoint sh "$image" \
  -c 'tar -xf - -C /restore && chown -R postgres:postgres /restore && chmod 700 /restore'
docker run -d --name "$name" --network none -v "$name":/var/lib/postgresql/data -e PGPASSWORD "$image" >/dev/null

for _ in $(seq 60); do
  docker exec "$name" pg_isready -h 127.0.0.1 >/dev/null 2>&1 && break
  sleep 2
done

count() { docker exec -e PGPASSWORD "$1" psql -tA -h 127.0.0.1 -U supabase_admin -d postgres -c "select count(*) from $2"; }
result=0
for t in auth.users auth.identities public.post public.attempt public.membership; do
  restored=$(count "$name" "$t")
  live=$(count supabase-db "$t")
  echo "$t: restored=$restored live=$live"
  [ "$restored" = "$live" ] || result=1
done
[ "$result" = 0 ] && echo "RESTORE OK" || echo "counts differ (expected only if data changed since the backup)"
exit "$result"
