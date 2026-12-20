# Going live through a Cloudflare Tunnel

Goal, on one VPS (`vps4c8gb`, Debian 13):

| URL | Serves |
| --- | --- |
| `https://app.sapientoria.com` | the PWA |
| `https://api.sapientoria.com` | Supabase auth + REST only |
| `https://sapientoria.com` | a blank homepage |

```
Browser ─HTTPS─> Cloudflare ═tunnel═> cloudflared ─> Caddy 127.0.0.1:80 ─┬─> /srv/mindswipe/home   (homepage)
                                      (outbound only)                    ├─> /srv/mindswipe/web    (PWA)
                                                                         └─> 127.0.0.1:8000        (Supabase)
```

No web port is open on the VPS; only SSH is. This replaces the Caddy, Cloudflare
and firewall steps of [DEPLOY.md](DEPLOY.md), which assume open ports 80/443 and
an origin certificate. You need neither here.

**State on 2026-11-29:** steps 1–5 have been run on `vps4c8gb`. Do not repeat 2.1
(new secrets) or the first load in step 3 on that machine.

Run order matters: **1 firewall → 2 Supabase → 3 database → 4 Caddy → 5 PWA →
6 Cloudflare → 7 verify.** Commands run on the VPS unless marked *laptop*.

---

## 1. Firewall (ufw)

Allow SSH **first**, so you cannot lock yourself out.

```bash
sudo ufw allow "$(sudo sshd -T | awk '/^port /{print $2}')/tcp"   # the port sshd really uses
sudo ufw default deny incoming
sudo ufw default allow outgoing     # the tunnel connects outward (port 7844)
sudo ufw enable
sudo ufw status numbered
```

Delete any rule for 80, 443, 8000, 5432 or 6543: `sudo ufw delete <number>`
(re-list after each one, because the numbers shift).

> **ufw does not filter Docker's published ports.** That is why step 2 binds them
> to `127.0.0.1`. Do not skip it.

## 2. Backend (Supabase)

### 2.1 Rebuild `.env`

The current `.env` lacks most settings. Do this **only while the database has
never started**: generating new secrets afterwards locks you out of your data.
Run it once.

```bash
cd /srv/supabase
docker compose down
sudo cp .env .env.mine
sudo cp ~/supabase/docker/.env.example .env
sudo sh utils/generate-keys.sh --update-env >/dev/null
sudo sh utils/add-new-auth-keys.sh --update-env >/dev/null
sudo chown qqq:qqq .env .env.mine
chmod 600 .env .env.mine
sudo chmod 600 .env.old
sudoedit .env
```

Set these in `.env` (take `DASHBOARD_USERNAME` from `.env.mine`):

```ini
SUPABASE_PUBLIC_URL=https://api.sapientoria.com
API_EXTERNAL_URL=https://api.sapientoria.com/auth/v1
SITE_URL=https://app.sapientoria.com
ADDITIONAL_REDIRECT_URLS=https://app.sapientoria.com
DISABLE_SIGNUP=false
ENABLE_ANONYMOUS_USERS=true
ENABLE_EMAIL_AUTOCONFIRM=false
API_GW_HTTP_PORT=127.0.0.1:8000
COMPOSE_FILE=docker-compose.yml:docker-compose.local.yml
```

`DISABLE_SIGNUP=false` is there because anonymous sign-in ("Public visitor") is a
kind of signup. Email signups still need a confirmation mail, and with no real
SMTP server they cannot be confirmed.

### 2.2 Keep the database ports local

```bash
sudo tee docker-compose.local.yml >/dev/null <<'EOF'
services:
  supavisor:
    ports: !override
      - "127.0.0.1:5432:5432"
      - "127.0.0.1:6543:6543"
EOF
```

### 2.3 Start and check

```bash
docker compose up -d
docker compose ps                              # all Up / healthy after a minute or two
ss -ltn | grep -E ':(8000|5432|6543)\b'        # every line must start 127.0.0.1
```

If a container restarts: `docker compose logs --tail 40 <service>`.

## 3. Database: schema and content

*Laptop*, in the repo root:

```bash
ssh vps4c8gb 'mkdir -p ~/ms-sql'
scp supabase/migrations/*.sql vps4c8gb:~/ms-sql/
```

VPS, on an **empty** database:

