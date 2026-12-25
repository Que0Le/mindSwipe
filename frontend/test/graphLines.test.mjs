// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addFunc, fitZoom, isLinesLink, lookOf, MAX_FUNCS, meet, NAMES, nameText, placeLabels, readLines, startLines, tableFirst, viewOf, writeLines, ZOOMS } from "../src/graphLines.ts";
import { handles, moveHandle, nudgeHandle, toPx, valueAt } from "../src/graphMath.ts";
import { change, equationTex, formula } from "../src/graphForms.ts";

const line = (m, b, id = "f") => ({ id, kind: "line", m, b });
const par = (a, d, e, id = "f") => ({ id, kind: "parabola", a, d, e });

test("where two functions meet: twice, touching, never, everywhere", () => {
  assert.deepEqual(meet(par(1, 0, 4), line(1, 4)), { at: [{ x: 0, y: 4 }, { x: 1, y: 5 }], touch: false });
  assert.deepEqual(meet(line(1, 4), par(1, 0, 4)).at, meet(par(1, 0, 4), line(1, 4)).at, "either way round");
  assert.deepEqual(meet(par(1, 0, 0), line(2, -1)), { at: [{ x: 1, y: 1 }], touch: true });
  assert.deepEqual(meet(par(1, 0, 1), line(0, 0)), { at: [], touch: false });
  assert.deepEqual(meet(line(1, 0), line(1, 2)).at, []);
  assert.deepEqual(meet(line(1, 0), line(-1, 2)), { at: [{ x: 1, y: 1 }], touch: false });
  assert.deepEqual(meet(par(1, 0, 0), par(1, 2, 0)), { at: [{ x: 1, y: 1 }], touch: false }, "same width: one crossing");
  assert.deepEqual(meet(par(-1, 0, 2), par(1, 0, 0)).at, [{ x: -1, y: 1 }, { x: 1, y: 1 }]);
  assert.equal(meet(par(2, 1, 3), par(2, 1, 3)).at, "all");
  assert.equal(meet(par(0, 1, 3), line(0, 3)).at, "all", "a = 0 is a level line");
});

test("each new function takes a free name and is open; the rest stays", () => {
  let fs = [];
  for (let i = 0; i < MAX_FUNCS + 3; i++) fs = addFunc(fs, i % 2 ? "line" : "parabola");
  assert.deepEqual(fs.map((f) => f.curve.id), NAMES, "and then no more");
  const without = fs.slice(0, 3).filter((f) => f.curve.id !== "g");
  assert.deepEqual(addFunc(without, "line").map((f) => f.curve.id), ["f", "h", "g"]);
  const copy = addFunc([{ curve: par(2, 1, -3), form: "zeros", open: false, hidden: true }], { curve: par(2, 1, -3), form: "zeros", open: false, hidden: true });
  assert.deepEqual(copy[1], { curve: par(2, 1, -3, "g"), form: "zeros", open: true, hidden: false });
  assert.equal(new Set(NAMES.map(lookOf)).size, MAX_FUNCS, "no two look the same");
  assert.equal(nameText("f12"), "f₁₂");
  assert.equal(equationTex(line(1, 0, "f12")), "f_{12}(x) = x");
});

test("fit finds the closest zoom with all that matters", () => {
  assert.equal(fitZoom([]), 6);
  assert.equal(fitZoom([par(1, 0, 0)]), 3);
  assert.equal(fitZoom([par(1, 0, 4), line(1, 4)]), 6);
  assert.equal(fitZoom([line(1, 10)]), 12);
  assert.equal(fitZoom([line(0.25, 20)]), 24, "too far away: the widest");
});

test("in every window the two handles lie apart and follow the pointer", () => {
  for (const z of ZOOMS) {
    for (const c of [line(1, 0), par(1, 0, 0), par(-0.5, 1, 1)]) {
      const spec = { v: 1, ...viewOf(z), curves: [c], move: c.kind === "line" ? ["m", "b"] : ["a", "d", "e"] };
      const [p, q] = handles(spec).map((h) => toPx(spec, h));
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 24, `${formula(c)} at ${z}`);
      const shape = handles(spec)[1];
      assert.equal(shape.y, valueAt(c, shape.x), "on the curve");
      assert.deepEqual(moveHandle(spec, "shape", "vertex", shape).curve, c, "held still, nothing changes");
      const up = nudgeHandle(spec, shape, "ArrowUp");
      assert.equal(c.kind === "line" ? up.m : up.a, (c.kind === "line" ? c.m : c.a) + 0.25);
      assert.equal(nudgeHandle(spec, shape, "a"), null);
    }
  }
});

