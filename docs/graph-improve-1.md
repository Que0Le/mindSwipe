# Graph, improvement 1: several functions, and annotations

Status: **several functions, zoom and intersections built** (2026-12-25), see [What was built](#what-was-built). **Annotations: not built.** Improves the `/graph` page
([GRAPH.md](GRAPH.md)) and the graph format that questions will use
([QUADRATIC.md 2a](QUADRATIC.md)).

**The requests**

1. **Several functions in one graph:** any number of lines and parabolas, each in its
   own colour, each with its own control area, stacked. The function's name is shown.
   Example: $y = x^2 + 4$ and $y = x + 4$ together.
2. **Annotations:** vertex, axis of symmetry, focus, directrix, latus rectum and so on,
   drawn and labelled on the graph.
3. Source for explanations: [Parabola, Wikipedia](https://en.wikipedia.org/wiki/Parabola).

## What was built

A third tab on `/graph`, **Lines**. The tabs *Line* and *Parabola* stay as they were.

- Up to 20 lines and parabolas, each with a card: colour, formula, hide, duplicate,
  remove. **Each card opens and closes on its own,** so a teacher can show two at once;
  every open card has its sliders and its points to drag on the graph.
- Zoom −/+ (±3, ±6, ±12, ±24) and *Fit*; *Formulas* puts the formulas at the curves.
- *Key points* lists and marks where the functions meet; the table has a row for each.
- On a phone the graph stays in view while the sliders scroll under it.
- The link: `/graph?tab=lines&fn=f:parabola,1,0,4:open&fn=g:line,1,4&zoom=12`, plus
  `&formulas=1`, `&points=1`, `&table=-3`. After a function: `:open`, `:hidden`,
  `:zeros` (factored form). Old links work as before.

**Different from the plan below:** any number of cards can be open, not one. The label
setting "nothing" waits for graphs in questions. *Keep a copy* and *Predict first* are only on the old tabs; here *Duplicate* and *Hide* do nearly
the same. The format for questions (section 4) is unchanged so far.

Code: `graphLines.ts` (names, zoom, meeting points, labels, link; tests in
`graphLines.test.mjs`), `LinesGraph.tsx`, `LinesView.tsx`; shared with the old tabs:
`GraphFrame.tsx`, `GraphParts.tsx`.

**To do:** real phones; a real projector, from the back row.

## In short

- Both fit our own small SVG drawing. No graph library is needed.
- **Do request 1 first, and before graphs in questions (2a).** It changes the format, and
  no question uses the format yet, so changing it is free today and costly later.
- Two things not in the request are needed for it: a **window that can be changed**
  (today always −6 to 6) and **intersection points**. The example needs both.
- Annotations come in two groups. **School group** (vertex, axis of symmetry, zeros,
  y-intercept, intersections): build it. **Geometry group** (focus, directrix, latus
  rectum): nice, but it only shows well on wide parabolas, and may not be on the
  syllabus. Ask a teacher first.

## Where we are

| | Today | Needed |
|---|---|---|
| Curves in the format | up to 6 | the page uses only the first |
| Controls and drag points | first curve only | any curve |
| Colour | first in violet, others grey with dashes | one colour each |
| Name on the graph | *f*, or *g* for the copy | name, or the whole formula |
| Window | fixed, −6 to 6 | can be changed |
| Annotations | *Key points*: dots, with the values listed beside the graph | lines, labels, values on the graph |
| Link | `f` = the function, `g` = the faint copy | a list of functions |

## 1. Several functions

### The page

One card for each function, stacked beside the graph (below it on a phone):

```
┌──────────────────────────────────────┐
│ ━━ f(x) = x² + 4           👁  ⧉  ✕  │  ← colour, formula; hide, duplicate, remove
│ [Allgemeine F.] [Scheitelpunktf.] …  │
│ a   ────●─────────────────   1       │
│ xₛ  ──────────●───────────   0       │
│ yₛ  ───────────────●──────   4       │
├──────────────────────────────────────┤
│ ━━ g(x) = x + 4            👁  ⧉  ✕  │  ← closed: one row; a tap opens it
├──────────────────────────────────────┤
│ + Line     + Parabola                │
└──────────────────────────────────────┘
```

- **Cards open and close one by one;** a closed one is one row. A teacher may want to
  move two functions in turn.
- **Only open cards have drag points** on the graph. With points on every curve they would
  overlap, and a phone would have few places left to scroll.
- *Reset*, *Table*, *Key points* and *Presenting* stay below, for the whole graph. The
  table gets one row for each function.
- **Presenting** leaves the cards as they are: the teacher opens and closes them.

### How many

"Any number" for the user, with a ceiling of **20** so that a broken link cannot freeze
the page. In a **question** the limit stays at 6: a phone cannot show more clearly.

**Colours: 8.** I measured colours that are readable on the background (contrast at
least 4.5) and searched for sets that stay apart, also with red-green colour blindness:

| Curves | Smallest distance, dark app | Smallest distance, projector |
|---|---|---|
| 4 | 14 | 9 |
| 8 | 8 | 6 |

*(The colours that were built; as seen with red-green colour blindness. 8 is the usual
minimum, 6 is enough when there are names too.)* So eight colours work, but only just. From the ninth function on, colours repeat **with a dashed
line**. The light projector theme has its own set; the dark one would be too pale.

**Never by colour alone:** every curve also has its name on the graph. A function keeps
its colour when another one is removed.

### Names

*f, g, h, k, p, q, r, s*, then *f₁, f₂* … . Not the letters used for numbers and
points: *a, b, c, d, e, m, x, y*, and *S, F, P*.

What stands at the curve can be set for the whole graph:

| Setting | Shows | For |
|---|---|---|
| Name (default) | *f* | many curves, phones, questions |
| Formula | *f(x) = x² + 4* | the projector, as in the example |
| Nothing | | "Which graph is which?" |

In a question like "Which formula belongs to this parabola?" the formula would give the
answer away, so the author must be able to turn it off. Formulas are long: they take the
free side of the curve, and fall back to the name when there is no room.

### The window

The example runs from −15 to 25 and from −5 to 38. In our window, y = x² + 4 has its
vertex at 4 and leaves the picture at 6: almost nothing to see.

- **Zoom − and +** (±3, ±6, ±12, ±24) and ***Fit***, which finds a window with all
  vertices, zeros and intersections in it. Moving the graph with a finger is left out:
  it would fight with scrolling the page.
- **Equal units on both axes stay.** The example has them too. Slopes, right angles and
  the focus drawing are only true with equal units.
- **The drawing needs a change first.** Text and drag points grow and shrink with the
  units today. With 40 units across, the numbers would be about 3 px high on a phone.
  The picture must keep one size, and the length of a unit must vary instead.

### Intersection points

The first question about two graphs is "Where do they meet?" In the example they meet
at (0 | 4) and (1 | 5), but in that window the two points are only about 8 px apart:
one reason to have the zoom.

- A line and a parabola (or two parabolas): set equal, solve the quadratic equation:
  0, 1 or 2 points. Two lines: 0 or 1. The same graph twice: "everywhere".
- "They touch in one point" is a favourite exam question, so it gets its own wording.
- Listed under *Key points*: "f and g meet at (0 | 4) and (1 | 5)". With many functions
  only those of the active one, or 8 functions would list 28 pairs.

### What gets more complicated

| Today | With several functions |
|---|---|
| *Keep a copy* (faint, named *g*) | Stays, for the active function: "before and after". It is named *f, before* and has no card. *Duplicate* makes a real new function. |
| *Predict first* hides the graph | Hides only the active curve; the others stay as a reference |
| Movement and fading trail | Only for the active curve |
| Links with `f=…&g=…` | Must still work: there `g` is the faint copy. New links use one `fn=` for each function |

## 2. Annotations

### One rule: the app works them out

An annotation is switched on by its name, never placed by coordinates. The app computes
it from the curve, so it **moves with the curve** and can never be wrong.

### What to offer

For $f(x) = a(x - d)^2 + e$:

| Annotation | On the graph | Worked out as | Group |
|---|---|---|---|
| Vertex (*Scheitelpunkt*) | S(d \| e) | from the vertex form | School |
| Axis of symmetry (*Symmetrieachse*) | dashed upright line, x = d | | School |
| Zeros (*Nullstellen*) | x₁, x₂ | known already | School |
| y-intercept (*y-Achsenabschnitt*) | (0 \| f(0)) | known already | School |
| Intersections (*Schnittpunkte*) | points with coordinates | see above | School |
| Slope triangle of a line (*Steigungsdreieck*) | 1 across, m up | | School |
| "1 across, a up" at the vertex | small steps | how to draw a parabola by hand | School |
| Equal distances of the zeros from the axis | two equal marks | (x₁ + x₂) / 2 = d | School |
| Focus (*Brennpunkt*) | F(d \| e + 1/(4a)) | | Geometry |
| Directrix (*Leitlinie*) | level line y = e − 1/(4a) | | Geometry |
| Latus rectum | level line through F, 1/\|a\| wide | | Geometry |
| Equal distances from P to F and to the directrix | two lines with equal marks; P can be dragged | the definition of a parabola | Geometry |
| Tangent (*Tangente*) at P | line with slope 2a(x − d) | | Year 10 and up |
| Area between line and parabola | filled, \|a\| (x₂ − x₁)³ / 6 | | Upper years |

The school group adds three drawings that explain more than labels do: the slope
triangle, "1 across, a up", and the zeros at equal distances from the axis.

### Why the geometry group needs care

The focus is only 1/(4a) above the vertex:

| a | Focus above the vertex | On a phone | |
|---|---|---|---|
| 1 | 0.25 | 7 px | hidden under the vertex dot |
| 0.5 | 0.5 | 14 px | labels collide |
| **0.25** | **1** | **29 px** | works; the parabola in the Wikipedia picture |
| 0.125 | 2 | 57 px | best, but the slider steps by 0.25 |

So the ordinary parabola y = x² shows nothing useful. Switching on *Focus* should offer
"Show with a = 0.25", or zoom in to the vertex.

I believe focus and directrix are not in the ordinary Klasse 9 syllabus, but I have not
checked the Berlin curriculum. **Ask a teacher** before building this group.

### On the page

- A button ***Show on the graph*** opens a list of switches in groups. *Key points* moves
  into it, so there is one place for this.
- Annotations belong to the **active function** and take its colour. With all functions
  annotated at once the graph would be unreadable.
- **At most about four at a time look good.** Labels that would overlap move to the
  other side; if that fails, the label goes and the value stays in the list.
- Each one has a short explanation in one or two sentences ("The axis of symmetry runs
  through the vertex. Left and right of it, the graph is the same."). It appears when
  the annotation is tapped.
- *Predict first* and later *Ask* ([GRAPH.md](GRAPH.md)) hide annotations of the hidden
  curve, or they would give it away.

### Free text by the teacher

An own label ("Ball lands here") at a point needs typing, placing and moving. **Later,**
if teachers ask. The format should leave room for it.

## 3. What the Wikipedia page offers

About 60 sections. Most are geometry beyond school; a few are very good for us.

| Section | Use |
|---|---|
| As a graph of a function | **Yes.** Several y = ax² in one picture: what *a* does. Possible as soon as request 1 is built |
| Axis, vertex, completing the square | **Yes.** The school group above |
| Parabola through three points | **Yes, later.** A classic exam task (*Steckbriefaufgabe*): drag three points, the parabola follows |
| All parabolas have the same shape | **A nice surprise for class.** y = 2x², zoomed out by 2, looks exactly like y = x². Needs only the zoom |
| Definition by focus and directrix | Geometry group |
| Light rays meet in the focus | **Best "what is it good for?":** satellite dish, headlight, solar cooker. A good picture for a lesson, after the focus |
| Real world: thrown balls, fountains, bridges | **Yes,** as word problems, not as a graph feature |
| Area of a parabola segment, tangents | Upper years |
| Pascal, Steiner, Lambert, pole and polar, cone sections, angle trisection | No |

**Copyright.** Wikipedia's text is under CC BY-SA, and each picture has its own licence.
Mathematical facts are free. So we write our own explanations and draw our own pictures,
and copy neither text nor pictures. Anything taken over after all goes through the
question bank's licence and source fields.

## 4. The format

Changes to the block, still version 1 because nothing uses it yet:

```json
{ "v": 1, "x": [-6, 6], "y": [-2, 10],
  "curves": [
    { "id": "f", "kind": "parabola", "a": 1, "d": 0, "e": 4, "move": ["d", "e"],
      "show": ["vertex", "axis"] },
    { "id": "g", "kind": "line", "m": 1, "b": 4 }
  ],
  "show": ["intersections"],
  "labels": "name" }
```

- `move` goes from the graph to each curve. Today it always means the first curve.
- `show`: a fixed list of names, for a curve or the whole graph. An unknown name gives
  "This graph needs a newer version", as unknown kinds do today.
- `labels`: `name`, `formula` or `none`.
- Still only numbers and fixed words. Nothing is ever executed.

**This changes an earlier decision.** [GRAPH.md](GRAPH.md) leaves tangents, areas and
geometry to a large library (JSXGraph, about 260 KB). Everything above has a simple
exact formula, so our own drawing can do it. The library is only needed for free
functions (sin, eˣ) or free constructions.

## 5. Order

| | Piece | Size | Done when |
|---|---|---|---|
| A ✓ | Picture with a fixed size, window with zoom and *Fit*. **To do: the new format,** with 2a | small | Text is readable on a phone at ±24; old links still open |
| B ✓ | Several functions: cards, colours, names or formulas, `fn=` links | **large** | The example can be built on a phone in under a minute; 8 curves can be told apart on a projector |
| C ✓ | Intersection points | small | Cross, touch, never, same graph: all tested |
| D | School annotations with explanations | medium | They follow the curve; no overlapping labels with four switched on |
| – | *Then graphs in questions (2a), which use A–D* | | |
| E | Geometry annotations, movable point P | medium | **Only if a teacher wants them** |
| F | Parabola through three points; light rays | medium each | Later |

A–D touch no database. After **B and C** it is worth showing the page to the teachers:
showing `/graph` to them is still an open task.

## Questions to decide

1. **Teacher:** are focus, directrix and latus rectum used in class at all?
2. **Teacher:** is the usual number of functions in one graph two or three? If so, the
   cards matter more than the colours for eight.
3. **Language:** the page is in English with German names for the forms. Annotations
   label the graph itself: *Scheitelpunkt* or *vertex*? Suggestion: German words on the
   graph, English in the menus, as today.
