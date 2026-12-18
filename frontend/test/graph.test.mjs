// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { approx, limits, num, readGraphSpec } from "../src/graphSpec.ts";
import { curvePath, dragTo, fromPx, handles, labelPoint, snap, tableStarts, tableXs, ticks, toPx, valueAt } from "../src/graphMath.ts";
import { change, equationTex, formula, glide, valuesOf, zeros } from "../src/graphForms.ts";
import { readLink, writeLink } from "../src/graphLink.ts";

const line = (m, b) => ({ id: "f", kind: "line", m, b });
const par = (a, d, e) => ({ id: "f", kind: "parabola", a, d, e });
const spec = (curve, more = {}) => ({
  v: 1,
  x: [-6, 6],
  y: [-6, 6],
  curves: [curve],
  move: curve.kind === "line" ? ["m", "b"] : ["a", "d", "e"],
  ...more,
});
const read = (o) => readGraphSpec(JSON.stringify(o));

test("numbers: decimal comma, a real minus, never -0", () => {
  assert.equal(num(0.5), "0,5");
  assert.equal(num(-1.25), "−1,25");
  assert.equal(num(-0), "0");
  assert.equal(num(-0.000001), "0");
  assert.equal(num(0.0625), "0,0625");
  assert.equal(num(1 / 3), "0,33");
  assert.equal(num(-3.125, 2), "−3,13", "halves round away from 0");
});

test("a rounded number says so", () => {
  assert.equal(approx(Math.SQRT2), "≈ 1,41");
  assert.equal(approx(-3.125), "≈ −3,13");
  assert.equal(approx(0.07), "0,07");
  assert.equal(approx(-2), "−2");
});

test("a line's formula: 1 and 0 are not written", () => {
  assert.equal(formula(line(1, 0)), "x");
  assert.equal(formula(line(-1, 2)), "−x + 2");
  assert.equal(formula(line(0.5, -1.5)), "0,5x − 1,5");
  assert.equal(formula(line(0, -3)), "−3");
  assert.equal(formula(line(0, 0)), "0");
});

test("a parabola's formula: the sign of d turns round", () => {
  assert.equal(formula(par(1, 0, 0)), "x²");
  assert.equal(formula(par(1, 2, 0)), "(x − 2)²");
  assert.equal(formula(par(-0.5, -2, 1)), "−0,5(x + 2)² + 1");
  assert.equal(formula(par(-1, 0, -4)), "−x² − 4");
  assert.equal(formula(par(0, 3, 2)), "2", "a = 0 is a level line");
  assert.equal(equationTex(par(-0.5, -2, 1.5)), "f(x) = -0{,}5(x + 2)^2 + 1{,}5");
});

test("zeros: two, one, none, everywhere", () => {
  assert.deepEqual(zeros(par(1, 1, -4)), [-1, 3]);
  assert.deepEqual(zeros(par(-1, 1, 4)), [-1, 3]);
  assert.deepEqual(zeros(par(2, 3, 0)), [3]);
  assert.deepEqual(zeros(par(1, 0, 1)), []);
  assert.deepEqual(zeros(par(0, 0, 1)), []);
  assert.equal(zeros(par(0, 5, 0)), "all");
  assert.deepEqual(zeros(line(2, -3)), [1.5]);
  assert.deepEqual(zeros(line(0, 1)), []);
  assert.equal(zeros(line(0, 0)), "all");
  assert.ok(Object.is(zeros(line(2, 0))[0], 0), "0, not -0");
});

test("snapping: to the step, within the limits, without dust", () => {
  const s = spec(par(1, 0, 0));
  assert.equal(snap(s, "d", 1.3), 1.5);
  assert.equal(snap(s, "d", 99), 6);
  assert.equal(snap(s, "a", -99), -3);
  assert.equal(snap({ ...s, step: 0.1 }, "e", 0.31), 0.3);
  assert.equal(snap({ ...s, step: 4 }, "d", 6), 4, "6 is not a step of 4");
  assert.ok(Object.is(snap(s, "d", -0.1), 0), "0, not -0");
});

test("picture and numbers convert both ways, same unit on both axes", () => {
  const s = spec(line(1, 0));
  assert.deepEqual(toPx(s, { x: 0, y: 0 }), { x: 300, y: 300 });
  assert.deepEqual(toPx(s, { x: 1, y: 1 }), { x: 350, y: 250 });
  assert.deepEqual(fromPx(s, toPx(s, { x: -2.5, y: 4 })), { x: -2.5, y: 4 });
});

