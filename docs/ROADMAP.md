# mindSwipe — roadmap & todo

Status legend: `[x]` done · `[~]` partial · `[ ]` todo · `[→]` moved (listed
once, where it points) · `[✗]` dropped or replaced

> **Cleanup (2026-12-15).** Phases 1 and 2 are closed: what is still open there
> moved to Phase 3 or the [backlog](#cross-cutting-backlog-any-phase), so every
> open item is listed once. The Phase 2 text about cards, playlists and the old
> teacher dashboard is kept as history; their tables were dropped in `0036`.

See [PROJECT.md](PROJECT.md) for what each phase is and why, and [TECH.md](TECH.md)
for the stack and scaling path.

Each phase is tagged with **Tech** (architecture / data / API) and **Design**
(UX / content / interaction) details, so the "why" travels with the "what".

> **Re-triage note (2026-11-25).** Phase 1 proved the core experience (swipe,
> grade, open detail, go offline). The remaining Phase 1 list was re-triaged by
> *durability*: items that survive the Phase 2 backend swap are kept; throwaway
> work tied to the current Express/SQLite server is dropped; the rest is carried
> into Phase 2 where it belongs. Phase 2 is reframed around a concrete goal:
> **demo the multi-tenant model to three audiences — public network, paid
> version, private circle — on the minimal infrastructure that makes them
> visibly different.**

---

## Phase 1 — the scrollable feed

**Status: proved.** The core experience works. Closing out the durable polish
below, then moving on.

### Done

- [x] Monorepo (npm workspaces) with one-command dev (`npm run dev`)
- [x] SQLite schema: `post` + `comment`, future-proofed for users/writes
- [x] Seed content: 24 cards across 9 topics, mixed `text` / `card`, MCQ + reading
- [x] API: keyset-paginated `/feed`, `/bundle`, `/topics`, `/posts/:id`,
      `/posts/:id/comments`, `/health`
- [x] `POST /comments` stubbed (501) — write path visible, not open
- [x] Snap feed with DOM windowing (only ~4 cards mounted)
- [x] MCQ with client-side grading (locks on first answer, shows explanation)
- [x] Detail view: answer, authored notes, tags, comments, swipe-right to back
- [x] Action rail: like / save / tips
- [x] Topic filter
- [x] Offline: "Save offline" → IndexedDB bundle; api falls back when offline
- [x] Per-viewer state (likes / saves / answers) in localStorage
- [x] PWA manifest + service worker (app shell, prod only)
- [x] Configurable ports + LAN access for device testing
- [x] `git init` + first commit
- [x] Grow content volume: 200 backend-interview cards added for offline testing
- [x] Cap the offline DB size — keep newest full cards up to `maxFullPosts` (150)
      or `maxFullBytes` (5 MB), trim older to id-only stubs (max 1000 records);
      lazy cleanup in `enforceOfflineCap()` on "Prepare offline" only. Tunable via
      `OFFLINE_CAP` in `offline.ts`.
  > **Removed in build-1 (commit `90da22e`).** The IndexedDB bundle (`offline.ts`)
  > was tied to the Express `/bundle` endpoint and was dropped in the move to
  > Supabase. Offline mode is **deferred to a future build**. See
  > [Cross-cutting backlog → Offline mode](#cross-cutting-backlog-any-phase).
- [x] Reflect the current post in the URL (`/?id=123`)

### Remaining to call Phase 1 "done" (durable — survives the backend swap)

- [x] **Deploy the frontend.** Live on the VPS since 2026-12-05
      ([TUNNEL_CF.md](TUNNEL_CF.md)).
- [→] Loading & error states, accessibility pass, real app icons, frontend
      component tests → [backlog](#cross-cutting-backlog-any-phase)

### Carried into Phase 2 (not Phase 1 gates)

- [✗] **Sanitize `body_html` / `detail_html` (DOMPurify).** Shipped, then no
      longer needed: questions are plain text, shown by React (`RichText.tsx`),
      and only KaTeX output is inserted as HTML.
- [→] Difficulty filter in the UI → [backlog](#cross-cutting-backlog-any-phase)
- [✗] Resume position per topic: went with the feed (`0036`).
- [✗] Desktop affordances for the feed: went with it; lists have pages with
      Back / Next on desktop.

### Dropped (throwaway — tied to the current Express/SQLite server)

- [✗] Deploy the current backend — Supabase replaces it in Phase 2.
- [✗] Backend/API route tests against the current server — low value; the server
      is about to be replaced.

### Tech details

- Stack as built: Node + Express 4 + SQLite (`better-sqlite3`), React 18 + TS +
  Vite 6, PWA. Conservative on purpose — see [TECH.md](TECH.md).
- Feed primitive is **keyset (cursor) pagination** (`id > cursor`), stable and
  O(1) at any depth — the correct choice to keep into Phase 2.
- Offline was an **IndexedDB bundle** with a lazy size cap; the api layer was
  network-first with offline fallback. *(Removed in build-1. To be rebuilt on
  Supabase in a future build, see the backlog.)*

### Design details

- One card at a time, snap feed, swipe to move — borrow short-video muscle memory.
- Smooth and battery-cheap: only a few cards mounted; payloads are small text.
- Mixed card formats (plain `text` vs HTML/CSS `card`) to break monotony.
- View-first, write-ready: layout and data model leave room for accounts,
  progress, and comments without a rewrite.

---

## Phase 2 — multi-tenant demo: public network · paid version · private circle

**Goal:** stand up the *minimal* infrastructure to demo the platform to three
audiences, where the only differences between them are **tenant config + feature
flags + RLS scoping** — same codebase, same feed.

> **build-2 status (2026-11-26).** Tenant model is now real: `membership`
> (user+tenant+role), roles (`student/teacher/author/tenant_admin`), and
> tenant-scoped RLS via `is_member/is_staff` helpers. The app is now
> **dashboard-first** — a home screen with stats, assignments, followed topics
> (+search) and playlists; the swipe feed is one *session* opened from it over a
> `FeedSource` (all/topic/random/playlist/assignment), with history-based
> dashboard→swipe→detail back navigation. Seeded personas (teacher + 2 students
> at "Lincoln High") drive a **persona switcher**. Teacher-moderated **comments**
> are live (post → pending → teacher approve/reject → visible), and **DOMPurify**
> guards every HTML render. See `migrations/0004_tenant_model.sql` +
> `seed/0004_personas_demo.sql`.
>
> **Update (2026-11-27).** Since then, build-2 also shipped: per-tenant
> **feature flags** (`tenant_config`, 0005), the three-archetype behaviour, the
> dedicated **teacher dashboard** (`/teach`, metrics + conclusions), the full
> **authoring pipeline + Card Studio** with **playlist curation**, **assignment
> creation**, per-playlist **colours** (0015), **delete card** (0014) and
> **opaque public ids** (0016), plus real URL routing for every page/tab.
> Still deferred at that date: spaced repetition, bulk import, CI/tests, and
> deployment.
>
> **Update (2026-11-29).** Spaced repetition and "Due today" shipped (0018).
> Still deferred: bulk import and CI.

### The three audiences

| Archetype | Who | Content | Flags that define it |
| --- | --- | --- | --- |
| **Public network** | Open/free tier, the provider's own platform | Provider base library, publicly browsable | ads **on**, provider-analytics **on**, open membership, UGC + comments **on** (→ moderation queue) |
| **Paid version** | School A | Provider base library | ads **off**, **provider-analytics off** (data stays with them, RLS-scoped, excluded from provider dashboards), teacher **monitoring dashboard on** |
| **Private circle** | School B | Provider base **+** their own expert-authored private content | closed/invite membership, **authoring on** (expert role, tenant-isolated), advanced features **on**, own moderation |

### Minimal infrastructure (just enough to make the three visibly different)

- [x] **Supabase** as the backbone: one Postgres instance + Auth + RLS + auto
      REST API, behind our own client ([api](../frontend/src/api/index.ts)).
- [x] **Data model:** `tenant`, `membership(user, tenant, role)`,
      `tenant_config` (plan + feature flags). *(The `post`, `attempt` and
      `comment` tables were dropped in 0036; the classroom tables replace them.)*
- [x] **RLS policies:** tenant rows visible only to that tenant's members;
      writes scoped to author + tenant.
- [x] **Roles:** `student`, `teacher`, `author`, `tenant_admin`. *(No
      provider-admin role.)*
- [x] **Feature flags per tenant** (`tenant_config.flags`, 0005).
- [✗] **DOMPurify sanitization:** replaced, see Phase 1 above.
- [x] **Demo auth:** seeded accounts per persona + a persona switcher.

### Learning engine (your differentiator — no engine sells you this)

- [x] Server-side grading: in the database, for the classroom (0019)
- [→] Progress tracking per topic (mastery) → Phase 3, Individual follow-up
- [x] Spaced-repetition scheduling: fixed intervals (1 / 3 / 7 / 21 days), derived
      from `attempt` by the `my_review` view (0018); test in
      `supabase/tests/review_test.sql`. *(Removed with the feed in 0036, 2026-12-11;
      revisit for sets, see PUBLIC_REWORK.md.)*
- [x] "Due today" / review session mode (up to 20 cards, most overdue first)

### Content, authoring & moderation

> **Shipped (build-2).** Full authoring pipeline + a VS-Code-style **Card
> Studio** (`/author/studio`): a playlist rail (with per-playlist colours and
> live "N cards · M topics" stats), a stable topic→card explorer, a card editor
> and a live preview. Cards go `draft → pending → approved/rejected`; authors
> **Submit for review**, staff **Publish** directly or **Save draft**; a
> teacher-moderated **Review** queue approves/rejects with a reason.
> Playlist **curation** (create/rename/delete, add/remove via a membership
> checkbox) and **assignment** of a playlist to the tenant live in the studio.
> *(Creating and deleting a playlist lost their buttons in `1165eda`; the API
> functions remain.)*
> **Delete card** cascades activity (0014). Migrations 0012–0016; see
> `components/CardStudio.tsx`, `AuthorDashboard.tsx`.

- [x] Authoring UI for experts (Private circle) — `draft → pending →
      approved/rejected`; staff publish directly. *(students-as-authors: later)*
- [x] Admin tooling to curate, edit, retire cards — studio edit + Delete card
      (0014); staff can edit any approved tenant card.
- [→] Bulk import format + validation → Phase 3, Foundations (import format)
- [x] **Moderation queue:** Review tab — pending cards, approve / reject-with-
      reason (state machine live). *No spam/toxicity engine yet.*
- [x] Search and browse: the Library, Explore and the marketplace each have a
      search. Difficulty filter → [backlog](#cross-cutting-backlog-any-phase)

### Dashboards & tracking

- [✗] Engagement + progress dashboard from `attempt`/`activity`: those tables
      are gone (0036); class results and *Follow-up* in Phase 3 replace it.
- [✗] Teacher/monitor view (`class_roster`): replaced by the Phase 3 group page.
- [→] Provider view that excludes private tenants → Later, Infrastructure

#### Teacher dashboard — the real thing (a selling point, deserves its own page)

> **Shipped (build-2).** Dedicated `/teach` page (own route, 3 tabs). **Overview**
> runs a *conclusions engine* (`conclusions.ts`) that turns metrics into
> plain-language insights ("Class struggling with Mathematik · Ableitung 50% —
> reteach", "5 at risk: Mia, Paul…", "6 ahead"), plus at-a-glance stats and
> weakest/strongest topics. **Content** shows each playlist's too-easy/too-hard
> verdict + card-level drill-down (difficulty, time, distractors). **Students** is
> a segmented roster (at-risk/inactive/on-track/ahead, cohort-relative), with a
> **class filter** (7A/7B), **cross-class search**, and a **per-student panel**
> (effort × outcome — "slow + wrong → needs support"). A **subject lens** ("Viewing
> as: Homeroom · all subjects" vs "Mathematik teacher") re-scopes students, topics
> and conclusions. Backed by views: student_effort, class_topic_mastery,
> student_topic_mastery, student_subject_effort; model: learning_group /
> group_member; seeded with a 25-student Lincoln cohort split into 7A/7B.
> Remaining: playlist drop-off (needs sequential-attempt data), a seeded
> university course (prof + TAs + fluid attendance) to exercise other `kind`s.

The class dashboard is a key sell, so it should be a **dedicated page/route**, not
a popup. A real school teacher wears two hats, and the dashboard must reflect both:

- **Subject teacher** (e.g. maths across several classes): views a dashboard
  *scoped to their subject*, with depth — per-class, per-student, per-topic, down
  to individual cards. `post.subject` is already a clean categorical (19 subjects,
  no nulls; Mathematik = 87 cards), so subject scoping needs no new content work.
- **Homeroom teacher / Klassenlehrer** (owns one class, e.g. 7A): views their
  class across **all subjects**, but at **less detail** — a per-student ×
  per-subject summary (answered / accuracy), not the card-level depth a subject
  teacher gets. Can also **search a student across classes**.

Requirements:
- Pick a **class** (7A) → list its students; **search a student** by name
  (homeroom/admin across classes).
- **Per-student page**: for now a few statistics (answered/correct, per-subject,
  per-topic, recent activity); full progress/mastery timeline comes later.
- **Subject vs homeroom views**: subject teacher sees their subject deep; homeroom
  sees all subjects shallow.

Data model this implies (new):
- `class(id, tenant_id, name, homeroom_teacher)` and `class_member(class_id,
  student)` — students grouped into classes (membership stays user↔tenant).
- `teaching(teacher, class_id, subject)` — who teaches which subject to which
  class. Subject stays a string (matches `post.subject`); no subject table.
- RLS evolves from the current tenant-wide `staff_sees_user` to a **class/subject
  gate**: a subject teacher sees students in classes they teach, scoped to their
  subject; a homeroom teacher sees their whole class across subjects. Decision
  pending: full subject-level RLS (strict, a maths teacher literally can't read
  biology attempts) vs. class-level RLS + subject filtering in the views
  (simpler). Lean strict for a schools product.
- Views: a per-student×subject rollup (homeroom breadth) and a per-topic/card
  detail (subject depth), both security_invoker so the class/subject gate scopes
  them.

Stage it: (1) move the dashboard to its own route, (2) add class/teaching model
+ seed 7A/7B with a subject teacher and a homeroom teacher, (3) class roster +
per-student stat page, (4) subject vs homeroom scoping, (5) student search.

#### Model decision — generic groups/roles (supersedes class/teaching above)

The `class`/`teaching`/`membership.class_id` sketch above is **German-specific**
(one pupil : one class). Pressure-testing it against US sections and German
*university courses* (fluid attendance, students float between TA exercise
groups) breaks the 1:1 assumption. So model the **invariant**, not the country:

- `group(id, tenant_id, kind, name, parent_id?, metadata jsonb)` — `kind` ∈
  {class, section, course, exercise_group, homeroom, cohort, set, …}. Country
  variation lives in `kind` + `metadata`, as **data**, not schema. `parent_id`
  nests exercise_group under course.
- `group_member(group_id, user_id, role, subject?)` — a person in a group with a
  role (student / teacher / assistant / homeroom / lead) and an optional
  **subject on the attachment** (German Klasse is subject-agnostic, the subject
  comes from *which teacher*; a US section *is* its subject — both fall out of
  this column). Student↔group membership is **soft** (attendance, not an
  enrollment lock) so fluid attendance works.
- Visibility derives from **shared group + leading role**, generalising
  `staff_sees_user`: *"I can see student S if we share a group where I teach,
  scoped to my subject — unless I'm homeroom/lead (all subjects)."*
- Do **not** build a per-country config/rules engine (YAGNI). Ship one `kind`
  (German `class`) first; new countries add `kind` values + `metadata`, no schema
  change. Accepted cost: a couple of DB constraints (e.g. "exactly one class")
  become app/kind rules instead of FKs.

#### Two dashboard axes — content vs roster (they are different features)

Pressure-testing against the university course (a prof + 5 TAs, ~200 students,
free attendance) showed the dashboard is **two orthogonal things**:

| | **Content / difficulty axis** | **Roster / progress axis** |
| --- | --- | --- |
| Question | "How is *my playlist* performing?" | "How is *this named student* doing?" |
| Keyed on | playlist → attempts on its cards | who-can-see-whom (groups/roles) |
| Needs a roster? | **No** | Yes |
| Attendance | irrelevant (aggregates engagers) | soft membership |
| Privacy | aggregate, context-scoped | per-student, gated |
| Who | author (prof/TA) of the playlist | prof (all), TA (their group), homeroom |

The content axis needs **none** of the class/group machinery — only `playlist` +
`attempt`, both of which exist. Build it first; the roster axis (groups/roles)
second. A TA's "is my set too easy (many green) or too hard?" is the content axis.

#### Weekly / recurring publishing

A prof releasing "Warm-up #week1", "#week2", … (and a final-exam set) is just
multiple playlists in a course with a **release schedule + a label**, not a new
concept. Add to `playlist`: `group_id` (the course/group it is published into),
`available_from` (release gate), `due_at?`, and `label`/`seq` (week ordering;
a `kind` like warm_up | exam | deep_dive). Because the difficulty view keys *per
playlist*, **per-week difficulty feedback falls out automatically** — list a
course's weekly playlists, each with its own difficulty profile. This is
*instructor-driven release* and is distinct from *system-driven* spaced
repetition (the Learning-engine item); keep them separate.

#### Usage-data ownership & privacy (the governing rule)

Publishing a playlist/template conveys ownership of the **content**, and **no
claim on the statistics of others using it.** Usage data belongs to the
**context** (tenant / course) where it was generated. Consequences:

- A publisher — including the provider — **never** sees another tenant's usage of
  their list, **not even in aggregate.** Aggregate hides individual names but
  still exposes the *group's* performance ("Riverdale averages 41% on topic X"),
  which is exactly what a private circle pays to keep private. Honors the existing
  `provider_analytics` flag / "data stays with them" requirement.
- Enforcement is **RLS, for free**: the difficulty view is `security_invoker`
  over `attempt`, so it can only count attempts the viewer may read — attempt RLS
  already scopes a teacher to their own tenant's students. A publisher with no
  staff role inside another circle aggregates *none* of its attempts; the database
  refuses. (A service-role aggregator would have to *remember* to exclude private
  circles — one missed filter = breach. The RLS view *cannot* include them. This
  is the concrete reason the gate stays in the DB, not an app/Java layer.)
- The only cross-tenant rollup (a provider-wide dashboard over *consenting*
  tenants) is the trusted-tier's job and must filter `provider_analytics = off`
  out; it is a separate, later surface, not this in-app view.

#### Prerequisite — stamp attempts with their context

`attempt.tenant_id` currently defaults to 1 (unreliable). The in-app difficulty
view is still correct, because its RLS scoping keys off *membership*, not
`attempt.tenant_id`. But for a per-context grouping column and any future
course/group-level rollups, stamp each attempt at insert with the actor's
tenant (later course/group) via a trigger from their active membership. Hygiene
now, load-bearing once rollups span courses.

#### Spec — `playlist_difficulty` view (the content axis, build first)

Per card of a playlist, aggregated over the attempts the caller may read:

```sql
create view public.playlist_difficulty with (security_invoker = true) as
select
    pi.playlist_id,
    pi.post_id,
    pi.position,
    count(*)                                        as attempts,
    count(distinct a.user_id)                       as students,
    count(*) filter (
        where public.selected_is_correct(a.selected, p.answer -> 'correct')
    )                                               as correct,
    round(
        100.0 * count(*) filter (
            where public.selected_is_correct(a.selected, p.answer -> 'correct')
        ) / nullif(count(*), 0)
    )                                               as correct_rate,  -- "% green"
    percentile_cont(0.5) within group (
        order by a.duration_ms
    ) filter (where a.duration_ms is not null)      as median_ms      -- time-to-answer
from public.playlist_item pi
join public.attempt a on a.post_id = pi.post_id
join public.post p     on p.id      = pi.post_id
group by pi.playlist_id, pi.post_id, pi.position;
-- grant select to authenticated; RLS on attempt (security_invoker) is what
-- partitions this per context — a viewer only counts attempts they may read.
```

- **Two metrics, not one:** `correct_rate` (difficulty) + `median_ms`
  (time-to-answer) disambiguate each other — high-correct/slow (tricky but good)
  is not high-correct/fast (too easy); low-correct/slow (too hard) is not
  low-correct/fast (guessing/unclear). Use the **median** (time is noisy).
- **Reading it:** each row is one card's % correct across everyone the caller is
  entitled to see. "Many green" = high `correct_rate` ⇒ too easy; low ⇒ too hard.
- **Prerequisite — capture time client-side:** `attempt.duration_ms` exists but
  the client never sends it (`recordAttempt` is called without a duration). The
  Card must time from first-view (or first interaction) to submit and pass it
  through. Small change; without it `median_ms` is null.
- **Playlist-level profile** (for the "too easy / too hard" verdict): bucket the
  cards by `correct_rate` — e.g. easy ≥ 85, hard ≤ 40 — and classify the set
  (mostly-easy / balanced / mostly-hard). A thin rollup view or client-side.
- **Visibility:** scoped by attempt RLS. For a TA to see their own playlist's
  aggregate, the staff gate must include their role (`assistant`/`lead`), **or**
  add an author rule — *the playlist's `created_by` may read aggregate difficulty
  of their own playlist, context-scoped.* Prefer the author rule: an author sees
  their set's difficulty without being tenant-admin, still only within contexts
  RLS lets them read.
- **Needs nothing new structurally** — `playlist`, `playlist_item`, `attempt`,
  `post` all exist. This is the highest-value, lowest-risk next slice.

#### Spec — `card_distractors` (why a card is hard, not just that it is)

`correct_rate` says a card is hard; **distractor analysis says why.** We already
store the chosen choice ids in `attempt.selected`, so per-choice pick-rate is free
and is the most actionable card metric: a *wrong* choice picked by a large share
is either a misconception worth teaching or an ambiguous question worth fixing.

```sql
create view public.card_distractors with (security_invoker = true) as
with picks as (                              -- how often each choice was chosen
    select a.post_id, c.id as choice_id, count(*) as picks
    from public.attempt a
    cross join lateral jsonb_array_elements_text(a.selected) as c(id)
    group by a.post_id, c.id
),
totals as (                                  -- attempts per card (the denominator)
    select post_id, count(*) as attempts from public.attempt group by post_id
)
select
    pk.post_id,
    pk.choice_id,
    pk.picks,
    round(100.0 * pk.picks / nullif(t.attempts, 0)) as pick_rate,
    exists (
        select 1 from public.post p
        where p.id = pk.post_id
          and pk.choice_id in (select jsonb_array_elements_text(p.answer -> 'correct'))
    ) as is_correct
from picks pk
join totals t on t.post_id = pk.post_id;
-- grant select to authenticated; attempt RLS (security_invoker) partitions it by
-- context exactly like playlist_difficulty — a publisher never sees another
-- circle's distractor pattern.
```

- **Reading it:** a row with `is_correct = false` and a high `pick_rate` is a
  **trap** — teach the misconception, or repair the question. Choices never
  picked are simply absent (left-join `post.choices` if you want to show 0%).
- Same privacy guarantee as difficulty: it is aggregate **and** RLS-scoped, so no
  cross-context leak.

#### Spec — `student_effort` (effort × outcome, the roster/intervention axis)

This is the **named-student** mirror of the content metrics, and it rides the
roster gate (see "who sees named students", decision (a) vs (b) still open). A
single accuracy number hides the two students intervention cares about most;
pairing accuracy with **time** separates them:

- low accuracy + **high** time → *struggling hard* → needs help.
- low accuracy + **low** time → *not really trying* → needs motivation.
- high accuracy → on track / ahead.

```sql
create view public.student_effort with (security_invoker = true) as
select
    a.user_id,
    a.tenant_id                                     as context,
    count(distinct a.post_id)                       as answered,
    round(
        100.0 * count(*) filter (
            where public.selected_is_correct(a.selected, p.answer -> 'correct')
        ) / nullif(count(*), 0)
    )                                               as accuracy,
    percentile_cont(0.5) within group (
        order by a.duration_ms
    ) filter (where a.duration_ms is not null)      as median_ms
from public.attempt a
join public.post p on p.id = a.post_id
group by a.user_id, a.tenant_id;
```

- **Quadrant** = classify each student from `accuracy` and `median_ms` **relative
  to the cohort** (thresholds must be course-relative — subjects differ in
  baseline time/difficulty — not absolute). Do the bucketing client-side or in a
  thin rollup; keep the view raw.
- **Gate:** per-student PII → only course staff (lead/assistant) see named rows,
  scoped by attempt RLS to their own context. Needs the same `duration_ms`
  client-capture prerequisite as `median_ms` above. Unlike the content axis, this
  one depends on the groups/roster model (to know enrollment + who is staff).
- Feeds the intervention flow: filter roster to `struggling` / `ahead` → per
  student page → optionally publish a segment-targeted playlist.

### Tech details

- **Why Supabase, not a forum/LMS engine:** Discourse/Moodle have no in-app
  multi-tenancy and the wrong core object (threads/courses, not gradable swipe
  cards). Supabase is a managed assembly of *portable* Postgres parts — the
  tenant-isolation model (RLS) is standard SQL and ports to any cloud later
  (see the later stage / [TECH.md](TECH.md) scaling path).
- **Dual access path:** students/PWA hit the API with their JWT → RLS auto-scopes
  them; the trusted backend/admin/moderation jobs use a direct service-role
  connection (RLS bypassed) and scope tenants in SQL. Service-role creds stay
  server-side only.
- **Portability hygiene now:** business logic in SQL (functions + RLS), not Edge
  Functions; wrap `supabase-js` behind our own client; standard JWT auth; S3-
  compatible storage API.
- **Multi-tenancy pattern:** shared-schema + `tenant_id` (RLS) for the demo —
  simplest to build and most impressive to show. Schema-/DB-per-tenant is a
  later data-residency concern.

### Design details

- The three archetypes must *feel* different on screen from identical code:
  Public shows ads + join/contribute affordances; Paid is clean, ad-free, with a
  teacher dashboard; Private is branded/closed with an authoring surface.
- The persona/tenant switcher is a demo affordance, front and center — it's how
  the story gets told in a live demo.
- Write surfaces (comment, author-a-card) are introduced as *additive* to the
  existing feed/detail UI, not a new app — keep the swipe experience primary.
- Dashboards favor a few legible signals (cards answered, mastery, engagement)
  over a wall of metrics.

---

## Carried over from Phase 2

Phase 2 was merged on 2026-11-29. Its open items were sorted on 2026-12-15:

- [x] VPS back online (2026-12-05, migrations up to `0036`)
- [x] Subject access: a teacher sees only their subjects' lists (`0028`, `0029`)
- [✗] Playlist buttons and the weekly playlist release: playlists were dropped
      (`0036`); lists can be handed out now or later
- [✗] Merge the "Write" tab and the card studio: both are gone
- [→] Bulk import, progress per topic, backups, Cloudflare, privacy notice →
      Phase 3
- [→] Loading and error states, difficulty filter, CI, frontend tests,
      accessibility, app icons → [backlog](#cross-cutting-backlog-any-phase)
- [→] Provider view that leaves out private tenants → Later, Infrastructure

---

## Phase 3 — a real teacher, a real classroom

Scope, concepts and open questions: [PHASE3.md](PHASE3.md). One teacher, maths,
years 7–10. Kept generic: nothing specific to one school system.

### Done
- [x] LaTeX maths in questions, choices and explanations (`$...$`, KaTeX)

### 0. Show the teacher
- [x] Clickable screens: library, assign, group page ([mockup](mockup/phase3.html))
- [ ] Show them to the teacher and write down the reaction

### 1. Foundations (migration `0019_classroom.sql`)
- [x] Groups and student logins: user name + password, no email address
- [x] Questions with parts, points; number / text / choice answers (`0026`)
- [x] Answer keys unreadable by students; grading in the database
- [ ] Import format, agreed from real worksheets. A draft is built
      (`\aufgabe`, `\teil`, `\loesung`, …) and the `exam` class is read;
      both wait for the two real worksheets (open question 1). Also for bulk
      import: schema checks and duplicate detection

### 2. Library and templates
- [x] Browse, preview, tick questions into a new list or *Add to list*
      (`0025`), which classes have each list, tags and tag filter (`0027`)
- [x] Course-pack templates with topic folders that a teacher clones;
      template fixes are offered, never forced
- [x] Form editor with split preview and *Edit tips*; LaTeX paste / import
      with preview; printable style file (`frontend/public/latex/mindswipe.sty`)
- [x] Create and delete sets
- [x] Pictures and audio in questions: *Add picture* / *Add audio* (`0034`, `0035`)

### 3. Classroom
- [x] Hand out by type (in class, homework, extra), now or later, to one or
      several classes
- [x] Group page: lists grouped Current / Upcoming / Past / Archived, results
      per question (right answers hidden until asked), *Presenting* mode
- [x] Edit a handed-out list for its class (`0020`); archive (`0022`)
- [x] Students answer: one question at a time, solution after each; closed
      after the due date (`0023`); change the due date or reopen
- [x] *Members* tab: add and remove students and co-teachers, logins (`0021`)
- [x] Students swipe through a list on phones, one question per screen
      (Shorts style); pages with Back / Next on desktop
- [ ] The student chooses how to go through a list (swipe, one long page, …)
- [x] Readable URLs (`/classes/12--7a`, `/lists/8--fractions`)
- [x] Subjects: each teacher's own per class, one per list; a teacher sees only
      their subjects' lists, with a switch when they have several (`0028`, `0029`);
      students filter their lists by subject
- [x] Sort by on the class page, on *Exercise lists* and on the student's home
- [x] Students archive lists after the due date; automatically after two weeks (`0030`)
- [x] New school year: period, archive / restore, next year's group with
      chosen students and copies of lists (`0024`)

### 4. Individual follow-up
- [x] *Follow-up* tab (private): who hasn't finished an open list, who is
      well below the class; progress per student for each list
- [ ] Student details: daily progress, mastery per topic, trends with reasons
- [ ] Hand out to individuals, with support / stretch suggestions (shares its
      groundwork with *Suggest what to practise next* in §7)
- [ ] "Accept this answer" on the results (a spelling the key missed)

### 5. Graded tests
- [ ] **Question variants** in graded tests (practice comes first, see 7): own numbers for every student, so
      copying is useless and grading stays automatic. Options and the
      recommended approach in [VARIANTS.md](VARIANTS.md)
- [ ] Hidden until open, one attempt, time window, autosave and recovery
- [ ] Review and override, points, grade table, release, export
- [ ] Make-up tests and extra time

### 6. Sharing and the marketplace
- [x] Share a list: private, by link, or public in Explore (migration 0037)
- [x] **Marketplace** (demo, dev box): teachers and authors sell their own lists,
      buy an individual licence with an on-platform euro balance (100 € demo
      credit, 10 % fee, no money in or out), declaration, reports and staff
      takedown (migration 0038). See [MARKETPLACE.md](MARKETPLACE.md)
- [x] Marketplace on the VPS, with its demo data (2026-12-20)
- [ ] Later: top-up and payouts, buying through the school, school allowances

### 7. First classroom test
Concept and targets: [CLASSTEST.md](CLASSTEST.md). Plan for the quadratic-function
pieces (the list, graphs in questions, templates): [QUADRATIC.md](QUADRATIC.md).
- [x] Interactive graph with a demo page for the projector, `/graph`: [GRAPH.md](GRAPH.md)
- [ ] Show `/graph` to the teachers and write down their reaction
- [~] `/graph`, tab *Lines*: several functions with own colours and controls, zoom,
      intersections (2026-12-25). To do: annotations and the new
      format, before graphs in questions: [graph-improve-1.md](graph-improve-1.md)
- [ ] Graphs in questions, choices and solutions (QUADRATIC.md 2a)
- [ ] Questions answered by moving the graph (QUADRATIC.md 2b)
- [ ] Questions with changing numbers: 30 checked templates on linear or
      quadratic functions (QUADRATIC.md 3). Built for practice: 30 quadratic templates,
      900 variants, migration `0041`, `supabase/seed/qf/templates.mjs`, on the dev box
      and the VPS (2026-12-24); graphs (2a) to go
- [x] Live practice, first called Join group ([JOIN.md](JOIN.md), migrations `0039`, `0040`): join by QR or typed code with
      a short name; the teacher's live list, rename in place, remove; names gone while
      *Presenting*; *Check at once* or *Check together*; what the class answered, on
      request also on students' devices
- [x] Live practice on the VPS (2026-12-20)
- [ ] Accept a lesson into one's own history ([JOIN.md](JOIN.md), *Later*)
- [ ] Ask the school: short real names with answers, kept 14 days
- [ ] Put together one list of 12–20 questions on quadratic functions, checked
      by hand (QUADRATIC.md 1). Built: 15 questions, `supabase/seed/qf/list.mjs`, on
      the dev box and the VPS (2026-12-21); a teacher's check to go
- [ ] **Very much needed:** next question by level, with the reason shown
      (QUADRATIC.md 4)
- [ ] **Very much needed:** suggest what to practise next, to the class and to each
      student on their device. Same groundwork as the item above (skill and level per
      question, results per skill); the teacher's side is *Hand out to individuals*
      in §4
- [ ] Rehearsal with 30 devices behind one IP address

### 8. MSA preparation (investigation)
Findings, risks and gates: [MSA.md](MSA.md). Nothing paid before step 4 there.
- [ ] Talk to 2–3 ISS teachers and 5 parents (Berlin Gymnasien have no MSA exam)
- [ ] Check the topic map against a teacher's judgement in one ISS class
- [ ] Lawyer: distance-learning law, pupils' data, school law

### Before real pupils
- [ ] **Student passwords:** any teacher at the school can issue a new password
      for any class login and sign in as that student. Own class only, a password
      the student chooses, a visible reset, a recovery code ([JOIN.md](JOIN.md))
- [ ] School approval, data processing agreement, parents informed
- [ ] Privacy notice and data policy (includes the 14-day access log with IP
      addresses, per-tenant analytics flags and data residency)
- [ ] Backups (parked): a sign-in returned 500 after a test run; find the cause,
      enable the nightly timer, copy backups off the server ([backup.md](backup.md))
- [ ] Cloudflare: "Always Use HTTPS" and a rate limit on `/auth/`
- [ ] Tell open tabs when a new version is deployed

---

## Later — scale, social, and public cloud

*Was "Phase 3" until 2026-11-29.*

Deliver the original vision and prepare for going international.

### Social

- [ ] Open user-created posts (student-authored cards) through the same review
      pipeline
- [ ] Real moderation + reporting (toxicity scoring, e.g. Perspective API, into
      our own queue) + per-tenant moderators
- [ ] Channels, following, feeds-per-creator; notifications
- [ ] Creator tooling for external contributors

### Media

- [ ] Video in questions (pictures and audio are done)
- [ ] Media pipeline: object storage (S3 / R2) + CDN + HLS
- [ ] Revisit feed virtualization for heavy media cards (preload / unload video)

### Infrastructure & going international (public cloud)

- [ ] Product analytics at scale (PostHog) — graduating from own-table dashboards
- [ ] Provider view over consenting tenants only: leaves out those with
      `provider_analytics` off
- [ ] Data residency per region (GDPR; honors "data stays with us"): standard
      Postgres means per-region instances, or DB-per-tenant for sensitive schools
- [ ] Portability move if/when leaving Supabase Cloud: schema + data + RLS port
      as-is; PostgREST/Storage/GoTrue self-host or swap (Cognito/Keycloak);
      Edge Functions are the only rewrite
- [ ] Distributed database + read replicas; caching / CDN for feeds and bundles
- [ ] Observability: logging, metrics; abuse / spam controls (error tracking: see
      the backlog)

### Tech details

- The expensive, hard-to-redo part — the tenant-isolation data model — is
  standard Postgres + RLS and moves between clouds for free. Supabase is chosen
  *because* it's a convenience layer over portable open-source parts.
- Migration friction, reusable → rewrite: schema/data/RLS/SQL/pgvector/pg_cron
  (as-is) → PostgREST/Storage/GoTrue/Realtime (self-host or swap) → Edge
  Functions / `pg_graphql` (rewrite).

### Design details

- Comments/UGC enter as a *social layer on top of* the learning feed, not a pivot
  to a forum — the card stays the unit.
- Trust tiers shape the UI: provider base (high trust), tenant-expert content
  (tenant-trusted), student UGC (untrusted → sanitized + moderated before feed).
- International: content is already topic-scoped; externalize UI strings (i18n)
  before the first non-English audience.

---

## Cross-cutting backlog (any phase)

- [ ] **Offline mode (rebuild on Supabase).** The Phase 1 IndexedDB bundle was
      removed in build-1 (`90da22e`); today only the app shell is cached. Rebuild
      it against Supabase: "Prepare offline" downloads a keyset batch of posts +
      approved comments into IndexedDB, the api layer falls back to it on network
      failure, and queued `attempt`/`reaction` writes sync on reconnect. Keep the old
      size cap (150 full cards / 5 MB, id-only stubs beyond). Must respect the
      per-tenant offline policy in [TECH.md](TECH.md#grading-solution-delivery--offline-policy)
      (whether content may leave the device, no answer keys for graded cards).
      The button needs a **timeout + "Cancel"** state, because it hangs with no
      connection (from `notes.md`).
- [ ] **iPhone: Wrap in a code block stops the swipe.** On iOS Safari, after
      tapping *Wrap* in a code block (`CodeBlock.tsx`), the question card still
      scrolls but a swipe never moves on to the next question, from anywhere on
      the card, even after turning Wrap off again. Not reproducible in Chromium
      touch emulation. Suspected: iOS scroll snapping in `.tp-swipe` after a
      card changes height. Re-arming the snapping (`scroll-snap-type` off/on on
      resize) made it worse and was reverted (2026-12-11). Needs Safari Web
      Inspector on a real iPhone. Fallback: no Wrap button on touch screens,
      long lines always wrapped there. Check whether the feedback after *Check*
      (also a height change) has the same effect. See [CARDS.md](CARDS.md).
- [ ] **Audio: player stays at the top** of a listening question while its
      parts scroll (swipe mode). See [MEDIA.md](MEDIA.md#2-the-card).
- [ ] **Audio: exam rules per task:** play limit ("you hear it twice"), no
      seeking or speed change; a play log so the teacher sees "listened 5 times".
- [ ] **Audio: timestamps in solutions** ("at 1:12") that play from there.
- [ ] **Audio: transcript as its own field** instead of in a worked solution
      (shown after Check; may be allowed earlier for hearing-impaired students).
- [ ] **Drawing a graph as an exercise (long term).** A trial (sketch, then
      drag points) was not good enough and was removed. What was tried, its weak
      points, other ideas and what to find out first: [DRAWING.md](DRAWING.md).
- [ ] **Pictures: tap to see bigger** (maps, detailed graphs on a phone).
- [ ] **Media cleanup:** delete `media` rows and files no question uses any
      more, a day after upload at the earliest (periodic job).
- [ ] **Media offline:** the service worker caches recordings and pictures by
      object path (signed URLs change).
- [ ] **Media conversion on a server:** every upload to AAC mono ~48 kbit/s
      with even loudness; pictures to WebP (needs the parked backend or a worker).
- [ ] **Import LaTeX: code** — `lstlisting`, `verbatim` and `minted` become
      fences (docs/CARDS.md §4).
- [x] **OCP questions with code:** code in backticks, plus 76 exam-style code
      questions (`supabase/seed/ocp/README.md`).
- [~] **Loading and error states:** load errors are shown everywhere
      (`useLoad`); still missing: placeholders while loading and a retry button.
- [ ] Difficulty filter for lists
- [ ] Accessibility pass: focus management, ARIA, reduced motion everywhere
- [ ] Real app icons (replace the inline SVG placeholder)
- [ ] Frontend component tests (today only the plain logic in `frontend/test/`)
- [ ] CI (lint, typecheck, test on push)
- [ ] Error tracking (frontend + backend)
- [ ] Performance budget + measurement on low-end phones
- [ ] i18n readiness (content is topic-scoped; UI strings are not yet externalized)
- [x] **Opaque public id for cards (deep-link URLs).** *Shipped (build-2,
      migration 0016).* `post.public_id` is a random URL-safe token (backfilled,
      unique, default on insert); deep links use `/swipe?c=<token>` and the feed
      resolves it to the internal id for its cursor. The integer PK never appears
      in a URL, so the library can't be enumerated. Access stays RLS-gated.