test("a zero dragged past the other one changes places with it", () => {
  const spec = { v: 1, ...viewOf(6), curves: [par(1, 0, -1)], move: ["a", "d", "e"] };
  const { curve, id } = moveHandle(spec, "x1", "zeros", { x: 3, y: 0 });
  assert.equal(id, "x2");
  assert.equal(formula(curve, "zeros"), "(x − 1)(x − 3)");
});

test("labels: inside the picture, never on each other, the name when there is no room", () => {
  const boxes = (ls, size) => ls.map((l) => ({ l: l.anchor === "start" ? l.x : l.x - l.text.length * size * 0.56, r: l.anchor === "start" ? l.x + l.text.length * size * 0.56 : l.x, y: l.y }));
  const many = NAMES.slice(0, 8).map((id, i) => (i % 2 ? line(1, i - 4, id) : par(1, i / 2 - 2, -i / 2, id)));
  for (const z of [6, 12, 24]) {
    for (const text of [(c) => c.id, (c) => `${c.id}(x) = ${formula(c)}`]) {
      const ls = placeLabels(viewOf(z), many, text, 20);
      assert.ok(ls.length >= 7, `${ls.length} of 8 labels at ${z}`);
      const bs = boxes(ls, 20);
      for (const [i, b] of bs.entries()) {
        assert.ok(b.l >= 0 && b.r <= 600 && b.y > 10 && b.y < 600);
        for (const o of bs.slice(0, i)) assert.ok(b.r <= o.l || b.l >= o.r || Math.abs(b.y - o.y) > 18, "apart");
      }
    }
  }
  const [f] = placeLabels(viewOf(12), [par(1, 0, 4, "f"), line(1, 4, "g")], (c) => `${c.id}(x) = ${formula(c)}`, 26);
  const [l, r] = f.anchor === "start" ? [f.x, f.x + f.text.length * 14] : [f.x - f.text.length * 14, f.x];
  for (let x = l; x < r; x += 2) {
    const y = 300 - 25 * ((x - 300) / 25 + 4);
    assert.ok(y < f.y - 20 || y > f.y + 6, "the line does not run through f's label");
  }
  const [free] = placeLabels(viewOf(6), [line(1, 0)], (c) => c.id, 26);
  const [moved] = placeLabels(viewOf(6), [line(1, 0)], (c) => c.id, 26, [{ x: (free.x - 300) / 50, y: (300 - free.y) / 50 }]);
  assert.notDeepEqual(moved, free, "keeps off a point to drag");
  const long = placeLabels(viewOf(6), [line(1, 0)], () => "a formula much too long for any place in the whole picture, however hard one looks", 20);
  assert.equal(long[0].text, "f");
  assert.deepEqual(placeLabels(viewOf(6), [par(1, 0, 20)], (c) => c.id, 20), [], "not in the picture");
});

test("the link keeps everything and leaves nonsense out", () => {
  const s = {
    funcs: [
      { curve: par(1, 0, 4, "f"), form: "vertex", open: true, hidden: false },
      { curve: line(-0.5, 20, "h"), form: "vertex", open: false, hidden: true },
      { curve: change(par(2, 0, 0, "f1"), "general", { b: 4, c: -1 }), form: "general", open: true, hidden: false },
      { curve: par(1, 1, -4, "g"), form: "zeros", open: true, hidden: true },
    ],
    zoom: 24,
    points: true,
    formulas: true,
    table: -5,
  };
  assert.equal(writeLines(s), "?tab=lines&fn=f:parabola,1,0,4:open&fn=h:line,-0.5,20:hidden&fn=f1:general,2,4,-1:open&fn=g:parabola,1,1,-4:zeros:open:hidden&zoom=24&points=1&formulas=1&table=-5");
  assert.deepEqual(readLines(writeLines(s)), s);
  assert.deepEqual(readLines(writeLines(startLines())), startLines());
  assert.ok(isLinesLink("?tab=lines") && !isLinesLink("?f=line,1,2&g=line,1,3"));
  for (const q of ["?tab=lines", "?tab=lines&fn=", "?tab=lines&fn=z:line,1,2", "?tab=lines&fn=f:line,1", "?tab=lines&fn=f:line,99,1", "?tab=lines&zoom=7&table=99"]) {
    assert.deepEqual(readLines(q), startLines(), q);
  }
  assert.equal(readLines("?tab=lines&fn=f:line,1,2&fn=f:line,3,4&fn=toString:line,1,1").funcs.length, 1);
});

test("the table stays in the window after zooming in", () => {
  assert.equal(tableFirst(10, viewOf(3)), -3);
  assert.equal(tableFirst(-20, viewOf(6)), -6);
  assert.equal(tableFirst(2, viewOf(12)), 2);
});
