# Interactive graphs: build plan

Status: **steps 1–3 built** (2026-12-16), not yet shown to teachers. Needed for the
[first classroom test](CLASSTEST.md).

**Goal:** simple in most lessons, powerful on the projector when wanted. A
teacher who only wants a parabola with three sliders never sees the rest.

## Decision: one graph format, two ways to draw it

| | Light (default) | Extended (later) |
|---|---|---|
| For | Questions, phones, quick demos | Projector: any function, tangents, areas, geometry |
| Made with | Our own SVG component | [JSXGraph](https://jsxgraph.org) (MIT or LGPL) |
| Size (compressed) | a few KB | about 260 KB; the whole app is about 290 KB |
| Loaded | always | only when a teacher taps *More tools* |

Both read the same description, so a graph made today still works when Extended
arrives, and the drawing library can be replaced. Not GeoGebra: commercial use
needs a [special licence](https://www.geogebra.org/license).

## The format

A block in a question's text, like code today ([CARDS.md](CARDS.md)):

````
```graph
{ "v": 1, "x": [-6, 6], "y": [-6, 6],
  "curves": [{ "id": "f", "kind": "parabola", "a": 1, "d": 0, "e": 0 }],
  "move": ["d", "e"], "step": 1 }
```
````

- `kind`: `line` (`m`, `b`) or `parabola` (`a`, `d`, `e`). Later: `expr`, `points`.
- `move`: what may be changed by slider or dragging. Empty: a still picture.
- An unknown `kind` or version shows "This graph needs a newer version", never
  a wrong graph. No code or formula text is ever executed.
- The right answer is never in the block; it stays in the key, as today.

## Demo page `/graph`

- Switch *Line* / *Parabola*; sliders; the formula changes as the graph moves.
- *Keep a copy*: the starting graph stays as a faint line.
- *Predict first*: hides the graph while the sliders move; *Show* reveals it.
- *Table*: values for seven whole x, movable with ‹ ›, as dots on the graph.
- A change glides to its new place and the old graph fades out. A device set to
  less motion (in Windows: *Animation effects* off) gets only the fading.
- *Key points*: zeros, vertex and where the curve meets the y-axis.
- *Presenting*: thick lines, large numbers, light colours.
- The link holds the settings, so a teacher can prepare and bookmark a graph.
- No sign-in needed, nothing is saved; the page makes no call to the database.

The link, for preparing a graph by hand: `/graph?f=parabola,0.5,1,-2&g=parabola,1,0,0`
(`line,m,b` or `parabola,a,d,e`, decimal point; `g` is the copy), plus
`&points=1`, `&predict=1` and `&table=-3` (the first x). Nothing in the app leads to the page yet.

Code: `graphSpec.ts`, `graphMath.ts`, `graphLink.ts`, `components/graph/`,
`css/graph.css`; tests in `test/graph.test.mjs`.

## Steps

| | Build | Done when |
|---|---|---|
| 1 ✓ | `graphSpec.ts` (read, check, formula as text) and `graphMath.ts` (scales, zeros, snapping), with unit tests | Signs, decimals with comma and $a = 0$ are tested |
| 2 ✓ | `GraphView.tsx` (SVG: grid, axes, curves, dragging) | Works by finger, mouse and keyboard; phone width without sideways scrolling |
| 3 ✓ | Page `/graph` | Built. Still to do: **show the teachers** and write down their reaction |
| 4 | `graph` block in `RichText` | A graph shows in a question, its choices and its solution |
| 5 | Answer type `graph`: the student moves the curve, the database compares `m`, `b` or `a`, `d`, `e` (one migration) | Right, wrong and hostile answers are tested |
| 6 | Templates with changing numbers, graph included | 30 checked templates |
| 7 | Extended, only if teachers ask for something Light cannot do | |

Steps 1–3 touch no database and no existing page except the route in `App.tsx`.

## Watch out for

- **Dragging against swiping.** On a phone, only the handles catch the finger;
  the rest of the graph must still scroll to the next question.
- **Scale.** Same unit on both axes by default, or slopes look wrong.
- **Not by colour alone:** curves also differ by dash and label.
- **Projector:** check from the back row, not on a laptop.
