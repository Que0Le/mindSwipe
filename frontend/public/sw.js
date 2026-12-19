// Minimal service worker: cache the app shell so the PWA opens without a
// network. Only same-origin app files are cached. Supabase requests live on
// another origin and always go to the network, so data is never served stale or
// shared between signed-in users. Offline data is not supported yet (see
// docs/ROADMAP.md).
const SHELL = "mindswipe-shell-v2"; // bumping this drops older caches
const SHELL_ASSETS = ["/", "/index.html", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  // App shell: network-first for navigations, falling back to the cached shell.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/index.html")));
    return;
  }

  // Static assets: cache-first, then network (and cache successful results).
  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          // a missing file is answered with the app page: never keep that as a script
          if (res.ok && !(res.headers.get("content-type") ?? "").includes("text/html")) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(request, copy));
          }
          return res;
        })
    )
  );
});
