# mindSwipe — deployment runbook

> **The current VPS is not set up this way.** It uses a Cloudflare Tunnel with no
> open web ports: follow [TUNNEL_CF.md](TUNNEL_CF.md). This page is the
> alternative with open ports 80/443.

A one-person setup: a static PWA + self-hosted Supabase on one VPS, behind
Cloudflare. No CI service — you build/push from your laptop with `deploy.sh`,
and run Supabase/DB ops by hand on the box.

## Architecture

```
Browser ──HTTPS──> Cloudflare ──> VPS: Caddy ──┬─> /srv/mindswipe/web   (static PWA)
                                               └─> localhost:8000       (Supabase Envoy → PostgREST/GoTrue/Postgres)
```

- **Frontend** = static files in `dist/`. Served by Caddy at `app.yourdomain.com`.
- **Backend** = self-hosted Supabase (Docker). Reached at `api.yourdomain.com`.
- **The parked Java/Spring tier (`backend/`) is NOT deployed.** No phase needs it yet.

## Accounts & least privilege

| Account | Can do | Day-to-day access |
| --- | --- | --- |
| `admin` (sudo, key-only) | provisioning, Docker/Supabase ops, migrations, Caddy/firewall | you, occasionally |
| `deploy` (unprivileged, **no** docker group, **no** sudo) | write `/srv/mindswipe/web` only | the `deploy.sh` rsync |

The only standing access is an account that can write one folder. Everything
privileged is manual, by you.

## Secrets map (where each lives)

| Secret | Location | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (anon) | `frontend/.env.production` (committable) | **public**, ship in the bundle |
| SSH key to VPS | your laptop `~/.ssh` | never in repo |
| `POSTGRES_PASSWORD`, `JWT_SECRET`, `SERVICE_ROLE_KEY`, `ANON_KEY`, SMTP, dashboard creds | `/srv/supabase/.env` on the VPS, `chmod 600` | **never commit**; `SERVICE_ROLE_KEY` must never reach the browser |

---

## 1. Server provisioning (admin, one-time)

> First resolve port 5432: Supabase's Docker ships its own Postgres there. If a
> native Postgres is running and it's leftover, disable it:
> `sudo systemctl stop postgresql && sudo systemctl disable postgresql`.

```bash
# unprivileged deploy user (no docker group, no sudo)
sudo adduser --disabled-password deploy
sudo mkdir -p /home/deploy/.ssh
sudo cp ~/.ssh/authorized_keys /home/deploy/.ssh/
sudo chown -R deploy:deploy /home/deploy/.ssh && sudo chmod 700 /home/deploy/.ssh

# the only dir deploy may write; Caddy (its own user) reads it
sudo mkdir -p /srv/mindswipe/web
sudo chown deploy:deploy /srv/mindswipe/web && sudo chmod 755 /srv/mindswipe/web

# harden SSH: in /etc/ssh/sshd_config set
#   PasswordAuthentication no
#   PermitRootLogin no
sudo systemctl reload ssh

# firewall + proxy + docker
sudo apt update && sudo apt install -y ufw caddy
sudo ufw default deny incoming && sudo ufw allow 22,80,443/tcp && sudo ufw enable
curl -fsSL https://get.docker.com | sudo sh     # docker for the admin only
```

## 2. Supabase (admin, manual)

```bash
git clone --depth 1 https://github.com/supabase/supabase
sudo mkdir -p /srv/supabase && sudo cp -r supabase/docker/. /srv/supabase/   # "/." includes dotfiles
cd /srv/supabase && cp .env.example .env && chmod 600 .env
```

Edit `/srv/supabase/.env`:

- `POSTGRES_PASSWORD` → `openssl rand -hex 24`
- `JWT_SECRET` → `openssl rand -hex 32`
- `ANON_KEY` / `SERVICE_ROLE_KEY` → generate from the JWT secret with Supabase's
  key tool: <https://supabase.com/docs/guides/self-hosting/docker#generate-api-keys>
