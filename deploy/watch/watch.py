#!/usr/bin/env python3
"""mindSwipe watch: report and alert on probing of sensitive paths.

  watch.py report [--hours 24]   full report with IPs, printed locally only
  watch.py check                 alert on Discord if a threshold is crossed
  watch.py daily                 24 h summary on Discord
  watch.py test                  send a test message
  watch.py backup-failed         tell Discord the nightly backup failed

Discord only ever gets counts and sanitized paths: no IPs, no user names.
"""
import argparse
import collections
import gzip
import json
import os
import posixpath
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

LOG_DIR = os.environ.get("WATCH_LOG_DIR", "/var/log/caddy")
STATE_DIR = os.environ.get("STATE_DIRECTORY", "/var/lib/mindswipe-watch")
WINDOW_MIN = 10      # `check` looks this far back (the timer runs every 5 min)
COOLDOWN_MIN = 60    # at most one alert per rule in this time

# rule -> (label, alert threshold within WINDOW_MIN)
RULES = {
    "admin": ("Admin API attempts", 1),
    "blocked": ("Hidden API paths (Studio and other services)", 10),
    "scanner": ("Scanner paths (.env, .git, PHP ...)", 20),
    "login": ("Failed password logins", 5),
    "signup": ("Signups, including anonymous", 20),
    "denied": ("401/403 on the data API", 20),
    "ssh": ("Failed SSH attempts", 30),
}

SCANNER = re.compile(
    r"(/\.(env|git|aws|ssh)(?![a-z])|\.php($|/)|^/(wp-|wordpress|phpmyadmin|cgi-bin|vendor/|actuator))", re.I)
PUBLIC_API = re.compile(r"^/(auth|rest)/v1/")
SSH_FAIL = re.compile(
    r"(Invalid user|Failed (password|publickey)|maximum authentication attempts|not allowed because|"
    r"(Connection (closed|reset) by|Disconnected from) (authenticating|invalid) user)")
SSH_IP = re.compile(r"([0-9a-fA-F.:]+) (?:port \d+|not allowed)")

Event = collections.namedtuple("Event", "ts rule ip what")


def normalize(path):
    """Decode and collapse a path, so disguised spellings count like plain ones."""
    path = re.sub(r"/{2,}", "/", urllib.parse.unquote(path))
    clean_path = posixpath.normpath("/" + path.lstrip("/"))
    if path.endswith("/") and clean_path != "/":
        clean_path += "/"
    return clean_path


def classify(entry):
    """Turn one Caddy access log entry into one event per rule it matches."""
    req = entry.get("request", {})
    host = req.get("host", "").split(":")[0].lower()
    path, _, query = req.get("uri", "").partition("?")
    path = normalize(path)
    low = path.lower()
    method, status = req.get("method", ""), entry.get("status", 0)
    rules = []
    if host.startswith("api."):
        if low.startswith("/auth/v1/admin"):
            rules.append("admin")
        elif SCANNER.search(low):
            rules.append("scanner")
        elif not PUBLIC_API.match(low) and method != "OPTIONS":
            rules.append("blocked")
        if (method == "POST" and low == "/auth/v1/token" and "grant_type=password" in query
                and status in (400, 401, 403, 422, 429)):
            rules.append("login")
        if method == "POST" and low == "/auth/v1/signup":
            rules.append("signup")
        if low.startswith("/rest/v1/") and status in (401, 403):
            rules.append("denied")
    elif SCANNER.search(low):
        rules.append("scanner")
    headers = req.get("headers", {})
    ip = (headers.get("Cf-Connecting-Ip") or [req.get("remote_ip") or req.get("remote_addr", "?")])[0]
    return [Event(entry.get("ts", 0), r, ip, f"{method} {host}{path} {status}") for r in rules]


