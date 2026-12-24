# Drawing a graph as an exercise

**Status (2026-12-24): long-term todo.** A first version was built as a trial page,
judged **not good enough** and removed; its code was never committed. This page keeps
what was tried, so that the next attempt does not start from zero.

## The goal

"Draw the graph of f(x) = 2x² + x − 1." The student makes the graph; nothing on the
screen suggests the answer. Four graphs to choose from do: the student only has to
rule out three.

A good version:

1. **Suggests nothing:** no choices, no ready parabola, no points named "zero" or "vertex".
2. **Asks for the maths,** not for a steady hand: working out points, reading a, b, c.
3. **Works with a finger** on a small phone, as well as with a mouse.
4. **Looks right when it is right:** the finished graph is one the student would
   accept in their exercise book.
5. **Can be checked** fairly, with a hint that fits the mistake.
6. **Is quick:** about a minute, without reading instructions.

## What was tried: sketch, then correct

1. **Sketch** roughly in one go, or start from a wrong graph (y = x²).
2. **Correct:** tap the curve, a point appears, drag it to its place. The curve bends
   with it nearby. Points snap to half steps; arrows move them exactly.
3. **Check:** all points on the graph, one at each place where it meets the axes, and
   one more. Points that fit a typical mistake get its hint.

It worked technically: tested with mouse, keys and simulated touch at 320–390 px. It
was not tried on real phones or shown to a teacher.

### Why it is not good enough

*To fill in: what exactly felt wrong when it was tried. The verdict came without
details; write them here before planning a new version.*

Weak points known from building it:

- **The curve gets lumpy.** Bending a rough line through exact points leaves dents and
  sharp turns, so a right answer can look wrong (goal 4).
- **Check ignores the line.** Only the points count. The sketch, half of the work, has
  no effect on the result.
- **The points do all the maths,** so the sketch may be an extra step, not a help.
- **Half steps leave out the vertex,** here (−0.25 | −1.125), the point a teacher asks
  for first.
- **Two ways of touching** (draw, then tap and drag) need an explanation (goal 6).
- **A finger covers what it draws;** one unit is only about 31–36 px on a phone.

## Ideas for the next attempt

| Idea | For | Against |
|---|---|---|
| **A. Points first, then the curve.** Work out points, tap them onto an empty grid; the app joins them with a smooth curve. | How it is done on paper, with a table of values. One gesture. No lumps. | The app draws the curve, so its shape is given for free. |
| **B. Points first, the student joins them.** As A, but the student draws through the points and the line is checked roughly. | The shape is theirs too. | Fair limits for a finger's line are hard. |
| **C. Sketch, then tidy up.** The app turns the rough line into the nearest clean parabola, which the student then moves. | Looks right at once. | Suggests that it is a parabola; close to moving a graph. |
| **D. Move a ready graph.** Handles for vertex and width ([QUADRATIC.md 2b](QUADRATIC.md)). | Easy to grade; `/graph` has the handles. | Not drawing; suggests the shape. |
| **E. Paper and a photo.** Draw by hand, then compare with the solution or show the teacher. | The real skill, as in the exam. | No automatic check; pupils' photos need care. |

**Suggested first: A.** It fits what pupils already do and avoids most of the weak
points. To keep the shape from being free, ask for the points that decide it and join
them only after *Check*. Try it on paper or as a mock-up before writing code.

## Before it is picked up again

- [ ] Write down what felt wrong (above)
- [ ] Ask a maths teacher: how do they grade a drawn graph, which points must be there,
      how exact must it be? Which mistakes do they see most?
- [ ] Choose one idea; try it with two or three pupils on **their own phones**
      (iPhone and Android)
- [ ] Only then: an answer type graded on the server (one migration), and templates
      with changing numbers ([VARIANTS.md](VARIANTS.md)), where the important points
      must lie on the grid

## Notes for building it

Learned from the trial, useful for A and B:

- **Touch:** an empty grid must keep the page from scrolling (`touch-action: none` and
  a non-passive `touchstart`). Once there is a curve, only the curve and its points
  should catch the finger, so that the page scrolls everywhere else.
- **Finger size:** catch about 44 px around a point or line; show the coordinates well
  above the finger. Keep the distance between finger and point while dragging.
- **Checking:** ask for the points where the graph meets the axes, plus one more. Say
  how many are wrong and that important ones are missing, never where.
- **Typical mistakes:** when two or more points all fit a wrong formula, name that
  mistake. For 2x² + x − 1: 2x² − x − 1 (sign), x² + x − 1 (2 forgotten),
  2x² + x + 1 (last number), −2x² + x − 1 (opens the wrong way), 4x² + x − 1
  ((2x)² for 2x²), 3x − 1 (x² read as x).
- **Grid and handles** exist in `GraphView.tsx` for `/graph`.