- `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` → your Studio login
- `SITE_URL=https://app.yourdomain.com`
- `API_EXTERNAL_URL=https://api.yourdomain.com`
- `SUPABASE_PUBLIC_URL=https://api.yourdomain.com`
- `ADDITIONAL_REDIRECT_URLS=https://app.yourdomain.com`
- **CORS:** nothing to configure. The Supabase gateway (Envoy by default) allows
  all origins, so `app.` → `api.` calls work. Access is enforced by row-level
  security, not CORS.
- `DISABLE_SIGNUP=true` → invite-only; create users in Studio.

```bash
docker compose up -d
```

## 3. Schema + seed (admin, after every schema change)

```bash
cd ~/mindswipe   # repo checkout on the box, or scp the sql up
for f in supabase/migrations/0*.sql; do
  echo "== $f"; docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres < "$f"
done
# seeds are optional / demo data — apply the ones you want the same way
```

## 4. Caddy (admin)

Copy [`deploy/Caddyfile`](../deploy/Caddyfile) to `/etc/caddy/Caddyfile`, replace
`yourdomain.com`, install the Cloudflare origin cert (step 5), then
`sudo systemctl reload caddy`.

## 5. Cloudflare

1. **Add the domain** to Cloudflare; switch the registrar's nameservers to the
   two Cloudflare gives you. Wait for "Active".
2. **DNS** → add two records, both **Proxied (orange cloud)**:
   - `app` → `A` → VPS IP
   - `api` → `A` → VPS IP
3. **SSL/TLS** → **Overview** → mode **Full (strict)**.
4. **SSL/TLS** → **Origin Server** → **Create Certificate** (default RSA, 15 yr).
   Save the cert and key on the VPS as `/etc/caddy/origin.crt` and
   `/etc/caddy/origin.key` (the files the Caddyfile loads), `chmod 600` the key,
   then reload Caddy.
5. **Security → WAF** → enable the managed ruleset; add a **Rate limiting** rule
   on `api.yourdomain.com` for `/auth/*` and `/rest/*` (e.g. 100 req/10s per IP).
   Turn on **Bot Fight Mode**.
6. **Lock the origin** so nobody bypasses Cloudflare by hitting the VPS IP:
   - Simple: `ufw` allow 80/443 **only from Cloudflare IP ranges**
     (<https://www.cloudflare.com/ips/>), or
   - Cleaner (no open inbound ports, hides the IP): run a **cloudflared tunnel**
     instead of opening 80/443 — see Cloudflare Zero Trust → Tunnels.
7. **Access gate (optional, add later):** Zero Trust → Access → Applications →
   self-hosted app for `app.yourdomain.com` → policy **Allow** by email allowlist
   with **One-time PIN**. Leave `api` ungated (RLS protects it; cookie-gating the
   API breaks `supabase-js`).

## 6. Deploy the PWA (you, from your laptop)

```bash
cp frontend/.env.production.example frontend/.env.production   # fill URL + anon key, once
./deploy.sh                                                    # build + rsync to deploy@vps
```

## 7. Verify

- `https://app.yourdomain.com` loads, padlock valid, routes survive refresh
  (`/author/studio`, `/teach`).
- Create a user in Studio → sign in → cards load (confirms CORS + api host).
- `curl -k https://<vps-ip>` from elsewhere is **refused** once the origin is locked.

## Operations

- **Backups and security updates:** see [backup.md](backup.md).
- **Updates:** `docker compose pull && up -d` for Supabase; redeploy the PWA with `./deploy.sh`.
- **Rollback PWA:** keep the previous `dist/` (git tag the release); re-rsync it.

## Rules that keep you safe

- `SERVICE_ROLE_KEY`, `JWT_SECRET`, `POSTGRES_PASSWORD` live **only** on the server.
- The frontend ever only gets the **URL + anon key** (public).
- The `deploy` account can write **one folder** and nothing else.
- Postgres (5432) and internal Supabase ports are **never** public.
