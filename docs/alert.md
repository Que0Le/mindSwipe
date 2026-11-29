# Alerts: watching for probing

Tells you on Discord when someone pokes at sensitive paths. It **reports only**;
it blocks nothing beyond what Caddy already refuses.

## How it works

```
visitor → Cloudflare → tunnel → Caddy ──writes──> /var/log/caddy/access.log ─┐
SSH attempts ────────────────────────> systemd journal ──────────────────────┴─> watch.py ─> Discord
```

- A timer runs `watch.py check` **every 5 minutes**. It reads the **last 10
  minutes** of both sources and sorts events into the signals below.
- A signal that reaches its threshold is sent to Discord, then stays quiet for
  **60 minutes** (cooldown), even if the probing continues.
- A second timer sends a **daily summary at 08:00** Europe/Berlin.
- The tool runs as a throwaway unprivileged user that can only read the logs.

| Signal in Discord | What it counts | Threshold per 10 min |
| --- | --- | --- |
| Admin API attempts | `/auth/v1/admin*` | 1 |
| Hidden API paths | anything else on `api.` outside `/auth/v1/` and `/rest/v1/` | 10 |
| Scanner paths | `.env`, `.git`, `.aws`, `.ssh`, `*.php`, `wp-*`, ... on any host | 20 |
| Failed password logins | rejected `/auth/v1/token?grant_type=password` | 5 |
| Signups, including anonymous | `POST /auth/v1/signup` | 20 |
| 401/403 on the data API | refused `/rest/v1/` calls | 20 |
| Failed SSH attempts | refused SSH connections | 30 |

Encoded or `..` spellings of a path count like the plain one.

## Where everything is

| What | On the VPS | In the repo |
| --- | --- | --- |
| Tool | `/opt/mindswipe-watch/watch.py` | `deploy/watch/watch.py` |
| Webhook URL (secret, root only) | `/etc/mindswipe-watch/webhook` | never |
| Access log (14 days) | `/var/log/caddy/access.log*` | |
| Log rotation | `/etc/logrotate.d/mindswipe-caddy` | `deploy/watch/logrotate.conf` |
| Caddy config | `/etc/caddy/Caddyfile` | `deploy/watch/Caddyfile` |
| Service and timers | `/etc/systemd/system/mindswipe-watch*` | `deploy/watch/` |
| Cooldown state | `/var/lib/private/mindswipe-watch/alerted.json` | |

## Set up or change the Discord webhook

1. Discord: a **private** channel → Edit Channel → Integrations → Webhooks →
   New Webhook → Copy Webhook URL. Anyone with the URL can post there.
2. Run, and paste the URL when asked (it stays hidden):

   ```
   ssh -t vps4c8gb 'sudo /opt/mindswipe-watch/set-webhook.sh'
   ```

   Expect a "Test message" in the channel and `sent: check the channel`.

If the URL leaks, delete the webhook in Discord, create a new one and rerun this.

## Commands

All work from PowerShell on your PC.

**Full report, with IP addresses** (never sent to Discord). Change the hours as needed:

```powershell
ssh vps4c8gb 'sudo /opt/mindswipe-watch/watch.py report --hours 24'
```

```text
mindSwipe watch, last 24 h

Admin API attempts: 1
         1 from 203.0.113.7
         1 x GET api.sapientoria.com/auth/v1/admin/users 404
...
Failed SSH attempts: 262
        88 from 198.51.100.9
```

Each signal shows its total, the top 5 sources and, except for SSH, the top 5 requests.

**Run the check or the daily summary now:**

```powershell
ssh vps4c8gb 'sudo systemctl start mindswipe-watch@check.service'
ssh vps4c8gb 'sudo systemctl start mindswipe-watch@daily.service'
```

They print nothing. `check` posts only if a threshold is reached and not in cooldown;
`daily` always posts.

**What the tool did, and any errors:**

```powershell
ssh vps4c8gb 'sudo journalctl -u "mindswipe-watch@*" -n 40 --no-pager'
ssh vps4c8gb 'systemctl list-timers "mindswipe-*" --no-pager'
```

**Reset the cooldown:**

```powershell
ssh vps4c8gb 'sudo rm -f /var/lib/private/mindswipe-watch/alerted.json'
```

## What to expect in Discord

Alert (counts and paths only):

```text
mindSwipe alert (last 10 min)
Admin API attempts: 1 from 1 source(s)
    1 x GET api.sapientoria.com/auth/v1/admin/users 404

Details: watch.py report --hours 1
```

Characters other than letters, digits, space and `. / _ -` appear as `_`.

The daily summary lists all seven signals, including those at 0. A large SSH number
is normal for a public server; password login is off.

## Test it

```powershell
# admin: one request is enough (prints 404)
curl.exe -s -o NUL -w "%{http_code}`n" https://api.sapientoria.com/auth/v1/admin/users
# hidden paths
1..10 | % { curl.exe -s -o NUL https://api.sapientoria.com/storage/v1/bucket }
# scanner paths
1..20 | % { curl.exe -s -o NUL https://app.sapientoria.com/.env }
# then check at once
ssh vps4c8gb 'sudo systemctl start mindswipe-watch@check.service'
```

Failed logins: in the app, switch persona and enter a wrong password 5 times.

## When an alert arrives

1. Run the report for the last hour and look at the sources and paths.
2. **404 on admin, hidden or scanner paths:** refused as intended. Block a persistent
   source in Cloudflare → Security → WAF → custom rule. `ufw` and `fail2ban` cannot
   do this for web traffic, because it all arrives through the tunnel.
3. **Failed logins:** check that no account has a weak password.
4. **Signups:** a class opening the app at once also triggers this. If it is not
   that, add or tighten the Cloudflare rate limit on `/auth/`.
5. **401/403:** often a stale session. Many different paths from one source is probing.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| journal says `no webhook configured; would send:` | webhook not saved: rerun `set-webhook.sh` |
| `Discord send failed: HTTPError 401` or `404` | webhook deleted or wrong |
| nothing posted after a test | below threshold, older than 10 min, or in cooldown |
| report misses a web request | stopped at Cloudflare: see Security → Events |
| no 08:00 summary | VPS, timer or webhook is down |

## Install or update

```powershell
python deploy/watch/test_watch.py
ssh vps4c8gb 'mkdir -p ms-watch'
scp deploy/watch/* vps4c8gb:ms-watch/
ssh vps4c8gb 'sudo sh ms-watch/install.sh'
```

`install.sh` **replaces `/etc/caddy/Caddyfile`** (previous one kept as
`Caddyfile.bak`) and restarts Caddy. Edit the repo copy, not the server's.
Thresholds are at the top of `watch.py`; they are first guesses.

Docker log size limit (already done; restarts all containers):

```bash
echo '{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "3" } }' | sudo tee /etc/docker/daemon.json
sudo systemctl restart docker
cd /srv/supabase && docker compose up -d --force-recreate
```

## Privacy and limits

- The access log holds visitor IPs, request paths and browser headers. Rotation
  deletes it after 14 days. API keys, referrers and response headers are not stored,
  `Authorization` is logged without its value, and token-like query values are replaced.
- Discord receives counts and sanitized paths, never IPs or account names.
- IP addresses are personal data under GDPR: name this log and its retention in the
  privacy notice before real users arrive. The SSH journal follows the system's own
  retention.
- Probing during a signal's cooldown raises no new alert; the daily summary and the
  report still count it.
- If the server is down, nothing alerts. A missing daily summary is the warning sign.
