# mindSwipe question bank

A growing, teacher-reviewable bank of public question sets, adapted from openly
licensed sources or authored originally. Same pipeline idea as `../ocp/`: **raw
data and the build script are separate**, so more questions stack in without
touching the generator.

## Layout

```
bank/
  README.md
  build.mjs                 # validator + SQL emitter (walks the whole tree)
  <subject>/<grade>/<file>.json
```

- `<subject>` is a slug the generator knows (`mathe` -> "Mathematik").
- `<grade>` is the school grade (`8`).
- `<file>.json` groups questions by source/topic, e.g. `serlo-lineare-funktionen.json`.
- Drop in more `*.json` any time and re-run — they are stacked automatically.

The generator emits **one public set per (subject, grade, topic)** under a named
author, published through the app's own `save_set()`. It is **additive and
idempotent**: it re-creates only its own author accounts and their sets.

## Licensing — mandatory, enforced by `build.mjs`

Only commercially reusable content is allowed. Every question carries a
`license`. The build **rejects** anything else.

| `license` value   | meaning                         | obligations                     |
|-------------------|---------------------------------|---------------------------------|
| `original`        | we wrote it; we own it          | none                            |
| `CC0`             | public-domain dedication        | none                            |
| `Public-Domain`   | public domain                   | none                            |
| `CC-BY-4.0`       | attribution                     | credit source                   |
| `CC-BY-3.0`       | attribution                     | credit source                   |
| `CC-BY-SA-4.0`    | attribution + **ShareAlike**    | credit + keep adaptations BY-SA |
| `CC-BY-SA-3.0`    | attribution + **ShareAlike**    | credit + keep adaptations BY-SA |

Rejected outright: CC BY-NC, CC BY-NC-SA, CC BY-ND, CC BY-NC-ND, all-rights-reserved,
unknown/ambiguous. A site being free to read is **not** a licence.

For anything that is not `original` / `CC0` / `Public-Domain`, these fields are
**required** and the build fails without them:

- `src`  — source name (e.g. `Serlo`)
- `url`  — direct link to the specific source material
- `mod`  — short note of what was changed (e.g. `In MC-Format überführt, Zahlen angepasst`)

ShareAlike (`CC-BY-SA-*`) items are flagged with a `CC-BY-SA` tag and a licence
line in the set description, so adapted content stays **separately identifiable**.
The generator writes the attribution (`Quelle`, `Lizenz`, change note) into each
part's on-reveal solution, which satisfies the credit obligation in-product.

## Raw question schema

Each file is a JSON array of objects. One object can carry **several parts** —
the right way to turn one rich source into many graded items (shared context,
multiple questions probing it):

```jsonc
{
  "topic": "Lineare Funktionen",        // groups questions into a set (the folder)
  "diff": "mittel",                      // leicht | mittel | schwer  -> tag "diff:mittel"
  "framework": "Serlo/Bayern Gy 8",      // optional: which curriculum this maps to
  "license": "CC-BY-SA-4.0",
  "src": "Serlo",
  "url": "https://de.serlo.org/mathe/16093/lineare-funktionen",
  "mod": "In MC-/Fill-Format überführt, Zahlen angepasst",
  "ctx": "Optional shared passage/scenario shown above all parts.",
  "parts": [
    { "t": "s",   "q": "stem", "o": ["A","B","C","D"], "a": [0], "e": "why" },
    { "t": "m",   "q": "stem (select all)", "o": ["A","B","C"], "a": [0,2], "e": "why" },
    { "t": "fill","q": "stem", "accept": ["Steigung","m"], "mc": false, "e": "why" },
    { "t": "num", "q": "stem", "val": "0.875", "tol": "0.01", "e": "why" }
  ]
}
```

Part types map to the app's answer types (migration 0026):

- `s` single choice, `m` select-all-that-apply -> `choice`
- `fill` -> `text` (accepts any listed string; `mc` = match case, default false)
- `num` -> `number` (`val` plus optional `tol` tolerance)

A single-part object with no `ctx` behaves exactly like the OCP bank (stem in the
question text, no part prompt).

### Rules enforced by `build.mjs`

- `topic` non-empty; `diff` in leicht/mittel/schwer; `license` in the allowed set.
- attribution (`src`,`url`,`mod`) present for non-original/CC0 content.
- `>= 1` part; choice parts need `>= 2` options, answers in range, not all correct,
  single choice has exactly one answer; `fill` needs a non-empty `accept`; `num`
  needs a parseable `val`.
- duplicate stems (normalised `ctx`+`q`) are rejected across the whole tree.

## Build

```bash
# validate + stats, no SQL, touches no DB
node supabase/seed/bank/build.mjs --check

# emit importable SQL to stdout
node supabase/seed/bank/build.mjs > bank.sql

# load straight into the dev box
node supabase/seed/bank/build.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres'
```

Commit the generator and the raw JSON, **not** the emitted SQL (it is a build
product, like the other seeds).

## Design decisions

See the discussion that produced this bank. In short: original-authored content
is the cleanest on rights, but adapted open-source content is allowed as long as
the licence permits commercial reuse and provenance is recorded per item. "Fair
but merciless" difficulty — every distractor is a real misconception — not
wording gotchas, so the questions survive teacher review.
