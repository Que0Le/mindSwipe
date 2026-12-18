// Interactive graphs (docs/GRAPH.md): the format, checking it, and how numbers
// are written. Only numbers are read; nothing in a graph is ever executed.

export interface Line {
  id: string;
  kind: "line";
  m: number;
  b: number;
}
/** Vertex form: a(x - d)² + e. */
export interface Parabola {
  id: string;
  kind: "parabola";
  a: number;
  d: number;
  e: number;
}
export type Curve = Line | Parabola;
export type CurveKind = Curve["kind"];
export type Param = "m" | "b" | "a" | "d" | "e";
export type Range = [number, number];

export interface GraphSpec {
  v: 1;
  x: Range;
  y: Range;
  curves: Curve[];
  /** What may be changed, always of the first curve. Empty: a still picture. */
  move: Param[];
  /** For everything that moves; without it each parameter has its own (STEP). */
  step?: number;
}

export const PARAMS: Record<CurveKind, Param[]> = { line: ["m", "b"], parabola: ["a", "d", "e"] };
const STEP: Partial<Record<string, number>> = { m: 0.25, a: 0.25 };

const MAX_NUMBER = 1000;
const MAX_CURVES = 6;
const SPAN: Range = [2, 40];

/** "newer": made by a later version of the app. "broken": not a graph. */
export type SpecResult = { ok: true; spec: GraphSpec } | { ok: false; why: "newer" | "broken" };

const isNumber = (n: unknown): n is number => typeof n === "number" && Math.abs(n) <= MAX_NUMBER;
const isObject = (o: unknown): o is Record<string, unknown> => typeof o === "object" && o !== null && !Array.isArray(o);

function readRange(r: unknown): Range | null {
  if (!Array.isArray(r) || r.length !== 2 || !isNumber(r[0]) || !isNumber(r[1])) return null;
  const span = r[1] - r[0];
  return span >= SPAN[0] && span <= SPAN[1] ? [r[0], r[1]] : null;
}

/** Reads a ```graph block. Anything doubtful is refused, never guessed. */
export function readGraphSpec(text: string): SpecResult {
  const broken: SpecResult = { ok: false, why: "broken" };
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    return broken;
  }
  if (!isObject(o) || typeof o.v !== "number") return broken;
  if (o.v !== 1) return { ok: false, why: o.v > 1 ? "newer" : "broken" };
  const x = readRange(o.x);
  const y = readRange(o.y);
  if (!x || !y || !Array.isArray(o.curves) || o.curves.length < 1 || o.curves.length > MAX_CURVES) return broken;

  const curves: Curve[] = [];
  for (const c of o.curves as unknown[]) {
    if (!isObject(c) || typeof c.kind !== "string") return broken;
    if (c.kind !== "line" && c.kind !== "parabola") return { ok: false, why: "newer" };
    const { id, kind } = c;
    if (typeof id !== "string" || !/^[a-z]\w{0,7}$/i.test(id) || curves.some((k) => k.id === id)) return broken;
    if (kind === "line" && isNumber(c.m) && isNumber(c.b)) curves.push({ id, kind, m: c.m, b: c.b });
    else if (kind === "parabola" && isNumber(c.a) && isNumber(c.d) && isNumber(c.e)) curves.push({ id, kind, a: c.a, d: c.d, e: c.e });
    else return broken;
  }

  const move = o.move ?? [];
  const allowed = PARAMS[curves[0].kind];
  if (!Array.isArray(move) || !move.every((p) => allowed.includes(p))) return broken;
  const spec: GraphSpec = { v: 1, x, y, curves, move: allowed.filter((p) => move.includes(p)) };
  if (o.step !== undefined) {
    if (!isNumber(o.step) || o.step < 0.01) return broken;
    spec.step = o.step;
  }
  return { ok: true, spec };
}

// ---------- parameters ----------

export function getParam(c: Curve, p: Param): number {
  return (c as unknown as Record<Param, number>)[p];
}

export function withParams(c: Curve, patch: Partial<Record<Param, number>>): Curve {
  return { ...c, ...patch } as Curve;
}

export const stepOf = (spec: Pick<GraphSpec, "step">, p: string): number => spec.step ?? STEP[p] ?? 0.5;

/** How far a parameter goes, also one of another form (graphForms.ts):
 *  positions stay in the picture. */
export function limits(spec: Pick<GraphSpec, "x" | "y">, p: string): Range {
  if (p === "a") return [-3, 3];
  if (p === "m") return [-5, 5];
  return p === "d" || p === "x1" || p === "x2" ? spec.x : spec.y;
}

// ---------- numbers ----------

/** A number the German way: decimal comma, a real minus. With up to 4 decimals
 *  when that is all of it, else rounded to 2. Halves round away from 0, as
 *  taught in school. */
export function num(n: number, decimals = Math.abs(n * 1e4 - Math.round(n * 1e4)) < 0.05 ? 4 : 2): string {
  const ten = 10 ** decimals;
  const r = Math.round(Math.abs(n) * ten) / ten;
  return (n < 0 && r > 0 ? "−" : "") + String(r).replace(".", ",");
}

/** A worked-out number at 2 decimals, with ≈ when that is not all of it. */
export function approx(n: number): string {
  const exact = Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
  return (exact ? "" : "≈ ") + num(n, 2);
}
