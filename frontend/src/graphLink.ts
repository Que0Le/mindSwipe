// The graph page's settings in its address, so a teacher can prepare a graph
// and bookmark it: /graph?f=parabola,1,0,0&g=line,1,2&points=1&predict=1&table=-3
import { limits, PARAMS, getParam, type Curve, type CurveKind, type GraphSpec } from "./graphSpec.ts";
import { inside, tableStarts } from "./graphMath.ts";

export interface GraphSettings {
  curve: Curve;
  /** The kept copy, drawn faintly. */
  copy: Curve | null;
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

const write = (c: Curve) => [c.kind, ...PARAMS[c.kind].map((p) => getParam(c, p))].join(",");

/** A curve from the address; null when anything about it is wrong. */
function read(text: string | null, id: string, view: Pick<GraphSpec, "x" | "y">): Curve | null {
  const [kind, ...parts] = (text ?? "").split(",");
  if (kind !== "line" && kind !== "parabola") return null;
  const params = PARAMS[kind];
  if (parts.length !== params.length) return null;
  const out: Record<string, number> = {};
  for (const [i, p] of params.entries()) {
    const n = Number(parts[i]);
    const [from, to] = limits(view, p);
    if (!/^-?\d+(\.\d+)?$/.test(parts[i]) || n < from || n > to) return null;
    out[p] = n;
  }
  return { id, kind, ...out } as unknown as Curve;
}

export function readLink(search: string, view: Pick<GraphSpec, "x" | "y">): GraphSettings {
  const q = new URLSearchParams(search);
  const table = q.get("table") ?? "";
  return {
    curve: read(q.get("f"), "f", view) ?? startCurve("parabola"),
    copy: read(q.get("g"), "g", view),
    points: q.get("points") === "1",
    predict: q.get("predict") === "1",
    table: /^-?\d+$/.test(table) && inside(Number(table), tableStarts(view.x)) ? Number(table) : null,
  };
}

export function writeLink(s: GraphSettings): string {
  return `?f=${write(s.curve)}${s.copy ? `&g=${write(s.copy)}` : ""}${s.points ? "&points=1" : ""}${s.predict ? "&predict=1" : ""}${s.table === null ? "" : `&table=${s.table}`}`;
}
