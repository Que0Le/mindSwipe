// The numbers behind a graph: points, zeros, snapping, and where things go in
// the picture. One unit is UNIT long on both axes, or slopes would look wrong.
import { getParam, limits, PARAMS, stepOf, withParams, type Curve, type GraphSpec, type Param, type Range } from "./graphSpec.ts";

export const UNIT = 50;

export interface Point {
  x: number;
  y: number;
}

/** Without floating point dust (0.1 + 0.2) and without -0. */
const clean = (n: number) => Math.round(n * 1e6) / 1e6 + 0;

export function valueAt(c: Curve, x: number): number {
  return clean(c.kind === "line" ? c.m * x + c.b : c.a * (x - c.d) ** 2 + c.e);
}

/** Where the curve meets the x-axis, left to right; "all" when it is the axis. */
export function zeros(c: Curve): number[] | "all" {
  if (c.kind === "line") {
    if (c.m === 0) return c.b === 0 ? "all" : [];
    return [clean(-c.b / c.m)];
  }
  if (c.a === 0) return c.e === 0 ? "all" : [];
  const q = -c.e / c.a;
  if (q < 0) return [];
  if (q === 0) return [clean(c.d)];
  const r = Math.sqrt(q);
  return [clean(c.d - r), clean(c.d + r)];
}

export const inside = (n: number, [from, to]: Range) => n >= from && n <= to;

/** The nearest allowed value of a parameter: on its step, within its limits. */
export function snap(spec: Pick<GraphSpec, "x" | "y" | "step">, p: Param, value: number): number {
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

// ---------- gliding ----------

/** A change covers about two thirds of its way in this time, then slows down. */
const GLIDE_MS = 130;

/** The curve `ms` later on its way to another of its kind; null: it is there. */
export function glide(from: Curve, to: Curve, ms: number): Curve | null {
  const k = 1 - Math.exp(-ms / GLIDE_MS);
  const patch: Partial<Record<Param, number>> = {};
  let there = true;
  for (const p of PARAMS[to.kind]) {
    const left = (getParam(to, p) - getParam(from, p)) * (1 - k);
    if (Math.abs(left) > 0.005) there = false;
    patch[p] = getParam(to, p) - left;
  }
  return there ? null : withParams(to, patch);
}

// ---------- the picture ----------

export const toPx = (spec: Pick<GraphSpec, "x" | "y">, p: Point): Point => ({
  x: clean((p.x - spec.x[0]) * UNIT),
  y: clean((spec.y[1] - p.y) * UNIT),
});

export const fromPx = (spec: Pick<GraphSpec, "x" | "y">, p: Point): Point => ({
  x: p.x / UNIT + spec.x[0],
  y: spec.y[1] - p.y / UNIT,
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
  const n = Math.round((x1 - x0) * 20);
  const yIn: Range = [spec.y[0] + 0.5, spec.y[1] - 0.5];
  // one unit from the edge, so the name beside it is not cut off
  for (let i = 20; i <= n - 20; i++) {
    const x = side === "right" ? x1 - i / 20 : x0 + i / 20;
    const y = valueAt(c, x);
    if (inside(y, yIn)) return { x, y };
  }
  return null;
}

// ---------- dragging ----------

/** place: moves the curve (vertex, y-intercept).
 *  shape: one to the right of it, sets a or m: one right, a (or m) up. */
export type HandleId = "place" | "shape";
export interface Handle extends Point {
  id: HandleId;
  params: Param[];
}

const anchor = (c: Curve): Point => (c.kind === "line" ? { x: 0, y: c.b } : { x: c.d, y: c.e });

/** The points to drag. One outside the picture is left out: the slider still works. */
export function handles(spec: GraphSpec): Handle[] {
  const c = spec.curves[0];
  const at = anchor(c);
  const place: Param[] = c.kind === "line" ? ["b"] : ["d", "e"];
  const shape: Param = c.kind === "line" ? "m" : "a";
  const all: Handle[] = [
    { id: "place", ...at, params: place.filter((p) => spec.move.includes(p)) },
    { id: "shape", x: at.x + 1, y: clean(at.y + getParam(c, shape)), params: spec.move.includes(shape) ? [shape] : [] },
  ];
  return all.filter((h) => h.params.length > 0 && inside(h.x, spec.x) && inside(h.y, spec.y));
}

/** The parameters after dragging a handle to a point. */
export function dragTo(spec: GraphSpec, id: HandleId, to: Point): Partial<Record<Param, number>> {
  const c = spec.curves[0];
  const out: Partial<Record<Param, number>> = {};
  const set = (p: Param, value: number) => {
    if (spec.move.includes(p)) out[p] = snap(spec, p, value);
  };
  if (id === "shape") set(c.kind === "line" ? "m" : "a", to.y - anchor(c).y);
  else if (c.kind === "line") set("b", to.y);
  else {
    set("d", to.x);
    set("e", to.y);
  }
  return out;
}