```bash
cd ~/ms-sql
run() { echo "== $1"; docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U "${2:-postgres}" -d postgres < "$1"; }

# schema, in order; stops at the first failure. 0034 and 0035 touch storage
# and need a superuser (they switch to postgres for the app's own objects);
# a migration says so at its top when it needs supabase_admin.
for f in 00??_*.sql; do
  case $f in *_demo.sql) ;; 0034_*|0035_*) run "$f" supabase_admin || break ;; *) run "$f" || break ;; esac
done
```

Public sets come from their seeds (`supabase/seed/ocp/build.mjs`,
`tech-bro-1.mjs`, `dad-joke-1.mjs`; see [supabase/README.md](../supabase/README.md)).

**Demo data (optional, read the warning first):** School 1 ([DEMO.md](DEMO.md)).
It deletes all app data and accounts, so only on a fresh database. On the laptop:

```bash
node supabase/seed/school1.mjs > school1.sql && scp school1.sql vps4c8gb:~/ms-sql/ && rm school1.sql
```

VPS (as `supabase_admin`, like `npm run demo:school1`):

```bash
docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < school1.sql
```

> **Warning:** School 1's accounts have the password `demo1234`, which is in the
> repo. **Replace the passwords right away, before step 4 makes the API
> reachable** (below). The app does not contain them; the persona switcher asks.

From the laptop:

```bash
ssh vps4c8gb 'bash -s' < supabase/seed/passwords.sh
```

It gives every account its password from `~/mindswipe-passwords.txt` on the VPS
("email  password" per line, letters and digits, readable by its owner only).
An account not in the file yet gets a random one, added to the file. So the
passwords stay the same when the data is loaded again: **run it after every
seed that makes accounts**, and never delete the file.

The seed that signs in through the API (`seed/demo`, for its uploads) reads the
same lines from `PASSWORDS_FILE` ([passwords.mjs](../supabase/seed/passwords.mjs)):
keep one copy on the laptop, outside the repo, and pass its path.

Finally, make the API reload the schema: `cd /srv/supabase && docker compose restart rest`

## 4. Proxy (Caddy) and the blank homepage

### 4.1 Homepage

```bash
sudo mkdir -p /srv/mindswipe/home
sudo tee /srv/mindswipe/home/index.html >/dev/null <<'EOF'
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sapientoria</title>
</head>
<body></body>
</html>
EOF
```

To add content later, edit that file. No reload is needed.

### 4.2 Caddyfile

```bash
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.orig
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
# Plain HTTP on loopback only: Cloudflare terminates TLS, the tunnel encrypts the hop.

http://sapientoria.com {
	bind 127.0.0.1
	root * /srv/mindswipe/home
	file_server
}

http://www.sapientoria.com {
	bind 127.0.0.1
	redir https://sapientoria.com{uri} permanent
}

http://app.sapientoria.com {
	bind 127.0.0.1
	root * /srv/mindswipe/web
	encode gzip zstd
	try_files {path} /index.html
	@shell path /index.html /sw.js /manifest.webmanifest
	header @shell Cache-Control "no-cache"
	file_server
}

http://api.sapientoria.com {
	bind 127.0.0.1
	# Only what the app uses. Studio and the other services stay private.
	# Storage: files only (upload, signed URLs, signed downloads), for audio and
	# pictures in questions; the bucket is private and storage checks every call.
	@public path /auth/v1/* /rest/v1/* /storage/v1/object/*
	handle @public {
		reverse_proxy 127.0.0.1:8000
	}
	handle {
		respond 404
	}
}
EOF
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl restart caddy
curl -sI -H 'Host: sapientoria.com' http://127.0.0.1/ | head -1     # 200
```

**Studio (database UI)** is deliberately not public. *Laptop:*
`ssh -L 8000:127.0.0.1:8000 vps4c8gb`, then open <http://localhost:8000> and log in
with `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` from `.env`.

## 5. Frontend (PWA)

*Laptop.* Create `frontend/.env.production` (git ignores it):

```ini
VITE_SUPABASE_URL=https://api.sapientoria.com
VITE_SUPABASE_PUBLISHABLE_KEY=<SUPABASE_PUBLISHABLE_KEY from the VPS .env>
```

Print the key with `ssh vps4c8gb 'grep ^SUPABASE_PUBLISHABLE_KEY= /srv/supabase/.env'`.
Never copy the secret or service-role key.

```bash
npm install
npm run build
grep -l "api.sapientoria.com" frontend/dist/assets/*.js   # must print a file
```