test("the drawn path is the curve itself", () => {
  for (const c of [line(-1.5, 2), par(1, 0, 0), par(-0.5, 2, 3), par(0, 1, 2)]) {
    const s = spec(c);
    const [x0, y0, cx, cy, x1, y1] = curvePath(s, c).match(/-?\d+(\.\d+)?/g).map(Number);
    for (const t of [0, 0.25, 0.5, 0.8, 1]) {
      const at = (p, q, r) => (1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * r;
      const p = fromPx(s, { x: at(x0, cx, x1), y: at(y0, cy, y1) });
      assert.ok(Math.abs(p.y - valueAt(c, p.x)) < 1e-6, `${formula(c)} at t = ${t}`);
    }
  }
});

test("axis numbers thin out on a wide range", () => {
  assert.deepEqual(ticks([-2, 2]), [-2, -1, 0, 1, 2]);
  assert.deepEqual(ticks([-10, 10]).slice(0, 3), [-10, -8, -6]);
  assert.deepEqual(ticks([-20, 20]), [-20, -15, -10, -5, 0, 5, 10, 15, 20]);
});

test("the name sits on the curve, inside the picture", () => {
  const c = par(1, 0, 0);
  const p = labelPoint(spec(c), c, "right");
  assert.ok(p.x > 2 && p.y <= 5.5 && p.y === valueAt(c, p.x));
  const l = line(1, 0);
  assert.deepEqual(labelPoint(spec(l), l, "right"), { x: 5, y: 5 }, "room for the name at the edge");
  const gone = par(1, 0, 20);
  assert.equal(labelPoint(spec(gone), gone, "left"), null);
});

test("handles: vertex and one to the right; left out when outside or locked", () => {
  assert.deepEqual(handles(spec(par(2, 1, -3))), [
    { id: "place", x: 1, y: -3, params: ["d", "e"] },
    { id: "shape", x: 2, y: -1, params: ["a"] },
  ]);
  assert.deepEqual(handles(spec(par(3, 0, 5))).map((h) => h.id), ["place"]);
  assert.deepEqual(handles(spec(line(2, 1), { move: ["m"] })).map((h) => h.id), ["shape"]);
  assert.deepEqual(handles(spec(line(2, 1), { move: [] })), []);
});

test("dragging changes only what may move", () => {
  assert.deepEqual(dragTo(spec(par(1, 0, 0)), "place", { x: 2.1, y: -1.1 }), { d: 2, e: -1 });
  assert.deepEqual(dragTo(spec(par(1, 0, 0), { move: ["e"] }), "place", { x: 2, y: -1 }), { e: -1 });
  assert.deepEqual(dragTo(spec(par(1, 2, 1)), "shape", { x: 5, y: -1 }), { a: -2 });
  assert.deepEqual(dragTo(spec(line(1, 2)), "shape", { x: 1, y: 1.5 }), { m: -0.5 });
});

test("the table stays inside the picture", () => {
  assert.deepEqual(tableStarts([-6, 6]), [-6, 0]);
  assert.deepEqual(tableXs(-3), [-3, -2, -1, 0, 1, 2, 3]);
  assert.deepEqual(tableXs(-3).map((x) => valueAt(par(1, 1, 0), x)), [16, 9, 4, 1, 0, 1, 4]);
});

test("gliding: always closer, never past the target, and it arrives", () => {
  const to = par(-1, 2, 3);
  let at = par(1, 0, 0);
  let steps = 0;
  for (let next; (next = glide(at, to, 16)); at = next) {
    assert.ok(next.d > at.d && next.d < 2 && next.a < at.a && next.a > -1);
    assert.ok(++steps < 100, "does not arrive");
  }
  assert.ok(steps > 20, "slow enough to see");
  assert.equal(glide(line(1, 0), line(2, 0), 5000), null, "a long pause goes straight there");
});

test("reading a graph block", () => {
  const good = spec(par(1, 0, 0), { move: ["e", "d"], step: 1 });
  const r = read(good);
  assert.ok(r.ok);
  assert.deepEqual(r.spec, { ...good, move: ["d", "e"] });
  assert.deepEqual(read({ ...good, move: undefined }).spec.move, [], "still by default");
});

test("a graph from a later version says so", () => {
  const good = spec(line(1, 0));
  assert.deepEqual(read({ ...good, v: 2 }), { ok: false, why: "newer" });
  assert.deepEqual(read({ ...good, curves: [{ id: "f", kind: "expr", text: "alert(1)" }] }), { ok: false, why: "newer" });
});

test("broken or hostile graph blocks are refused", () => {
  const good = spec(line(1, 0));
  const bad = {
    "no version": { ...good, v: undefined },
    "no curves": { ...good, curves: [] },
    "too many curves": { ...good, curves: Array.from({ length: 7 }, (_, i) => ({ ...line(1, i), id: `f${i}` })) },
    "same name twice": { ...good, curves: [line(1, 0), line(2, 0)] },
    "text as number": { ...good, curves: [{ ...line(1, 0), m: "1" }] },
    "missing number": { ...good, curves: [{ id: "f", kind: "line", m: 1 }] },
    "huge number": { ...good, curves: [line(1e9, 0)] },
    "markup as name": { ...good, curves: [{ ...line(1, 0), id: "<b>" }] },
    "range backwards": { ...good, x: [6, -6] },
    "endless range": { ...good, x: [-900, 900] },
    "moves what is not there": { ...good, move: ["a"] },
    "step 0": { ...good, step: 0 },
  };
  for (const [name, o] of Object.entries(bad)) assert.deepEqual(read(o), { ok: false, why: "broken" }, name);
  for (const text of ["", "{", "null", "[]", "1", '{"v":1,"x":[-1e999,1e999]}']) {
    assert.deepEqual(readGraphSpec(text), { ok: false, why: "broken" }, text);
  }
  assert.equal(read({ ...good, curves: [{ id: "f", kind: "constructor" }] }).ok, false);
});

test("the same parabola in three forms", () => {
  const c = par(1, 1, -4);
  assert.equal(formula(c, "vertex"), "(x − 1)² − 4");
  assert.equal(formula(c, "general"), "x² − 2x − 3");
  assert.equal(formula(c, "zeros"), "(x + 1)(x − 3)");
  assert.equal(formula(par(-0.5, 1.5, 1.125), "zeros"), "−0,5x(x − 3)");
  assert.equal(formula(par(2, -1.5, -4.5), "zeros"), "2x(x + 3)", "the bare x comes first");
  assert.equal(formula(par(-1, 2, 0), "zeros"), "−(x − 2)²", "one zero, twice");
  assert.equal(formula(par(3, 0, 0), "zeros"), "3x²");
  assert.equal(formula(par(1, -0.5, 0.75), "general"), "x² + x + 1");
  assert.equal(formula(par(0.25, 0.5, 0), "general"), "0,25x² − 0,25x + 0,0625", "all decimals, not rounded");
  assert.equal(formula(par(0, 2, 3), "general"), "3");
});

test("no zeros, no factored form: the vertex form stays", () => {
  assert.equal(formula(par(1, 0, 1), "zeros"), "x² + 1");
  assert.deepEqual(valuesOf(par(1, 2, 1), "zeros"), { a: 1, d: 2, e: 1 });
});

test("a rounded formula says so", () => {
  assert.equal(equationTex(par(1, 0, -2), "zeros"), "f(x) \\approx (x + 1{,}41)(x - 1{,}41)");
  assert.equal(equationTex(par(1, 0, -2), "general"), "f(x) = x^2 - 2");
});

test("changing one number of a form keeps its others", () => {
  for (const a of [-3, -0.75, 0.25, 1, 2.5]) {
    for (let p = -6; p <= 6; p += 0.5) {
      for (let q = -6; q <= 6; q += 1.5) {
        const g = change(change(par(a, 1, 1), "general", { b: p }), "general", { c: q });
        assert.deepEqual(valuesOf(g, "general"), { a, b: p + 0, c: q + 0 });
        assert.ok(Math.abs(valueAt(g, 2) - (4 * a + 2 * p + q)) < 1e-5);
        if (p > q) continue;
        const z = change(par(1, 0, 0), "general", { b: -(p + q), c: p * q }); // (x - p)(x - q)
        assert.deepEqual(valuesOf(change(z, "zeros", { a }), "zeros"), { a, x1: p + 0, x2: q + 0 });
      }
    }
  }
});

test("a = 0 is stepped over where there would be no parabola", () => {
  assert.deepEqual(valuesOf(change(par(0.25, -2, 1), "general", { a: 0 }), "general"), { a: -0.25, b: 1, c: 2 });
  assert.equal(change(par(-0.25, 0, 1), "zeros", { a: 0 }).a, 0.25);
  assert.equal(change(par(0.25, 0, 1), "vertex", { a: 0 }).a, 0);
  assert.equal(change(par(0, 2, 3), "general", { a: 1 }).a, 1, "and there is a way back");
});

test("a zero stops at the other one", () => {
  const c = par(1, 1, -4); // -1 and 3
  assert.deepEqual(valuesOf(change(c, "zeros", { x1: 5 }), "zeros"), { a: 1, x1: 3, x2: 3 });
  assert.deepEqual(valuesOf(change(c, "zeros", { x2: -6 }), "zeros"), { a: 1, x1: -1, x2: -1 });
});

test("each form has its own handles", () => {
  const s = spec(par(1, 1, -4));
  assert.deepEqual(handles(s, "general"), [{ id: "c", x: 0, y: -3, params: ["c"] }]);
  assert.deepEqual(handles(s, "zeros").map((h) => [h.id, h.x, h.y]), [["x1", -1, 0], ["x2", 3, 0]]);
  assert.deepEqual(handles(spec(par(1, 0, 2)), "zeros").map((h) => h.id), ["place", "shape"]);
  assert.deepEqual(dragTo(s, "x2", { x: 4.2, y: 9 }), { x2: 4 });
  assert.deepEqual(dragTo(s, "c", { x: 9, y: 1.1 }), { c: 1 });
});

test("gliding in a form keeps what the form keeps", () => {
  const from = change(par(1, 0, 0), "general", { b: 2, c: 3 });
  for (const to of [change(from, "general", { b: -4 }), change(from, "general", { a: -1 })]) {
    let at = from;
    for (let n = 0, next; (next = glide(at, to, 16, "general")); at = next) {
      assert.ok(Math.abs(valueAt(next, 0) - 3) < 1e-4, "c stays");
      assert.ok(++n < 100 && Number.isFinite(next.d));
    }
  }
});

test("links for the other forms", () => {
  const view = { x: [-6, 6], y: [-6, 6] };
  const s = { curve: change(par(0.75, 0, 0), "general", { b: 1, c: -2.5 }), copy: null, form: "general", points: false, predict: false, table: null };
  assert.equal(writeLink(s), "?f=general,0.75,1,-2.5");
  assert.deepEqual(valuesOf(readLink(writeLink(s), view).curve, "general"), { a: 0.75, b: 1, c: -2.5 });
  assert.equal(readLink("?f=general,1,0,0", view).form, "general");
  const z = { ...s, form: "zeros", curve: par(1, 1, -4) };
  assert.equal(writeLink(z), "?f=parabola,1,1,-4&form=zeros");
  assert.deepEqual(readLink(writeLink(z), view), z);
});

test("the link keeps the settings and ignores nonsense", () => {
  const view = { x: [-6, 6], y: [-6, 6] };
  const s = { curve: par(-0.5, 2, 1), copy: { ...line(1, -2.5), id: "g" }, form: "vertex", points: true, predict: true, table: -3 };
  assert.equal(writeLink(s), "?f=parabola,-0.5,2,1&g=line,1,-2.5&points=1&predict=1&table=-3");
  assert.deepEqual(readLink(writeLink(s), view), s);
  const start = { curve: par(1, 0, 0), copy: null, form: "vertex", points: false, predict: false, table: null };
  for (const q of ["", "?f=line", "?f=line,1", "?f=line,1,99", "?f=line,1,x", "?f=line,,1", "?f=toString,1,1", "?f=line,1e0,1", "?f=parabola,1,9999,0", "?form=x", "?table=", "?table=1.5", "?table=-7", "?table=1"]) {
    assert.deepEqual(readLink(q, view), start, q);
  }
  for (const q of ["?f=general,0,1,2", "?f=general,1,2", "?f=general,1,x,2"]) assert.deepEqual(readLink(q, view).curve, start.curve, q);
  assert.deepEqual(limits(view, "d"), [-6, 6]);
});
