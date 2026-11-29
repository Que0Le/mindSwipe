"""Run: python deploy/watch/test_watch.py"""
import unittest

import watch


def entry(uri, host="api.sapientoria.com", method="GET", status=404):
    return {"ts": 1, "status": status, "request": {
        "host": host, "uri": uri, "method": method, "remote_ip": "127.0.0.1",
        "headers": {"Cf-Connecting-Ip": ["203.0.113.7"]}}}


def rules(*args, **kwargs):
    return [e.rule for e in watch.classify(entry(*args, **kwargs))]


class Classify(unittest.TestCase):
    def test_sensitive(self):
        self.assertEqual(rules("/auth/v1/admin/users"), ["admin"])
        self.assertEqual(rules("//AUTH/v1/Admin/users"), ["admin"])
        self.assertEqual(rules("/"), ["blocked"])
        self.assertEqual(rules("/storage/v1/bucket"), ["blocked"])
        self.assertEqual(rules("/.env", host="app.sapientoria.com"), ["scanner"])
        self.assertEqual(rules("/wp-login.php", host="sapientoria.com"), ["scanner"])
        self.assertEqual(rules("/auth/v1/token?grant_type=password", method="POST", status=400), ["login"])
        self.assertEqual(rules("/auth/v1/signup", method="POST", status=200), ["signup"])
        self.assertEqual(rules("/rest/v1/post", status=401), ["denied"])

    def test_disguised_paths(self):
        for uri in ("//auth/v1/admin/users", "/auth/v1/%61dmin/users", "/auth/v1%2Fadmin",
                    "/rest/v1/../../auth/v1/admin/users"):
            self.assertEqual(rules(uri), ["admin"], uri)
        self.assertEqual(rules("/rest/v1/%2e%2e/%2e%2e/"), ["blocked"])
        self.assertEqual(rules("/backend/.env", host="app.sapientoria.com"), ["scanner"])
        self.assertEqual(rules("/rest/v1/", status=200), [])

    def test_normal_traffic_is_quiet(self):
        self.assertEqual(rules("/rest/v1/post?select=id", status=200), [])
        self.assertEqual(rules("/auth/v1/token?grant_type=password", method="POST", status=200), [])
        self.assertEqual(rules("/auth/v1/token?grant_type=refresh_token", method="POST", status=400), [])
        for path in ("/", "/teach", "/assets/index.js", "/sw.js"):
            self.assertEqual(rules(path, host="app.sapientoria.com", status=200), [])

    def test_real_visitor_ip(self):
        self.assertEqual(watch.classify(entry("/"))[0].ip, "203.0.113.7")

    def test_discord_text_is_harmless(self):
        lines = watch.public_lines("blocked", watch.classify(entry("/x```@everyone<@1>")))
        for bad in ("`", "@", "<", "203.0.113.7"):
            self.assertNotIn(bad, "\n".join(lines))

    def test_ssh_messages(self):
        for msg in ("Invalid user admin from 198.51.100.9 port 1",
                    "User root from 198.51.100.9 not allowed because not listed in AllowUsers",
                    "Connection reset by authenticating user qqq 198.51.100.9 port 1 [preauth]"):
            self.assertTrue(watch.SSH_FAIL.search(msg), msg)
        for msg in ("Accepted publickey for qqq from 198.51.100.9 port 1 ssh2",
                    "Disconnected from user qqq 198.51.100.9 port 1"):
            self.assertFalse(watch.SSH_FAIL.search(msg), msg)

    def test_ssh_ip_cannot_be_faked_by_user_name(self):
        msg = "Invalid user 1.2.3.4 port 1 from 198.51.100.9 port 5555"
        self.assertEqual(watch.SSH_IP.findall(msg)[-1], "198.51.100.9")


if __name__ == "__main__":
    unittest.main()
