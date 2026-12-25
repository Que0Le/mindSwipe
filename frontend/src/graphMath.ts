// The numbers behind a graph: points, zeros, snapping, and where things go in
// the picture. One unit is as long on both axes, or slopes would look wrong.
import { getParam, limits, stepOf, type Curve, type GraphSpec, type Param, type Range } from "./graphSpec.ts";
import { change, clean, formFor, valuesOf, type Form, type FormParam, type Values } from "./graphForms.ts";

/** The picture is always this wide, whatever window it shows, so numbers and
 *  handles keep their size. */
export const WIDTH = 600;
/** How long one unit is in the picture. */
export const unitOf = (spec: Pick<GraphSpec, "x">): number => WIDTH / (spec.x[1] - spec.x[0]);
/** Distances in the picture were chosen for a window of 12 units. */
export const scaleOf = (spec: Pick<GraphSpec, "x">): number => (spec.x[1] - spec.x[0]) / 12;

export interface Point {
  x: number;
  y: number;
}

export function valueAt(c: Curve, x: number): number {
  return clean(c.kind === "line" ? c.m * x + c.b : c.a * (x - c.d) ** 2 + c.e);
}

export const inside = (n: number, [from, to]: Range) => n >= from && n <= to;

/** The nearest allowed value of a parameter: on its step, within its limits. */
export function snap(spec: Pick<GraphSpec, "x" | "y" | "step">, p: FormParam, value: number): number {
  const step = stepOf(spec, p);
  const [from, to] = limits(spec, p);
  // the limits may lie between two steps
  const first = Math.ceil(clean(from / step));
  const last = Math.floor(clean(to / step));
  return clean(Math.min(last, Math.max(first, Math.round(clean(value / step)))) * step);
}

// ---------- the table of values ----------

export const TABLE_COLUMNS = 7;

/** The whole numbers a table shows, from its first. */
export const tableXs = (first: number): number[] => Array.from({ length: TABLE_COLUMNS }, (_, i) => first + i);

/** Where a table may begin, so that it stays inside the picture. */
export const tableStarts = ([from, to]: Range): Range => [Math.ceil(from), Math.floor(to) - TABLE_COLUMNS + 1];

// ---------- the picture ----------

export const toPx = (spec: Pick<GraphSpec, "x" | "y">, p: Point): Point => ({
  x: clean((p.x - spec.x[0]) * unitOf(spec)),
  y: clean((spec.y[1] - p.y) * unitOf(spec)),
});

export const fromPx = (spec: Pick<GraphSpec, "x" | "y">, p: Point): Point => ({
  x: p.x / unitOf(spec) + spec.x[0],
  y: spec.y[1] - p.y / unitOf(spec),
});

/** The curve as an SVG path. One quadratic Bézier is exactly a parabola (and a
 *  line), so there are no corners at any size. */
export function curvePath(spec: Pick<GraphSpec, "x" | "y">, c: Curve): string {
  const [x0, x1] = spec.x;
  const slope = c.kind === "line" ? c.m : 2 * c.a * (x0 - c.d);
  const from = toPx(spec, { x: x0, y: valueAt(c, x0) });
  const ctrl = toPx(spec, { x: (x0 + x1) / 2, y: valueAt(c, x0) + (slope * (x1 - x0)) / 2 });
  const to = toPx(spec, { x: x1, y: valueAt(c, x1) });
  return `M${from.x} ${from.y}Q${ctrl.x} ${ctrl.y} ${to.x} ${to.y}`;
}

/** Whole numbers for the axis labels: few enough to stay readable. */
export function ticks([from, to]: Range): number[] {
  const span = to - from;
  const every = span <= 14 ? 1 : span <= 24 ? 2 : 5;
  const out: number[] = [];
  for (let n = Math.ceil(from / every) * every; n <= to; n += every) out.push(n + 0);
  return out;
}

/** A point for the curve's name, near where it leaves the picture on one side;
 *  null when the curve is not in the picture. */
export function labelPoint(spec: Pick<GraphSpec, "x" | "y">, c: Curve, side: "left" | "right"): Point | null {
  const [x0, x1] = spec.x;
  const steps = 240;
  const yIn: Range = [spec.y[0] + 0.5 * scaleOf(spec), spec.y[1] - 0.5 * scaleOf(spec)];
  // a little away from the edge, so the name beside it is not cut off
  for (let i = 20; i <= steps - 20; i++) {
    const way = (i * (x1 - x0)) / steps;
    const x = side === "right" ? x1 - way : x0 + way;
    const y = valueAt(c, x);
    if (inside(y, yIn)) return { x, y };
  }
  return null;
}

// ---------- dragging ----------

