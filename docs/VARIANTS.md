# Question variants: own numbers for every student (idea, parked)

Status: **option C built for practice** (2026-12-22, migration `0041`, see
[QUADRATIC.md](QUADRATIC.md) piece 3): Explore shows other numbers every run.
Hand-outs with own numbers per student (the assignment below) are **not built**:
hand-outs and live practice show variant 1. First discussed 2026-12-13.

## The idea

Some questions are written as a **template with parameters**: the numbers in
the text, the answer key, the wrong choices and the worked solution all follow
from the parameters. Each student gets their own numbers, so copying an answer
from a neighbour is useless, yet everyone gets the same task. Grading stays
automatic.

Example: "Löse $x^2 + px + q = 0$" with $p$, $q$ chosen so that both
solutions are whole numbers; one student gets $x^2 - 5x + 6 = 0$, the next
$x^2 - 7x + 12 = 0$.

## Three ways to build it

| | How | For | Against |
|---|---|---|---|
| A | The template and its formulas are stored; **the database** works out each student's numbers and key | Any number of variants | Postgres cannot evaluate formulas safely: a small formula language in SQL, plus number formatting (decimal comma, LaTeX), "nice" numbers and wrong choices there too. Most work, most fragile; a bad variant shows only when a student opens it |
| B | **The teacher's browser** works out one version per student when handing out | Simple | A student who joins later has no version until the teacher opens the app again |
| C | **Variants worked out in advance**: from the template, 12–20 complete variants (text, choices, key, solution) are generated and stored | Every variant is checked before anyone sees it; grading unchanged | A fixed number of variants |

**Recommended: C.**

- **Checking.** Every variant is checked when it is made: the key is
  recomputed, the numbers come out nice, the LaTeX renders, and each wrong
  choice is really wrong. This is the same rigor as the compile-checked Java
  questions in `supabase/seed/ocp/questions-06.json`.
- **Assignment.** At hand-out each student is given a variant, and the
  assignment is stored so it never changes. Within a class the variants are
  dealt out, so no two students share one as long as the class is no bigger
  than the number of variants. Random assignment would let neighbours collide
  now and then.

## What C changes

| Where | Change |
|---|---|
| Database | Variants per question; a hand-out snapshots them (like `task_key` today) and stores which student got which. One migration |
| Student | Sees only their variant; feedback and worked solution with their numbers |
| Teacher, results | A question's figures add up over all variants; a student's answers show with that student's numbers |
| Teacher, key | "Variante 3 von 15"; all variants and their solutions can be browsed |
| Fairness check | Success rate per variant: a variant that goes clearly worse is probably harder and gets flagged |
| Practice (Explore) | New numbers each run and on "Start over": practice that never repeats |
| Editor | Variant questions read-only at first; writing templates in the editor comes later |

## Fairness: the real catch

Different numbers can change how hard a question is, not only how it looks
(whole-number solutions vs rounding, negative signs, carrying). A template
therefore limits its parameters to **cases of the same kind**: same number of
solutions, same signs, similar size, the same rounding. Where that is easier,
the values come from a hand-picked list instead of a range. The success rate
per variant then checks it in practice.

**Bonus:** the same template can use friendlier numbers for a class that is
behind and less friendly ones for a strong class: one question, two levels.

## What stays the same for everyone

Reveal cards ("Begründe …"), questions about concepts, and "find the mistake"
questions with a hand-built wrong solution. Roughly 50–60% of a maths list
(computations, word problems) would suit variants.

## If it is built

1. **Variants feature:** migration, assignment, grading, student and teacher
   views, and new numbers per run in Explore. Test on the dev box with about
   10 templates, including a class of 15 with no variant repeated.
2. **Convert** the numeric questions of the School 1 exam-preparation lists
   (`supabase/seed/exam9/build.mjs`) to templates.
3. **VPS** after a look on the dev box.
