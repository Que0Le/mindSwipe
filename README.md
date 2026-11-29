# mindSwipe

Learn while you scroll. A flashcard feed that feels like a short-video app:
full-screen cards you swipe through, answer inline, and tap for the full
solution — tuned to be smooth and battery-cheap on a phone.

**Current work is Phase 3**, one teacher's real classroom
([docs/PHASE3.md](docs/PHASE3.md)). It builds on Phase 2: a multi-tenant demo (public network · paid school ·
private circle) on one codebase. The app is dashboard-first — home screen with
stats, assignments, followed topics and playlists — and the swipe feed is a
session opened from it. Teachers get a class dashboard, authors get Card Studio
(authoring, playlist curation, assignments), and comments are teacher-moderated.

## Docs

- [docs/PROJECT.md](docs/PROJECT.md) — vision, audience, principles, and the phase plan
- [docs/TECH.md](docs/TECH.md) — architecture, data model, API, and scaling path
- [docs/ROADMAP.md](docs/ROADMAP.md) — phased todo with current status
- [docs/PHASE3.md](docs/PHASE3.md) — current phase: scope, concepts, open questions
- [docs/DEMO.md](docs/DEMO.md) — demo walkthrough and data reset
- [docs/TUNNEL_CF.md](docs/TUNNEL_CF.md) — how the VPS is deployed (Cloudflare Tunnel)
- [docs/DEPLOY.md](docs/DEPLOY.md) — alternative deployment with open ports
- [docs/alert.md](docs/alert.md) — alerts on probing of sensitive paths
- [docs/backup.md](docs/backup.md) — backups and security updates
- [supabase/README.md](supabase/README.md) — running instance, migrations, seeding

## Stack

- **Frontend** — Vite + React 18 + TypeScript, as a PWA. Talks to Supabase
  directly via `@supabase/supabase-js`; HTML content is sanitized with DOMPurify.
- **Backend** — self-hosted **Supabase** (Postgres + PostgREST + Auth). There is
  no app server in the request path: Row-Level Security is the access control.
- **Parked** — `backend/` is a Spring Boot (Java 21) app that becomes the trusted
  tier later (grading, moderation, rollups). Not used or deployed in build-2.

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
npm test             # maths splitting + VPS watch tool (needs Node 24, Python)
npm run test:db      # SQL tests against the dev box (changes nothing)
npm run demo:reset   # restore the demo data on the dev box (see docs/DEMO.md)
./deploy.sh          # build + rsync to the VPS (see docs/TUNNEL_CF.md)
```

## Database

Schema lives in `supabase/migrations/` (`0001`–`0018`, applied in order); demo
personas, classes and content live in `supabase/seed/`. The question bank
(`questions_gymnasium.json`, ~1000 cards) is turned into SQL by
`supabase/seed/gen-seed.mjs`.

Key pieces: tenants + `membership` (roles `student` / `teacher` / `author` /
`tenant_admin`), tenant-scoped RLS via `is_member` / `is_staff`, per-tenant
feature flags (`tenant_config`), `attempt` / `reaction` capture, authoring,
playlists, assignments, spaced repetition (`my_review`), and opaque `public_id`s for deep links (`/swipe?c=<token>`).

## Maths in cards

Questions, choices and explanations are stored as raw text and rendered with
KaTeX: `$...$` inline, `$$...$$` on its own line, `\$` for a dollar sign.
Sample cards: `supabase/seed/0019_math_demo.sql`.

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
│  └─ src/            App.tsx · api/ · auth.ts · supabase.ts · localState.ts
│     └─ components/  Feed · Card · Detail · Dashboard · TeachDashboard ·
│                     AuthorDashboard · CardStudio · PlaylistInsights · …
├─ supabase/          migrations/ · seed/ · tests/ · demo/
├─ backend/           parked Spring Boot tier (later)
├─ deploy/ · deploy.sh VPS config: Caddy, watch/ (alerts), backup/
└─ docs/
```