/** place: moves the curve (vertex, y-intercept).
 *  shape: to the right of it, sets a or m: one right, a (or m) up; in a wide
 *  window two or four to the right, or the two would lie on each other.
 *  c, x1, x2: where the curve meets the axes, in the forms that show it. */
export type HandleId = "place" | "shape" | "c" | "x1" | "x2";
export interface Handle extends Point {
  id: HandleId;
  params: FormParam[];
}
/** The form whose numbers a handle changes. */
export const handleForm = (id: HandleId): Form => (id === "c" ? "general" : id === "x1" || id === "x2" ? "zeros" : "vertex");

/** How far right of the anchor the shape handle is, and how much a or m of 1
 *  lifts it there. */
function reachOf(spec: Pick<GraphSpec, "x">, c: Curve): { right: number; up: number } {
  const span = spec.x[1] - spec.x[0];
  if (c.kind === "line") {
    const right = span <= 14 ? 1 : span <= 24 ? 2 : 4;
    return { right, up: right };
  }
  return span <= 14 ? { right: 1, up: 1 } : { right: 2, up: 4 };
}

const anchor = (c: Curve): Point => (c.kind === "line" ? { x: 0, y: c.b } : { x: c.d, y: c.e });

/** The points to drag. One outside the picture is left out: the slider still works. */
export function handles(spec: GraphSpec, wanted: Form = "vertex"): Handle[] {
  const c = spec.curves[0];
  const form = formFor(c, wanted);
  if (form !== "vertex") {
    const v = valuesOf(c, form);
    const on: Handle[] =
      form === "general"
        ? [{ id: "c", x: 0, y: v.c!, params: ["c"] }]
        : [
            { id: "x1", x: v.x1!, y: 0, params: ["x1"] },
            { id: "x2", x: v.x2!, y: 0, params: ["x2"] },
          ];
    return on.filter((h) => spec.move.length > 0 && inside(h.x, spec.x) && inside(h.y, spec.y));
  }
  const at = anchor(c);
  const place: Param[] = c.kind === "line" ? ["b"] : ["d", "e"];
  const shape: Param = c.kind === "line" ? "m" : "a";
  const { right, up } = reachOf(spec, c);
  const all: Handle[] = [
    { id: "place", ...at, params: place.filter((p) => spec.move.includes(p)) },
    { id: "shape", x: at.x + right, y: clean(at.y + up * getParam(c, shape)), params: spec.move.includes(shape) ? [shape] : [] },
  ];
  return all.filter((h) => h.params.length > 0 && inside(h.x, spec.x) && inside(h.y, spec.y));
}

/** The numbers (of handleForm) after dragging a handle to a point. */
export function dragTo(spec: GraphSpec, id: HandleId, to: Point): Values {
  if (id === "c") return { c: snap(spec, "c", to.y) };
  if (id === "x1" || id === "x2") return { [id]: snap(spec, id, to.x) };
  const c = spec.curves[0];
  const out: Values = {};
  const set = (p: Param, value: number) => {
    if (spec.move.includes(p)) out[p] = snap(spec, p, value);
  };
  if (id === "shape") set(c.kind === "line" ? "m" : "a", (to.y - anchor(c).y) / reachOf(spec, c).up);
  else if (c.kind === "line") set("b", to.y);
  else {
    set("d", to.x);
    set("e", to.y);
  }
  return out;
}

/** The first curve after a handle was dragged to a point, and the handle that is
 *  held now: a zero dragged past the other one changes places with it. */
export function moveHandle(spec: GraphSpec, id: HandleId, form: Form, to: Point): { curve: Curve; id: HandleId } {
  const c = spec.curves[0];
  const next = dragTo(spec, id, to);
  const v = valuesOf(c, form);
  if ((id === "x1" || id === "x2") && v.x1 !== undefined) {
    const at = next[id]!;
    const other = (id === "x1" ? v.x2 : v.x1)!;
    const held = at === other ? id : at < other ? "x1" : "x2";
    return { curve: change(c, form, { x1: Math.min(at, other), x2: Math.max(at, other) }), id: held };
  }
  return { curve: change(c, form, next), id };
}

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
};
/** Numbers that move something sideways. */
const ACROSS: FormParam[] = ["d", "x1", "x2"];

/** The first curve after an arrow key on a handle; null for another key. A
 *  handle that goes only one way follows all four arrows. */
export function nudgeHandle(spec: GraphSpec, g: Handle, key: string): Curve | null {
  const by = ARROWS[key];
  if (!by) return null;
  const c = spec.curves[0];
  const p = g.params.find((q) => ACROSS.includes(q) === (by.x !== 0)) ?? g.params[0];
  const form = handleForm(g.id);
  return change(c, form, { [p]: snap(spec, p, valuesOf(c, form)[p]! + (by.x || by.y) * stepOf(spec, p)) });
}
