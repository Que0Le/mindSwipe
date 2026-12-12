# OCP Java question bank

1076 OCP-level Java interview/exercise questions covering chapters 1–11 of the
OCP study guide. **Raw data and the build script are separate**, so more
question files can be stacked in later without touching the script.

## Layout

- `build.mjs` — the assembler/validator. Reads every `questions-*.json` in this
  folder, validates, groups by chapter, and emits SQL that publishes **one
  public set per chapter** (11 sets) under poster `ocp-sensei`.
- `questions-01.json` … `questions-05.json` — raw questions, **200 per file**.
- `questions-06.json` — 76 code questions in exam style (what does it print,
  does it compile, which change makes it compile). Every snippet was checked
  on JDK 21: compiled, and run where it prints or throws (the JDBC ones only
  compile, there is no database). For the "which change" questions every
  option was compiled too, and only the key compiles.

Additional `questions-NN.json` files are picked up automatically.

Current spread (1076 total):

| Ch | Topic (slug)            | Count |
|----|-------------------------|-------|
| 1  | basics                  | 104   |
| 2  | flow                    | 81    |
| 3  | oop                     | 165   |
| 4  | exceptions              | 81    |
| 5  | collections             | 115   |
| 6  | streams                 | 154   |
| 7  | modules                 | 84    |
| 8  | concurrency             | 98    |
| 9  | io                      | 73    |
| 10 | jdbc                    | 65    |
| 11 | localization            | 56    |

## Raw question schema

Each file is a JSON array of compact objects:

```json
{
  "ch": 6,                       // chapter 1–11
  "t": "s",                      // "s" single-answer, "m" select-all-that-apply
  "q": "What does ... print?",   // stem
  "o": ["option A", "option B"], // >= 2 options
  "a": [0],                      // 0-based indices of correct option(s)
  "e": "Explanation ..."         // shown after answering
}
```

Rules enforced by `build.mjs`:
- `ch` in 1–11; `t` in `s`/`m`; non-empty stem and explanation; at least 2 options.
- answer indices in range; `s` has exactly one answer; not every option may be correct.
- duplicate stems are rejected.

## Code in questions

Stem, options and explanation may hold code the way the app shows it
([docs/CARDS.md](../../../docs/CARDS.md)): `` `inline` ``, or a block whose
fences stand on lines of their own. In JSON the line breaks are `\n`:

```json
{"ch":1,"t":"s",
 "q":"What does this print?\n```java lines\nString s = \"a$b\";\nSystem.out.println(s.length());\n```",
 "o":["3","2","It does not compile"],"a":[0],
 "e":"`s` has three characters; `$` is an ordinary character in a Java string."}
```

Settings after the language: `lines` / `lines=12`, `mark=3,5-7`, `plain`,
`title=Main.java`. A `$` inside code is never read as maths.

`build.mjs` also rejects a code block that is never closed. A `$` anywhere
is safe: the SQL writes it as `\u0024`, so it cannot end the `$j$` quoting.

An `m` question may legitimately have a single correct answer (it just tells the
candidate to "select all that apply").

## Category after answering

The build embeds the chapter category into each part's `solution`, e.g.:

```
<explanation>

Category: Ch.6 Working with Streams and Lambda Expressions
```

So the category appears in the answer details once a learner submits.

## Build

```bash
# stats + validation only (no DB writes)
node supabase/seed/ocp/build.mjs --check

# emit SQL to stdout (does not touch any DB)
node supabase/seed/ocp/build.mjs > ocp.sql
```

The generated `.sql` is a build product — like the other seeds, commit the
generator and raw JSON, not the emitted SQL.
