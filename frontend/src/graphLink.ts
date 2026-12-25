// The graph page's settings in its address, so a teacher can prepare a graph
// and bookmark it: /graph?f=parabola,1,0,0&g=line,1,2&points=1&predict=1&table=-3
// A parabola is a, d, e (vertex form), or f=general,a,b,c; form=zeros shows the
// factored form of any parabola.
import { limits, PARAMS, getParam, type Curve, type CurveKind, type GraphSpec } from "./graphSpec.ts";
import { change, clean, valuesOf, type Form } from "./graphForms.ts";
import { inside, tableStarts } from "./graphMath.ts";

export interface GraphSettings {
  curve: Curve;
  /** The kept copy, drawn faintly. */
  copy: Curve | null;
  /** How a parabola is written. */
  form: Form;
  points: boolean;
  predict: boolean;
  /** The first x of the table of values; null: no table. */
  table: number | null;
}

const START = {
  line: { id: "f", kind: "line", m: 1, b: 0 },
  parabola: { id: "f", kind: "parabola", a: 1, d: 0, e: 0 },
} satisfies Record<CurveKind, Curve>;

export const startCurve = (kind: CurveKind): Curve => START[kind];

export const writeCurve = (c: Curve, form: Form): string =>
  c.kind === "parabola" && c.a !== 0 && form === "general"
    ? ["general", ...Object.values(valuesOf(c, form))].join(",")
    : [c.kind, ...PARAMS[c.kind].map((p) => clean(getParam(c, p)))].join(",");

/** The vertex and c may lie far outside the picture, but not anywhere. */
const FAR = 1000;

/** A curve from the address; null when anything about it is wrong. */
export function readCurve(text: string | null, id: string, view: Pick<GraphSpec, "x" | "y">): Curve | null {
  const [kind, ...parts] = (text ?? "").split(",");
  if (kind !== "line" && kind !== "parabola" && kind !== "general") return null;
  const params = kind === "general" ? ["a", "b", "c"] : PARAMS[kind];
  if (parts.length !== params.length) return null;
  const out: Record<string, number> = {};
  for (const [i, p] of params.entries()) {
    const n = Number(parts[i]);
    const [from, to] = kind === "line" || p === "a" ? limits(view, p) : [-FAR, FAR];
    if (!/^-?\d+(\.\d+)?$/.test(parts[i]) || n < from || n > to) return null;
    out[p] = n;
  }
  if (kind === "general") return out.a === 0 ? null : change({ id, kind: "parabola", a: out.a, d: 0, e: 0 }, "general", out);
  return { id, kind, ...out } as unknown as Curve;
}

export function readLink(search: string, view: Pick<GraphSpec, "x" | "y">): GraphSettings {
  const q = new URLSearchParams(search);
  const table = q.get("table") ?? "";
  return {
    curve: readCurve(q.get("f"), "f", view) ?? startCurve("parabola"),
    copy: readCurve(q.get("g"), "g", view),
    form: /^general,/.test(q.get("f") ?? "") ? "general" : q.get("form") === "zeros" ? "zeros" : "vertex",
    points: q.get("points") === "1",
    predict: q.get("predict") === "1",
    table: /^-?\d+$/.test(table) && inside(Number(table), tableStarts(view.x)) ? Number(table) : null,
  };
}

export function writeLink(s: GraphSettings): string {
  return `?f=${writeCurve(s.curve, s.form)}${s.copy ? `&g=${writeCurve(s.copy, s.form)}` : ""}${s.form === "zeros" ? "&form=zeros" : ""}${s.points ? "&points=1" : ""}${s.predict ? "&predict=1" : ""}${s.table === null ? "" : `&table=${s.table}`}`;
}