If `grep` prints nothing, the build is still pointing at the LAN dev box.

Upload. [`deploy.sh`](../deploy.sh) needs `rsync` on **both** machines; it is
missing on the VPS and in Git Bash on Windows. Use `scp` instead:

```bash
scp -r frontend/dist/. deploy@vps4c8gb:/srv/mindswipe/web/
```

If that is refused, give `deploy` your SSH key (on the VPS):

```bash
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
sudo install -m 600 -o deploy -g deploy ~/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
```

`scp` leaves old hashed files behind. They are harmless; clear the folder now and
then.

## 6. Cloudflare

Menu names move around in the dashboard; search for the term if one differs.

### 6.1 Zone

`sapientoria.com` must be added to Cloudflare and show **Active** (registrar
nameservers pointing to Cloudflare).

### 6.2 Check the tunnel

**Zero Trust → Networks → Connectors (or Tunnels)**. Your tunnel should show
**Healthy**. Do not create a second one. If it is not listed, you are in the wrong
Cloudflare account, or the token on the VPS belongs to a deleted tunnel; create a
tunnel and run the install command the dashboard shows.

### 6.3 Remove conflicting DNS records

**DNS → Records:** delete existing `A`, `AAAA` or `CNAME` records for `@`, `www`,
`app` and `api`. Keep mail records (`MX`, `TXT`).

### 6.4 Add the routes

Open the tunnel → **Published application routes** (formerly *Public hostnames*).
Add four, all with the same service:

| Subdomain | Domain | Path | Service |
| --- | --- | --- | --- |
| *(empty)* | sapientoria.com | *(empty)* | `HTTP` `127.0.0.1:80` |
| `www` | sapientoria.com | *(empty)* | `HTTP` `127.0.0.1:80` |
| `app` | sapientoria.com | *(empty)* | `HTTP` `127.0.0.1:80` |
| `api` | sapientoria.com | *(empty)* | `HTTP` `127.0.0.1:80` |

Cloudflare creates the DNS records. Leave the HTTP Host Header setting empty, so
Caddy receives the real hostname and picks the right site. Do **not** point `api`
straight at port 8000: that would publish Studio.

### 6.5 Security settings

- **SSL/TLS → Edge Certificates:** turn on **Always Use HTTPS**.
- **Security → Rate limiting:** one rule for hostname `api.sapientoria.com` and
  path starting `/auth/`, for example 100 requests per 10 seconds per IP, then block.
  Not lower: a whole class signs in at once from one school address.
- Leave **Bot Fight Mode** off: it can challenge the app's API calls.
- Do not add a "Cache Everything" rule for `app.` or `api.`.
- **Optional private demo:** Zero Trust → Access → Applications → self-hosted,
  `app.sapientoria.com`, allow your e-mail list with one-time PIN. Do **not** gate
  `api.`; the app's requests would fail.

## 7. Verify

*Laptop:*

```bash
curl -sI https://sapientoria.com | head -1                  # 200
curl -sI https://app.sapientoria.com/teach | head -1        # 200 (SPA fallback)
curl -sI https://api.sapientoria.com/ | head -1             # 404 (Studio hidden)
curl -s  https://api.sapientoria.com/auth/v1/health -H "apikey: <publishable key>"
curl -m 8 http://<vps-ip>:8000                              # must fail / time out
```

Then open the app in a private window: cards load as "Public visitor", and an
answer survives a reload.

| Symptom | Look at |
| --- | --- |
| Cloudflare error 522 | that name's DNS record is an `A`/`AAAA` record to the VPS: delete it, add `CNAME` → `<tunnel-id>.cfargotunnel.com`, proxied |
| Cloudflare error 1033 | tunnel down: `systemctl status cloudflared` |
| 502 | Caddy or Supabase down: `systemctl status caddy`, `docker compose ps` |
| Blank page on `app.` | files missing in `/srv/mindswipe/web`, or not readable by Caddy |
| "Signups not allowed" / anonymous disabled | the two signup settings in 2.1, then `docker compose up -d` |
| 401 on API calls | wrong key in `.env.production`; rebuild and upload |
| No cards | step 3; restart `rest` |

## After it works

- **Backups and security updates:** see [backup.md](backup.md).
- **Updating the app:** step 5 again.
- **Schema changes:** run only the new migration file, then restart `rest`.
- **Delete** `.env.mine` once everything works.
