# Backups and security updates

## State on 2026-11-29

- Installed on the VPS, and one backup was taken and **restore-tested** (row counts
  of accounts, cards, attempts and memberships matched).
- **The nightly timer is disabled** and the app is offline.
- **Open issue:** a password sign-in returned **500** right after a backup run. The
  backup restarts the database; whether the sign-in service recovers by itself is
  not yet known. Resolve this before enabling the timer.

## What a backup contains

In `/var/backups/mindswipe/` (readable by root and `qqq`; **holds secrets and
personal data**), kept 14 days:

| File | Use |
| --- | --- |
| `base-*.tar.gz` | exact copy of the database cluster: **restore from this** |
| `db-*.sql.gz` | SQL dump, for recovering single tables by hand. Loading it into a fresh Supabase image does **not** restore accounts |
| `config-*.tar.gz` | `.env`, compose files, encryption key, Caddyfile, homepage |

The database is stopped for a few seconds while `base-*` is copied. A failed run
posts "backup FAILED" to Discord.

## Commands (on the VPS)

```bash
sudo systemctl start mindswipe-backup.service      # back up now (database must be running)
sudo /opt/mindswipe-backup/restore-test.sh         # check the newest copy in a throwaway container
sudo journalctl -u mindswipe-backup -n 20          # what happened
sudo systemctl enable --now mindswipe-backup.timer # nightly at 03:30, once the issue is resolved
```

## Copy off the server

Not automated: the backups are on the same disk as the database. From your PC, into
a private folder outside the repo:

```powershell
scp 'vps4c8gb:/var/backups/mindswipe/*' <private-folder>
```

## Restore (replaces the current database; not rehearsed on the live stack)

```bash
cd /srv/supabase && docker compose down
sudo mv volumes/db/data volumes/db/data.old
sudo mkdir volumes/db/data
sudo tar -C volumes/db/data -xzpf /var/backups/mindswipe/base-<stamp>.tar.gz
docker compose up -d --wait
```

On a new server, first restore `.env`, the compose files and the contents of
`postgresql-custom.tar` (into the `db-config` volume) from `config-*.tar.gz`. The
Postgres major version must match.

## Security updates

`unattended-upgrades` installs Debian updates daily. It does **not** update Docker,
`cloudflared` or the Supabase images, and it does **not** reboot: check for
`/var/run/reboot-required`.

## Install or update

```bash
scp deploy/backup/* vps4c8gb:ms-backup/     # after: ssh vps4c8gb mkdir -p ms-backup
ssh vps4c8gb 'sudo sh ms-backup/install.sh'
```

`install.sh` **enables the nightly timer**. The failure alert also needs the current
`deploy/watch/watch.py` in `/opt/mindswipe-watch/`.
