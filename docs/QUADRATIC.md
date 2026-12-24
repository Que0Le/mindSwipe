# Quadratic functions you can see: build plan

Status: **1 built** (on the dev box and the VPS, waiting for a teacher's check); **3 built** for practice, on the dev box
and the VPS (2026-12-24); **2 and 4 planned**. For the [first classroom test](CLASSTEST.md) and for
students practising quadratic functions on their own.

**Why:** a parabola is a picture. Students who see the graph move while the
numbers change understand the vertex form much faster than from the formula alone.
The `/graph` page already shows this on the projector ([GRAPH.md](GRAPH.md)); this
plan brings it into the questions themselves.

Three pieces, in this order. Each one is useful on its own.

## 1. One list of 12–20 questions, checked by hand

No new code. Ready for the first lesson even if nothing else is built.

- Start from the 37 quadratic questions in `supabase/seed/exam9` (t04, t05). Pick
  about 15 on the five skills below, three levels each, easy to hard.
- Simple German at Klasse 9 level; answers are numbers or choices (no typed formulas,
  see [CLASSTEST.md](CLASSTEST.md)).
- Every wrong choice is a **typical mistake** with its own hint ("Check the sign in
  the bracket").
- A script recomputes every key; then a teacher checks each question by hand.
- Each question gets a **skill** and a **level** (1–3), written in the seed file for
  now. Today only lists have tags (`0027`), not single questions, so storing them in
  the database waits for the migration in 3. Step 4 builds on them.

| Skill | Level 1 | Level 2 | Level 3 |
|---|---|---|---|
| Read off the vertex | $(x - 2)^2 + 1$ | $-2(x + 3)^2 - 4$ | from a word problem |
| Shift and stretch | "3 to the right" → formula | two moves at once | which $a$: wider, narrower, flipped |
| Vertex ↔ standard form | multiply out | complete the square, $a = 1$ | complete the square, $a \ne 1$ |
| Zeros | from $(x - 2)(x + 4)$ | from the vertex form | how many zeros, and why |
| Word problems | read off the highest point | when is it at height … | find the formula from the story |

Done when: the list is on the dev box and the VPS, a teacher has checked it, and
it runs as a live practice.

**Built** (2026-12-21): `supabase/seed/qf/list.mjs` makes *Quadratische Funktionen:
Grundlagen* in Frau Weber's library (School 1), not handed out: 15 questions, 27
parts, 41 typical mistakes with hints, ordered easy to hard. Each key is computed and
then checked another way (vertex by symmetry, zeros by putting them in, standard
form by comparing values); every formula renders in KaTeX. On the dev box and the
VPS. Still to do: **a teacher checks it by hand** (`--check` prints it as plain text).

Learned on the phone: KaTeX breaks a line at any + or −, even inside a bracket
("$(x -$" on one line, "$1)^2 - 9$" on the next). The seed puts each term in braces,
`{(x - 1)^2 - 9}`, so it never breaks inside. Explore shuffles the questions; live
practice and hand-outs keep the list's order.

## 2. Graphs in questions

### 2a. Show a graph (GRAPH.md step 4, frontend only)

The ` ```graph ` block, as on `/graph`, inside a question's text, its choices and
its solution. Still pictures at first.

- "Which formula belongs to this parabola?" with one graph and four formulas.
- "Which graph belongs to $f(x) = -(x - 1)^2 + 3$?" with four small graphs as choices.
- In the solution: **the student's mistake drawn next to the right parabola**
  (dashed, labelled). This is the moment that teaches most.

Typical mistakes get their picture for free: a hint is already rich text, so a hint
can hold a graph block with the right parabola and the one the student described.

### On the phone

Measured on `/graph` at phone width (375 px): the graph is about 315 px wide, and
each drag point catches the finger in a 43 px circle. Only those points hold the
page; anywhere else on the graph a finger scrolls, so the swipe to the next question
still works.

**One question per screen.** In swipe mode a question has one screen (about 700 px
under the bar). A square graph (315 px) plus text plus two answer fields does not
fit. So in questions a graph is **wider than tall**, about 315 × 200 px: the author
picks a window like $x$ from −6 to 6 and $y$ from −3 to 5, with equal units. If it
still does not fit, the question scrolls inside its screen, as a long question does
today.

```
┌─────────────────────────┐   ┌─────────────────────────┐   ┌─────────────────────────┐
│ 4. Welcher Term gehört  │   │ 5. Welche Parabel ist   │   │ a) Not right ✗ Answer: 3│
│ zu dieser Parabel?      │   │ f(x) = −(x − 1)² + 3 ?  │   │ ┌─────────────────────┐ │
│ ┌─────────────────────┐ │   │ ┌─────────┐┌─────────┐  │   │ │ You fell for it.    │ │
│ │        ╲     ╱      │ │   │ │A  ╱╲    ││B   ╲╱   │  │   │ │ ┌─────────────────┐ │ │
│ │─────────╲───╱───────│ │   │ │  ╱  ╲   ││    ╲╱   │  │   │ │ │ ╲  ╱    ╲   ╱   │ │ │
│ │          ╲_╱        │ │   │ └─────────┘└─────────┘  │   │ │ │──╲╱──────╲_╱────│ │ │
│ └─────────────────────┘ │   │ ┌─────────┐┌─────────┐  │   │ │ │ yours    right  │ │ │
│ ○ (x − 3)² − 2          │   │ │C ╱╲     ││D    ╱╲  │  │   │ │ └─────────────────┘ │ │
│ ○ (x + 3)² − 2          │   │ │ ╱  ╲    ││    ╱  ╲ │  │   │ │ Vorzeichen in der   │ │
│ ○ (x − 2)² − 3          │   │ └─────────┘└─────────┘  │   │ │ Klammer …           │ │
│ [ Check ]               │   │ [ Check ]               │   │ └─────────────────────┘ │
└─────────────────────────┘   └─────────────────────────┘   └─────────────────────────┘
  graph in the question         four graphs as choices        the mistake, drawn
```

- **Graphs as choices:** a 2 × 2 grid, each graph about 155 px wide, labelled
  A–D (never by colour alone). A tap anywhere on a tile chooses it; nothing on
  it can be dragged, so it never catches a swipe.
- **Typing an answer:** when the keyboard opens it covers about half the screen.
  The field scrolls up to just under the graph, so the graph's lower part stays in
  view while typing. Swipe mode already turns off its snapping while a student types.
- **Tap to see bigger** (a backlog item for pictures): a tap on a still graph opens
  it full screen, turned sideways if the phone is turned. Teachers asked for this
  for maps too.
- **Dark and light:** the graph takes the app's colours; projector colours only
  in *Presenting*.

### Before it ships: test on real phones

The roadmap has an open iPhone bug: after *Wrap* in a code block, Safari stops
the swipe. A graph is the same kind of thing (a box that handles the finger), so
2a is tested on a real iPhone and a real Android phone, not only in the browser's
phone view: swipe over a graph, scroll a long question, open the keyboard.

### 2b. Answer by moving the graph (GRAPH.md step 5, one migration)

New answer type `graph`: the student drags the parabola (or uses the sliders) until
it matches. The answer is the numbers, e.g. `{"a": 1, "d": 3, "e": -2}`.

- "Move the normal parabola 3 to the right and 2 down."
- "Make the parabola pass through $(1 \mid 0)$ and $(5 \mid 0)$."
- "Move it so that it has no zeros." (more than one right answer: the key is a rule,
  `e > 0` with `a > 0`, not a single point)

On the phone:

- The parabola has **one big point to drag** (the vertex; for "through two points"
  the two zeros), with a hint above the graph: "Zieh den Punkt". Starting a drag
  anywhere else scrolls the page; that is on purpose, or the student could never
  swipe on.
- It snaps to whole numbers (or the `step`), and shows the values while it moves:
  "$S(3 \mid -2)$". A finger covers the point, so the numbers are shown **above** it.
- **Sliders under the graph** do the same, for fine control, for keyboards and screen
  readers, and for anyone who finds dragging hard. `/graph` already has them.
- *Check* stays under the graph. After checking, the right parabola appears faintly
  next to the student's, as in 2a.

Database: `part_correct` and `key_is_complete` (migration `0026`) learn `graph`, and
so do the trap hints (`trap_note`, `0040`). These are shared by homework, practice
and live practice, so all three get it at once. The numbers snap to the graph's
`step`, so a right answer is an exact match; no tolerance needed.
Test right, wrong, a typical mistake, and hostile answers (text, huge numbers,
missing or extra fields).

Live practice board: counts per answer as today ("8 moved it to $(3 \mid -2)$,
5 to $(-3 \mid -2)$"), and on request the class's answers as faint parabolas on one
graph. That picture alone is a good discussion for the whole class.

## 3. Questions with changing numbers: 30 checked templates

Option C in [VARIANTS.md](VARIANTS.md): the variants are made and checked **in
advance**, so a student never sees a broken one and grading stays as it is.

- A template is a small JavaScript file in `supabase/seed/qf/`: the rules for the
  numbers (ranges or hand-picked lists), the text, the key, the typical mistakes,
  the worked solution, and the graph block.
- A script makes 30 variants per template and **checks each one**: the key is
  recomputed, numbers are "nice" (whole, or halves where the level allows), no wrong
  choice equals the key, no two choices are equal, the formula renders, the graph
  fits its window. A failing variant stops the build.
- Fairness: all variants of one template are the same kind of case (same number of
  zeros, same signs), see VARIANTS.md.
- 5 skills × 3 levels × 2 templates = 30 templates, about 900 questions.

Database (one migration): a question can have variants; a student gets one variant
per run and **New numbers** gives the next. Only the first try at each variant counts.

**Decision to make:** in a *live practice* everyone should probably see **the same
numbers**, so the board can compare and the class can discuss one answer. Changing
numbers then belong to practice alone, at home or after the lesson. To check with the
teachers.

**Built** (2026-12-22), without graphs (they wait for 2a):

- `supabase/seed/qf/templates.mjs` makes *Quadratische Funktionen: Üben mit neuen
  Zahlen* in Frau Weber's library: 30 templates (5 skills × 3 levels × 2), 30 variants
  each, 900 in all, 1680 parts, 3000 typical mistakes with hints. Each template lists
  the numbers it allows; numbers where a typical mistake would give the right answer
  are left out, so every variant has the same traps. Where the answer could differ
  (how many zeros, does the lorry fit) the variants are spread evenly over the cases.
  `--check` prints variant 1 of each in full and the keys of all 30.
- Migration `0041`: `question_variant` (text, and per part prompt, choices, key and
  solution; variant 1 is the question itself). `practice_set(set, round)` shows the
  round's variant; `check_practice` grades against the variant the answer names and
  records it. Editing a question drops its variants; copying keeps them. Test:
  `supabase/tests/variants_test.sql`.
- Explore: new numbers every run; the summary button says **New numbers**.
- For now, as the decision above leans: live practice, hand-outs, the editor and the
  marketplace preview show variant 1 (one set of numbers for the class). A bought copy
  has no variants yet (the listing snapshot doesn't carry them). Only the first try
  per variant counting is not built: practice keeps no score.
- Shared maths and checks moved to `supabase/seed/qf/lib.mjs`; `list.mjs` gives the
  same output as before.
- Learned on the phone: `**bold**` is not rendered in question texts, hints or
  solutions (the stars show). Both seeds no longer use it.

## 4. Then: the next question by level

**Very much needed**, and it builds on the tags from 1 and the templates from 3. Rules
in [CLASSTEST.md](CLASSTEST.md): three right in a row, one level up; two wrong, one
level down; always say why.

It is related to, but not the same as, **content suggestions**:

| | Next question by level | Suggest what to practise next |
|---|---|---|
| When | during practice, after every answer | after a list or a lesson |
| Picks | the next question within one skill | the next skill or list |
| Who decides | the app, by fixed rules | the app suggests; the teacher can hand it out |
| Roadmap | Phase 3, §7 | Phase 3, §7, and *Hand out to individuals* in §4 |

Both need the same thing first: **every question knows its skill and level** (new
columns on a question, with the migration in 3) **and we know each student's results
per skill.** So they are one piece of work in two steps:
first the next question (inside a list), then the suggestion (between lists).

## Order and size

| | Piece | Needs | Size |
|---|---|---|---|
| 1 | The checked list | nothing | 1 session + a teacher's check |
| 2a | Graphs in questions | nothing | 1–2 sessions, frontend only |
| 2b | Answer by moving the graph | 2a | 2 sessions, one migration |
| 3 | 30 templates with changing numbers | 2a; 2b for graph answers | 3–4 sessions, one migration |
| 4 | Next question by level, then suggestions | 1, 3 | 2–3 sessions |

1 and 2a can be done at the same time. Show 1 and 2a to the teachers before
building 2b and 3: their reaction may change what comes next.
