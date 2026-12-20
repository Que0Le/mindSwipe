# mindSwipe backend — Supabase

The PWA talks to PostgREST + Supabase Auth directly; there is no app server in the
request path. Row-Level Security is the access control. The Spring app in
[../backend/](../backend/) is parked.

## Instances

| Where | Use | Notes |
| --- | --- | --- |
| Dev box (`ssh dev1-u26`, 192.168.178.38) | development and demo | Supabase v0.8.5 in `~/mindswipe/mindswipe-project`, `sh run.sh {start\|stop\|status\|logs\|secrets}`; app at `:8080` |
| VPS | public deployment | see [TUNNEL_CF.md](../docs/TUNNEL_CF.md); currently offline |

Dev box client settings (public, safe in the PWA):

- `SUPABASE_URL` = `http://192.168.178.38:8000`
- `SUPABASE_PUBLISHABLE_KEY` = `sb_publishable_rHnesNn-dlSSsTBgWd_ABe__3TvZMSL`

Studio is at the same URL (basic auth, user `supabase`, password in the box
`.env`). **Service-role keys stay on the box.**

## Folders

- `migrations/` — `0001`–`0040`, applied in order. Run only the new files on an
  existing database. `0019` is the Phase 3 classroom, `0020` edits a handed-out
  exercise list, `0021` adds and removes class members, `0022` archives a
  handed-out list, `0023` refuses answers after the due date, `0024` school
  years (period, archive, next year's group), `0025` adds questions to a list,
  `0026` answer types number / text / choice, `0027` tags on lists, `0028`
  each teacher sees only their subject's lists in a class, `0029` subjects per
  teacher and per list, `0030` a student's own archive of lists, `0031` public sets (Explore, practice
  graded on the server), `0032` reveal cards (nothing to answer, a tap shows
  the solution) and reactions to them, `0033` Explore's tag chips spread across
  authors, `0034` audio and `0035` pictures in questions (private storage
  bucket; run these two as `supabase_admin`, see the top of each file),
  `0036` drops the old feed (posts, attempts, likes, playlists, review and
  their views), `0037` publishing a list, `0038` the marketplace, `0039`–`0040` Join
  group ([JOIN.md](../docs/JOIN.md); run both as `supabase_admin`; `0039` sets up a
  nightly job with `pg_cron`).
- `seed/` — `school1.mjs` generates the demo school ([DEMO.md](../docs/DEMO.md)):
  `npm run demo:school1` deletes all app data and accounts and loads it.
  Public sets: `ocp/build.mjs` (OCP Java bank), `tech-bro-1.mjs`,
  `dad-joke-1.mjs`, and `bank/` (a general question bank from open sources).
  `passwords.sh` gives every account its password from `~/mindswipe-passwords.txt`
  on the VPS (the same after every reload; [TUNNEL_CF.md](../docs/TUNNEL_CF.md) step 3).
- `tests/` — SQL tests that end in `rollback` (`npm run test:db`). They bring
  their own schools and people, so they run on any dataset.

```sh
ssh dev1-u26 "docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres" < supabase/migrations/<file>.sql
```

## Auth model — anonymous sign-in

No sign-up screen. A new visitor is signed in anonymously (demo personas sign in
with a password through the switcher). The PWA calls `supabase.auth.signInAnonymously()` on
first load → a real `auth.users` row + JWT, so `auth.uid()` attributes every
input and RLS protects it. Anonymous sign-ins must be **enabled** in the stack
config (GoTrue `GOTRUE_EXTERNAL_ANONYMOUS_USERS=true`). These anon accounts can
later be upgraded to email without losing history.

## Secrets

- **Frontend gets:** the Supabase URL + the **anon** key (public by design, safe
  in the PWA) — these will be baked into the frontend env for now.
- **Server-side only:** the **service_role** key + Postgres password (used by the
  seed script and, later, the trusted tier). These never go in the frontend and
  should not be committed; for now they live on the box / in local env.