def web_events(since):
    if not os.path.isdir(LOG_DIR):
        raise SystemExit(f"log directory missing: {LOG_DIR}")
    for name in sorted(os.listdir(LOG_DIR)):
        full = os.path.join(LOG_DIR, name)
        if not name.startswith("access.log") or os.path.getmtime(full) < since:
            continue
        opener = gzip.open if name.endswith(".gz") else open
        with opener(full, "rt", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                try:
                    entry = json.loads(line)
                    if entry.get("ts", 0) >= since:
                        yield from classify(entry)
                except (ValueError, AttributeError, TypeError, IndexError):
                    continue


def ssh_events(since):
    out = subprocess.run(
        ["journalctl", "-t", "sshd", "-t", "sshd-session", "--since", f"@{int(since)}",
         "-o", "json", "--no-pager"],
        capture_output=True, text=True, check=True).stdout
    seen = set()  # one connection logs several lines
    for line in out.splitlines():
        record = json.loads(line)
        msg = record.get("MESSAGE")
        if not isinstance(msg, str) or not SSH_FAIL.search(msg) or record.get("_PID") in seen:
            continue
        seen.add(record.get("_PID"))
        ips = SSH_IP.findall(msg)  # last match: a user name cannot fake it
        yield Event(int(record["__REALTIME_TIMESTAMP"]) / 1e6, "ssh", ips[-1] if ips else "?", "ssh")


def collect(seconds):
    since = time.time() - seconds
    events = list(web_events(since))
    if os.environ.get("WATCH_NO_SSH") != "1":
        events += ssh_events(since)
    by_rule = collections.defaultdict(list)
    for event in events:
        by_rule[event.rule].append(event)
    return by_rule


def clean(text):
    """Paths are attacker-controlled: keep them harmless inside a code block."""
    return re.sub(r"[^A-Za-z0-9 ./_\-]", "_", text)[:90]


def top(events, key, n):
    return collections.Counter(key(e) for e in events).most_common(n)


def public_lines(rule, events):
    """Lines for Discord: no IPs, and no user names."""
    lines = [f"{RULES[rule][0]}: {len(events)} from {len({e.ip for e in events})} source(s)"]
    if rule in ("admin", "blocked", "scanner"):
        lines += [f"    {count} x {clean(what)}" for what, count in top(events, lambda e: e.what, 3)]
    return lines


def webhook_url():
    cred = os.environ.get("CREDENTIALS_DIRECTORY")
    path = os.path.join(cred, "webhook") if cred else "/etc/mindswipe-watch/webhook"
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read().strip()
    except OSError:
        return ""


def send(title, lines):
    content = "**{}**\n```\n{}\n```".format(title, "\n".join(lines)[:1700])
    url = webhook_url()
    if not url:
        print("no webhook configured; would send:\n" + content)
        return False
    data = json.dumps({"content": content, "allowed_mentions": {"parse": []}}).encode()
    request = urllib.request.Request(
        url, data, {"Content-Type": "application/json", "User-Agent": "mindswipe-watch/1.0"})
    try:
        urllib.request.urlopen(request, timeout=20).close()
    except Exception as e:  # never print the URL: it is the secret
        raise SystemExit(f"Discord send failed: {type(e).__name__} {getattr(e, 'code', '')}")
    return True


def cmd_report(hours):
    data = collect(hours * 3600)
    print(f"mindSwipe watch, last {hours} h")
    for rule, (label, _) in RULES.items():
        events = data.get(rule, [])
        print(f"\n{label}: {len(events)}")
        for ip, count in top(events, lambda e: e.ip, 5):
            print(f"    {count:6} from {ip}")
        if rule != "ssh":
            for what, count in top(events, lambda e: e.what, 5):
                print(f"    {count:6} x {clean(what)}")


def cmd_check():
    data = collect(WINDOW_MIN * 60)
    state_file = os.path.join(STATE_DIR, "alerted.json")
    try:
        with open(state_file) as fh:
            alerted = json.load(fh)
    except (OSError, ValueError):
        alerted = {}
    now = time.time()
    due = [rule for rule, (_, limit) in RULES.items()
           if len(data.get(rule, [])) >= limit and now - alerted.get(rule, 0) >= COOLDOWN_MIN * 60]
    if not due:
        return
    lines = [line for rule in due for line in public_lines(rule, data[rule])]
    lines += ["", "Details: watch.py report --hours 1"]
    if send(f"mindSwipe alert (last {WINDOW_MIN} min)", lines):
        alerted.update({rule: now for rule in due})
        os.makedirs(STATE_DIR, exist_ok=True)
        with open(state_file + ".tmp", "w") as fh:
            json.dump(alerted, fh)
        os.replace(state_file + ".tmp", state_file)


def cmd_daily():
    data = collect(24 * 3600)
    lines = []
    for rule, (label, _) in RULES.items():
        lines += public_lines(rule, data[rule]) if data.get(rule) else [f"{label}: 0"]
    send("mindSwipe daily summary (24 h)", lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["report", "check", "daily", "test", "backup-failed"])
    parser.add_argument("--hours", type=int, default=24)
    args = parser.parse_args()
    if args.command == "report":
        cmd_report(args.hours)
    elif args.command == "check":
        cmd_check()
    elif args.command == "daily":
        cmd_daily()
    elif args.command == "backup-failed":
        send("mindSwipe backup FAILED", ["No new backup was written.",
                                        "See: journalctl -u mindswipe-backup"])
    elif not send("mindSwipe watch", ["Test message. Alerts will arrive here."]):
        sys.exit(1)
