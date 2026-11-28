# mindSwipe

Learn while you scroll. A flashcard feed that feels like a short-video app:
full-screen cards you swipe through, answer inline, and tap for the full
solution — tuned to be smooth and battery-cheap on a phone.

This is **Phase 2, build-2**: a multi-tenant demo (public network · paid school ·
private circle) on one codebase. The app is dashboard-first — home screen with
stats, assignments, followed topics and playlists — and the swipe feed is a
session opened from it. Teachers get a class dashboard, authors get Card Studio
(authoring, playlist curation, assignments), and comments are teacher-moderated.

## Docs

- [docs/PROJECT.md](docs/PROJECT.md) — vision, audience, principles, and the phase plan
- [docs/TECH.md](docs/TECH.md) — architecture, data model, API, and scaling path
- [docs/ROADMAP.md](docs/ROADMAP.md) — phased todo with current status
- [docs/DEPLOY.md](docs/DEPLOY.md) — production runbook (VPS + Caddy + Cloudflare)
- [supabase/README.md](supabase/README.md) — running instance, migrations, seeding

## Stack

- **Frontend** — Vite + React 18 + TypeScript, as a PWA. Talks to Supabase
  directly via `@supabase/supabase-js`; HTML content is sanitized with DOMPurify.
- **Backend** — self-hosted **Supabase** (Postgres + PostgREST + Auth). There is
  no app server in the request path: Row-Level Security is the access control.
- **Parked** — `backend/` is a Spring Boot (Java 21) app that becomes the trusted
  tier later (grading, moderation, rollups). Not used or deployed in build-2.
- **Legacy** — `_OLD/backend/` is the Phase 1 Node + Express + SQLite server,
  kept for reference only.

## Run it

Needs a reachable Supabase instance with the migrations applied (see
[supabase/README.md](supabase/README.md)).

```bash
npm install          # installs the frontend workspace
npm run dev          # Vite dev server on :5173 (exposed on the LAN)
```

Then open http://localhost:5173. The Supabase URL and publishable key come from
`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` (see
`frontend/.env.production.example`); without them the app falls back to the dev
box defaults in `frontend/src/supabase.ts`.

Other scripts:

```bash
npm run build        # production build of the PWA -> frontend/dist
npm run preview      # serve the production build locally
./deploy.sh          # build + rsync to the VPS (see docs/DEPLOY.md)
```

## Database

Schema lives in `supabase/migrations/` (`0001`–`0017`, applied in order); demo
personas, classes and content live in `supabase/seed/`. The question bank
(`questions_gymnasium.json`, ~1000 cards) is turned into SQL by
`supabase/seed/gen-seed.mjs`.

Key pieces: tenants + `membership` (roles `student` / `teacher` / `author` /
`tenant_admin`), tenant-scoped RLS via `is_member` / `is_staff`, per-tenant
feature flags (`tenant_config`), `attempt` / `reaction` capture, authoring,
playlists, assignments, and opaque `public_id`s for deep links (`/swipe?c=<token>`).

## How the feed stays smooth

The feed is a scroll-snap container where each card is one full viewport
(`scroll-snap-type: y mandatory`). Only a small **window** of cards around the
active one is mounted — the rest render as empty, full-height slots so the
scrollbar and position are preserved while the DOM stays tiny. The active index
is derived from scroll position (rAF-throttled), and the next batch is
prefetched as you near the end. Pagination is keyset (cursor), not offset. See
`frontend/src/components/Feed.tsx`.

## Offline

**Not implemented in build-2** — planned for a future build (see
[docs/ROADMAP.md](docs/ROADMAP.md)). The Phase 1 IndexedDB bundle was removed
when the app moved to Supabase. Today the production service worker (`frontend/public/sw.js`) only caches
same-origin app files; Supabase data always needs a connection.

## Project layout

```
mindSwipe/
├─ frontend/          PWA (React + TS + Vite)
│  └─ src/            App.tsx · api.ts · auth.ts · supabase.ts · localState.ts
│     └─ components/  Feed · Card · Detail · Dashboard · TeachDashboard ·
│                     AuthorDashboard · CardStudio · PlaylistInsights · …
├─ supabase/          migrations/ · seed/
├─ backend/           parked Spring Boot tier (Phase 3)
├─ _OLD/backend/      legacy Phase 1 Express + SQLite server
├─ deploy/ · deploy.sh
└─ docs/
```
