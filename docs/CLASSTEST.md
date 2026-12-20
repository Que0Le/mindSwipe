# First classroom test: scan, practise, get the right next question

Status: **concept, not built** (2026-12-15). Comes from talks with teachers who
are willing to test.

**What we want to find out:** can a teacher who has never seen the app get a
whole class practising at their own level within 3 minutes?

## The lesson (5 minutes of demo, 15 of practice)

1. **Teacher** shows the idea on the projector with the interactive graph
   ([GRAPH.md](GRAPH.md)): "What happens if $a$ becomes negative?" Then they open
   *Live practice* → *Start live practice*, and the board shows a QR code and a short code.
2. **Students** scan or type the code, enter a short name ("Michael D.") and wait for
   the list. No account or password ([JOIN.md](JOIN.md)).
3. **Teacher** sees the names in a list, changes or removes silly ones, compares the
   number with the room and closes joining.
4. **Everyone practises**, one question per screen, each at their own level.
5. **Teacher** sees in the list who needs help; the board shows only how many answered
   each question. At the end: the hardest question together, with what the class
   answered. Or *Check together*: students only submit, the teacher checks for
   everyone.

## Questions with changing numbers

The author writes a **template**: text, rules for the numbers, the formula for
the answer, the worked solution, and formulas for typical mistakes.

> Where is the vertex of $f(x) = (x - d)^2 + e$? Choose $d$ and $e$, not 0.
> Key: $(d \mid e)$. Typical mistake: $(-d \mid e)$ → "Check the sign in the
> bracket", with both parabolas drawn.

*New numbers* shows the same exercise with other values and the matching
solution. Technically, about 30 variants per template are computed and checked
**in advance** (option C in [VARIANTS.md](VARIANTS.md)), so students never see a
broken one and the database grades them as today. After 30 they repeat.

## Choosing the next question

Each template has one **skill** and one **level** (1–3). Rules a teacher can
check, no AI:

- Start at level 2. Three right in a row: one level up. Two wrong in a row: one
  level down.
- Three right in a row at level 3: suggest the next skill. Two wrong in a row at
  level 1: suggest the skill it builds on, and tell the student to ask for help.
- Always say why: "3 in a row, here is a harder one."
- Only the first try at each set of numbers counts.

## What the teacher sees

- **Live:** one line per student: answered, right, *needs help*. Hidden while
  *Presenting*; the board shows counts per question, and later per skill.
- **Afterwards:** what the class found hardest, the most common mistakes, and what
  to practise next. Each student gets their own suggestion on their device.
- Below 5 answers in a skill it says "not enough answers yet", never a verdict.

## Content for the test

**Functions: linear or quadratic**, one topic per class; the teacher chooses.
Teachers asked for both, and for showing on the projector how the graph changes.

| Linear | Quadratic |
|---|---|
| Read off slope and y-intercept | Read off the vertex |
| Draw a line from its formula | Shift and stretch the parabola |
| Find the formula from a graph or two points | Switch between vertex and standard form |
| Zeros and intersections | Zeros |
| Word problems | Word problems |

5 skills × 3 levels × 2 templates = **30 templates, about 900 questions per
topic**. We build the first class's topic first. Existing questions to start
from: 11 linear (`supabase/seed/bank`), 37 quadratic (`supabase/seed/exam9`).

Answers are numbers, choices or a moved graph. Typed formulas are avoided: we
compare them letter by letter, so $3 + 2x$ fails for $2x + 3$.

## Not in this test

Grades, the editor for templates, other subjects, marketplace, and anything for
parents or exam preparation (see [MSA.md](MSA.md)).

## It worked if

| Measure | Target (our guess) |
|---|---|
| From showing the QR code to 90% of students answering | under 3 minutes |
| Students with 60–85% right after 15 minutes | at least half |
| Students who answer again at home, unasked (not measured in the first test) | at least 1 in 5 |
| The teacher wants to use it again | yes, without us asking |
